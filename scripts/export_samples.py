#!/usr/bin/env python3
"""
Export everything the website shows from the v2 checkpoint.

    python scripts/export_samples.py

website/public/data/
    terrain.png        R,G = elevation (0.1 m steps, 16 bit), B = land mask
    YYYY-MM-DD.png     R = IMERG mm, G = cloud fraction, B = predicted mm (see encode_mm)
    weights.bin        float16 network weights, batch norm folded into the convolutions
website/data/
    days.json          coarse IMERG cells and gauge readings for each demo day
    metrics.json       scores and loss history
    contours.json      coastline and elevation contours as SVG paths
website/__tests__/parity.json   one PyTorch input/output pair, to test the browser version
"""
import json
import sys
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import torch
from PIL import Image
from torch.nn.utils.fusion import fuse_conv_bn_weights

BASE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE_DIR))

from src.models.unet import DualBranchUNet
from src.training.station_dataset import (DATA, H, HST_OFFSET_H, NORTH, RES, W, WEST, encode_inputs, load)

SITE = BASE_DIR / "website"
PUBLIC, JSON_DIR = SITE / "public" / "data", SITE / "data"
MODELS = BASE_DIR / "models"
CHIP, STRIDE = 32, 8
TEST = ("20210401", "20210630")
MAX_MM = 400.0


def encode_mm(mm):
    """0..400 mm on a log scale in one byte. Decoded in website/lib/grid.ts."""
    return np.round(np.log1p(np.clip(mm, 0, MAX_MM)) / np.log1p(MAX_MM) * 255).astype(np.uint8)


def predict_map(model, x, device):
    """Whole-island rainfall (mm): overlapping 32x32 chips blended with a smooth window."""
    x = torch.nn.functional.pad(x[None], (CHIP, CHIP, CHIP, CHIP), mode="replicate")[0]
    _, h, w = x.shape
    window = torch.hann_window(CHIP + 2, periodic=False)[1:-1]
    window = window[:, None] * window[None]
    spots = [(r, c) for r in range(0, h - CHIP + 1, STRIDE) for c in range(0, w - CHIP + 1, STRIDE)]
    total, weight = torch.zeros(h, w), torch.zeros(h, w)
    with torch.no_grad():
        for k in range(0, len(spots), 512):
            part = spots[k:k + 512]
            out = model(torch.stack([x[:, r:r + CHIP, c:c + CHIP] for r, c in part]).to(device)).cpu()[:, 0]
            for o, (r, c) in zip(out, part):
                total[r:r + CHIP, c:c + CHIP] += o * window
                weight[r:r + CHIP, c:c + CHIP] += window
    y = (total / weight)[CHIP:CHIP + H, CHIP:CHIP + W].numpy()
    return np.expm1(np.clip(y, 0, 7))


def coarse_cells(day):
    """The raw 0.1 degree IMERG cells for one Hawaiian day, before any interpolation."""
    import pandas as pd
    import rasterio

    grids = []
    for d in (pd.Timestamp(day), pd.Timestamp(day) + pd.Timedelta(days=1)):
        with rasterio.open(next((DATA / "IMERG").glob(f"*3IMERG.{d:%Y%m%d}-*.tif"))) as src:
            r0, c0 = src.index(WEST, NORTH)
            r1, c1 = src.index(WEST + W * RES, NORTH - H * RES)
            grids.append(src.read(1)[r0:r1 + 1, c0:c1 + 1] / 10.0)
            west, north = src.transform * (c0, r0)
    f = HST_OFFSET_H / 24
    mm = (1 - f) * grids[0] + f * grids[1]
    return dict(west=round(west, 4), north=round(north, 4), mm=np.round(mm, 1).tolist())


def export_weights(model):
    parts = []
    def conv_block(block):
        for conv, bn in ((block.block[0], block.block[1]), (block.block[3], block.block[4])):
            parts.extend(fuse_conv_bn_weights(conv.weight, conv.bias, bn.running_mean, bn.running_var,
                                              bn.eps, bn.weight, bn.bias))
    for branch in (model.branch1, model.branch2):
        for block in (branch.enc1, branch.enc2, branch.enc3):
            conv_block(block)
    conv_block(model.bottleneck)
    for up, dec in ((model.up1, model.dec1), (model.up2, model.dec2), (model.up3, model.dec3)):
        parts.extend([up.weight, up.bias])
        conv_block(dec)
    parts.extend([model.head.weight, model.head.bias])
    flat = np.concatenate([p.detach().cpu().numpy().ravel() for p in parts]).astype("<f2")
    assert np.isfinite(flat).all()
    flat.tofile(PUBLIC / "weights.bin")


def contours(elev):
    paths = {}
    for level in (1, *range(500, 4001, 500)):
        cs = plt.contour(np.arange(W) + .5, np.arange(H) + .5, elev, [level])
        parts = [p[::3] for p in cs.get_paths()[0].to_polygons(closed_only=False) if len(p) > 40]
        paths["coast" if level == 1 else str(level)] = "".join(
            "M" + "L".join(f"{a:.0f} {b:.0f}" for a, b in p) for p in parts)
        plt.close()
    return paths


def pick_days(d):
    """Six test days evenly spaced from wettest to driest by mean gauge rainfall. Not picked by skill."""
    test = np.flatnonzero((d["days"] >= TEST[0]) & (d["days"] <= TEST[1]))
    order = test[np.argsort(-np.nanmean(d["gauges"][test], 1))]
    return sorted(order[np.linspace(0, len(order) - 1, 6).round().astype(int)])


def main():
    for p in (PUBLIC, JSON_DIR):
        p.mkdir(parents=True, exist_ok=True)
    device = torch.device("mps" if torch.backends.mps.is_available() else "cpu")
    model = DualBranchUNet()
    model.load_state_dict(torch.load(MODELS / "dual_branch_unet_v2.pth", map_location="cpu", weights_only=True))
    model.eval()
    export_weights(model)
    d = load()
    topo, land = d["topo"], d["land"]

    code = np.round(np.clip(topo[0], 0, None) * 10).astype(np.uint16)
    Image.fromarray(np.dstack([code >> 8, code & 255, land * 255]).astype(np.uint8)).save(
        PUBLIC / "terrain.png", optimize=True)

    def inputs(t):
        f = lambda a: torch.from_numpy(a.astype(np.float32))
        return encode_inputs(f(d["imerg"][t])[None], f(d["cloud"][t])[None], f(topo)[None])[0]

    x = inputs(pick_days(d)[0])[:, 300:332, 380:412]
    with torch.no_grad():
        y = model(x[None])[0, 0]
    (SITE / "__tests__" / "parity.json").write_text(json.dumps(
        dict(input=np.round(x.numpy().ravel(), 5).tolist(), output=np.round(y.numpy().ravel(), 5).tolist())))

    model.to(device)
    days = []
    for t in pick_days(d):
        raw = str(d["days"][t])
        date = f"{raw[:4]}-{raw[4:6]}-{raw[6:]}"
        pred = predict_map(model, inputs(t), device)
        Image.fromarray(np.dstack([encode_mm(d["imerg"][t].astype(np.float32)),
                                   np.round(d["cloud"][t] * 255).astype(np.uint8), encode_mm(pred)])).save(
            PUBLIC / f"{date}.png", optimize=True)
        ok = ~np.isnan(d["gauges"][t])
        obs, at = d["gauges"][t][ok], pred[d["row"][ok], d["col"][ok]]
        days.append(dict(date=date, meanGauge=round(float(obs.mean()), 1), coarse=coarse_cells(raw), gauges=[
            dict(name=str(n), row=int(r), col=int(c), mm=round(float(m), 1), model=round(float(p), 1))
            for n, r, c, m, p in zip(d["name"][ok], d["row"][ok], d["col"][ok], obs, at)]))
        print(f"{date}  gauges {obs.mean():6.1f} mm  model at gauges {at.mean():6.1f} mm  map max {pred[land].max():.0f}")

    (JSON_DIR / "days.json").write_text(json.dumps(days))
    (JSON_DIR / "contours.json").write_text(json.dumps(contours(topo[0])))
    (JSON_DIR / "metrics.json").write_text((MODELS / "metrics_v2.json").read_text())


if __name__ == "__main__":
    main()
