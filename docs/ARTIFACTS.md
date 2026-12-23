# Gitune project artifacts

Project artifacts are stored in this repository. Paths below are relative to this index. The current release is [v0.25](RELEASE_NOTES.md), published as an Android APK and as the web app at [balbgied.github.io/Gitune](https://balbgied.github.io/Gitune/).

## Specifications and context

- [Gitune v0.25 release notes](RELEASE_NOTES.md) — current release: stronger tuner smoothing, version/docs link in the Tuner, web app exposure, and the 0.2.2 Jam filtering carried forward.
- [Gitune 0.2.2 pitch filtering handoff](V0.2.2_PITCH_FILTERING_SPEC.md) — always-on adaptive Jam filtering and harmonic suppression (no toggle) for Android, iOS, and web; covers the loud-jam pitch-recognition and no-overtones use cases.
- [Shared Android and iOS UI specification](UI_SPEC.md) — common layout, colors, controls, and UI behavior for both platforms.
- [iPhone native app specification](IPHONE_SPEC.md) — proposed iPhone port.
- [Android implementation context](APP_CONTEXT.md) — current architecture and behavior.
- [Original Android specification](../music_analyzer_android_spec_v0.1.md) — historical design material.

## Mockups and interface illustrations

- [Revised iPhone pitch mockup](mockups/expanded-pitch.html) — expanded pitch graph, no app title or tabs, and unframed sections; illustrative controls and sample data.
- [Revised iPhone tuner mockup](mockups/tuner.html) — black background, unframed tuner, yellow cents needle, A4 reference, recording format, and playlist controls; sample readings.

The following are existing Android prototype images and guide illustrations:

- [Jam mockup](prototype/jam.png)
- [Tuner mockup](prototype/tuner.png)
- [Review mockup](prototype/review.png)
- [Annotated screens](user-guide-screens.svg)
- [Annotated dialogs](user-guide-dialogs.svg)

## Product documentation

- [Project overview and build instructions](../README.md)
- [User guide](USER_GUIDE.md)
- [Release notes](RELEASE_NOTES.md)

## Implementation

- [iOS Xcode project and build instructions](../ios/README.md)
- [Gitune web app build and test instructions](../web/README.md) — the published PWA runs at [balbgied.github.io/Gitune](https://balbgied.github.io/Gitune/)
- [Android application source](../app/src/main/)
- [Unit tests](../app/src/test/)
- [Build workflow](../.github/workflows/build.yml)
- [Release workflow](../.github/workflows/release.yml)
