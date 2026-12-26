"""
Station-supervised dataset for the Dual-Branch U-Net (v2 pipeline).

    python src/training/station_dataset.py      # builds data/processed/dataset_v2.npz

Everything lives on one 0.00225 deg (~250 m) lat/lon grid, in fixed physical units:

    imerg   (N, H, W)  mm per *Hawaiian* day (IMERG days are UTC, gauges report HST)
    cloud   (N, H, W)  mean of the 00/06/12/18 UTC GOES-17 clear-sky masks, 0..1
    topo    (3, H, W)  elevation (m), eastward gradient, northward gradient
    gauges  (N, S)     daily rainfall in mm, NaN where a gauge did not report

Slope and aspect are stored as the two gradient components: same information,
but without aspect's 359 deg -> 0 deg jump.
"""
from pathlib import Path

import numpy as np
import pandas as pd
import torch

BASE_DIR = Path(__file__).resolve().parent.parent.parent
DATA = BASE_DIR / "data"
DATASET = DATA / "processed" / "dataset_v2.npz"

# Same grid as the HCDP 250 m product, clipped to the Big Island.
WEST, NORTH, RES, H, W = -156.072, 20.27775, 0.00225, 617, 566
HST_OFFSET_H = 10  # HST day D runs from 10:00 UTC on D to 10:00 UTC on D+1


def to_rowcol(lon, lat):
    return (np.floor((NORTH - np.asarray(lat)) / RES).astype(int),
            np.floor((np.asarray(lon) - WEST) / RES).astype(int))


def encode_inputs(imerg, cloud, topo):
    """Physical units -> (B, 5, h, w) network inputs. Fixed constants, never per-chip statistics."""
    scale = torch.tensor([1000.0, 0.2, 0.2], device=topo.device).view(1, 3, 1, 1)
    return torch.cat([torch.log1p(imerg)[:, None], cloud[:, None], topo / scale], 1)


# ── Build ───────────────────────────────────────────────────────────────────
def _imerg_utc_day(day):
    """IMERG mm for one UTC day, bilinearly interpolated onto the grid (None if missing)."""
    import rasterio
    from rasterio.enums import Resampling
    from rasterio.transform import from_origin
    from rasterio.warp import reproject

    files = list((DATA / "IMERG").glob(f"*3IMERG.{day:%Y%m%d}-*.tif"))
    if not files:
        return None
    out = np.zeros((H, W), np.float32)
    with rasterio.open(files[0]) as src:
        win = src.window(-157.5, 17.5, -153.5, 21.5).round_offsets().round_lengths()
        mm = src.read(1, window=win).astype(np.float32) / 10.0  # file unit is 0.1 mm
        reproject(mm, out, src_transform=src.window_transform(win), src_crs=src.crs,
                  dst_transform=from_origin(WEST, NORTH, RES, RES), dst_crs="EPSG:4326",
                  resampling=Resampling.bilinear)
    return out


class _Goes:
    """Samples the GOES full-disk mask at our grid, via its real geostationary projection."""

    def __init__(self):
        self.index = None

    def __call__(self, day):
        import netCDF4
        from pyproj import CRS, Transformer
        from scipy.ndimage import map_coordinates

        files = sorted((DATA / "GOES" / "goes17" / str(day.year) / f"{day.dayofyear:03d}").glob("*/*.nc"))
        snaps = []
        for f in files:
            with netCDF4.Dataset(f) as ds:
                if self.index is None:
                    p = ds["goes_imager_projection"]
                    crs = CRS.from_cf({k: p.getncattr(k) for k in p.ncattrs()})
                    lon, lat = np.meshgrid(WEST + (np.arange(W) + .5) * RES, NORTH - (np.arange(H) + .5) * RES)
                    gx, gy = Transformer.from_crs("EPSG:4326", crs, always_xy=True).transform(lon, lat)
                    x, y, h = ds["x"][:].data, ds["y"][:].data, p.perspective_point_height
                    col = (gx / h - x[0]) / (x[1] - x[0])
                    row = (gy / h - y[0]) / (y[1] - y[0])
                    self.r0, self.c0 = int(row.min()) - 2, int(col.min()) - 2
                    self.r1, self.c1 = int(row.max()) + 3, int(col.max()) + 3
                    self.index = np.stack([row - self.r0, col - self.c0])
                snaps.append(np.ma.filled(ds["BCM"][self.r0:self.r1, self.c0:self.c1].astype(np.float32), np.nan))
        if not snaps or np.isnan(np.stack(snaps)).all(0).any():
            return None
        return map_coordinates(np.nanmean(np.stack(snaps), 0), self.index, order=1)


def _topography():
    import rasterio
    from rasterio.enums import Resampling
    from rasterio.transform import from_origin
    from rasterio.warp import reproject

    elev = np.full((H, W), np.nan, np.float32)
    with rasterio.open(DATA / "elevation" / "geostack_30m_topo.tif") as src:
        reproject(rasterio.band(src, 1), elev, dst_transform=from_origin(WEST, NORTH, RES, RES),
                  dst_crs="EPSG:4326", dst_nodata=np.nan, resampling=Resampling.average)
    land = ~np.isnan(elev)
    z = np.where(land, elev, 0.0)  # ocean = sea level, not a -32768 sentinel
    dy = 111_320 * RES
    dx = dy * np.cos(np.radians(19.58))
    d_row, d_col = np.gradient(z)
    return np.stack([z, d_col / dx, -d_row / dy]).astype(np.float32), land


def _gauges(days):
    frames = []
    for f in sorted((DATA / "HCDP_data").rglob("*station_data_202[01]_*.csv")):
        d = pd.read_csv(f)
        d = d[d.Island == "BI"]
        frames.append(d.melt(["SKN", "Station.Name", "LAT", "LON"],
                             [c for c in d if c.startswith("X20")], "day", "mm"))
    d = pd.concat(frames).dropna(subset=["mm"])
    d["day"] = pd.to_datetime(d.day, format="X%Y.%m.%d")
    meta = d.groupby("SKN")[["Station.Name", "LAT", "LON"]].first()
    table = d.pivot(index="day", columns="SKN", values="mm").reindex(index=days, columns=meta.index)
    return meta, table.values.astype(np.float32)


def build():
    from tqdm import tqdm

    days = pd.date_range("2020-01-01", "2021-12-30")
    topo, land = _topography()
    meta, gauges = _gauges(days)
    goes, keep, imergs, clouds = _Goes(), [], [], []
    today = _imerg_utc_day(days[0])
    for i, day in enumerate(tqdm(days)):
        tomorrow = _imerg_utc_day(day + pd.Timedelta(days=1))
        cloud = goes(day)
        if today is not None and tomorrow is not None and cloud is not None:
            f = HST_OFFSET_H / 24
            imergs.append(((1 - f) * today + f * tomorrow).astype(np.float16))
            clouds.append(cloud.astype(np.float16))
            keep.append(i)
        else:
            print(f"  skip {day:%Y-%m-%d}: missing IMERG or GOES")
        today = tomorrow
    row, col = to_rowcol(meta.LON, meta.LAT)
    assert land[row, col].all(), "a gauge fell in the ocean: grids are misaligned"
    np.savez_compressed(
        DATASET, days=days[keep].strftime("%Y%m%d").values.astype("U8"), topo=topo, land=land,
        imerg=np.stack(imergs), cloud=np.stack(clouds), gauges=gauges[keep],
        row=row, col=col, skn=meta.index.values, name=meta["Station.Name"].values.astype("U"),
    )
    print(f"{len(keep)} days, {len(meta)} gauges -> {DATASET}")


# ── Load ────────────────────────────────────────────────────────────────────
class StationChips:
    """One chip per (day, reporting gauge), cut in batches directly on the training device.

    jitter=True places the gauge anywhere in the chip, so the network cannot learn
    "the answer is always at the centre pixel". There is no flip/rotate augmentation:
    windward and leeward are not interchangeable on this island.
    """

    def __init__(self, data, start, end, stations=None, chip=32, device="cpu"):
        use = np.ones(len(data["row"]), bool) if stations is None else stations
        days = (data["days"] >= start) & (data["days"] <= end)
        g = data["gauges"][days]
        self.items = np.argwhere(~np.isnan(g) & use)
        self.mm = g[tuple(self.items.T)]
        self.chip = chip
        tt = lambda a: torch.as_tensor(a, device=device)
        self.idx = tt(self.items)
        self.imerg, self.cloud, self.topo = tt(data["imerg"][days]), tt(data["cloud"][days]), tt(data["topo"])
        self.row, self.col = tt(data["row"].astype(np.int64)), tt(data["col"].astype(np.int64))
        self.gauges = tt(np.where(use, g, np.nan))
        self.span = torch.arange(chip, device=device)

    def __len__(self):
        return len(self.items)

    def batch(self, i, jitter=False):
        """-> inputs (B,5,c,c), log1p target (B,1,c,c), mask (B,1,c,c), gauge (row, col) in chip"""
        c, (t, s) = self.chip, self.idx[i].T
        off = torch.randint(0, c, (2, len(t)), device=t.device) if jitter else c // 2
        y0, x0 = torch.stack([self.row[s], self.col[s]]) - off
        y0, x0 = y0.clamp(0, H - c), x0.clamp(0, W - c)
        yy, xx = (y0[:, None] + self.span)[:, :, None], (x0[:, None] + self.span)[:, None, :]
        tt = t[:, None, None]
        inputs = encode_inputs(self.imerg[tt, yy, xx].float(), self.cloud[tt, yy, xx].float(),
                               self.topo[:, yy, xx].transpose(0, 1))
        r, q, mm = self.row - y0[:, None], self.col - x0[:, None], self.gauges[t]
        ok = (r >= 0) & (r < c) & (q >= 0) & (q < c) & ~mm.isnan()
        b, k = ok.nonzero(as_tuple=True)
        target = torch.zeros(len(t), 1, c, c, device=t.device)
        mask = torch.zeros_like(target, dtype=torch.bool)
        target[b, 0, r[b, k], q[b, k]] = torch.log1p(mm[b, k])
        mask[b, 0, r[b, k], q[b, k]] = True
        return inputs, target, mask, (self.row[s] - y0, self.col[s] - x0)


def load():
    with np.load(DATASET) as z:
        return {k: z[k] for k in z.files}


if __name__ == "__main__":
    build()
