# Packing Video Recorder LAN Edition V1.0 Beta 1
Version separated from main (V3.3). Local browser app and SMB shared storage; no cloud upload. Beta only — physical Windows/SMB validation outstanding.

## Start on each Windows PC
1. Download this branch ZIP, extract it into its own folder. Do not replace V3.3.
2. Install Node.js LTS from nodejs.org if not already installed. Open a command prompt in the extracted folder and run `node serve-lan.cjs` (or double-click `START-LAN.cmd`).
3. Open http://localhost:8787/ in Chrome or Edge (or http://127.0.0.1:8787/ if localhost resolves incorrectly). Use the same URL every time on that PC. Local server only serves the app; share access is through the browser picker.
4. Choose the same mapped shared folder on all PCs (e.g. P:\\PackingVideos), not a different local folder. The app creates `packing-lan-v1` inside it. Do not select that generated subfolder itself.
5. Set unique station labels, worker, camera and quality, then scan the main tracking barcode twice.
6. Open Shipping Dashboard on each PC, choose the same share and check counts, station filter, search and playback. Leave the server window open.
7. If the share disconnects during saving, do not refresh/close the browser. Use the retry or download backup buttons. Pending data is only in RAM; downloaded backup does not automatically reappear in the dashboard.

## Safety and known limits
- V3.3 original local DB/files/Pages unchanged; no legacy import.
- Auto cleanup and deletion disabled for Beta. No existing videos deleted.
- Video file length is checked, not decoded; test real camera, black-screen behavior and playback. MP4 preferred, WebM fallback.
- A UUID identifies each recording; repeated barcodes are allowed and counted separately (including simultaneous recordings). Manual carrier correction is last-writer-wins if two people edit the same record simultaneously; avoid simultaneous edits.
- Shared folder access relies on Windows permissions and browser API support; browser access and network reliability need validation.
- Full shared scan on refresh may slow down as archive grows; perform a large dataset performance test before production.
- Do not expose SMB or the local server over the internet.

## Automated evidence
`node --test tests/*.cjs` — synthetic filesystem and DOM/recording regression tests. 9 tests passed in development; not physical camera, actual SMB or actual three-PC acceptance.
