# Third-party material

The [MIT licence](LICENSE) covers the project's own code and drawings. The material below belongs to others and keeps its licence.

## Data

| Material | Where | Licence and attribution |
|---|---|---|
| Made-Up Legends, the game's people and clubs | Downloaded by `scripts/official-almanac.ts` at the commit in `game/official-almanac.json` | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Made-Up Legends, by the Football Reborn contributors. The game converts it to its own format |
| Open Football Almanac, the format's schemas and validator | [Its repository](https://github.com/football-reborn/open-football-almanac), read by some tests | MIT, Copyright (c) 2026 football-reborn |
| Match event data, from which the figures in `docs/match-priors.md` and the match constants of the engine are derived | `docs/match-priors.md`, `packages/engine/src/constants.ts` | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Pappalardo, L., Cintia, P., Rossi, A., Massucco, E., Ferragina, P., Pedreschi, D., Giannotti, F., "A public data set of spatio-temporal match events in soccer competitions", *Scientific Data* 6, 236 (2019). The figures are computed from the events, which are not in this repository |

## Fonts

All are under the [SIL Open Font License 1.1](https://openfontlicense.org). The files are in `game/src/styles/fonts/`, each family with
its licence in `<Family>-OFL.txt`, which must travel with the fonts. The game shows them on its Licences page.

| Family | Copyright |
|---|---|
| Black Ops One | Copyright 2022 The Black-Ops Project Authors |
| IBM Plex Mono | Copyright 2017 IBM Corp. |
| Noto Sans Symbols 2, a subset of three characters | Copyright 2017 Google Inc. |
| Oxanium | Copyright 2019 The Oxanium Project Authors |
| Saira | Google Inc. |

## Sounds

The crowd of the match page is cut from five recordings on Freesound, each under
[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/), which asks for no attribution. The other sounds are made by the page itself.

| Sound | Recording | Author |
|---|---|---|
| The steady murmur | [829456](https://freesound.org/people/itmightgetloud/sounds/829456/) | itmightgetloud |
| The roar near the goal | [829454](https://freesound.org/people/itmightgetloud/sounds/829454/) | itmightgetloud |
| The cheers for a goal | [829455](https://freesound.org/people/itmightgetloud/sounds/829455/) | itmightgetloud |
| The groans for a miss | [829452](https://freesound.org/people/itmightgetloud/sounds/829452/) | itmightgetloud |
| The chant | [588617](https://freesound.org/people/Urkki69/sounds/588617/) | Urkki69 |

## Packages in the game

Their code is in the built game. `game/build-tools/licences.ts` writes the full notices into the game's Licences page at each build.

| Package | Licence | Copyright |
|---|---|---|
| react, react-dom, scheduler | MIT | Meta Platforms, Inc. and affiliates |
| zustand | MIT | 2019 Paul Henschel |
| @capacitor/core, @capacitor/android | MIT | 2017-present Drifty Co. |
| @capacitor/app, @capacitor/share | MIT | 2020-present Ionic |
| @capacitor/filesystem | MIT | 2025 Ionic |
| @capacitor/synapse | ISC | 2025 Ionic |
| @capacitor-community/keep-awake | MIT | 2019 The keep-awake developers |
| tslib | 0BSD | Microsoft Corporation |
| vite (the helpers it adds to a build) | MIT | 2019-present VoidZero Inc. and Vite contributors |
| tailwindcss (the styles it writes) | MIT | Tailwind Labs, Inc. |

## The Android app

| Material | Licence |
|---|---|
| The Gradle wrapper, `game/android/gradle/wrapper/gradle-wrapper.jar` | Apache-2.0; the text is inside the file |
| The AndroidX libraries that Gradle downloads and puts in the app | Apache-2.0 |
| The project's files in `game/android`, generated from Capacitor's template | MIT, 2017-present Drifty Co. |

## Development tools

The other packages of `package-lock.json` are used to build and test, and are not in the game. Each carries its licence in its folder under
`node_modules`.
