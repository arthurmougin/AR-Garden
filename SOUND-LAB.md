# AR Garden — Sound Lab

A local, isolated sound-design editor on branch `lab/sound-design`. The shipped release remains unchanged.

## Start

Double-click `Start-Sound-Lab.cmd` or run `npm run dev -- --config vite.sound-lab.config.mjs`, then open http://127.0.0.1:5197/sound-lab.html. The local server assembles and verifies the approved foundation texture if missing.

## Source recordings

On Arthur's computer use:

`C:\Users\Arthur Mougin\Projects\AR-Garden\assets\sound-library`

Keep the original recordings in the category folders: inbox, menu, prologue, door, garden, mrsha and writing. The folder is local and excluded from Git. You may set `AR_GARDEN_SOUND_LIBRARY` to a different source folder before launching the server.

- **Assets**: search, filter, audition and assign recordings to the selected cue. Drop one or more audio files anywhere in Assets (including the import row, folder controls and list), or use Import audio to copy them into the selected destination folder. Downloaded files are discovered on refresh. Assign the same recording to several cues without uploading it again.
- **Sound inspector**: volume, trigger delay, fade in/out, loop and mute are visible; trim, duration, pitch, variation and spatial settings are in Advanced. Browser-supported formats can be assigned (WAV, MP3, OGG, M4A, FLAC, Opus, etc.). Drop one external audio file directly into the inspector file box or onto a cue row to assign it without copying to the disk library.
- **Writing**: assign a sound to Default brush stroke to reuse it across the 17 individually timed strokes; override specific strokes if desired.
- **Timeline**: rapid audio-only previews. **Real experience**: actual visual and audio cue synchronization. Enable Sound inside the scene. The Replay related visual button jumps to the pertinent stage or writing stroke. Zone positions are starting estimates and can be edited in Advanced. Full-screen XR must be tested on a compatible device.
- **Mix groups**: optional overall balance.
- **Undo / Redo**: Ctrl+Z (Cmd+Z), Ctrl+Y or Ctrl+Shift+Z (Cmd+Shift+Z), or the header buttons. The most recent 100 committed edits in the current editor session are reversible, including assignments, removals, resets, timing, spatial parameters, mixer levels and project imports. A slider drag is one edit. Search/text typing keeps native undo. History resets on reload; source files and audio blobs are not deleted by undo.

The source file remains on disk; assigning it copies its audio into browser IndexedDB so it can play offline in the real preview. Cue settings are saved in localStorage. If a source recording is changed on disk, refresh and reassign it. Export project backs up both the cue configuration and assigned audio; import it in another browser/origin to restore them, or drop the backup JSON onto Import project. Dropped files outside these targets never navigate away from the editor. Large audio files make large backups.

Keep track of every source recording's URL, creator, license and required attribution in the library's LICENSES.md. No audio has been selected automatically.

## Testing

The test-sound-lab.mjs smoke test uses Playwright (installed in the Gaussian worktree on Arthur's PC, or available as an optional dependency). It imports a silent fixture, assigns it twice, checks the simplified controls, and verifies prologue, door and Mrsha events in the real preview. The fixture is removed afterward. No test audio is intended for release.

## Production integration

After cue assignment and listening approval, export a project backup, move licensed sounds into a production asset folder, convert to compact browser-compatible formats, and add cue configuration/assets to the final release asset allowlist. Do not commit the originals until licensing and credits are confirmed. The local file manager is deliberately available only on the loopback Vite server.
