# Gitune v0.2.2

A follow-up that makes the Jam pitch graph easier to read in loud rooms. Gitune is still an offline Android 11+ preview, not a Play Store release. The web app (PWA) is also updated to 0.2.2. The iOS port remains at 0.2.1; the changes below are queued for its next version.

## Two problems this release addresses

1. **Recognizing pitches in a loud jam.** In a loud band rehearsal the pitch graph used to fill with overlapping dots — overtones, other instruments, and weak-evidence frames. Gitune now keeps a confidently detected main pitch, admits **at most one extra hint** in crowded audio, and leaves the graph blank when no candidate is convincing. This is a display-confidence improvement, not instrument separation: Gitune still cannot tell you which instrument to follow.
2. **Not seeing overtones.** Likely harmonic hints are now suppressed **always on**, with no toggle or preference to manage. Suppression applies only to hints near integer multiples (orders 2–6, 25-cent tolerance, compared in hertz before A4 calibration) of a credible lower fundamental. The main pitch, the spectral fallback, and unrelated notes stay eligible.

Both behaviors are always on in the Android build and the web app. They are part of the default display, with no checkbox, setting, or migration from earlier builds. A fresh install and an upgrade behave the same way. The tuner needle, BPM, recordings, bookmarks, playback position, calibration, and setlist are unaffected; only the Jam dots and their note-label brightness change.

## What changed

- **Adaptive filtering:** display confidence is now separate from the input loudness gate. Clean audio keeps the normal detail. Crowded audio preserves a confident main pitch and allows at most one extra, persistent hint; ambiguous frames emit no new dots, which scroll off normally. A short history with separate enter/exit thresholds stops the mode from flickering, and state resets when capture restarts, the source changes, or playback seeks.
- **Harmonic suppression:** higher hints close to an integer multiple of a confident lower fundamental are hidden in both live input and file review. The evidence gate is deliberately strict so independently supported notes are not lost. Suppression runs every analysis frame, so the visible history is already filtered when you return to Jam, including while playback is paused.
- **Carried over from v0.2.1:** picking the same recording again reuses its existing Music copy instead of creating `(1)`, `(2)` duplicates, and the playlist backdrop is brighter while staying behind the pitch graph.

The v0.2.0 features are all included: adaptive pitch sensitivity, multi-note Jam and file review with all twelve semitone brightness labels, a tuner fallback for a sustained single peak, tempo detection that works on steady percussion, the playlist setlist, and keep-screen-on.

## Downloads

- `Gitune-v0.2.2.apk` — installable Android preview APK (debug-signed).
- `Gitune-v0.2.2.apk.sha256` — SHA-256 checksum for the APK.
- **Web app** — the 0.2.2 PWA runs at [balbgied.github.io/Gitune](https://balbgied.github.io/Gitune/) and works offline after the first visit.
- **Source code** — GitHub’s archives for the matching `v0.2.2` tag. See the repository README for build instructions and the GPLv3 license.

On Android, open the APK to install it. Install it over an earlier Gitune build to keep your settings, bookmarks and recordings. If your old build was signed with a different key, Android will not install the update over it. Before uninstalling an old build, back up any recordings you want to keep; uninstalling clears in-app settings and bookmarks.
