# The framed pages

The game shows two pages in frames of its own origin. Each is assembled into one HTML file with no request of its own; the build strips their comments (`game/build-tools/public-pages.ts`).

| Page | Address | Sources |
|---|---|---|
| Match | `/match-page.html` | `match/` |
| Intro | `/intro-page.html` | `intro/` |

`game/vite.config.ts` calls each folder's `assemble.mjs`: in development on every request, so an edit shows on reload, and once in the build.

## `match/`

`page.html` is the markup and `page.css` the styles. The script is parted into files that `assemble.mjs` joins, in this order, into one scope; they are not modules, so a name is declared once over all of them.

| File | Content |
|---|---|
| `setup.js` | the match's data, constants, names |
| `timeline.js` | the match turned into timed segments |
| `players.js` | each clone's place and movement |
| `state.js` | everything on the pitch at a moment |
| `draw.js` | figures, ball and pitch |
| `camera.js` | what the camera frames |
| `ui.js` | layout, statistics, line-ups, controls, Skip to… |
| `sound.js` | the crowd, the whistle and the kicks |
| `host.js` | the frame loop, the messages with the game, full screen |

`kits.mjs` chooses the two sides' and the referee's kits; the game's pre-match imports it too (types in `kits.d.mts`). `audio.json` holds the crowd recordings, written by `make-audio.py`.

## `intro/`

`page.html` holds the whole intro: styles, markup and script.

## `shared/`

| File | Content |
|---|---|
| `lang-pages.js` | both pages' texts in every language, `tr()` and the choice of language |
| `names-switch.js` | the Clones/Legends switch and its transition |
| `look-shapes.ts` | hair, beard and skin of the figures' heads |

## The crowd recordings

All are CC0 1.0 (https://creativecommons.org/publicdomain/zero/1.0/), as stated on each page. `make-audio.py` reads each recording's MP3 preview from `match/audio-src/<id>/preview.mp3`, which the repository does not hold, and writes mono Opus clips at 48 kbps into `audio.json`.

| Clip | Recording | Seconds used |
|---|---|---|
| `bed`: the steady murmur | https://freesound.org/people/itmightgetloud/sounds/829456/ | 151–162.6, 204–227.6, 234–241.6 |
| `excite`: the roar near the box and through a chance | https://freesound.org/people/itmightgetloud/sounds/829454/ | 287–295.6, 297–309.6 |
| `goal_home`, `goal_away`: goal cheers | https://freesound.org/people/itmightgetloud/sounds/829455/ | 15.15–35.6, 58.5–67.6 |
| `groan1`, `groan2`: misses and saves | https://freesound.org/people/itmightgetloud/sounds/829452/ | 45.47–49.26, 38.54–44.14 |
| `chant`: a chant in calm stretches | https://freesound.org/people/Urkki69/sounds/588617/ | 0–6.74 |

Clapping, whistles, booing, ball contacts and the referee's whistle are synthesised in the page.
