# Architecture

How the game is built and what it covers. The other documents:

- [`DECISIONS.md`](./DECISIONS.md) holds the decisions in force (`DEC-n`) and wins over this file.
- [`docs/world-model.md`](./docs/world-model.md) holds the rules and the numbers of the game (`WM-n`).
- [`docs/runtime-design.md`](./docs/runtime-design.md) describes the modules, the types, the protocol, the saves and the tests, with the
  measured budgets in §14 and §19.8.
- [`PRINCIPLES.md`](./PRINCIPLES.md) (P1–P8) and [`THREATS.md`](./THREATS.md) (T1–T7) bind every change.

## 1. What the game is

- A football-management simulation. The player runs a club: line-up, tactics, contracts, transfers, loans, youth and the draft. There are no
  dialogues between the manager and the players (ADR-1).
- The footballers are clones of the legends of an almanac, and they are regenerated from the same DNA when they retire.
- The data is an almanac in an open format, and anyone can write one.
- The game runs in a browser, with no account and no server.

## 2. Tech stack

| Layer | Choice | Notes |
| :--- | :--- | :--- |
| UI | React 19, Vite 7, TypeScript, Tailwind 4, Zustand 5 in `game/` | Zustand holds view models only (P1). The texts are in the catalogues of `game/src/i18n/` (DEC-8). |
| Engine | TypeScript in a Web Worker, deterministic, with a seeded sfc32 generator, in `packages/engine` | No `Math.random`, clock or DOM (P1). The worker's host is `game/src/worker/`. |
| Data contract | `packages/contract` | Validates an almanac or a content pack and emits the runtime pack and the almanac's blocks (DEC-1). |
| Runtime state | Plain objects inside the worker | No database (DEC-2). |
| Saves | One compressed JSON snapshot per career, with a `saveVersion`, in IndexedDB; migrations go forward only, in `game/src/persistence/migrations/` | Atomic write; caps of 32 MB compressed and 128 MB decompressed. Only `game/src/persistence/` knows the storage engine (DEC-2). |
| Workspaces | npm workspaces `packages/*` and `game` | DEC-4 |
| Tests | `node --test` on Node's type stripping for the packages and the scripts; Playwright for the game | DEC-5. Five tiers: unit, e2e, conformance, security, balance (`run_tests.sh`). |
| Android | Capacitor 9 in `game/android/` | The app wraps the same web build (ADR-4). |

The same web build runs in every browser and in the app. The game is developed and tested in a desktop browser.

`packages/engine` depends on `packages/contract` and on nothing else. The worker and the saves depend on the engine, and the screens talk to
the engine only through the worker's protocol. `node scripts/check-layers.ts` refuses an import that breaks this order.

## 3. Data flow

```
 Official almanac (Made-Up Legends, pinned in game/official-almanac.json)
 or an almanac the player adds from a public repository
      │  scripts/official-almanac.ts (build)      the worker's loader (New career)
      ▼
 build/runtime-pack.json   build/almanac/ (blocks of 100 legends, index, clubs.json)
      │  scripts/game.sh copies them to game/public/data/
      ▼
 Worker (packages/engine, seeded)  ⇄  typed command protocol  ⇄  React + Zustand UI
      │  persistence adapter (game/src/persistence/)
      ▼
 IndexedDB snapshots on the device (one save per career)
```

- **The game's data** is the runtime pack (the fields the engine and the screens use) and the almanac's blocks. The pin names the repository,
  the commit and the fingerprint of the almanac the game ships.
- **A career is bound to its almanac.** The save holds the fingerprint of the almanac it started on, and loading checks it (DEC-12). An almanac
  the player adds is kept on the device in a second database, `football-reborn-banks`, so that the career resumes on its own data.
- **The commands.** The UI sends a command, the worker validates it against the world, the engine applies it and the worker answers with view
  models. The UI holds no game state of its own.

### The content pack

`packages/contract` also reads a content pack, one JSON file with the shape
`{ schemaVersion, generatedAt, generator, counts, competitions[], clubs[], fictionalClubs[], people[], players[], coaches[], referees[], trophies[] }`.
`schemaVersion` (`packages/contract/src/schema.ts`) is in the file and the contract rejects any other value (T1).

- Each person is in `people` once, with identity, DNA code, `appearance` and `sources`. A player and a coach are profiles of a person (DEC-58).
- Records carry only content: relations are plain ids, countries are ISO codes, and an absent field means unset.

## 4. The almanac

- **The format** is the [Open Football Almanac](https://github.com/football-reborn/open-football-almanac) 1.x: people, clubs, competitions and
  careers by season. The values only this game reads are under `extensions.footballReborn`
  ([`docs/almanac-extensions.md`](./docs/almanac-extensions.md)). What an almanac leaves out the game fills by its own rules, the same values in
  every career and on every device. `packages/contract/src/open-almanac.ts` and `open-almanac-game.ts` read it (DEC-112).
- **The official almanac** is Made-Up Legends, a set of invented people and clubs.
- **Community almanacs.** New career finds almanacs by a GitHub search, filters them with `game/almanac-blocklist.json`, and reads one only after
  the player picks it (`game/src/worker/almanac-source.ts`).
- **A smaller almanac.** When an almanac has fewer legends than 160 clubs need, the missing players, clubs and coaches are generated, and New
  career offers the world sizes it can fill (`docs/world-model.md` §39).
- **The screens.** Legends are read-only: a list with a search and a page for each legend. The World Almanac holds the records of the clones, the
  retired ones and the managers.

## 5. The game's rules in brief

Every rule is a numbered `WM-n` in `docs/world-model.md`, and `node scripts/check-world-model.ts` checks that each is complete and implemented.

- **DNA and clones (DEC-3).** A legend is DNA in the bank. Each player is a clone with its own id, age, potential and attributes derived from that
  DNA, which never changes. A clone's name carries the DNA code (`Kofi DSV-1`), and a switch shows the legend instead (DEC-25).
- **Attributes.** Six categories of ten attributes each, integers 0 to 255. The player of the game sees category stars and position proficiency;
  there is no overall number (ADR-2, P3).
- **The world (DEC-21).** Four leagues, each with a Liga Prima and a Liga Secunda of 20 clubs, double round robin, 3 up and 3 down: 160 clubs. Each
  league has a cup, and the top four of each Liga Prima play the Calix Victorum and the Calix Bellatorum. The bottom 3 of each Liga Secunda leave
  the world and 3 clubs enter.
- **Season 1.** Each club takes up to 18 clones of its ex-players at random (DEC-32), then a draft by role fills every squad to 3 goalkeepers,
  8 defenders, 8 midfielders and 6 forwards.
- **Seasons.** Clones develop by playing, age and retire; youth arrives at 14, and regeneration keeps the world full.
- **Economy (DEC-18).** Wages and contracts of 1 to 5 seasons; transfers and loans negotiated over window days, with the club first and the clone
  second; AI clubs trade with one another; revenue from media rights, tickets, cups and sponsors; forced sales for a club in debt.
- **The match (DEC-26).** Minute by minute and seeded. Goals come from a chain of contests between the clones facing each other in the zones of
  the pitch, calibrated on the bands of a season. The user follows an animated pitch with a commentary, stops for substitutions and tactics, or
  goes straight to the result.
- **Tactics.** A formation, captains, takers and six sliders: tempo, width, pressing, line height, passing style and mentality. A club learns each
  formation by playing it.
- **Managers and boards.** Every club has a manager, a clone of a coach of the almanac. Boards set objectives and sack managers, the user's
  included.
- **Injuries and fatigue.** Injuries have a length, and each clone has a condition that falls with each match and recovers between matches.
- **Home is the weekly newspaper (DEC-19)**, where the user answers decisions. Every screen is readable on a phone (DEC-22).
- **Saves.** One autosaved career per entry in the Start screen's list. A career can be exported to a file and imported from one.

## 6. Builds and tests

- `make game` builds the data and serves the game. `make android` builds the app.
- `bash run_tests.sh <tier>` runs a tier. `ci.yml` runs the unit tier, `e2e.yml` the game's browser tests and conformance, `balance.yml` the
  balance runs.
- The workflows of this repository publish nothing (T6).
- Conformance: the tables in `specs/` state what each area does, an adapter runs each row, and `node scripts/conformance.ts --register` checks the
  tables against `DECISIONS.md` and the rules.

## 7. Out of scope

National teams, a real-time or physics-based match, a multiplayer mode and an editor of almanacs inside the game.

## 8. Threats

[`THREATS.md`](./THREATS.md) lists them. The boundaries that matter most in a change are the almanac a player adds, the save file a player
imports and the command channel between the UI and the worker: each is validated in full before anything reads it.

## 9. The first architecture choices

| # | Decision | State |
| :--- | :--- | :--- |
| ADR-1 | The player controls the line-up; no relationship layer | In force |
| ADR-2 | No "Overall" stat | In force (P3) |
| ADR-3 | A draft for the cold start, by role since DEC-64 | In force |
| ADR-4 | Capacitor for the mobile app | In force |
| ADR-5 | A SQL database for the data | Replaced for the game by DEC-2 |
| ADR-6 | Which data the game ships | Replaced by DEC-112: an almanac in an open format |
| ADR-7 | A TypeScript engine in a Web Worker, seeded | In force |
