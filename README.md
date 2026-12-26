# Dual-Branch U-Net Precipitation Downscaling

Downscales NASA IMERG daily precipitation from 10 km to 250 m resolution over the Big Island of Hawai'i using a dual-branch convolutional neural network that fuses satellite rainfall data with high-resolution topographic inputs.

**Live demo:** [bikal3.github.io/dual-branch-unet-precip](https://bikal3.github.io/dual-branch-unet-precip)

---

## Overview

NASA's IMERG product provides daily precipitation at 10 km resolution, too coarse for the steep rainfall gradients around Hawai'i's volcanoes. This project trains a dual-branch network to combine it with cloud cover and terrain, supervised by about 45 Big Island rain gauges reporting each day (54 in total), and produces 250 m daily rainfall maps.

## Results

Test period April to June 2021, 4,126 gauge readings, none used in training. Mean absolute error in mm per day:

| | At gauges used in training | At gauges never seen (5-fold) |
|---|---|---|
| IMERG | 3.74 | 3.74 |
| Typical day at that gauge / at nearby gauges | 2.92 | 3.15 |
| **This network** | **2.96** | **3.12** |

- **It knows where rain falls.** Average rainfall per gauge correlates at 0.90 with measurements (IMERG: -0.04).
- **At new locations it ties with a simple method.** It is far ahead of IMERG, but level with averaging nearby gauges' typical days.
- **It has little day-to-day skill.** The median per-gauge daily correlation is 0.13 (IMERG: 0.02), and a gauge's own typical day is as good a guess as the network.
- **It badly underestimates heavy rain.** Readings over 25 mm average 40.5 mm; the network says 3.7 mm. Do not use it for floods.

All scores are in `models/metrics_v2.json`.

## Model Architecture

Two independent encoders compress a 32×32 patch to 4×4, are concatenated, and decoded back to 32×32. There are no skip connections. 2,315,553 parameters.

- **Branch 1**: IMERG precipitation + GOES-17 cloud fraction (2 channels)
- **Branch 2**: elevation + its eastward and northward gradients (3 channels)
- **Fusion**: 128 + 128 channels at 4×4
- **Decoder**: three transposed-convolution stages, then a 1-channel output in log1p(mm)

**Loss:** squared error in log rainfall at gauge cells (λ₁ = 1.0) + total variation (λ₂ = 0.1)

## Data Sources

| Source | Description |
|--------|-------------|
| NASA IMERG Early V07B | Daily precipitation at 0.1° (~10 km) |
| GOES-17 ACMF | Clear-sky mask at 00, 06, 12 and 18 UTC |
| DEM | 30 m elevation |
| HCDP | Daily rain gauge records |

**Splits:** train 2020 · validation Jan–Mar 2021 · test Apr–Jun 2021

## Repository Structure

```
├── src/
│   ├── models/unet.py                     # DualBranchUNet + DualBranchLoss
│   └── training/
│       ├── station_dataset.py             # Builds and loads the v2 dataset
│       ├── train-dual-branch-unet.py      # Training, evaluation, gauge cross-validation
│       └── load_dataset.py, process_data.py, create_csv.py   # v1 pipeline, see below
├── scripts/export_samples.py              # Exports maps, weights and scores for the website
├── models/
│   ├── dual_branch_unet_v2.pth            # Current checkpoint
│   ├── metrics_v2.json                    # Current scores
│   └── dual_branch_unet.pth               # v1 checkpoint, kept for reference
└── website/                               # Next.js site
```

## Training

```bash
python src/training/station_dataset.py                   # build data/processed/dataset_v2.npz
python src/training/train-dual-branch-unet.py            # train and score
python src/training/train-dual-branch-unet.py --folds 5  # score at gauges the network never saw
python src/training/train-dual-branch-unet.py --eval-only
```

Run with `--help` for all options.

### Why there is a v2

The v1 pipeline (`process_data.py`, `load_dataset.py`) has faults that make its reported test loss of 0.033 misleading. It is still used by the DANet script `train.py`, which inherits them:

- Targets were min-max scaled per patch, so a patch with a single gauge (89% of test patches) always had target 0.
- Gauge rasters (UTM) and inputs (lat/lon) were indexed as if they shared a grid, 3 to 8 km apart.
- The GOES band was written with a placeholder projection and came out all zeros.
- Every patch was centred on its gauge, which the network learned as a shortcut.

## Website

A static Next.js 14 site deployed to GitHub Pages, with an interactive architecture diagram, a satellite/network comparison map, and the trained network running in the browser (`website/lib/unet.ts`, tested against PyTorch).

```bash
python scripts/export_samples.py   # after retraining: refresh maps, weights and scores
cd website
npm install
npm run dev        # local development
npm test
npm run build      # production build
```

## Acknowledgements

Special thanks to [Elisabeth Tappert](https://github.com/ETappert) and [Gabriela de Leon](https://github.com/gabdele) for their support throughout this project.
