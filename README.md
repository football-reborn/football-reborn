# Football Reborn

Football Reborn is a football-management game set in the year 7863. Humans have left Earth and football is played by clones of
the legends. You coach one club of four leagues: you draft and trade clones, choose the line-up and the tactics, follow the
matches and grow the youth. It runs in the browser, on a phone, a tablet or a computer, and keeps your careers on your device.

- Play it: https://play.footballreborn.com
- The website: https://www.footballreborn.com

Every player, coach and referee of the game comes from [Made-Up Legends](https://github.com/football-reborn/made-up-legends),
an almanac of invented people and clubs in the
[Open Football Almanac](https://github.com/football-reborn/open-football-almanac) format.

## Run it

You need Node 24 or later, git, make and bash.

```bash
npm ci
make game
```

`make game` downloads the almanac the first time, prepares the game's data and serves the game at http://127.0.0.1:2101.
`PORT=3000 make game` uses another port.

## Check it

The quick checks: the types, the imports between the layers, the numbered rules and the texts of every language.

```bash
npx tsc -p tsconfig.json && npx tsc -p game/tsconfig.json && node scripts/check-layers.ts && node scripts/check-world-model.ts && node --test game/test/i18n.test.ts game/test/lang*.test.ts
```

| Command | What it runs |
|---|---|
| `node --test packages/engine/test/<name>.test.ts` | One test file of the engine; the game's are in `game/test/` |
| `./run_tests.sh unit` | Every unit test, the checks above and the type checks |
| `./run_tests.sh e2e` | The game's build in a browser, with Playwright |
| `./run_tests.sh conformance` | Every row of the tables in `specs/` |
| `./run_tests.sh security` | The tests of each threat in `THREATS.md` |
| `./run_tests.sh balance` | 20 simulated seasons against the target bands |

The full suites take from a quarter of an hour to an hour. GitHub runs them on every pull request, so before opening one the
quick checks and the tests of what you changed are enough.

## Where things are

| Path | What it holds |
|---|---|
| `packages/contract` | Reads and validates an almanac and writes the data the game loads |
| `packages/engine` | The world: clones, matches, market, seasons. Deterministic, with no browser code |
| `packages/engine/harness`, `packages/engine/bin` | The balance harness, which plays seasons and measures them |
| `game/src/worker` | The Web Worker that runs the engine, and the messages it exchanges with the screens |
| `game/src/screens`, `game/src/components` | The React screens |
| `game/src/i18n` | The texts, one file per language |
| `game/e2e`, `game/test` | The game's browser tests and unit tests |
| `specs/` | Tables of expected behaviour, one per area, each run by an adapter in `specs/adapters/` |
| `game/android` | The Android app's project |

| Document | What it holds |
|---|---|
| [`docs/world-model.md`](docs/world-model.md) | Every rule of the game, numbered `WM-n` |
| [`DECISIONS.md`](DECISIONS.md) | The technical and design decisions in force, numbered `DEC-n` |
| [`PRINCIPLES.md`](PRINCIPLES.md) | The principles a change must respect, P1 to P8 |
| [`architecture.md`](architecture.md) | The stack and the flow of the data |
| [`docs/runtime-design.md`](docs/runtime-design.md) | Modules, types, worker messages, saves, tests and budgets |
| [`docs/setting.md`](docs/setting.md) | The world the game is set in |
| [`docs/style-guide.md`](docs/style-guide.md) | Colours, type and components |
| [`THREATS.md`](THREATS.md) | The threat model and how each control is tested |

## Contribute

[`CONTRIBUTING.md`](CONTRIBUTING.md) explains the three ways in: a translation, a bug report, code.
Security problems go through [`SECURITY.md`](SECURITY.md).

## Licence

The code is under the [MIT licence](LICENSE). The fonts, the sounds, the packages and the almanac keep their own licences, listed
in [`THIRD_PARTY.md`](THIRD_PARTY.md).

The licence does not cover the name "Football Reborn" or its logo and icon (`game/src/assets/marks/game.svg`,
`game-wordmark.svg`, the `icon` files and the Android launcher icons). A version you publish needs its own name and its own logo.
