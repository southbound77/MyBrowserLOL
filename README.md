# MyBrowserLOL

An Android browser with its own search for the obscure web. It searches small independent indexes, dead-web archives and museum collections directly, and drops the big sites that every other engine already shows.

## What it does

- **Depth**: Surface, Twilight, Midnight, Abyss. Deeper hides more popular sites, using a list of the 300,000 most visited domains.
- **Exact search**: `"thing here"` opens each page and checks the phrase is really on it.
- **Advanced search**: `-word`, `OR`, `site:`, `filetype:`, `intitle:`, `inurl:`, `after:1996`, `before:2004`, or use the form.
- **Images**: archives and museums, plus pictures pulled straight off obscure pages.
- **Flickr**: pairs your words with odd tags to reach strangers' forgotten photos, or shuffles at random.
- **Rabbit holes**: pin a name, with every spelling, and it keeps looking for songs, edits, videos, art and mentions. Filter finds by year, type, site or words. Pins stay on the phone.
- **Filters**: AI images, men/women, SafeSearch (Filter, Blur, Off). Pictures are checked on the phone.
- **Personal algorithm**: learns from one person and stays on the phone. View it, edit it, wipe it.

## Layout

| Path | What's there |
| --- | --- |
| `app/src/main/assets/ui` | Interface, search sources (`engine.js`), algorithm (`taste.js`) |
| `core` | Fetching, phrase checking, image models (plain Kotlin) |
| `app` | Android shell and tabs |
| `devserver` | Runs the same interface and engine on a computer for testing |

## Build

`gradle :app:assembleRelease` with JDK 17+ and Android SDK 34. Set `KEYSTORE_FILE`, `KEYSTORE_PASS` and `KEY_ALIAS` to sign it.

For testing on a computer: `gradle :devserver:installDist && devserver/build/install/devserver/bin/devserver app/src/main/assets`

## Credits

TinyCLIP (MIT), NudeNet (MIT), Community Forensics (MIT), ONNX Runtime (MIT), Bricolage Grotesque (OFL), [laylavish's AI blocklist](https://github.com/laylavish/uBlockOrigin-HUGE-AI-Blocklist), [Tranco](https://tranco-list.eu). The men/women model was trained on COCO photos and captioned cartoons.
