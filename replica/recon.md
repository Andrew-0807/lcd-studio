# Recon: nzxt-esc.com

Sources: the project README, llms.txt, the public page, NZXT's Web Integration docs and types.
The published source (v5.12, CC BY-NC 4.0) was read to judge the licence and the feature gap. No code, assets or text from it are used here.

- S01 editor at `/`: layers, preview, inspector. S02 LCD page at `/?kraken=1`.
- F01: add the address in CAM once, edit in S01, see it on the LCD.
- API: `window.nzxt.v1` (`width`, `height`, `shape`, `onMonitoringDataUpdate`) with NZXT's `MonitoringData`. The local server sends the same shape when CAM is absent.
- Not cloned: see `features.csv`.
