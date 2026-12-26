"""
Dual Branch U-Net: training and evaluation (v2 pipeline).

    python src/training/station_dataset.py                 # once: build the dataset
    python src/training/train-dual-branch-unet.py          # train, then score on the test days
    python src/training/train-dual-branch-unet.py --folds 5   # score at gauges the network never saw

Writes models/dual_branch_unet_v2.pth and models/metrics_v2.json.
The epoch is chosen on validation days only; test days are scored once, at the end.
"""
import argparse
import json
import sys
from pathlib import Path

import numpy as np
import torch

BASE_DIR = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(BASE_DIR))

from src.models.unet import DualBranchLoss, DualBranchUNet
from src.training.station_dataset import StationChips, load

TRAIN, VAL, TEST = ("20200101", "20201231"), ("20210101", "20210331"), ("20210401", "20210630")
CHECKPOINT = BASE_DIR / "models" / "dual_branch_unet_v2.pth"
METRICS = BASE_DIR / "models" / "metrics_v2.json"


def get_device():
    if torch.backends.mps.is_available():
        return torch.device("mps")
    return torch.device("cuda" if torch.cuda.is_available() else "cpu")


def parse_args():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--epochs", type=int, default=8)
    p.add_argument("--batch-size", type=int, default=128)
    p.add_argument("--lr", type=float, default=1e-3, help="peak rate; ramps up, then decays to ~0")
    p.add_argument("--weight-decay", type=float, default=0.05)
    p.add_argument("--lambda-mse", type=float, default=1.0)
    p.add_argument("--lambda-tv", type=float, default=0.1)
    p.add_argument("--chip-size", type=int, default=32)
    p.add_argument("--seed", type=int, default=0)
    p.add_argument("--folds", type=int, default=0, help="K-fold cross-validation over gauges")
    p.add_argument("--eval-only", action="store_true", help="re-score the saved checkpoint")
    return p.parse_args()


def predict(model, ds):
    """Rainfall in mm at the gauge pixel of every chip."""
    model.eval()
    out = []
    with torch.no_grad():
        for i in torch.arange(len(ds), device=ds.idx.device).split(512):
            x, _, _, (r, q) = ds.batch(i)
            out.append(model(x)[torch.arange(len(i), device=x.device), 0, r, q])
    return np.expm1(np.clip(torch.cat(out).cpu().numpy(), 0, 7))


def score(pred, obs):
    lp, lo = np.log1p(pred), np.log1p(obs)
    corr = lambda a, b: float(np.corrcoef(a, b)[0, 1]) if a.std() > 0 else float("nan")
    return dict(n=len(obs), mae=float(np.abs(pred - obs).mean()), rmse=float(np.sqrt(((pred - obs) ** 2).mean())),
                bias=float((pred - obs).mean()), r=corr(pred, obs), log_mse=float(((lp - lo) ** 2).mean()),
                log_r=corr(lp, lo))


def typical_day(data):
    """Each gauge's typical 2020 day: the mean in log space, i.e. what the loss itself rewards."""
    logs = np.log1p(data["gauges"][data["days"] <= TRAIN[1]])
    count = (~np.isnan(logs)).sum(0)
    return np.where(count > 0, np.expm1(np.nansum(logs, 0) / np.maximum(count, 1)), np.nan)


def neighbours_typical(data, use):
    """For every gauge: inverse-distance average of the typical days of the gauges in `use`."""
    typical = typical_day(data)
    use = use & ~np.isnan(typical)
    dist = np.hypot(data["row"][:, None] - data["row"][use], data["col"][:, None] - data["col"][use])
    w = 1 / np.maximum(dist, 1) ** 2
    return (w * typical[use]).sum(1) / w.sum(1)


def gauge_folds(data, k):
    """Deal gauges out by wetness, so every fold spans dry leeward to wet windward sites."""
    year = data["gauges"][data["days"] <= TRAIN[1]]
    wetness = np.nansum(year, 0) / np.maximum((~np.isnan(year)).sum(0), 1)
    fold = np.empty(len(wetness), int)
    fold[np.argsort(wetness)] = np.arange(len(wetness)) % k
    return fold


def evaluate(data, model, test):
    s, obs, pred = test.items[:, 1], test.mm, predict(model, test)
    days = np.flatnonzero((data["days"] >= TEST[0]) & (data["days"] <= TEST[1]))[test.items[:, 0]]
    imerg = data["imerg"][days, data["row"][s], data["col"][s]].astype(np.float32)
    typical = typical_day(data)
    typical = np.where(np.isnan(typical), np.nanmean(typical), typical)[s]
    out = dict(model=score(pred, obs), imerg=score(imerg, obs), typical=score(typical, obs))

    gauges = [k for k in np.unique(s) if (s == k).sum() >= 40]
    avg = lambda v: np.array([v[s == k].mean() for k in gauges])
    for name, v in (("model", pred), ("imerg", imerg), ("typical", typical)):
        out[name]["place_r"] = float(np.corrcoef(avg(v), avg(obs))[0, 1])
        if name != "typical":  # constant in time, so it has no day-to-day skill by construction
            out[name]["day_r"] = float(np.nanmedian([
                np.corrcoef(np.log1p(v[s == k]), np.log1p(obs[s == k]))[0, 1] for k in gauges]))
    by_gauge = [dict(name=str(data["name"][k]), obs=round(float(o), 2), model=round(float(m), 2), imerg=round(float(i), 2))
                for k, o, m, i in zip(gauges, avg(obs), avg(pred), avg(imerg))]
    by_amount = []
    for lo, hi in ((0, 1), (1, 10), (10, 25), (25, np.inf)):
        k = (obs >= lo) & (obs < hi)
        by_amount.append(dict(lo=lo, hi=None if np.isinf(hi) else hi, n=int(k.sum()), obs=float(obs[k].mean()),
                              model=float(pred[k].mean()), imerg=float(imerg[k].mean())))
    return dict(test=out, by_gauge=by_gauge, by_amount=by_amount)


def fit(args, data, device, stations=None, checkpoint=None):
    torch.manual_seed(args.seed)
    chips = lambda split: StationChips(data, *split, stations, args.chip_size, device)
    train, val = chips(TRAIN), chips(VAL)
    model = DualBranchUNet().to(device)
    criterion = DualBranchLoss(args.lambda_mse, args.lambda_tv)
    opt = torch.optim.AdamW(model.parameters(), lr=args.lr, weight_decay=args.weight_decay)
    steps_per_epoch = -(-len(train) // args.batch_size)
    schedule = torch.optim.lr_scheduler.OneCycleLR(opt, args.lr, epochs=args.epochs, steps_per_epoch=steps_per_epoch)
    history, best, state = [], float("inf"), None
    for epoch in range(1, args.epochs + 1):
        model.train()
        total, steps = 0.0, 0
        for i in torch.randperm(len(train), device=device).split(args.batch_size):
            x, y, mask, _ = train.batch(i, jitter=True)
            opt.zero_grad()
            loss, mse, _ = criterion(model(x), y, mask)
            loss.backward()
            opt.step()
            schedule.step()
            total, steps = total + mse.detach(), steps + 1
        v = score(predict(model, val), val.mm)["log_mse"]
        history.append(dict(epoch=epoch, train=float(total) / steps, val=v))
        print(f"epoch {epoch:>2}  train {history[-1]['train']:.4f}  val {v:.4f}{'  *' if v < best else ''}", flush=True)
        if v < best:
            best, state = v, {k: t.detach().cpu().clone() for k, t in model.state_dict().items()}
    model.load_state_dict(state)
    if checkpoint:
        torch.save(state, checkpoint)
    return model, history


def main():
    args, device, data = parse_args(), get_device(), load()
    results = json.loads(METRICS.read_text()) if METRICS.exists() else {}
    test = StationChips(data, *TEST, None, args.chip_size, device)

    if args.folds:
        fold, s = gauge_folds(data, args.folds), test.items[:, 1]
        pred, near = np.full((2, len(test)), np.nan, np.float32)
        for k in range(args.folds):
            held = fold[s] == k
            near[held] = neighbours_typical(data, fold != k)[s[held]]
            print(f"fold {k + 1}/{args.folds}: holding out {(fold == k).sum()} gauges")
            model, _ = fit(args, data, device, stations=fold != k)
            pred[held] = predict(model, test)[held]
        assert not np.isnan(pred).any()
        results["unseen_gauges"] = dict(folds=args.folds, model=score(pred, test.mm), neighbours=score(near, test.mm))
    else:
        if args.eval_only:
            model = DualBranchUNet().to(device)
            model.load_state_dict(torch.load(CHECKPOINT, map_location=device, weights_only=True))
        else:
            model, history = fit(args, data, device, checkpoint=CHECKPOINT)
            results.update(config=vars(args), history=history)
        results.update(evaluate(data, model, test))
    METRICS.write_text(json.dumps(results))
    print(json.dumps({k: v for k, v in results.items() if k in ("test", "unseen_gauges")}, indent=1))


if __name__ == "__main__":
    main()
