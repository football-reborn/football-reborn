# The game

The React app (`src/`) shows the game; the engine (`packages/engine`) runs in a Web Worker and the two exchange messages. How the parts work together is in [`docs/runtime-design.md`](../docs/runtime-design.md) §12.

| Folder | Content |
|---|---|
| `src/app` | The app's shell, navigation and helpers without a screen |
| `src/screens` | One file per screen |
| `src/components` | Shared components; `card/`, `market/` and `match/` hold the parts of the player card, the market and the followed match |
| `src/stores` | Zustand stores: what the screens show, never the rules |
| `src/worker` | The worker, its messages and the client the screens use |
| `src/persistence` | Saves, and the only code that knows where they are kept |
| `src/i18n` | Every text, one file per language |
| `src/news`, `src/sponsors` | The newspaper's wording; the shirt sponsors |
| `src/styles` | `index.css` holds the design tokens and imports one file per part of the interface |
| `src/bench` | The engine's speed page and its Node runner |
| `pages` | The match page and the intro, shown in frames ([`pages/README.md`](pages/README.md)) |
| `build-tools` | Vite plugins and the service worker |
| `android` | The Android app |
| `test`, `e2e` | Unit tests on Node; browser tests with Playwright |

## Where a change goes

- **A rule of the game:** the engine, with its line in `docs/world-model.md`. The screens show what the worker sends.
- **A text:** a key in `src/i18n/en.ts` and in every other language; the tests fail when one lacks it.
- **A message to the worker:** its type in `src/worker/protocol.ts`, its check in `decode.ts`, its answer in `host.ts`.
- **A saved field:** a migration in `src/persistence/migrations/`, so older careers still open.
- **A style:** a token of `src/styles/index.css`, never a raw colour.

## Build settings

A build reads these environment variables. All are empty by default, and an empty one switches its feature off: the game sends no request for it and shows no link or key for it. A value of the wrong form stops the build.

| Variable | Value | Empty |
|---|---|---|
| `PLAY_URL` | The address the game is served at, `https://play.example.org/`. Counting and analytics on the web run only there | No `og:url`; the online game neither counts nor measures |
| `SITE_URL` | The website's address, which page 140's guide to unofficial banks names | The guide's line is hidden |
| `SHARE_IMAGE_URL` | The picture of a shared link, 1200 × 630 | No picture tags in the page |
| `PRIVACY_URL`, `COOKIES_URL` | The two policies | Their links are hidden |
| `FEEDBACK_URL` | The page that says where to send feedback, linked from Home's foot | The link is hidden |
| `COOKIE_DOMAIN` | The domain, `example.org`, whose subdomains share the language and the analytics choice in a cookie | Both are kept in the browser's storage |
| `COUNT_URL` | The address that receives the daily count of devices, from the web game, the Android app and the desktop app | Nothing is counted. With no `ANALYTICS_TOKEN` either, the game asks for no consent |
| `ANALYTICS_TOKEN` | The site token of Cloudflare Web Analytics, public in every page | No analytics script |
| `APPS_URL`, `APP_DOWNLOAD_URL` | The online `apps.json` the Android and desktop apps compare themselves with, and the address their Update link opens (it must end with `/`) | The apps look for no update |
| `SPONSORS_URL` | A sponsors list the open game reads each hour (runtime-design §12.10) | The build's own list alone |
| `SPONSORS_DIR` | A folder with `list.json` and logos that replaces the bundled sponsors; a relative path starts at the repository's root | The 43 invented sponsors |
| `BUILD_NUMBER_OFFSET` | A whole number added to the count of commits that numbers a build | 0 |

`build-tools/settings.ts` reads them and `src/app/settings.ts` gives them to the app. The tests' values are in `test/settings.env`.

## A local almanac

`LOCAL_ALMANAC_DIR=<folder> make game` adds an almanac of your own to page 140's list, read from `<folder>/build/almanac.json`. It is served on 127.0.0.1, or on the one address named in `LOCAL_ALMANAC_HOST`, and never goes into a build that is published.

## An almanac from a file or from the editor

Open a file, on page 140, takes a built almanac (`build/almanac.json`, plain or gzipped). It is checked as a downloaded one is and kept on the device. A page at `https://editor.footballreborn.com` can hand one over instead: it opens the game at `#almanac-from-editor`, and the messages are at the top of `src/stores/editor-almanac.ts`. `LOCAL_EDITOR_ORIGIN=http://127.0.0.1:<port>` takes them from an editor on your computer instead, in a dev or preview build only.

In the build that goes online, page 140 also lists the almanacs the player keeps in the editor in the same browser: the game loads the editor's page `/shelf` in a hidden frame and asks it for the list and for the chosen bank, and the messages are at the top of `src/stores/editor-shelf.ts`. In Safari the frame has a database of its own, so the list is empty and the section is not shown. `LOCAL_EDITOR_ORIGIN=http://127.0.0.1:<port>` turns that list on in a dev or preview build too.
