# Gitune v0.25

Reverts the 0.24 change that fed the unaveraged Jam measurement straight to the Tuner. The Tuner now has its **own, stronger smoother** again — more smoothing than the pre-0.24 build — while Jam keeps its adaptive filtering and always-on harmonic suppression.

Gitune is still an offline Android 11+ preview, not a Play Store release. The web app (PWA) is updated to 0.25 as well. The iOS port is unchanged at 0.2.1; the 0.25 pitch and tuner behavior is queued for its next Xcode build.

## What changed

- **Stronger tuner smoothing.** The `TunerSmoother` is back on both Android and the web app, with a five-reading median (up from three), a gentler 15% glide for small drift (down from 30%), three consecutive agreeing frames before accepting a note change (up from two), and a five-frame dropout hold (up from three). It rejects two-frame octave spikes and short noise bursts, follows real note changes after they persist, and clears when the sound stops. Jam dots and note-label brightness are untouched: they still show the filtered measurement directly.
- **Carried over from 0.24:** the `Gitune v. 0.25` line at the bottom of the Tuner screen, just before the maintainer's name, opens the Gitune project documentation on GitHub. The same line appears on the web Tuner.
- **Web app exposed in the docs:** the installable PWA at [balbgied.github.io/Gitune](https://balbgied.github.io/Gitune/) is linked from the README, the artifacts index, the app context, the user guide, the iOS notes, and these release notes, and is set as the repository homepage.

## Carried over from v0.2.2

Two problems drove the 0.2.2 release and remain in effect for Jam:

1. **Recognizing pitches in a loud jam.** Gitune keeps a confidently detected main pitch, admits **at most one extra hint** in crowded audio, and leaves the graph blank when no candidate is convincing. This is display confidence, not instrument separation: Gitune still cannot tell you which instrument to follow.
2. **Not seeing overtones.** Likely harmonic hints are suppressed **always on**, with no toggle or preference. Suppression applies only near integer multiples (orders 2–6, 25-cent tolerance, compared in hertz before A4 calibration) of a credible lower fundamental. The main pitch, the spectral fallback, and unrelated notes stay eligible.

BPM, recordings, bookmarks, playback position, calibration, and setlist are unaffected by display filtering. The v0.2.0 features are all included: adaptive pitch sensitivity, multi-note Jam and file review with all twelve semitone brightness labels, a tuner fallback for a sustained single peak, tempo detection that works on steady percussion, the playlist setlist, and keep-screen-on.

## Downloads

- `Gitune-v0.25.apk` — installable Android preview APK (debug-signed).
- `Gitune-v0.25.apk.sha256` — SHA-256 checksum for the APK.
- **Web app** — [balbgied.github.io/Gitune](https://balbgied.github.io/Gitune/), updated to 0.25.
- **Project documentation** — [github.com/balbgied/Gitune#readme](https://github.com/balbgied/Gitune#readme), also reachable from the Tuner screen.
- **Source code** — GitHub’s archives for the matching `v0.25` tag. See the repository README for build instructions and the GPLv3 license.

On Android, open the APK to install it. Install it over an earlier Gitune build to keep your settings, bookmarks and recordings. If your old build was signed with a different key, Android will not install the update over it. Before uninstalling an old build, back up any recordings you want to keep; uninstalling clears in-app settings and bookmarks.
