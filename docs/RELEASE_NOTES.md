# Gitune v0.24

The tuner now reads the **same filtered pitch measurement** that draws the Jam graph, so the needle settles instead of jumping. This release also puts the web app in front of the documentation everywhere and adds a tappable version line at the bottom of the Tuner screen that opens the project docs on GitHub.

Gitune is still an offline Android 11+ preview, not a Play Store release. The web app (PWA) is updated to 0.24 as well. The iOS port is unchanged at 0.2.1; the 0.24 pitch and tuner behavior is queued for its next Xcode build.

## What changed

- **One measurement for Jam and Tuner.** The separate tuner smoothing path — a three-reading median, a gentle glide, and a three-miss hold — is gone from both Android and the web app. The needle now follows the filtered result used for the Jam main dot: the confirmed YIN pitch or the spectral fallback, with crowded-audio limits, always-on harmonic suppression, and blank frames when no candidate is convincing. There is no extra averaging and no setting to manage. When the measurement clears, the needle clears with it. File review uses the same path, so live and playback behave alike.
- **Version link in the Tuner.** A `Gitune v. 0.24` line at the bottom of the Tuner screen, just before the maintainer's name, opens the Gitune project documentation on GitHub.
- **Web app exposed in the docs.** The installable PWA at [balbgied.github.io/Gitune](https://balbgied.github.io/Gitune/) is now linked from the README, the artifacts index, the app context, the iOS notes, and these release notes. It works offline after the first visit and can be added to a phone's home screen.

## Carried over from v0.2.2

Two problems drove the previous release and remain in effect:

1. **Recognizing pitches in a loud jam.** Gitune keeps a confidently detected main pitch, admits **at most one extra hint** in crowded audio, and leaves the graph blank when no candidate is convincing. This is display confidence, not instrument separation: Gitune still cannot tell you which instrument to follow.
2. **Not seeing overtones.** Likely harmonic hints are suppressed **always on**, with no toggle or preference. Suppression applies only near integer multiples (orders 2–6, 25-cent tolerance, compared in hertz before A4 calibration) of a credible lower fundamental. The main pitch, the spectral fallback, and unrelated notes stay eligible.

The tuner needle, BPM, recordings, bookmarks, playback position, calibration, and setlist are unaffected by display filtering; only the Jam dots, their note-label brightness, and now the tuner reading use the shared measurement.

The v0.2.0 features are all included: adaptive pitch sensitivity, multi-note Jam and file review with all twelve semitone brightness labels, a tuner fallback for a sustained single peak, tempo detection that works on steady percussion, the playlist setlist, and keep-screen-on.

## Downloads

- `Gitune-v0.24.apk` — installable Android preview APK (debug-signed).
- `Gitune-v0.24.apk.sha256` — SHA-256 checksum for the APK.
- **Web app** — [balbgied.github.io/Gitune](https://balbgied.github.io/Gitune/), updated to 0.24.
- **Project documentation** — [github.com/balbgied/Gitune#readme](https://github.com/balbgied/Gitune#readme), also reachable from the Tuner screen.
- **Source code** — GitHub’s archives for the matching `v0.24` tag. See the repository README for build instructions and the GPLv3 license.

On Android, open the APK to install it. Install it over an earlier Gitune build to keep your settings, bookmarks and recordings. If your old build was signed with a different key, Android will not install the update over it. Before uninstalling an old build, back up any recordings you want to keep; uninstalling clears in-app settings and bookmarks.
