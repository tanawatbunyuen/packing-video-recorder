# Packing Video Recorder — LAN Edition V1.0 (development plan)

Status: development branch only; LAN features not implemented or deployed yet.
Base: stable V3.3, commit 1220cca581175496a22901babc5eb48749aee9dc.
Branch: lan-multi-station. Preserve main and existing GitHub Pages production site; no merge or production deployment during LAN development.

## Scope
- Windows 10/11 PCs on same trusted LAN, mapped SMB shared folder. Validate Chrome/Edge folder permission and read/write on mapped drive first.
- Local video only; no cloud upload or external tracking lookup.
- Separate LAN test origin or separate local web server on localhost per station, isolated IndexedDB and settings. Do not overwrite existing local history.
- Station label and randomly generated unique station ID; record ID independent of barcode and unique per recording.
- Save video before publishing one per-record metadata file; validate completed nonempty file, use correct extension, avoid shared mutable JSON index.
- Dashboard reads completed shared metadata, deduplicates by record ID, lists newest first, filters date/carrier/station, searches barcode and plays video; refresh without overlapping scans.
- Report inaccessible share, failed writes, invalid metadata and unavailable video. Do not claim a failed save succeeded. Design safe local recovery for disconnected share.
- Historical import from existing files is optional and read-only until explicitly enabled.
- Retention: initially disable cleanup on LAN beta; later designate a single authorized cleanup station, confirm expiry list, preserve analytics metadata and avoid deletion of active recordings. No automatic migration/deletion of existing videos.

## Acceptance gates
1. Baseline V3.3 regression: scan-only start/stop, camera, video quality, playback, courier detection.
2. Three independent browser profiles/stations writing concurrently to the same test share; same barcode/timestamp does not overwrite files. Verify counts, sorting, search, playback and refresh.
3. Network interruption, permission revocation, malformed sidecar, partial video and duplicate ID failure cases; clear error and no false success.
4. Actual Windows LAN smoke test (three physical computers), record and play MP4 or supported fallback; validate long recording session and reconnection.
5. Publish only to separate test address after acceptance. Keep main and its production address unchanged.
