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

## Door sound direction

The AR marker confirmation is silent; a single short blink (~310 ms at normal rendering rates) hides the marker-to-door swap. The prologue awakening is a separate sequence. Reduced-motion mode skips the blink. Door placement, materialisation, solidification, fully-open and threshold-approach cues are archived, preserving assignments in backups. Only the physical knob/latch/hinge sounds remain active. Garden ambience is gated by aperture openness while room ambience fades inversely; door controls do not add UI taps.

## Garden sound direction

The only active garden ambient layers are stereo meadow wind/grass, the spatial pond and spatial forest/savanna foliage. General garden ambience, birds/insects and glowing mushroom ambience are archived without deleting existing assignments. The meadow leads the door aperture crossfade; the two directional zones swell in more gradually. Camera-relative horizontal facing adds a soft off-axis gain floor (32% maximum volume when facing away), smoothed over time, in addition to the existing distance and HRTF panning. Source coordinates are editable estimates; the tree zone uses a longer reference distance to stay artistically audible from the threshold.

In Timeline > Garden or Door, Load garden recordings assigns the approved three local WAVs as one undoable edit; the listening-direction slider auditions left/pond and right/trees. The real preview follows camera orientation. The new pond v2 is a local spectral ridge repair without broadband muting; remaining faint wildlife and the spatial balance need listening approval.

Mrsha's physical stumble and vocal surprise yip are independent spatial cues, both triggered at 4 seconds into her animation. Assign and trim one yip from the credited source recordings; the physical stumble has its own track.

## Visual audio editing

Select an assigned recording to see its waveform. Drag the start/end boundaries or enter exact times; preview only the excerpt, zoom into the selection or reset. Source start/end are saved non-destructively, with clipEnd=0 meaning the full original file. Delay, playback duration and fades remain independent settings. In Timeline drag the clip body to delay the cue; the selected clip also has a right duration handle and two small fade handles. The inspector has matching sliders and numeric fields. A drag is one undoable edit. Authored animation timing still caps applicable cue lengths.

Timeline zoom is view-only (1x?32x): use the slider, plus/minus or Ctrl+wheel, and scroll horizontally with the scrollbar, trackpad or Shift+wheel. The track names and time ruler are sticky; Focus cue zooms and scrolls to the selected event, while Fit restores the whole sequence. Timing edits remain in real seconds at every zoom level.

### Custom cue tracks

In Timeline, select a sequence and scrub to the desired time, then use **+ Add cue**. Name the cue, choose its exact start and positional source, then assign audio in the inspector or library. Drag the clip horizontally to change its absolute scene time, or type the start in the inspector. Use the up/down buttons or drag the track name to reorder rows without changing playback timing. Custom cues and per-sequence track order are stored with the mix and included in project exports; cue edits and deletion participate in undo/redo. Built-in Mrsha and handwriting cues now support signed timing offsets, bounded by the sequence start; door latch and hinge can also be advanced within the door animation. Preview playback is sorted by edited start time and the real animation uses the same adjusted cue times. Event-driven interface sounds retain a nonnegative delay because they cannot anticipate the user's interaction. Custom Writing cues also appear at the writing offset in the full Mrsha sequence. Custom sounds use the corresponding live scene clock in the opt-in real preview.

### Character-focus mix

The Garden during Mrsha mixer control smoothly ducks the Garden bus during her animation (default 50%, about -6 dB) without changing individual ambience levels. It returns to the saved normal Garden bus level when Mrsha stops. The Mrsha and Writing timelines offer a Real-scene mix monitor with the garden beds and the approximate default entrance camera distance; disable it for isolated foley timing. The former default tumble reference distance of 15 m migrates to 55 m, preserving intentionally customised distances and source audio.
