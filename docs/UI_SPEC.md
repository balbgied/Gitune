# Gitune shared UI specification

Status: shared design target for Android and iOS, consolidated 2026-11-30. This document describes required UI behavior; it does not claim that either platform has implemented every requirement.

## Authority and scope

This is the common UI reference for both platforms. It takes precedence over conflicting visual guidance in the [iPhone specification](IPHONE_SPEC.md), older mockups, and the historical Android specification. The iPhone specification continues to define iOS architecture and platform behavior. [APP_CONTEXT.md](APP_CONTEXT.md) describes the existing Android implementation rather than the design target.

Native typography, system dialogs, file pickers, and accessibility behavior may differ. Layout priorities, controls, pitch colors, numeric ranges, and interaction meaning must remain consistent.

## Shared layout and appearance

- Use a full-screen application with pure black (`#000000`) backgrounds throughout both main views. Preserve system safe areas; full-screen does not mean placing controls under a notch or system gestures.
- Do not display the app title, Jam/Tune/Tuner tab buttons, a tab bar, or a page indicator that consumes content space.
- Keep two horizontally swipeable views: Jam (default) and Tuner. Provide an equivalent accessible page-change action without adding permanent visible tabs.
- Remove decorative section cards, frames, headings, and footers. Do not show explanatory section footers such as “8 secs”.
- Use the recovered space for functional content, especially the pitch graph. Retain useful values, axis labels, control labels, and playback times.
- Keep the screen awake while the app is visible. No account or network is required.
- Keep controls readable and usable at narrow phone widths and with larger text. Reflow settings rather than clipping or shrinking essential labels. Use at least 48 dp Android / 44 pt iOS touch targets.
- Do not add attribution or other informational footers to the main views.

## Shared top row

Both views show one compact row in this order:

1. Current BPM reading, with an identifiable BPM unit; show `—` when unavailable.
2. Recent tempo trace, stretching across all remaining space between the reading and recording control. The plotted line must use the available width rather than retain a centered fixed aspect ratio.
3. Recording control at the right.

Tempo history covers 30 seconds. Missing tempo values break the trace rather than being connected across gaps. Keep the reading and recording control readable; the trace absorbs width changes.

Recording states are `REC`, `Starting`, elapsed recording time, and `Saving`. Tapping REC starts recording; tapping while recording stops and saves it. Starting/saving prevent duplicate actions. State must be clear through text or shape as well as color. Keep the surrounding background black.

## Jam view

### Pitch graph

- The graph fills the flexible space between the top row and playback controls. It has no heading, frame, or footer.
- Show the most recent eight seconds. New detections enter at the right and move left.
- Show twelve horizontal pitch-class lanes, with **note labels on the right**. Top to bottom: `B`, `B♭`, `A`, `A♭`, `G`, `F♯`, `F`, `E`, `E♭`, `D`, `C♯`, `C`.
- Use thin neutral horizontal guides; keep the plot background black.
- Render detections as pitch-colored dots/traces using the exact palette below. Normal detections have opacity 1; spectral hints have opacity 0.65. Preserve small pitch deviations within a lane.
- Thick pitch line defaults on. Android uses 12 dp diameter dots when on and 4 dp when off; use visually equivalent logical sizing on iOS.
- Optional playlist text appears behind detections, using muted text without a separate panel. Swipe vertically in the plot to scroll through the full playlist while the pitch graph and note labels stay in place. Horizontal swipes still switch views.

### Note colors and activity brightness

The palette and brightness formula come from `notes`, `accents`, and `PitchPlot` in [Android MainActivity.kt](../app/src/main/java/com/gitune/prototype/MainActivity.kt).

| Pitch class | Color |
| --- | --- |
| C | `#FF997D` |
| C♯ | `#F7BE7A` |
| D | `#F3D773` |
| E♭ | `#D5E97F` |
| E | `#9DEB86` |
| F | `#77E7AA` |
| F♯ | `#68E5CA` |
| G | `#6DD9F0` |
| A♭ | `#80BCFA` |
| A | `#A4A7FF` |
| B♭ | `#C494FA` |
| B | `#F397D4` |

Apply each pitch's color consistently to its graph detections and right-side label. Label activity uses recent note counts over approximately ten seconds; count each pitch class at most once per analysis frame.

For each label, let `count` be its count and `strongest` the highest count among all pitch classes:

```text
opacity = 0                              if strongest == 0 or count == 0
opacity = 0.12 + 0.88 × count / strongest otherwise
```

The strongest active note is fully bright, less active notes are dimmer, and inactive labels disappear into the black background. Keep inactive labels in the accessibility representation. Label brightness does not alter the pitch color or normal detection opacity.

### Playback and file controls

Below the graph, show:

1. Current playback position and duration with a seek slider.
2. An add bookmark icon beside up to four saved timestamps in the same row.
3. A file picker icon, selected filename, a visible trash icon, and play/pause.

Keep Delete beside the filename and separate from play/pause. Do not hide it behind a menu. A long filename may truncate; preserve access to its full accessible name. Controls requiring a selected file are disabled when none is selected.

Tapping a bookmark seeks to its time. Provide a discoverable native action to remove a bookmark. Prevent adding more than four bookmarks. Preserve bookmarks for a file across launches.

Selected-file playback drives both the graph and tempo trace from the same playback clock. Seeking updates both. Playback completion returns to live monitoring. Stop recording before playback or import begins.

Deletion requires a native confirmation naming the affected item and location. iOS deletes the managed copy by default. Android may offer original-file deletion where supported; that choice must explicitly name the original and copy. Platform file ownership must never be obscured by a generic confirmation.

## Tuner view

Use the same top row and black background. The flexible central area contains, in order:

1. Large detected note and octave.
2. Measured frequency in Hz.
3. Horizontal cents gauge with a prominent center reference and yellow (`#FFF000`) needle.
4. Labels `−50¢`, `−25¢`, `0`, `+25¢`, `+50¢`.
5. Signed cents result and `IN TUNE`, `FLAT`, or `SHARP`.

The gauge spans −50 to +50 cents. `IN TUNE` includes ±5 cents; otherwise show FLAT below the target and SHARP above it. Derive the target note and cents from the selected A4 reference. Use `—` for unavailable note/frequency and hide the needle and tuning result when no reliable pitch exists. Smooth the tuner reading separately from the Jam dots (five-reading median, 15% glide, three-frame note-change confirmation, five-frame dropout hold) so brief spikes do not move the needle while Jam stays responsive.

Below the tuner, present compact, unframed settings:

- Thick pitch line toggle, default on; affects the Jam graph.
- Recording format choices AAC and WAV, default AAC; unavailable during recording.
- A4 reference slider, 415–466 Hz inclusive in 1 Hz steps, default 440 Hz, with the current value always visible.
- Show playlist toggle and an Edit playlist action. The editor accepts plain text, one song per line, using a native sheet/dialog or equivalent accessible editor.

Persist all settings across launches. Changes to A4 affect analysis and display, not recorded audio samples. Do not add a settings section heading or surrounding frame. A single compact, tappable version line (`Gitune v. X.XX`) linking to the GitHub project documentation may sit at the bottom of the Tuner view, before any maintainer credit; otherwise avoid an informational footer.

## States and accessibility

- Request microphone access when monitoring or recording needs it. Denial presents an actionable explanation and Settings access while preserving file import and playback.
- Show actionable recording/import/playback errors near the relevant controls or in a native alert; do not reserve permanent footer space for notices.
- Label icon actions and sliders, expose selected/toggle states, and announce meaningful changes without announcing every analysis frame.
- Keep cents values and status text available independently of needle color. Keep pitch names available independently of pitch color.
- Ensure safe-area behavior, large text, screen-reader navigation, and page changing work on both platforms.

## Mockup references and acceptance

- [Jam mockup](mockups/expanded-pitch.html)
- [Tuner mockup](mockups/tuner.html)

Mockups use sample readings and illustrative interactions. Expanding a preview is a review convenience, not an additional in-app control. This specification governs behavior where a mockup is incomplete.

An implementation matches the shared UI when both views omit title/tabs/section chrome, use pure black backgrounds, stretch the BPM trace, preserve the visible Delete action, place pitch labels on the right with the exact palette and brightness rule, and provide the specified tuner scale and settings. Check narrow phone widths, larger text, no-signal/no-file states, recording transitions, and live-to-playback transitions on each platform. Existing Android functionality and iOS implementation details remain subject to their respective platform documentation.
