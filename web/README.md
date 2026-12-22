# Gitune web app

Gitune 0.25 runs as a React progressive web app, published at [balbgied.github.io/Gitune](https://balbgied.github.io/Gitune/). Jam and Tuner follow the [shared UI spec](../docs/UI_SPEC.md). Pitch display uses always-on adaptive filtering so crowded audio shows fewer false dots, and likely harmonics of a detected fundamental are suppressed automatically — there is no setting to manage. The Tuner applies a stronger smoother (five-reading median, 15% glide, three-frame note-change confirmation, five-frame dropout hold) to the filtered main pitch, while Jam dots stay unsmoothed. A `Gitune v. 0.25` link at the bottom of the Tuner opens the [project documentation](https://github.com/balbgied/Gitune#readme). Microphone audio and analysis stay on the device. The web app keeps imported files, recordings, and bookmarks in the browser's local database. Use the download icon to save a separate copy.

## Run locally

```sh
cd web
npm ci
npm run build
npm start
```

Open <http://127.0.0.1:4173/>. Enable the microphone or start recording to grant microphone access. Swipe sideways to switch views, or tap the view icon next to the microphone. The folder opens the local audio library and file picker.

## Share it

Deploy the contents of `dist/` to a static HTTPS host. The site works in the browser and can be added to the iPhone Home Screen or installed through Android Chrome. The service worker caches the app for offline use after the first successful visit. An iPhone on the same Wi-Fi network needs a trusted HTTPS URL for microphone access because the Mac's LAN IP is not that phone's localhost.

WAV is available on both platforms. The recording format selector also offers AAC, MP4, or Opus where the browser reports support. Export important takes before clearing browser data. For this first build, treat recording as a foreground feature. The browser must be able to decode an imported file for offline pitch and tempo analysis.

## Checks

```sh
npm test
GITUNE_BROWSER="/path/to/a/Chromium/browser" npm run test:browser
```

Run the browser check with the preview server running. It uses generated audio as a simulated microphone source, checks pitch and BPM, records and exports WAV, checks compressed recording when offered, and exercises file import, seeking, bookmarks, playback, and offline reload. The browser check can also use an installed Playwright Chromium when `GITUNE_BROWSER` is omitted.

On physical iPhone and Android phones, install the app, open it from the home screen, check microphone access and export to Files or Downloads, and verify behavior after a call or switching away from the app.
