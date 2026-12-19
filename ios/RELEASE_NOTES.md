# Gitune for iOS 0.2.1

Initial release · Build 1 · November 30, 2026

- **Jam.** Follow live pitch and tempo while you play. Scroll your playlist behind the pitch graph and swipe sideways to switch to Tuner.
- **Tuner.** See the note, frequency, and tuning offset. The tuner uses Android’s smoothing to steady the reading. Adjust the A4 reference from 415 to 466 Hz.
- **Recording and review.** Record AAC or WAV, or open an audio file from Files. Follow pitch and tempo during playback, seek to a passage, and save up to four bookmarks per file.

The iPhone 17 Pro simulator build has launched successfully, and three analysis tests passed. Microphone capture, recording, and playback still need an on-device check. See the [Xcode build and run instructions](README.md).

## Planned for 0.24 (unreleased)

The Android and web apps reached 0.24 with the changes below; the iOS port is still at 0.2.1 pending an Xcode build. See the [web app](https://balbgied.github.io/Gitune/) and the [project documentation](https://github.com/balbgied/Gitune#readme).

The following two use cases will be carried into the iOS 0.24 release, matching the Android and web builds:

1. **Recognizing pitches in a loud jam.** The Jam graph will keep a confidently detected main pitch, allow at most one extra hint in crowded audio, and leave blank frames when no candidate is convincing. This is display confidence, not instrument separation.
2. **Not seeing overtones.** Likely harmonic hints of a detected lower fundamental will be suppressed **always on**, with no toggle. Suppression applies only near integer multiples (orders 2–6, 25-cent tolerance, in hertz before A4 calibration); the main pitch, spectral fallback, and unrelated notes stay eligible.

The Tuner will also drop its separate smoothing path and read the same filtered measurement as the Jam main dot, so the needle settles instead of jumping. There will be no new control or persisted preference. BPM, recordings, bookmarks, and playback position are unaffected.
