# Gitune v0.2.1

> **Planned for v0.2.2 (unreleased):** two core user problems must be called out in the release notes and documentation when v0.2.2 ships:
>
> 1. **Recognizing pitches in a loud jam.** In a loud band rehearsal the pitch graph fills with overlapping dots (overtones, other instruments, weak-evidence frames). The fix keeps a confidently detected main pitch, allows at most one extra hint in crowded audio, and leaves blank frames when no candidate is convincing. It is a display-confidence improvement, not instrument separation — Gitune still cannot identify which instrument to follow.
> 2. **Not seeing overtones.** Harmonic hints are suppressed **always on**, with no user toggle. Suppression applies only to hints near integer multiples (orders 2–6, 25-cent tolerance, in Hz before A4 calibration) of a credible lower fundamental; the main pitch, spectral fallback, and unrelated notes stay eligible. Keep these two use cases and the always-on decision in the v0.2.2 release notes for Android, iOS, and the PWA.

A small follow-up to v0.2.0. Gitune is still an offline Android 11+ preview, not a Play Store release.

- **File review:** Picking the same recording again reuses its existing Music copy instead of creating `(1)`, `(2)` duplicates. The delete confirmation still recognises the original file for older imports.
- **Jam:** The playlist backdrop is brighter and easier to read while remaining behind the pitch graph.
- **Documentation:** `docs/APP_CONTEXT.md` records the current architecture, preference keys, tests, and CI/release setup for maintainers.

The v0.2.0 features are all included: adaptive pitch sensitivity, multi-note Jam and file review with all twelve semitone brightness labels, a tuner fallback for a sustained single peak, tempo detection that works on steady percussion, the playlist setlist, and keep-screen-on.

## Downloads

- `Gitune-v0.2.1.apk` — installable Android preview APK (debug-signed).
- `Gitune-v0.2.1.apk.sha256` — SHA-256 checksum for the APK.
- **Source code** — GitHub’s archives for the matching `v0.2.1` tag. See the repository README for build instructions and the GPLv3 license.

On Android, open the APK to install it. Install it over an earlier Gitune build to keep your settings, bookmarks and recordings. If your old build was signed with a different key, Android will not install the update over it. Before uninstalling an old build, back up any recordings you want to keep; uninstalling clears in-app settings and bookmarks.
