# Runtime design — contract, engine and game app

How `packages/contract`, `packages/engine` and `game/` are built. Gameplay values never appear here: a gameplay fact is
cited by its rule ID `WM-n` in `docs/world-model.md`. The technical decisions behind this design are in `DECISIONS.md`.

## Contents

1. Scope and precedence
2. Repository layout
3. Module layering and dependency rules
4. Runtime pack
5. Engine domain model
6. Determinism
7. Career calendar as a state machine
8. Engine API
9. Per-module design
10. P3 enforcement at the boundary
11. Worker protocol
12. Game app
13. Persistence
14. Performance and memory budgets
15. Testing architecture
16. Gameplay decisions and their architectural impact
17. Component inventory
18. Facts the rules fix for the runtime
19. Four-league world

---

## 1. Scope and precedence

| Document | Answers | Wins over |
| --- | --- | --- |
| `DECISIONS.md` (DEC-1…) | binding technical choices | every file below |
| `PRINCIPLES.md` (P1–P8), `THREATS.md` (T1–T7) | constraints and controls on the runtime | this file |
| `architecture.md` | what the product is and why (overview) | — |
| `docs/world-model.md` (WM-n) | every gameplay number and rule | this file, for gameplay |
| `docs/runtime-design.md` (this file) | how the runtime is built: modules, types, algorithms, protocol, storage, tests | `architecture.md`, for technical detail |

Rules:

- A conflict between this file and a DEC entry is resolved in favour of the DEC entry; the fix goes
  here.
- A gameplay fact needed by the runtime and absent from `docs/world-model.md` is listed in §18 with
  its answer. This file never fixes a gameplay value.
- A technical choice that constrains more than one part goes to `DECISIONS.md`; this file
  explains it and links the entry.
- Scope: `packages/contract`, `packages/engine`, `game/`, the scripts and specs that test them.

---

## 2. Repository layout

Directories with many files of one kind (the
tests, the screens, the components) are named by their rule, not file by file; `ls` lists them.

```
football-reborn/
├── package.json                     npm workspaces packages/* and game (DEC-4); Node 24
├── tsconfig.base.json               strict, erasable syntax only, .ts import extensions (DEC-5)
├── tsconfig.json                    type-checks packages/*/src|test, specs/adapters and scripts; game/tsconfig.json checks the game
├── Makefile                         targets in AGENTS.md: runtime-pack, game, game-bench, balance, balance-long, balance-sliders,
│                                    balance-tactics, balance-signal, balance-baseline, test, test-unit, test-e2e
├── run_tests.sh                     tiers unit · e2e · conformance · security · balance (§15.1)
├── architecture.md                  what the product is and how its parts fit
├── PRINCIPLES.md · DECISIONS.md · THREATS.md
├── docs/
│   ├── world-model.md               gameplay rules WM-n
│   ├── runtime-design.md            this file
│   ├── almanac-extensions.md        the game's key in an almanac's extensions
│   ├── setting.md · style-guide.md · match-chronicle-research.md · match-priors.md · balance-report.md
│   ├── adding-a-language.md · glossary-<language>.md
│   └── match-commentary.en.json · match-commentary.it.json
├── packages/
│   ├── contract/                    pack validation, the runtime pack and the almanac reader
│   │   ├── package.json             exports "." (src/index.ts) and "./node" (src/write.ts)
│   │   ├── src/
│   │   │   ├── schema.ts            content-pack and runtime-pack types, SCHEMA_VERSION (15), RUNTIME_VERSION (7), CATEGORY_GROUPS, RATING_FIELDS
│   │   │   ├── validate.ts          validateContentPack() (T1)
│   │   │   ├── runtime.ts           buildRuntimePack()
│   │   │   ├── header.ts            checkRuntimePack(): the worker's T1 re-check (§4.4)
│   │   │   ├── stars.ts             toStars() (WM-1) and starMidpoint() (rubric §2)
│   │   │   ├── legends.ts           legendsOf(): each player joined to its person
│   │   │   ├── almanac.ts           the Almanac's blocks, index and version (§4.5)
│   │   │   ├── almanac-clubs.ts     clubs.json: each legend's pack clubs (WM-144)
│   │   │   ├── open-almanac.ts      readOpenAlmanac(): an Open Football Almanac's built file into a content pack and an Almanac
│   │   │   ├── open-almanac-game.ts openAlmanacGame(): that file as the game's data, with every contract check
│   │   │   ├── career-end.ts · coach-attributes.ts · coach-characteristics.ts · seasons.ts · sources.ts   helpers of the runtime pack
│   │   │   ├── index.ts             public exports
│   │   │   └── write.ts             Node CLI: writeRuntimePack() with its gzip copy, writeAlmanac()
│   │   └── test/                    one `<module>.test.ts` a module, `runtime-pack.security.ts` and `almanac.security.ts` (T1), fixtures
│   └── engine/                      deterministic headless engine (@football-reborn/engine, exports "." as src/index.ts)
│       ├── src/                     in groups; each file's design is in §9
│       │   ├── index.ts · api.ts · commands.ts · events.ts · queries.ts · views.ts      the public API (§8), commands, events, queries, view models (§10)
│       │   ├── types.ts · ids.ts · attrs.ts · constants.ts       domain types, branded ids, the 60-attribute index, every WM value by rule id
│       │   ├── math.ts · rng.ts · hash.ts · codec.ts · validate-world.ts · replay.ts       determinism (§6) and the save's form (§9.15)
│       │   ├── pack-index.ts · club-index.ts       lookup indexes over the pack and over the world's clones
│       │   ├── clone.ts · ageing.ts · visible.ts · development.ts · derived.ts · popularity.ts      clones, their curves, stars, growth, the season-point cache
│       │   ├── positions.ts · strength.ts · hungarian.ts · lineup.ts · tactics.ts · familiarity.ts · opponent.ts · delegation.ts      lineups, strength and tactics
│       │   ├── match.ts · chain.ts · fatigue.ts · moments.ts · match-view.ts · report.ts      the match, its chain, load, the user's moments, the followed match and its record
│       │   ├── world.ts · generate.ts · new-career.ts · draft.ts · career.ts · autopilot.ts · manager-report.ts      the world, a smaller world's generation, New Career, the draft, the calendar machine, the manager's run of Simulate to
│       │   ├── fixtures.ts · standings.ts · season.ts · cups.ts · friendlies.ts · lifecycle.ts · history.ts · shirts.ts      the season, its competitions and the rollover
│       │   ├── finance.ts · contracts.ts · valuation.ts · negotiation.ts · pending.ts · offers.ts · accord.ts · sponsors.ts · transfer-record.ts      money, contracts, the market and the Accord's sale order
│       │   ├── coach.ts · user-manager.ts · people.ts      the managers and the people a screen names
│       │   ├── news.ts · press.ts · rumours.ts      the Home's news, the newspaper's issues, the window's rumours
│       │   ├── almanac.ts      the Almanacs' views (§4.5)
│       │   ├── harness-policy.ts      the harness's user policy, which the game's bench also plays
│       │   └── ai/   draft.ts · market.ts · sliders.ts · transfers.ts      the AI's draft, market, sliders and rollover upkeep
│       ├── harness/                 Node-only balance harness library (§9.16)
│       │   ├── metrics.ts · bands.ts · report.ts · long.ts       season and long modes, the band table and evaluate(), the report writer
│       │   ├── sliders.ts · tactics.ts · signal.ts      the slider, tactics and signal modes
│       │   └── threads.ts · seed-worker.ts      the seeds on worker threads
│       ├── bin/balance.ts           CLI behind make balance, balance-long, balance-sliders, balance-tactics and balance-signal
│       └── test/                    one `<module>.test.ts` a module or feature, `*-rows.ts` the executors of spec rows, `synthetic-pack.ts`,
│                                    `golden.test.ts` with `golden.json`, `api.security.ts` (T3), `layers.test.ts`
├── game/                            React app and worker (@football-reborn/game)
│   ├── package.json · index.html · vite.config.ts · tsconfig.json · playwright.config.ts
│   ├── pages/                       the match page, the intro and what they share, each built into one page (match/, intro/, shared/)
│   ├── bench.html                   the engine bench's page (§19.8)
│   ├── official-almanac.json        the official almanac's pin: repository, commit, fingerprint, name, version, description, earlier fingerprints
│   ├── almanac-blocklist.json       community almanacs the game refuses to list
│   ├── build-tools/                 Vite plugins: build-info.ts, licences.ts, origins.ts, public-pages.ts, offline.ts and the service worker sw.js (§12.8)
│   ├── public/data/                 gitignored, copied by scripts/game.sh: runtime-pack.json.gz, clubs.json, almanac/, official-almanac.json, almanac-blocklist.json
│   ├── dist/                        gitignored: the build
│   ├── src/
│   │   ├── main.tsx             React root
│   │   ├── app/                 App.tsx (boot, screen switch, error boundary), screens.ts (Screen union, navigation store) and the app's helpers: advance, offline registration, pacing, device-save, restart …
│   │   ├── worker/
│   │   │   ├── protocol.ts          message types, PROTOCOL_VERSION (1), re-exported view types
│   │   │   ├── decode.ts            decodeRequest(): the hand-written validators (DEC-13)
│   │   │   ├── host.ts              createHost(): session, queue, simulate loop, persistence calls
│   │   │   ├── engine.worker.ts     binds self.onmessage to the host
│   │   │   ├── client.ts            EngineClient: a promise per request id, push subscription
│   │   │   ├── pack-loader.ts       fetch, gunzip, digest, parse, checkRuntimePack
│   │   │   ├── almanac-loader.ts · almanac-source.ts · almanac-choice.ts      the Almanac's blocks and the almanacs a career may use (§4.5, §12.1)
│   │   │   ├── release.ts · sha256.ts      the build's release and the address of its own files; SHA-256 for the offline copy and the pack's digest
│   │   │   └── bench-run.ts         the bench's career, loaded on the first `bench` request
│   │   ├── persistence/             the only storage-aware code (DEC-2)
│   │   │   ├── envelope.ts · gzip.ts · store.ts · memory-store.ts · slots.ts · binding.ts · bank-store.ts · idb-store.ts · migrations/index.ts   (§13)
│   │   ├── stores/                  Zustand stores, view models only (§12.2)
│   │   ├── screens/                 one file per screen (§12.1)
│   │   ├── components/              shared components; `card/`, `market/` and `match/` hold the parts of the player card, the market and the followed match
│   │   ├── news/                    templates.ts, variant.ts: the newspaper's wording (§12.9)
│   │   ├── sponsors/                the shirt sponsors' list, loader and store (§12.10)
│   │   ├── i18n/                    en.ts (every user-facing string, DEC-8), t.ts, commentary.ts and commentary.en.ts, names.ts, countries.ts, sponsors.ts, profile.ts
│   │   ├── assets/                  flat-polygon marks and sponsors' logos (P8)
│   │   ├── bench/                   the bench page's code and its Node runner (`make game-bench`)
│   │   └── styles/                  index.css, the Tailwind entry and design tokens (@theme), which imports one file per part of the interface
│   ├── test/                        node --test on DOM-free modules (DEC-16): `*.test.ts`, `*-rows.ts` (executors of spec rows),
│   │                                `protocol.security.ts` (T3), `persistence.security.ts` (T2, T4), `static.security.ts` (T5, T6), `audit.security.ts` (T7), `fixtures/`
│   └── e2e/                         Playwright specs; each test's title starts with its UI-nnn row
├── scripts/
│   ├── check-world-model.ts · check-layers.ts · check-crests.ts · check-marks.ts      the unit tier's static checks
│   ├── conformance.ts               spec-row runner (--all, paths, --register)
│   ├── security.ts                  threat → test mapping
│   ├── official-almanac.ts          builds the game's data from the pinned official almanac (`make runtime-pack`)
│   ├── game.sh · e2e-game.sh · capped.sh      the game, its Playwright run, a memory-capped run
│   ├── check-no-deploy.sh           no deploy configuration in the repository (T6)
│   ├── balance-baseline.ts          the balance cache
│   └── ci/                          the workflows' helpers: shards, report merge, conformance paths
├── .github/
│   ├── workflows/                   ci.yml, e2e.yml, balance.yml
│   └── actions/setup/               Node, dependencies, Playwright's Chromium, the almanac repositories, the game's data
├── specs/
│   ├── INDEX.tsv                    the area index: path, scope, row count (§15.3)
│   ├── <area>.tsv                   behaviour rows, at most 40 to a file
│   └── adapters/<area>.ts           one executor module per area
├── build/                           gitignored: runtime-pack.json and .json.gz, almanac/ (blocks, index, clubs.json), official-almanac.json
└── reports/                         gitignored: balance/ (latest, long, sliders, tactics, signal; .json and .md), e2e/playwright.json, bench/
```

---

## 3. Module layering and dependency rules

```
packages/contract  ←  packages/engine  ←  game/src/worker + game/src/persistence  ←  game/src (UI)
                         ↑
              packages/engine/harness, bin (Node)
```

| Layer | Paths | May import | Must not import |
| --- | --- | --- | --- |
| contract | `packages/contract/src` | own files; `node:*` only in `write.ts` | engine, game |
| engine | `packages/engine/src` | `@football-reborn/contract`, own files | `node:*`, DOM and worker globals, game |
| harness | `packages/engine/harness`, `packages/engine/bin` | engine, contract, `node:*` | game |
| worker | `game/src/worker`, `game/src/persistence` | engine, contract, worker globals (`fetch`, `indexedDB`, `crypto.subtle`, `CompressionStream`) | React, Zustand, every UI directory |
| protocol | `game/src/worker/protocol.ts` | `import type` from engine | any value import |
| UI | `game/src/main.tsx`, `game/src/{app,assets,screens,components,stores,i18n,news,sponsors,styles}` | `game/src/worker/protocol.ts`, `game/src/worker/client.ts`, `game/src/worker/release.ts`, React, Zustand, own files; the Android app's Capacitor plugins in `app/native.ts` and `app/awake.ts` only | engine, contract, persistence, `decode.ts`, `host.ts` |
| tests | `*/test`, `game/e2e`, `specs/adapters` | their layer and the layers below it, `node:*` | — |

The UI never computes a game outcome (P1): it renders view models and sends commands.

**Enforcement (DEC-17).** `scripts/check-layers.ts` parses every `.ts`/`.tsx` file with the
TypeScript compiler API (`typescript` is already a root dev dependency), resolves each static
import, dynamic `import()`, `export … from` and `new URL(…, import.meta.url)` specifier to a path or
package, and checks it against the table above. It also runs the engine forbidden-API check (§6.5).
It exits 1 with one line per violation (`file:line rule specifier`).

- The check runs in the `unit` tier of `run_tests.sh` and in `ci.yml`. It covers the contract, engine, harness, worker,
  protocol and UI rows above.
- `packages/engine/test/layers.test.ts` runs `checkLayers()` on a temporary tree with a planted violation per rule and
  asserts each is reported.
- The UI may also import one plain JavaScript file outside `game/src`, `game/pages/match/kits.mjs`, the match page's
  kit rule, which the pre-match draws its shirts with.

---

## 4. Runtime pack

### 4.1 Shape (from `packages/contract/src/schema.ts`, `runtime.ts`)

```ts
interface RuntimePack {
  runtimeVersion: 7                    // RUNTIME_VERSION
  sourceSchemaVersion: 15              // SCHEMA_VERSION of the content pack
  sourceGeneratedAt: string            // content pack generatedAt (ISO)
  counts: { competitions: number; clubs: number; fictionalClubs: number; people: number; players: number; coaches: number; referees?: number }
  competitions: RuntimeCompetition[]   // exactly 1: the test fixture (DEC-27)
  clubs: RuntimeClub[]                 // the clubs of the legends' careers: history only, never a team in the world
  fictionalClubs: RuntimeFictionalClub[]   // the world's clubs; 20 carry competition = league id (DEC-20)
  people: RuntimePerson[]              // each person once (DEC-58)
  players: RuntimePlayer[]             // the DNA bank: one player profile per legend, keyed by its person
  coaches: RuntimeCoach[]              // the coaches' bank: one coach profile per person
  referees?: RuntimeReferee[]          // absent in a pack built before runtime version 7
}
interface RuntimeCompetition { id: number; name: string; country: string; tier: number; format: string }
interface RuntimeClub { id: number; name: string; longName: string; shortName: string; country: string }
interface RuntimeFictionalClub {
  id: number; name: string; shortName: string; latinCity: string; country: string
  primaryColour: string; secondaryColour: string; crestPartition: string; crestCharge: string
  originals: number[]                  // the clubs this one stands for
  heritage: number                     // legends whose club is one of the originals
  competition?: number
}
interface RuntimePerson {              // a legend's DNA is its person: DnaId is the person id (DEC-58)
  id: number; knownAs: string; dnaCode: string; firstName: string; lastName: string; nationality: string
  birthYear: number; heightCm: number
}
type RuntimePlayer = {
  id: number
  person: number                       // the person this profile belongs to
  role: string                         // 'P' | 'D' | 'M' | 'F'
  primeYear: number; club: number
  mainPosition: string                 // one of 16 slots
  otherPositions: { slot: string; proficiency: number }[]   // 1–4 (DEC-6)
  footedness: string                   // 'right' | 'left' | 'both'
  statureScore: number                 // hidden (P3); read only by world generation (WM-14)
  playingStyle?: string; career?: string
  palmares: { competition: string; count: number }[]; noHonours?: boolean
  careerEnd?: number                   // end year of the legend's last playing season in the Almanac (DEC-60)
  playing?: true                       // the legend still plays: careerEnd is the Almanac's year
} & Record<Category | SubAttribute, number>   // 6 categories + 60 sub-attributes, 0–255
```

The engine reads the 60 sub-attributes, `role`, `mainPosition`, `otherPositions`, `footedness`,
`statureScore`, `primeYear`, `careerEnd` and `playing` from the player, the first name and the DNA code from its person,
for the clone's name (WM-145), and `birthYear` from its person, for the two legend shifts (WM-188, WM-189).
`buildRuntimePack(pack, almanac)` takes `careerEnd` and `playing` from the Almanac (`careerEnd()` in
`packages/contract/src/career-end.ts`): the end year of the last season with a row, a comeback row left out; the
Almanac's year for a legend with a row of the season before that year or later, or a stay with no end opened in the
seven years before it; neither key when the legend has no season, or its last season is known only as a period of a
stay with no end. The Almanac's seasons stay out of the runtime pack. DEC-60 amends DEC-35 for these two keys, the only ones the runtime pack takes from the careers. The UI reads names, nationality and `birthYear` from the person, and `primeYear`, prose and `palmares`
from the player, through view models. The 6 category fields are not read by the engine (categories are derived from
the clone's own sub-attributes, WM-9).

A coach of the runtime pack carries his career for the Almanac, and the engine's rules read none of it:

```ts
interface RuntimeSpell { club?: number; nation?: string; teamName?: string; from?: number; to?: number; caretaker?: true }   // one of the first three
interface RuntimeCoachHonour { competition: string; seasons: string[] }
// RuntimeCoach: spells?: RuntimeSpell[] in the bank's order; honours?: RuntimeCoachHonour[] from the bank's trophies that name him,
// in the order first won; each key is absent when the bank holds none
```

### 4.2 Measured size and cost

Measured in Node 24 on an 8-core laptop, on a pack of the size the game ships:

| Quantity | Value |
| --- | --- |
| `build/runtime-pack.json` | 18,347,520 B raw, 2,503,258 B gzip |
| `TextDecoder` + `JSON.parse` | 64–90 ms |
| heap retained by the parsed pack | 15.5 MB |
| gunzip of the gzip file | 29–39 ms |
| SHA-256 of the raw bytes | 12.5–12.8 ms |
| index build (Map by id, Uint8Array of ratings, role buckets) | 16.7–17.1 ms |
| playingStyle + career prose | 2,515,811 characters |

### 4.3 Lookup indexes built at load

```ts
interface PackIndex {
  readonly pack: RuntimePack
  readonly fingerprint: string                      // SHA-256 hex of the decompressed bytes (computed by the loader); the host gives the official pack its almanac's (§13.7)
  readonly personById: ReadonlyMap<DnaId, RuntimePerson>           // every person of the pack, by id
  readonly dnaById: ReadonlyMap<DnaId, RuntimePlayer>              // each player profile, by its person
  readonly dnaIds: readonly DnaId[]                                 // ascending person id of the people with a player profile: the WM-145 first-name draw
  readonly dnaIdsByRole: Readonly<Record<Role, readonly DnaId[]>>   // ascending person id: deterministic sampling order
  readonly clubById: ReadonlyMap<ClubId, RuntimeFictionalClub>
  readonly league: { readonly competition: RuntimeCompetition; readonly clubIds: readonly ClubId[] }  // ascending id
}
function buildPackIndex(pack: RuntimePack, fingerprint: string): PackIndex   // packages/engine/src/pack-index.ts
```

A legend's DNA is its person (DEC-58): `buildPackIndex` keys `dnaById`, `dnaIds` and `dnaIdsByRole` by
`player.person`, `drawDna` blocks a person with a living clone, and a clone's `dnaId` is its player's person. The
legends' people carry their players' ids, so the order and every draw are those of runtime v2.

The engine never mutates the pack (P2, DEC-3). Clone attributes are copied out of the DNA at
creation (§5.3), so hot loops never touch `RuntimePlayer` objects.

### 4.4 Loading strategy

| Context | Steps |
| --- | --- |
| Worker | `fetch('data/runtime-pack.json.gz')` → `DecompressionStream('gzip')` → `ArrayBuffer` → `crypto.subtle.digest('SHA-256')` → `TextDecoder` → `JSON.parse` → `checkRuntimePack()` (contract, T1) → `buildPackIndex()` |
| Harness, conformance (Node) | `fs.readFileSync('build/runtime-pack.json')`, or `buildRuntimePack(validated content pack)` in memory → same `checkRuntimePack()` and `buildPackIndex()` |

- `make runtime-pack` writes `build/runtime-pack.json.gz` beside the JSON (`packages/contract/src/write.ts`); `make game` copies it to `game/public/data/` (gitignored).
  Shipping the gzip cuts the transfer and the APK asset by 86%.
- The worker loads the pack once per worker lifetime, at boot, while the Start screen is shown;
  New Career and Continue wait for it. The loader pushes `pack-progress` messages for the loading
  screen.
- `checkRuntimePack(json): ContractError[]` (`packages/contract/src/header.ts`) checks
  `runtimeVersion`, `sourceSchemaVersion`, the counts against the arrays, one competition with
  exactly the league size of clubs, and the presence of the 60 sub-attributes on the first and last
  player. A failure shows the PackError screen naming `make runtime-pack` (T1).

### 4.5 Almanac files

`build/almanac/` holds each legend's career (DEC-29, DEC-35), outside the runtime pack, so nothing at start-up reads it.
`make runtime-pack` writes it from the official almanac (`scripts/official-almanac.ts`). `index.json` lists each block's
first and last legend id; `almanacBlockFile(index, id)` names the one file a legend's page reads (P6). A block is
`{ almanacVersion, block, legends }` with 100 legends, sorted by id.

- A season row is `{ season, club | clubName, apps?, goals?, conceded?, source }`. `club` is a pack club id; a club outside
  the pack keeps its name. A row of source `period` carries no number, so a stay's total is never divided across its seasons.
- A stay holds the totals of the years at one club; a stay with `review: true` carries no numbers.
- `national` lists each team with its years, and `awards` each title with its season and source.
- `validateAlmanacBlock()` accepts only these keys, so a game rating cannot enter a file (P3).

`clubs.json` lists, for each legend, the pack clubs it played for: a season with appearances or a period row at that club,
or a stay not marked for review. New Career reads it once for WM-144 and nothing else does.

`writeAlmanac()` replaces the folder only when every file is valid (T1).

`make game` copies the folder to `game/public/data/almanac/` (§12.8). On the first legend's page the host fetches
`index.json`; for each page `almanacBlockFile(index, id)` names the one block to fetch, and
`game/src/worker/almanac-loader.ts` runs `validateAlmanacBlock()` on it and keeps the last block in memory. A block is about
280 KB on average and 669 KB at most. The rows hold appearances and goals and no game rating, so the legend's career reaches
the UI as `LegendCareerView` through a session request (§11.1), with no engine work.

---

## 5. Engine domain model

`packages/engine/src/types.ts`. Plain data only: no classes, no
methods, no `Map` or `Set` in persisted state (they do not serialize canonically). Records keyed by
integer ids iterate in ascending key order (ECMAScript ordinary own-property order for array-index
keys), which keeps every iteration deterministic.

### 5.1 Ids

```ts
type DnaId   = number & { readonly __brand: 'DnaId' }    // RuntimePerson.id, which RuntimePlayer.person holds (DEC-58); stable across pack exports
type ClubId  = number & { readonly __brand: 'ClubId' }   // RuntimeFictionalClub.id
type CloneId = number & { readonly __brand: 'CloneId' }  // world.nextCloneId++, from 1, never reused
type BidId   = number & { readonly __brand: 'BidId' }    // world.market.nextBidId++, never reused
type Season  = number                                    // 1, 2, …
type FixtureIndex = number                               // 0…379 within a season, matchday-major (WM-34)
type CareerId = string                                   // `career-<n>`, a saved career's key on the store (§13.2)
```

The brands are type-only (erasable, DEC-5). Clone ids are allocated in creation order, which is
itself deterministic (§6), so the same seed and commands yield the same ids.

### 5.2 World and session

```ts
interface World {
  worldVersion: 2                         // engine world schema; bumps with a save migration (§13.5); 2
  seed: string                            // master seed (§6.2)
  season: Season
  phase: Phase                            // career state machine (§7)
  userClubId: ClubId
  clubs: Record<ClubId, Club>             // the clubs in the world (DEC-27, §19.1)
  leagues: { clubIds: ClubId[] }[]        // §19.1; the fixture is one league of its 20 clubs
  divisions: { clubIds: ClubId[] }[]      // §19.1; the fixture is division 0 alone
  rank: Record<ClubId, number>            // §19.1; season 1 the heritage order (WM-126)
  clones: Record<CloneId, Clone>          // every living clone: squads, academies, free agents, prospects
  bank: { cooldownUntil: Record<DnaId, Season>    // WM-40; living DNA are derived from clones (WM-14)
          generations: Record<DnaId, number> }    // clones created from each DNA in this career (WM-146)
  seasonState: SeasonState
  market?: MarketState                    // only from the first negotiation of a window to the end of that window
  news?: TransferNews[]                   // WM-113: the season's transfer news, oldest first; absent until the first item
  transfers?: TransferMove[]              // WM-113: the ended seasons' moves and the season's WM-128 ones, [season, window, day, clone, from, to, fee]
  history: History
  press: PressState                       // the current season's newspaper issues (§9.17)
  nextCloneId: number
}

interface Session {                       // engine-owned, never serialized as a whole
  pack: PackIndex
  world: World
  journal: Command[]                      // accepted commands since career start (§8.4)
  derived: Derived                        // cache of current attributes and slot values (§9.6), rebuilt at load and after every matchday (WM-74)
  version: number                         // increments on every accepted command; drives UI refresh
}
```

The four-league world (§19.1) adds `offers` and `cups` to `World`, holds 160 clubs in `clubs` across
`leagues` and `divisions`, and lets `userClubId` be `null` after a sacking (WM-134, WM-135).

### 5.3 Club, Clone, Squad, Academy

```ts
type Role = 'P' | 'D' | 'M' | 'F'
type Slot = 'GK' | 'LDF' | 'CDF' | 'RDF' | 'LDM' | 'CDM' | 'RDM' | 'LMF' | 'CMF' | 'RMF'
          | 'LAM' | 'CAM' | 'RAM' | 'LFW' | 'CFW' | 'RFW' | 'LIB'   // LIB: the libero, on the DF line in the centre lane (WM-18)
type Foot = 'right' | 'left' | 'both'

interface Club {
  id: ClubId
  heritage: number                        // input at world creation, fixed (WM-103)
  capacity: number                        // seats, from heritage, fixed (WM-105)
  popularity: number                      // 0–255, an integer moved after every league and cup match and by the summary's trophy steps (WM-104); shown in stars (WM-9)
  popularityRest?: number                 // 0–999, the thousandths of WM-104's steps not yet a whole point; absent in a save before it, read as 0
  popularityDue?: number                  // WM-104's steps of the open matchday's matches, thousandths, applied at its close after the money
  finance: Finance
  lineup: Lineup | null                   // user's club: chosen and persisted; AI clubs: null, recomputed (WM-24)
  tactics: Tactics                        // user's club: chosen; AI clubs: recomputed per lineup (WM-57)
  takers?: Takers                         // user's club: set by set-takers, absent until then; AI clubs: none (WM-173)
}
interface Takers { penalty: CloneId[]; freeKick: CloneId[]; corner: CloneId[] }   // up to 3 club clones each, a goalkeeper allowed; a clone that leaves the club leaves them

interface Clone {
  id: CloneId
  dnaId: DnaId                            // the legend's name, prose and palmares come from the pack by this id (DEC-12)
  name: CloneName                         // fixed at creation, kept by value (WM-145, WM-146)
  shirt: number | null                    // 1–99, unique in the club; null with no club (WM-147)
  clubId: ClubId | null                   // null: free agent or undrafted prospect
  contract: Contract | null               // null for free agents and prospects (WM-83, WM-86); shown (WM-9)
  marketValueK: number                    // visible market value, integer k (WM-107); shown (WM-9)
  birthSeason: Season                     // age = season − birthSeason (§9.4); may be ≤ 0 for season-1 clones
  // engine-relevant DNA fields copied by value at creation (DEC-12)
  role: Role
  mainPosition: Slot
  otherPositions: { slot: Slot; level: 1 | 2 | 3 | 4 }[]
  foot: Foot
  // derived numbers fixed at creation (WM-2, WM-3, WM-6, WM-7, WM-8, WM-188, WM-189)
  fidelity: number                        // F
  realisation: number                     // R
  devShift: number                        // years
  declineMult: number
  primeShift: number                      // years, from the legend's prime age (WM-188)
  longevityShift: number                  // years, from the legend's career end (WM-189)
  potential: Uint8Array                   // 60 sub-attributes in ATTR order (§5.6)
  // state
  injuredFor: number                      // matchdays out; 0 = available (WM-32, WM-33)
  freeSeasons: number                     // full seasons unsigned as a free agent (WM-36)
  joinedSeason: Season | null             // season of the last club move by purchase, signing or upkeep; no purchase in that season (WM-92)
  condition: number                       // 0–100, 100 = fresh (WM-79); shown (WM-9)
  form: number                            // clone form, hidden (WM-158, WM-9)
  lastRatings: number[]                   // the last 5 match ratings in half-steps, newest last; the form the user reads (DEC-24)
  cards: Partial<Record<Competition, CardCount>>   // yellow counts and suspensions, only for competitions where one is held (WM-179); every division's league matches under LEAGUE (cardKey, DEC-70)
  learned: Partial<Record<Slot, number>>  // minutes played on each slot below level 3, outfield only (WM-193)
  clubMatches: number | null              // matches played at the club since the clone arrived there through a signing (signClone), up to 10; null at his first club (WM-195)
  popularity: number                      // an integer 0–255, from the legend's stature and age at creation, moved by matches, trophies and the season end (WM-242, WM-243)
  development: Development                // hidden (WM-9)
  seasonStats: SeasonStats                // current season; reset at rollover (WM-68)
  lastSeason: { starts: number; ratingHalves: number }   // the season before, for the V* form term (WM-106)
  careerStats: { starts: number; goals: number }
  seasons: SeasonRow[]                    // one row per finished season (WM-148)
  trophies: TrophyRow[]                   // one row per competition won (WM-148)
}
interface CloneName { firstName: string; dnaCode: string; generation: number }   // renders as Zinédine BGG-1
interface SeasonRow { season: Season; clubId: ClubId | null; starts: number; goals: number
                  ratingTenths?: number }   // the season's average in tenths, on a row with starts; absent on a row an older save holds
interface TrophyRow { season: Season; competition: Competition }
type Competition = number                 // 0–7 a division (DivisionId), 8–11 a league cup by LeagueId, 12–13 a continental cup, 14 the user's friendlies (WM-216)
interface CardCount { yellows: number; bans: number }   // yellow cards toward the next suspension; matches still to serve (WM-179)
interface Contract { wageK: number; untilSeason: Season; academy: boolean }   // wage per matchday (WM-83, WM-84, WM-86)
interface Finance {                       // integer thousands of Cr (WM-43); may be negative (WM-90)
  budgetK: number
  expectedRevenueK: number                // last season's revenue; season 1 the WM-108 estimate
  season: Ledger                          // current season's flows; the finances screen
  negativeMatchdays: number               // consecutive matchdays below 0 (WM-119)
  lastPoints: number[]                    // the last 5 league matches' points, oldest first, kept across seasons (WM-101 form)
}
interface Ledger { startK: number; mediaEqualK: number; mediaPopularityK: number; mediaMeritK: number
                   ticketsK: number; runningK: number; wagesK: number; feesInK: number; feesOutK: number
                   releaseK: number; attendance: number; homeMatches: number
                   cupsK?: number; sponsorK: number; commercialK?: number }   // WM-87, WM-88, WM-100…WM-102, WM-133, WM-239, WM-309
interface Development {
  growthYears: number                     // WM-71, years on the rising part of WM-5
  declineDelay: number                    // WM-72, years taken off the decline part of WM-5
  e30: number                             // WM-190, the WM-69 experience earned from age 30
  spared: { technical: number; mental: number; tactical: number }   // WM-190, decline years its seven sub-attributes skipped
}
interface SeasonStats { starts: number; goals: number; ratingHalves: number   // Σ rating × 2 (integer)
                        won: number; drawn: number; lost: number }             // results of the clone's starts

// Derived per call, never stored:
interface Squad { clubId: ClubId; eligible: Clone[]; academy: Clone[] }   // academy = WM-39 ages
function squadOf(world: World, clubId: ClubId): Squad
function freeAgents(world: World): Clone[]                               // clubId null, not a prospect, eligible age
function fundamentalValue(world: World, d: Derived, cloneId: CloneId): number   // V* (WM-106); hidden
function isListed(world: World, d: Derived, cloneId: CloneId): boolean   // WM-95; shown as a flag
```

`current` attributes are not stored: they are a pure function of `potential`, `realisation`,
`devShift`, `declineMult`, `primeShift`, `longevityShift`, `development.growthYears`, `development.declineDelay`,
`development.spared` and the curve age (WM-4, WM-5, WM-6, WM-123, WM-188…WM-190) and live in `Session.derived`. Development and the curve age change only
after a matchday (WM-74), so `Derived` is rebuilt there, at load and nowhere else; window days and
the rollover leave it unchanged. `condition` changes every matchday
and is read directly from the clone; it never enters `Derived`. No youth projection exists (WM-11): the AI's draft score reads the current values against the average age curve. V* and the transfer
list are not stored either: both are functions of the world and `Derived` (WM-95, WM-106), so they
cannot drift from the clone.

### 5.4 Lineup, Formation, Tactics

```ts
type FormationId = keyof typeof WM18.formations   // WM-18's 25 formations, '4-4-2' … '1-2-5-2', listed as FORMATION_IDS
interface Formation { id: FormationId; slots: readonly Slot[] }                     // 11, GK first; from constants (WM-18)
interface Lineup { formation: FormationId; starters: CloneId[]; captain?: CloneId; bench?: CloneId[] }
  // starters[i] plays formation.slots[i]; captain: the one the user names, a starter (WM-194); bench: the user's named bench (WM-180),
  // absent for a lineup set without one, whose match names the WM-180 bench at kick-off
type SliderLevel = 1 | 2 | 3 | 4 | 5                                                // WM-53
interface Tactics { tempo: SliderLevel; width: SliderLevel; pressing: SliderLevel; lineHeight: SliderLevel; passingStyle: SliderLevel }   // WM-207
type LineupProblem =
  | { code: 'size'; count: number }
  | { code: 'not-in-club' | 'duplicate' | 'injured' | 'suspended' | 'academy'; cloneId: CloneId; slotIndex: number }   // suspended: WM-179, in the match's competition
  | { code: 'captain'; cloneId: CloneId }                                                  // a named captain who is not a starter (WM-194)
  | { code: 'bench-size'; count: number }                                                 // a named bench of other than min(7, the clones it may hold)
  | { code: 'bench'; reason: 'not-in-club' | 'duplicate' | 'starter' | 'academy' | 'injured' | 'suspended'; cloneId: CloneId; benchIndex: number }
```

A named bench holds 7 distinct clones of the club aged 16 or more, outside the eleven, not injured and not suspended in the
match's competition, or every such clone when the club has fewer (WM-180). A named clone injured in training or suspended makes
the stored lineup invalid, so `lineup-invalid` blocks the matchday until the user fixes it. `auto-pick-lineup`
stores the WM-180 bench beside the eleven. The match brings on only clones of the named bench (WM-161).

Any eligible clone may fill any slot, the goalkeeper slot included (WM-24, GQ-5); a lineup without a
goalkeeper role in goal is legal and weak.

### 5.5 Fixture, MatchResult, Standings, Season, Calendar

```ts
interface Fixture { index: FixtureIndex; matchday: number; homeId: ClubId; awayId: ClubId }  // derived from positions (WM-34)
interface MatchResult {
  fixture: FixtureIndex
  homeGoals: number; awayGoals: number
  scorers: { side: 'home' | 'away'; cloneId: CloneId | null }[]   // in order of the goals; null = own goal (WM-28)
  goalMinutes: { minute: number; plus: number }[]                 // beside scorers; plus numbers an added minute, 0 in normal time (WM-181)
  injuries: { side: 'home' | 'away'; cloneId: CloneId; matchdays: number; minute: number; plus: number }[]   // match injuries (WM-178, WM-32)
  ratings: { home: number[]; away: number[] }                     // per clone that played: starters in lineup order, then substitutes in order of entry; 3.0–9.5 in half-steps (WM-68)
  lineups: { home: Lineup; away: Lineup }                         // as they opened; needed by views and replay checks
  substitutions: { side: 'home' | 'away'; outId: CloneId; inId: CloneId; minute: number; plus: number }[]   // WM-161; a side left short records none
  cards: { side: 'home' | 'away'; cloneId: CloneId; kind: 'yellow' | 'second-yellow' | 'red'; minute: number; plus: number }[]   // WM-169
  added: [number, number]                                         // each half's added minutes (WM-181)
  shootout: boolean                                               // a tie settled on penalties (WM-131, DEC-56)
}
interface SeasonState {
  season: Season
  divisions: DivisionSeason[]             // one per division, by DivisionId (§19.1); the fixture holds one
  trainingInjuries: { matchday: number; cloneId: CloneId; matchdays: number }[]   // WM-30, every division's clones
  friendlies?: Friendly[]                 // WM-214: the user's summer friendlies, drawn at summer-window day 1; absent in a one-league world
  friendlyXp?: Record<CloneId, number>    // WM-219: the friendlies' WM-69 experience, converted with the next matchday's
  cups?: CupState[]                       // WM-131: the season's six cups, competitions 8–13 in order, opened when matchday 1 starts (§19.1); absent in a one-league world
  cupDay?: { xp: Record<CloneId, number> }   // WM-262: held on a `cup-day` alone: the WM-69 experience of the matches since the last close, converted at the next
}
interface Friendly { day: number; opponentId: ClubId; home: boolean; result: MatchResult | null }   // window day 7, 14 or 20
interface DivisionSeason {
  positions: ClubId[]                     // WM-34 positions 0–19 after the seeded shuffle; fixtures derive from it
  results: (MatchResult | null)[]         // indexed by FixtureIndex
  leagueMeans: { offence: number; resistance: number } | null    // WM-17 strength means of the division's clubs, fixed when matchday 1 starts
  sliderMeans: Record<'tempo' | 'width' | 'pressing' | 'lineHeight', number> | null   // WM-54, same moment, from the same auto-lineups
}
interface StandingRow { clubId: ClubId; played: number; won: number; drawn: number; lost: number
                        goalsFor: number; goalsAgainst: number; points: number }   // derived (WM-35)
```

Standings, the scorers table and the fixture list are derived from one division's `DivisionSeason` on
demand, division 0 when none is named; a season's 380 results, with their lineups, substitutions, cards, injuries and about 10,500 ratings,
measure 474 KB as JSON and 54 KB gzipped. Results of past seasons
are not kept: `History` keeps their summary. A match's per-minute counts (shots, possession,
restarts) are read by the harness observer only and never saved (§9.8).

The calendar is the `Phase` value (§7); there are no calendar dates. In the four-league world cup
dates sit between league matchdays (§19.1, §19.2).

### 5.6 Market: window, negotiations, transfer news

```ts
interface MarketState {                   // absent while no negotiation is open or kept, so a career without one hashes as before
  negotiations: Negotiation[]             // the window's, ascending id; completed and closed ones stay until the window ends
  nextNegotiationId: number               // from 1 in each window
}
type NegotiationKind = 'purchase' | 'free-agent' | 'renewal'
type NegotiationEnd = 'rejected' | 'refused' | 'terms' | 'walked-away' | 'deadline'
  | 'budget-negative' | 'insufficient-budget' | 'squad-full' | 'seller-minimum'   // WM-90, WM-91, WM-93, WM-97, WM-99
interface Negotiation {
  id: NegotiationId; kind: NegotiationKind; buyerId: ClubId; sellerId: ClubId | null; cloneId: CloneId
  openedDay: number; status: 'open' | 'completed' | 'closed'; end: NegotiationEnd | null
  stage: 'fee' | 'terms'
  turn: 'buyer' | 'seller' | 'clone'      // who answers next; the AI party answers as the next window day begins (WM-91)
  fee: { round: number; offerK: number; counterK: number | null; agreedK: number | null } | null   // purchases (WM-93); round = the buyer's offers
  terms: { round: number; demandWageK: number; demandYears: number
           offerWageK: number | null; offerYears: number | null; askWageK: number } | null   // WM-96, WM-97; the ask is the demand, then the clone's counters
  hidden: {                           // never in a view, event or decision (§10)
    reservationK: number | null       // WM-94 R; null when the seller is the user's club
    reservationWageK: number | null   // WM-97 rw
    limitK: number | null             // WM-110 W of an AI buyer; null for a renewal and the user's
    need: MarketNeed | null           // WM-109, WM-111: role-minimum (role), squad-minimum, upgrade (starter id), renewal; null for the user's
  }
}
interface TransferNews {                  // WM-113
  season: Season; window: 'summer' | 'winter' | 'rollover'; day: number
  kind: 'purchase' | 'free-agent' | 'renewal' | 'release' | 'expiry' | 'upkeep' | 'discard'   // discard: academy clone released (WM-41)
  cloneId: CloneId; fromClubId: ClubId | null; toClubId: ClubId | null; feeK: number; wageK: number; years: number
  name: CloneName | null                  // on a discard only: that clone leaves no record (WM-148, §9.14)
}
type NegotiationRejection = 'window-closed' | 'deadline' | 'unknown-negotiation' | 'not-your-turn' | 'negotiation-closed'
  | 'unknown-clone' | 'own-clone' | 'academy' | 'clone-in-talks' | 'renewal-ended' | 'lent-this-season' | 'free-in-summer' | 'negotiation-limit' | 'invalid-amount'
  | 'invalid-length' | 'budget-negative' | 'insufficient-budget' | 'seller-minimum'   // WM-99, in this order
```

`hidden` also holds an AI buyer's limit (WM-110) and the need it serves (WM-109) when an AI club opened the negotiation.
`World.news?: TransferNews[]` keeps every item of the career, oldest first, and is absent until the first one;
`publishNews` in `contracts.ts` is the one way an item enters it, and sends it as a `transfer-news` event too. The
newspaper and Transfers list read the feed. From the rollover the feed holds the current season alone. `closeSeasonNews`
(`transfer-record.ts`) drops the ended season's items, keeps their moves in `World.transfers` as seven values each, empties
the ended season's issues and moves the press's cursor and transfer indexes back by the items dropped. WM-128's exits and
entry-draft picks publish no item, so `recordMove` writes each into `World.transfers` as it happens; the trim and the card place
a season's recorded moves after its rollover items. The record fee reads the kept purchases first, and the player card's Stats
table reads a clone's moves from both.

An offer is a command argument (§8); the negotiation stores the last offer and counter of each stage.
Every budget change is a ledger line (wages, media, tickets, running costs, fees, release costs), so
a club's balance can be audited from its ledgers and the transfer news.

### 5.7 History

```ts
interface History {
  seasons: SeasonRecord[]
  lastRollover: { season: Season; retired: RetiredClone[] } | null   // shown by the season-end screens
  retired: Record<CloneId, CloneRecord>   // every retired clone of the career, never changed or dropped (WM-148)
  cupGoals?: Record<Competition, Record<CloneId, number>>   // the goals each clone scored in each cup over the finished seasons (§9.14)
  retiredCoaches: CoachRecord[]           // every retired coach clone and user's manager, in retirement order, never changed (WM-238)
}
interface SeasonRecord {
  season: Season
  table: { clubId: ClubId; points: number; goalDifference: number; goalsFor: number }[]   // final order (WM-35)
  topScorers: { cloneId: CloneId; dnaId: DnaId; clubId: ClubId | null; goals: number }[]  // every clone tied on top (GQ-8)
  finances: { clubId: ClubId; ledger: Ledger; budgetK: number; popularity: number }[]   // the season's money and popularity at its end (WM-100…WM-104)
  userClubId: ClubId
  cups?: { cup: CupId; winnerId: ClubId }[]   // each cup's winner (WM-131, §19.1); absent in a one-league world
  tables?: [ClubId, points: number, goalDifference: number, goalsFor: number][][]   // every division's final table, by DivisionId
  scorers?: { competition: Competition; goals: number; best: { cloneId: CloneId; clubId: ClubId | null }[] }[]   // the clones tied on top of each division and cup
}
interface RetiredClone { cloneId: CloneId; dnaId: DnaId; clubId: ClubId | null; age: number; returnsSeason: Season }
interface CloneRecord { cloneId: CloneId; dnaId: DnaId; name: CloneName; birthSeason: Season; retiredSeason: Season
                        seasons: SeasonRow[]; trophies: TrophyRow[] }
```

### 5.8 Attribute storage and memory footprint

- `attrs.ts` fixes the order of the 60 sub-attributes as the order of
  `CATEGORY_GROUPS` in `packages/contract/src/schema.ts`: indexes 0–9 technical, 10–19 physical,
  20–29 mental, 30–39 tactical, 40–49 goalkeeping, 50–59 intangibles. `ATTR_INDEX[name]` and
  `CATEGORY_SLICE[category]` are the only way engine code addresses an attribute.
- In memory, `potential` and the cached `current` are `Uint8Array(60)`. Values are clamped before
  assignment (a `Uint8Array` wraps modulo 256, so `clampByte()` in `attrs.ts` is mandatory).
- In a snapshot, `potential` is a JSON array of 60 integers; `current` is not saved.

Living clones are bounded by the eligible-squad and academy caps (WM-41, WM-39) plus the free-agent
pool (WM-12, WM-36): under 800 at any time.

| Item | Measured or computed |
| --- | --- |
| one clone in memory (object, two `Uint8Array(60)`, positions) | about 0.65 KB (494 kB measured for a 760-clone sketch) |
| 800 clones | about 0.5 MB |
| `Derived` slot-value table (800 clones × 16 slots × 8 B) | about 0.1 MB |
| parsed pack + `PackIndex` | about 17 MB (§4.2) |
| worker heap target | ≤ 64 MB (§14) |

---

## 6. Determinism

### 6.1 PRNG (DEC-10)

- Algorithm: **sfc32** (Chris Doty-Humphrey's small fast counting generator), 128-bit state,
  32-bit integer operations only. Reasons: it passes PractRand and BigCrush, it runs on `|0` and
  `>>>` arithmetic that every JS engine executes identically, its state is four integers.
- Seeding: `cyrb128(key)` (a 128-bit multiply-xor string hash) produces the four state words; the
  first 15 outputs are discarded.
- Draws, all in `rng.ts`:

```ts
interface Rng {
  next(): number                                   // [0, 1), 32-bit resolution
  int(lo: number, hi: number): number              // inclusive, by floor(next() × n)
  normal(): number                                 // Box–Muller on math.ts ln/cos/sqrt
  triangular(min: number, mode: number, max: number): number   // inverse CDF (WM-2)
  poisson(lambda: number): number                  // inversion: one uniform per draw (§6.4)
  shuffle<T>(xs: T[]): void                        // Fisher–Yates, in place
  pickWeighted<T>(xs: readonly T[], weight: (x: T) => number): T   // cumulative scan in input order
}
function stream(seed: string, ...key: (string | number)[]): Rng   // cyrb128(`${seed}|${key.join('|')}`)
```

### 6.2 RNG state in the world

The world stores only `seed`, a string. No generator state is persisted, because every draw comes
from a stream derived on demand from the seed and a purpose key. The seed comes from New Career
(typed by the user, any string) or, when left empty, from 16 random bytes encoded as hex by the
worker host (`crypto.getRandomValues`, outside the engine). A bug report is the seed, the pack
fingerprint and the journal (P1).

### 6.3 Keyed sub-streams

| Purpose | Key | Draws | Module |
| --- | --- | --- | --- |
| pool | `'pool'` | DNA sampling, ages (WM-12, WM-13, WM-14) | world |
| world | `'world'` | the clubs each league draws from its area, one uniform per club drawn, league by league (WM-124, WM-125) | world |
| ex-players | `'ex-players', clubId` | order of a club's candidates, then the WM-13 age of each ex-player it takes, in the order taken (WM-144) | world |
| redraw | `'ex-players', clubId, n` | the n-th Redraw of the user's club: order of its candidates, then the WM-13 age of each clone grown, in the order taken (WM-220) | world |
| clone | `'clone', cloneId` | F, ε per sub-attribute, R noise (WM-2, WM-3, WM-6) | clone |
| clone name | `'clone-name', cloneId` | the legend whose first name the clone takes (WM-145) | clone |
| fill | `'fill'` | the pool clone of each place still open before the draft, one uniform per place, clubs in ascending id, roles GK, DEF, MID, FW (WM-16, DEC-64) | draft |
| redraw fill | `'fill', clubId, n` | the n-th Redraw of the user's club: the free clone of each place its ex-players leave open, one uniform per place, roles GK, DEF, MID, FW (WM-220) | world |
| draft | `'draft'` | the shuffled order of each division tier, then of every club in the world (WM-16, WM-126) | draft |
| academy seed | `'academy-seed'` | each league's club order, the leagues in turn, then each league's cohorts: DNA sampling, league by league (WM-15, WM-37) | world |
| fixtures | `'fixtures', season` | position shuffle of each division in DivisionId order (WM-34) | fixtures |
| match open | `'match', season, fixture, 0` | the tempo, then each starter's `ε`, home lineup order then away (WM-156, WM-158) | match |
| match minute | `'match', season, fixture, minute, plus` | the non-contact injury draws, the three actions with their restarts, cards and contact injuries, and the `ε` of a clone coming on; `plus` numbers an added minute, 0 in normal time (WM-152…WM-155, WM-158, WM-168…WM-178, WM-181) | match |
| injury length | `'match-injury', season, fixture, cloneId` | duration of a match injury (WM-178, WM-32) | match |
| training injury | `'training-injury', season, matchday, cloneId` | occurrence, duration (WM-30, WM-32) | season |
| tie-break | `'tiebreak', season` | final seeded draw, one uniform per club of every division in ascending id (WM-35) | standings |
| window order | `'window', season, window, day` | AI club order of the day (WM-91) | negotiation |
| market value | `'value', season, step, cloneId` | one normal per clone per matchday or window day (WM-107); `step` numbers the season's calendar: summer window days 1–21, matchdays 1–19 as 22–40, winter window days 1–10 as 41–50, matchdays 20–38 as 51–69 | valuation |
| negotiation | `'negotiation', season, window, buyerId, cloneId` | a normal for the reservation price, then a uniform for the reservation wage (WM-94, WM-97); a negotiation opened again in the window draws the same; a renewal opened on a matchday uses `m<n>` for the window, n the matchday | negotiation |
| season-1 contracts | `'contract', cloneId` | contract length (WM-85) | contracts |
| retirement | `'retire', season, cloneId` | retirement draw (WM-36) | lifecycle |
| intake | `'intake', season` | DNA sampling (WM-37), league by league in league order | lifecycle |
| entries | `'entries', season` | the clubs that enter each league of two divisions at the rollover into `season`, one uniform per club drawn, league by league (WM-125, WM-128) | lifecycle |
| entry draft | `'entry-draft', season` | the order of the entering clubs, in ascending id shuffled once, for the entry draft's snake (WM-128) | lifecycle |
| newspaper | `'press', season, tag` | the legend trivia pick of an issue (§12.9) | news |

A match's `fixture` key is its competition × 380 + its fixture index (`matchKey`), so division 0's matches keep the
keys of the 20-club fixture and no two competitions share a stream.

Consequences, each tested (SEA, CAR rows):

- A user command changes only draws whose inputs it changes. Changing the user's lineup or sliders
  shifts no random draw of any other fixture, because a match draws from streams keyed by season,
  fixture and minute, and an AI club's lineup depends only on its own squad. It can change a
  result between two other clubs only through world state it really changes: the user's club enters
  each matchday's league means through an auto-lineup built on its own injuries and condition
  (WM-25), and from matchday 2 opponents' development carries the experience of their matches
  against the user's club (WM-69, WM-74). SEA-012 tests the strict part: on matchday 1 every other
  club's lineup and every result between two other clubs is unchanged; through matchday 19 every
  other club whose clones' current values, condition and injuries are unchanged fields the same
  lineup, and every result between two such clubs is unchanged on every matchday with equal league
  means. Measured on 5 seeds with a fixed 5-3-2: 16 of 1,710 results between other clubs differ over
  a season, and 25 of 855 first-half lineups.
- Querying the world never consumes randomness: queries derive streams without storing them.
- Publishing a newspaper issue draws only from `'press'`, so the newspaper changes no
  result, injury, value or pick; every other stream draws the same numbers with or without it.
- A user negotiation leaves the value walk untouched: market-value draws are keyed by clone and step,
  and reservation draws by season, window, buyer and clone, so opening or abandoning a negotiation
  shifts no other clone's value and no other negotiation's reservation price, and walking away and
  opening again in the same window meets the same figures.
- Inserting a new draw in one purpose cannot shift another purpose. Ratings (WM-68) draw nothing:
  they read the events of the match. A stop or a substitution changes the match only from the next
  minute, because each minute opens its own stream; two copies of a match at one minute draw the same
  numbers, which gives the paired measures of WM-164…WM-166.

### 6.4 Sampling methods

- Poisson goals by **inversion** (accumulate the CDF until it exceeds one uniform). With the same
  uniform, a higher λ never yields fewer goals; the paired slider comparison relies on this. In the
  WM-27 draw, the side whose λ rises keeps that property: its own Poisson part and the shared count
  both rise or stay. The distribution is the one WM-27 specifies; only the sampling method is fixed
  here.
- Discrete tables (WM-32 durations, WM-36 retirement) by one uniform against cumulative
  probabilities in table order, then `int()` inside a range.
- Weighted DNA sampling (WM-14) scans `dnaIdsByRole` in ascending id order.

### 6.5 Canonical serialization, worldHash and forbidden APIs

- `canonicalJson(value)` (`hash.ts`): object keys sorted by UTF-16 code unit, arrays in order,
  numbers via ECMAScript `Number.prototype.toString` (shortest round-trip, specified exactly), and a
  thrown error on `NaN`, `±Infinity`, `undefined`, functions, `Map`, `Set` and typed arrays (the
  codec converts typed arrays to integer arrays first).
- `worldHash(world) = hash128(canonicalJson(encodeWorld(world)))`, 32 hex characters. The journal
  and `Derived` are excluded. `hash128` is the same `cyrb128` function used for seeding; it detects
  differences, it is not a security hash.
- Floating-point scope (DEC-11): `+ − × ÷` and `Math.sqrt` are exact IEEE-754 operations in every
  engine, but `Math.exp`, `Math.log`, `Math.pow`, `Math.cos` are implementation-approximated by the
  ECMAScript specification. The game runs on V8 everywhere (Node 24 for the harness and tests, Chromium for
  Playwright, Android System WebView for the app), so results are reproducible across those. Every
  transcendental call goes through `math.ts`, which a portable implementation can replace if iOS
  (JavaScriptCore) joins.
- Forbidden in `packages/engine/src` (checked by `scripts/check-layers.ts`): `Math.random`,
  `Date`, `performance`, `crypto`, `setTimeout`, `setInterval`, `queueMicrotask`, `fetch`,
  `XMLHttpRequest`, `self`, `window`, `document`, `globalThis`, `process`, `require`, `Intl`,
  `toLocaleString`, `localeCompare`, any `node:` import; `Math.exp|log|pow|cos|sin|sqrt` and the `**`
  operator outside `math.ts`. A test plants `Math.random` in a fixture and requires the
  check to fail.

---

## 7. Career calendar as a state machine

`packages/engine/src/career.ts`.

### 7.1 Phases

```ts
type Phase =
  | { kind: 'draft'; draft: DraftState }               // season-1 draft by role, user picks on its turns (WM-16)
  | { kind: 'summer-window'; day: number }             // 1…21; the last is the deadline day (WM-91)
  | { kind: 'matchday'; next: number }                 // ready to play matchday `next`
  | { kind: 'cup-day'; date: number }                  // the day of the user's cup match (WM-262): the matchday it follows, 39 for the continental finals
  | { kind: 'winter-window'; day: number }             // 1…10, after matchday 19 (WM-91)
  | { kind: 'season-end'; stage: SeasonEndStage }

type SeasonEndStage =
  | { name: 'summary' }                                // final table, awards, merit share paid, popularity updated
  | { name: 'youth-draft'; draft: YouthDraftState }    // after rollover and intake
```

`createCareer` gives every club its ex-players (WM-144), samples the pool, creates its clones, fills
every club's 18 (WM-16, DEC-64) and runs the draft by role for AI clubs up to the user's first turn; the career starts in the `draft`
phase (WM-16). After the last pick the leftovers
become free agents, the academy is seeded (WM-15) and the season-1 positions are drawn (WM-34); the
phase moves to `summer-window` day 1. The user's club has no season-end upkeep stage: its squad is
checked when the summer window closes (WM-91, GQ-3).

`matchdayOf(phase)` (`fixtures.ts`) is the league matchday a phase belongs to: `next` on a matchday, the
date on a cup day, 38 for date 39, `null` elsewhere. The talks' periods, the market's, the pre-contracts, the
newspaper's issue and the checks of a loaded world read it, so a cup day counts as its matchday.

### 7.2 Transitions

| From | Command | Guard | Effect | To |
| --- | --- | --- | --- | --- |
| — | `createCareer(pack, { seed, userClubId })` | club in the league | pool, clones, AI picks up to the user's first turn (WM-12…WM-16) | draft |
| — | `createCareer(pack, { seed, league, userClubId, clubs })` | league 0–3; club among that league's 40 in `careerWorld(pack, seed)` | the four-league world: ex-players, pool, every club's 18, AI picks up to the user's first turn (WM-124…WM-126, WM-144, WM-16) | draft |
| draft | `redraw-squad` | user's turn in the first round, before the user's first pick; four-league world | the user's 18 drawn again; the other clubs' clones stay (WM-220) | draft |
| draft | `draft-pick` / `auto-draft-pick` | user's turn; the clone is free, eligible and of the round's role | the user's pick, then AI picks to the next user turn (WM-16) | draft, or summer-window day 1 after the last pick |
| draft | `auto-complete-draft` | — | every remaining user pick by the AI rule, the AI picks between them (WM-16) | summer-window day 1 |
| draft (ended) | — automatic inside the last pick | — | free agents, academy seed, season-1 contracts and economy, season-1 positions, the user's friendlies in a four-league world (WM-12, WM-15, WM-85, WM-103…WM-105, WM-34, WM-214) | summer-window day 1 |
| window day d | `release-clone` | the clone is the user's and in no open negotiation; an eligible one leaves 22 and its role's minimum (GQ-2) | the WM-88 cost; a free agent, or an academy clone discarded into the cooldown | same day |
| window day d, matchday n, cup-day | `end-loan` | the clone is on loan at the user's club; an eligible one leaves the borrower 22 and its role's minimum, its pending departures counted (WM-41); the cost is within the borrower's budget | the owner is paid the borrower's share for the league matchdays left on the fees ledger lines; the clone returns at once with his matches at his owner, a shirt and a `loan-return` item; purchase talks go on | same phase |
| window day d | negotiation commands (§8.2) | §8.3 checks, WM-99 order | the user's offers, counters, acceptances and walk-aways; replies come on day d+1 (WM-91) | same day |
| summer-window day d < last | `advance-window-day` | no decision waits for the user (GQ-9, §7.3; a contract in its last season is none) | the day's friendly, when unplayed, simulated first (WM-219, DEC-69); every open negotiation whose turn is the AI party's answers once, oldest first, as day d+1; AI renewals (day 1) and AI openings in seeded club order; market values move (WM-91, WM-107, WM-109…WM-111) | summer-window day d+1 |
| summer-window day 7, 14 or 20 | `play-friendly` | the day's friendly is unplayed | the friendly as a cup match on competition 14: ratings, form, condition, the values learned on slots, injuries; experience kept in `friendlyXp` until the next matchday; no statistic, no card; the two clubs' clones recover once (WM-214…WM-219, DEC-69) | same day |
| summer-window friendly day | `watch-friendly` | the user's club's friendly of the day is played (else `own-friendly-first`); the friendly is of two other clubs, of today, played by the day, and no match is open (else `not-watchable`) | nothing in the world: the friendly from its kick-off snapshot (the contexts the day played it from) followed in watch mode, no stop, only `advance-match` and `finish-match` accepted (else `watch-only`), its result the day's (FRI-016) | same day |
| summer-window last day | `advance-window-day` | no decision waits for the user; the user's squad meets WM-41 (GQ-3) | every negotiation still open closes `deadline` and the window's market ends (WM-91); `startSeason`: strength means and slider means fixed (WM-17, WM-54) | matchday 1 |
| matchday n | `play-matchday` | user lineup valid | the matchday's fixtures (WM-34), ratings, stats and experience (WM-68, WM-69), match loads, training injuries, recovery (WM-25…WM-33, WM-79), tickets, media instalments, running costs and wages (WM-87, WM-100…WM-102), market values move (WM-107), then development and the `Derived` rebuild at the new season point with `stars-changed` events (WM-70…WM-74, WM-123); then the user's open renewal talks waiting on the clone answer as day n (WM-98), and after the last matchday every open talk closes `deadline` | matchday n+1; after matchday 19 the winter break (WM-79), then winter-window day 1; after the last, season-end summary |
| matchday n, the user's club playing a cup match after it | `play-matchday` | user lineup valid | the matchday's fixtures, ratings, match loads, injuries; the date's cup matches drawn and the recovery before them (WM-132); the experience kept in `cupDay`; no money, value, development or talk (WM-262) | cup-day of that date |
| cup-day | `play-cup-day` | user lineup valid for the cup (WM-263) | the date's cup matches and the half-week after them, then, when no later date of the matchday stops the user, the close: what `play-matchday` does from the tickets on (§9.9) | cup-day of date 39 after date 38 when his club plays both finals; otherwise as `play-matchday` |
| winter-window day d | `advance-window-day` | no decision waits for the user | as summer; after the deadline day | winter-window day d+1, then matchday 20 |
| season-end summary | `continue` | — | rollover: season stats reset, condition reset, ageing, injury carry-over, retirement, cooldown, free-agent count, ledgers reset, contract expiry, intake (WM-79, WM-5, WM-123, WM-33, WM-36, WM-40, WM-89, WM-37) | season-end youth-draft |
| youth-draft | `draft-youth` / `auto-draft-youth` | user's turn | user pick, then AI picks to the next user turn (WM-38, WM-39) | youth-draft, or new season when the draft ends |
| youth-draft (ended) | — automatic inside the last pick | — | undrafted prospects discarded into the WM-40 cooldown (GQ-1); AI upkeep (WM-42) | new season |
| new season | — automatic | — | fixtures shuffle (WM-34), market window opened | summer-window day 1 |

The merit share of media rights (WM-100) is paid and each club's popularity takes its trophy steps (WM-104) on entering
`summary`, before rollover, so the summary screen shows the season's final budgets and popularity. Its clubs' table
shows each club's merit share, its popularity share of the season (paid with the matchdays) and its popularity before
and after, under one line saying how each share is paid.

The four-league world adds cup dates to `play-matchday` and the `cup-day` of the user's cup match (§19.2), promotion, relegation, exits,
entries and the entry draft to the rollover (§19.3), and the sacking and job offers (§19.4).

A match the user follows keeps the `matchday` or `cup-day` phase open until it ends (§8.2, DEC-26):

| From | Command | Guard | Effect | To |
| --- | --- | --- | --- | --- |
| matchday n, or cup-day | `open-match` | user lineup valid for the match; the user's club plays on this date | the date's other matches played to the end, the user's match at kick-off | same phase, match open |
| match open | `advance-match` | the minute is ahead of the match and within its end (90, 120 in a cup tie); no injury stop waits (`injury-waits`) | closes any stop (records the changes made at it, and an injured clone still on the sheet leaves his side a clone short) and plays to the end of that minute and its added minutes; stops earlier after a minute with an injury or sending-off of a user's clone, at the end of the first half's added time, and before extra time in a cup tie level after 90 (WM-160) | match open, or match ended: the date's results written, then what follows them |
| match open | `stop-match` | not already stopped (`already-stopped`) | the stop of WM-160 at the current minute | match open, stopped |
| match open, stopped | `substitute`, `set-tactics` | a substitution left, a change called and not yet made counting as one, the clones legal and in no called change (WM-161); `inId` null only for an injured clone's empty slot | At the user's own stop the change is called and made at the first stoppage of play after the next action, at any other stop from the next minute; sliders for this match only | match open, stopped |
| match open, stopped | `withdraw-substitution` | a change of the user's called and not yet made, named by its substitute (`withdrawal-invalid` otherwise) | the change taken back, its substitution free again | match open, stopped |
| match open, stopped | `take-back-change` | a change made at once at this stop, named by its substitute while he is on the pitch or by the injured clone played short (`take-back-invalid` otherwise) | the clone who left back on his place, or the injured clone waiting again; the substitute back on the bench and the substitution free; the match as if the change was not made | match open, stopped |
| match open, stopped | `set-match-lineup` | a formation of WM-18; `slots`, when given, its slots in any order, the keeper's on any place (`match-lineup-invalid` otherwise) | the formation and each place's slot from the next minute, no draw; without `slots` the places carried by WM-24's rule | match open, stopped |
| match open | `finish-match` | — | plays to the end with no stops, injured clones replaced as AI clubs do (WM-162) | match ended |
| match open, in the first half | `finish-half` | the first half not played (`minute-behind`) | the match screen's End to half-time: fills a place an injury stop that waits left short, then plays the rest of the first half as `finish-match` plays, with no stops and an injured clone of the user's replaced as AI clubs do (WM-162), then the half-time stop with the user's side his again | match open, stopped |
| match ended | — automatic | — | the rest of `play-matchday`, or on a cup-day of `play-cup-day` | as `play-matchday` or `play-cup-day` |

The rollover order: season stats reset and condition set to 100 (WM-79) → age +1 with
the matchday count back to 0, which leaves every curve age and current value as after matchday 38
(WM-123), and injury counters reduced (WM-33) → retirement draws after ageing (WM-36) →
retired DNA enter cooldown (WM-40) → free-agent counters +1 → season number +1 and expired
cooldowns released → new ledgers → contract expiry into free agency (WM-89) → intake (WM-37) →
youth draft in reverse order of the final table (WM-38), academy contracts (WM-86) → undrafted
prospects discarded (WM-38, WM-40) → AI squad upkeep with release costs (WM-42, WM-88).

### 7.3 Decisions (points where the engine waits)

```ts
type Decision =
  | { kind: 'negotiation-reply'; negotiationId: NegotiationId }     // WM-92; a negotiation waits for the user (an AI offer for the user's clone, or a counter)
  | { kind: 'choose-coach' }                                        // WM-233: the user's manager retired; advance-window-day refuses pending-decisions until the pick
  | { kind: 'lineup-invalid'; problems: LineupProblem[] }           // blocks play-matchday, play-cup-day and open-match
  | { kind: 'youth-pick'; round: number; pick: number }             // WM-38; season-end
  | { kind: 'draft-pick'; round: number; role: Role; pick: number } // WM-16; season-1 draft, round from 0, pick the turn in the round
  | { kind: 'squad-illegal'; problems: SquadProblem[] }             // WM-41, WM-91; blocks the last summer day
  | { kind: 'squad-short'; role: Role; short: number }              // WM-185: fewer than 11 available for the next match; blocks play-matchday, play-cup-day and open-match
  | { kind: 'purchases-over-budget'; negotiationIds: NegotiationId[] } // WM-311: the user's agreed purchases his budget does not cover together, one for the group
  | { kind: 'wait-request'; negotiationId: NegotiationId }           // WM-311: an AI buyer asks the user to wait for the money
  | { kind: 'sale-order'; matchdaysLeft: number; cloneIds: CloneId[] } // WM-241: the Accord's order on the user's club; the clones it may sell, by market value
function pendingDecisions(session: Session): Decision[]             // derived, never stored
```

`advance-window-day`,
`play-matchday`, `play-cup-day`, `open-match` and `continue` are rejected `pending-decisions` while any decision waits, except
`lineup-invalid`, `squad-short` and `squad-illegal`, which keep their own codes. Every decision has an answer the engine always
accepts: `walk-away` for a negotiation reply, `settle-purchases` with nothing to buy, `answer-wait`, `decline-offer` for a job offer, the auto picks for the
drafts, `auto-pick-lineup` and `auto-sign-emergency`, the next manager's pick, and `choose-forced-sale` with any clone the
sale order lists (WM-241). AI events keep running inside the advancing
command. A contract in its last season is no decision and
`let-go` is no command; renewal talks open from the player's card on any window day or matchday (WM-98), and the renewal notice
is a news item (§12.9). A renewal reply waiting on the user is a `negotiation-reply` and blocks as any other.

Decisions are computed from state (negotiations whose `turn` is the user's in `market.negotiations`,
the lineup check, the draft cursors, the squad check on the last summer day), so they cannot drift
from the world. On a window day the negotiation replies come first, oldest first, then the squad
check on the last summer day. On a matchday `squad-short` comes before `lineup-invalid`: the user's club
with fewer than 11 clones available for the league, academy included, signs one free agent a command (`sign-emergency`, or
`auto-sign-emergency` for WM-185's choice) until 11 are; the decision is not raised while the club's market is blocked (budget
below 0, WM-90, or no free agent left), and `play-matchday` then promotes a new academy clone for each place (WM-185). The
harness (WM-114) never gets the decision and signs as an AI club. On a cup day both decisions read the cup's suspensions in place of
the league's (WM-263), and with its market blocked the user's club promotes at `play-cup-day`. Low condition is never a
decision: the user sees it before every matchday (WM-9) and the engine does not wait for it. Pacing commands (`advance-window-day`,
`play-matchday`, `play-cup-day`, `continue`) are user-driven too: the engine never crosses a phase boundary on its
own.

### 7.4 Simulate-to

`nextStep(session, target, beforeMatch?): Command | { stop: StopReason }` returns the next primitive command
toward `target` (`'next-window' | 'window-end' | 'season-end' | 'next-decision' | { matchday }`) or why it stops (a
pending decision, the target reached, the user's match next). `'next-window'` is reached when a window phase is current, so
from a matchday it runs to the next window's first day; `'window-end'` passes a current window's days and is reached when the
window has closed (the next phase, a matchday or a cup day, nothing of it played), and at once in any other phase. The Simulate to
sheet offers `'window-end'`, labelled End of the window, while a window is current, and `'next-window'`, labelled Next window,
otherwise. `{ matchday: n }` (1…38) is reached when league matchday
n is the next to play or behind; the loop passes the window days and the matchdays before it, with
the cup dates assigned to them, and stops before n is played; from the season's end stages it is
reached at once. On a cup day a matchday up to its own is reached, and any other target gives `play-cup-day`. At the season-end summary every target stops with `target-reached`; the new season begins only with a `continue` from the user, never from a Simulate-to run. The worker's decoder refuses a matchday off 1…38. The worker host loops `nextStep` → `applyCommand` and yields to its
event loop between steps (§11.5), so a cancel request is honoured between matchdays. The journal
records the primitive commands, so a replay never depends on the simulate loop. When the user's
lineup becomes invalid during the loop, the loop stops with `lineup-invalid` (GQ-6); low condition
does not stop it. In the `draft` phase `nextStep` returns `{ stop: 'decision' }` on the user's turn;
the harness answers with `auto-complete-draft`.

After each step the host pushes the day
the step passed and the user's division as the step left it (§11.5): its table, its last matchday's results and each club's
places gained or lost since the matchday before. The Home shows them in place of its body while the run is on (§12.9). The
round rides on the step's own push, built between `applyCommand` and the yield; a query sent on a push would be answered only
at the next yield, after the next step, so its table would run one step ahead of the results beside it.

The app's `simulate-to` carries `parts`, the parts of WM-257 the manager chooses during the run, and `talks`, whether he answers
the bids and the talks too (WM-259). For a career with a club the host opens the run with the command `simulation-start { parts }`,
which keeps the user's lineup, sliders and takers in `World.simulation`, and closes it before every answer with `simulation-end`,
which gives each part back; the two are the host's, and the decoder refuses them from the app. A run whose first step already stops
opens nothing. A save made during a run (the app closed on the way) is closed the same way when it resumes. With `talks` the steps
are `autopilotStep`'s, otherwise `nextStep`'s, which stop on every decision. The sheet offers the end of the window in play or the
next window up to matchday 19, and the season's end; after the winter window the season's end alone. It does not offer
`'next-decision'`, which stays a target of the engine and of the worker.

With `beforeMatch` true, which the host passes for `'next-decision'` alone, that target stops with `'match'` before each match of the user's club, on every step, the
first included: a league matchday with his fixture, a cup day (§19.2), and a summer window day whose
friendly of his is unplayed (`userMatchNext`). Next decision therefore never plays a match of his: a run started in front of his
match applies no command and stops at once. The game opens that match's pre-match on the stop,
where Watch or Result only plays it, and the next run goes on to the stop before his following match.
A decision still stops first, and once answered the next run stops before his match. The other
targets, a career without a club, the harness that plays his club (WM-114), the bench and `make
balance` play through his matches; a caller that passes no `beforeMatch` does too. The stop adds no
command, so the journal and the results are those of the same commands driven by any other target.

The worker host drives a run with `talks` with `autopilotStep(session, first, target): Command | { stop: StopReason }`
(`packages/engine/src/autopilot.ts`) in place of `nextStep`. It returns `advance-window-day`, `play-matchday`, `play-cup-day` or, on the user's
turn in the youth draft, `auto-draft-youth`, each with the mark `autopilot`: `'start'` on the run's first step, `'on'` after it.
It stops with `decision` on `choose-coach`, `job-offer` and `draft-pick`, and with `target-reached` at the summary; without a club
it returns `nextStep`'s step, unmarked. While `applyCommand` runs a marked command it sets `Session.autopilot`, which leaves the
three parts of WM-257 to the manager, lets the day's and the matchday's talks answer for the user's club, and lets
`advance-window-day`, `play-matchday` and `play-cup-day` pass the other decisions. The mark is in the journal, so a replay gives the same world. Only
the host sets it: the decoder refuses it from the app (§11.4). `nextStep(session, 'season-end')` stops on every decision as before.
The run's report is `World.managerReport` (`manager-report.ts`), read by the `newspaper` query as `report`. A command marked
`'start'` opens a new one; an unmarked `advance-window-day`, `play-matchday`, `play-cup-day`, `open-match` or `play-friendly` deletes it.

---

## 8. Engine API

`packages/engine/src/api.ts`, `commands.ts`, `queries.ts`, `events.ts`. Exported from `@football-reborn/engine`.

### 8.1 Entry points

```ts
function buildPackIndex(pack: RuntimePack, fingerprint: string): PackIndex
type CareerOptions =                                                    // the 20-club fixture, or the four-league world
  | ({ seed: string; userClubId: ClubId } & UserCoachOptions)
  | ({ seed: string; league: LeagueId; userClubId: ClubId; clubs: AlmanacClubs } & UserCoachOptions)   // clubs: clubs.json (WM-144)
interface UserCoachOptions { coach: number; firstName?: string }         // WM-233: any pack coach, required, and the first name typed
interface TestCareerOptions { boardKeepsUser?: boolean }                // tests only, part of both CareerOptions: the user's board never sacks him (WM-282, WM-283 skip his club); kept on the Session, never in the world or a save; the game never passes it
function careerWorld(pack: PackIndex, seed: string): WorldShape                     // the world New Career shows (WM-125)
function createCareer(pack: PackIndex, opts: CareerOptions): Session | { error: CareerError }   // phase 'draft'
type CareerError = 'unknown-club' | 'unknown-league' | 'unknown-coach' | 'invalid-first-name'
function userManagerFor(pack: PackIndex, seed: string, coachId: number, firstName?: string, season?: Season, generation?: number): UserManager | { error: CareerError }   // WM-233
function userCoachFirstName(pack: PackIndex, seed: string, n: number, season?: Season): string   // the n-th offered first name, stream(seed, 'user-coach-name', season, n)
function freeCoaches(world: World, pack: PackIndex): number[]                       // the pack coaches of no living clone (WM-14), ascending id
function firstNameError(name: string): string | null                                 // WM-233's first-name rule, a reason or null
function applyCommand(session: Session, cmd: Command): CommandResult
function runQuery<Q extends Query>(session: Session, q: Q): QueryResult<Q>
function nextStep(session: Session, target: SimulateTarget, beforeMatch?: boolean): Command | { stop: StopReason }   // StopReason adds 'match'; the stop holds on the first step
function pendingDecisions(session: Session): Decision[]
function worldHash(world: World): string
function encodeWorld(world: World): WorldJson
function decodeWorld(json: unknown, pack: PackIndex): { world: World } | { errors: WorldError[] }
function openSession(pack: PackIndex, world: World, journal: Command[]): Session       // rebuilds Derived
function replay(pack: PackIndex, opts: CareerOptions, journal: Command[]): Session
```

### 8.2 Commands

```ts
type Command =
  | { type: 'draft-pick'; cloneId: CloneId }                            // season-1 draft (WM-16)
  | { type: 'auto-draft-pick' }                                         // the AI choice for this pick
  | { type: 'auto-complete-draft' }                                     // the AI choice for every remaining user pick
  | { type: 'redraw-squad' }                                            // the user's 18 drawn again before the first pick (WM-220)
  | { type: 'set-lineup'; lineup: Lineup }
  | { type: 'auto-pick-lineup'; rotation: boolean }                     // WM-24; rotation applies the WM-75 policy
  | { type: 'set-tactics'; tactics: Tactics }
  | { type: 'play-matchday' }                                           // the result-only path over every match of the date
  | { type: 'play-cup-day' }                                            // the same on the day of the user's cup match (WM-262)
  | { type: 'open-match' }                                              // WM-160
  | { type: 'advance-match'; toMinute: number }                         // to the end of that minute and its added minutes, or the next stop
  | { type: 'stop-match' }                                              // a stop at the current minute
  | { type: 'substitute'; outId: CloneId; inId: CloneId | null }         // during a stop (WM-161); null plays an injured clone's side short
  | { type: 'withdraw-substitution'; inId: CloneId }                    // during a stop, a change called and not yet made
  | { type: 'take-back-change'; cloneId: CloneId }                      // during a stop, a change made at once there, by its substitute or the clone played short
  | { type: 'set-match-lineup'; formation: FormationId; slots?: Slot[] } // during a stop (WM-160); slots by place, the keeper's on any place
  | { type: 'finish-match' }                                            // the Result button
  | { type: 'finish-half' }                                             // End to half-time: the rest of the first half as result only, then its stop
  | { type: 'advance-window-day' }                                      // WM-91
  | { type: 'play-friendly' }                                           // today's friendly to its result (WM-218)
  | { type: 'watch-friendly'; index: number }                          // today's friendly of two other clubs followed in watch mode
  | { type: 'open-negotiation'; cloneId: CloneId; feeK?: number; wageK?: number; years?: number }
                                                                        // purchase: feeK; free agent or own expiring clone: wageK and years (WM-92, WM-98)
  | { type: 'counter'; negotiationId: NegotiationId; feeK?: number; wageK?: number; years?: number }
                                                                        // a new offer as buyer, or a counter as seller of an AI bid (WM-93, WM-97)
  | { type: 'accept'; negotiationId: NegotiationId; wait?: boolean }    // accept the other party's last offer or counter; WM-311: wait asks the seller to wait for the money
  | { type: 'walk-away'; negotiationId: NegotiationId }                 // close without a deal
  | { type: 'choose-coach'; coachId: number; firstName?: string }      // WM-233: the next manager; wrong-phase, unknown-coach, coach-alive, just-retired, invalid-first-name
  | { type: 'release-clone'; cloneId: CloneId }                         // WM-41 (GQ-2), cost WM-88
  | { type: 'end-loan'; cloneId: CloneId }                              // WM-270, WM-87: the borrower ends a loan early, paying the matchdays left
  | { type: 'continue' }                                                // season-end summary → rollover
  | { type: 'draft-youth'; cloneId: CloneId }
  | { type: 'auto-draft-youth' }
  | { type: 'set-takers'; takers: Takers }                              // WM-173; takers-invalid with the clone at fault
  | { type: 'sign-emergency'; cloneId: CloneId }                        // WM-185, at the squad-short decision; not-a-free-agent, not-missing-role
  | { type: 'auto-sign-emergency' }                                     // WM-185's choice for one place
  | { type: 'settle-purchases'; buy: NegotiationId[]; wait: NegotiationId[] } // WM-311: bought now, sellers asked to wait, the rest cancelled; unknown-negotiation, insufficient-budget
  | { type: 'answer-wait'; negotiationId: NegotiationId; yes: boolean } // WM-311: the user as seller answers a wait request
  | { type: 'choose-forced-sale'; cloneId: CloneId }                    // WM-241: the clone the Accord sells; no-sale-order, not-for-sale

type CommandResult =
  | { ok: true; events: EngineEvent[] }
  | { ok: false; rejection: Rejection }
interface Rejection { code: RejectionCode; cloneId?: CloneId; negotiationId?: NegotiationId; problems?: (LineupProblem | SquadProblem)[] }
type RejectionCode =
  | 'wrong-phase' | 'pending-decisions' | 'lineup-invalid' | 'invalid-tactics'
  | 'not-in-round' | 'not-a-prospect' | 'squad-illegal' | 'release-not-allowed'
  | 'match-open' | 'no-open-match' | 'minute-behind' | 'minute-past-end' | 'not-in-a-stop' | 'substitution-invalid'
  | 'match-lineup-invalid'
  | 'withdrawal-invalid'                                                  // withdraw-substitution names no called change
  | 'take-back-invalid'                                                   // take-back-change names no change of this stop that can be taken back
  | 'already-stopped' | 'injury-waits'                                  // stop-match during a stop; advance-match while an injury stop waits
  | 'takers-invalid' | 'squad-short' | 'not-a-free-agent' | 'not-missing-role'
  | 'no-sale-order' | 'not-for-sale'                                    // WM-241
  | 'own-friendly-first' | 'not-watchable' | 'watch-only'              // watch-friendly before the user's own; a friendly not open to watch; a change during a watch
  | 'no-record'                                                         // match-record for a match whose record the session does not hold
  | 'not-played'                                                       // match-result for an unplayed or unknown league fixture or cup tie
  | NegotiationRejection                                                // WM-99 reasons, `not-your-turn` among them
```

Every `RejectionCode` has a catalogue entry `rejection.<code>` in `game/src/i18n/en.ts` (checked by
`game/test/i18n.test.ts`).

The four-league world adds `accept-offer` and `decline-offer` and the rejections `no-club` and
`unknown-offer` (§19.5).

The negotiation commands: `open-negotiation` carries `feeK` for a purchase, and `wageK` with
`years` for a free agent or a renewal; a renewal opens only for an own clone in the last season of
its contract, and any other own clone is `own-clone`. `counter` carries `feeK` in the fee stage and
`wageK` with `years` in personal terms. `accept` agrees the fee at the seller's counter, or completes
the deal at the clone's ask for the length last offered (its preferred length before any offer).
`walk-away` fails only on `window-closed`, `unknown-negotiation`, `not-your-turn` and
`negotiation-closed`. A `release-clone` of a clone in an open negotiation is `release-not-allowed`, so a
renewal in progress is walked away from before the release. An `end-loan` of a clone not on loan at the user's
club is `not-on-loan-here`; one that would leave the borrower below a WM-41 minimum is `release-not-allowed`,
and one whose cost is above the borrower's budget is `insufficient-budget`.

DEC-26 adds a match that pauses. `play-matchday` and, on a cup day, `play-cup-day` stay the result-only path: each plays every match to
the end and replaces an injured user clone as WM-162 does. `open-match` plays the date's other
matches at once, because they do not depend on the user, and their goals are shown by the minute
(`goalMinutes`); no result of the date is written until the user's match ends. While the match is open
every other mutation is rejected `match-open`, and `set-tactics` outside a stop `not-in-a-stop` (`CAR-038`); at a stop it sets the sliders for this match only. A minute behind the match is rejected `minute-behind`, a minute past its end
`minute-past-end`, a substitution or a slider change outside a stop `not-in-a-stop`, and a clone WM-161
does not allow `substitution-invalid`; a `withdraw-substitution` naming no change called is rejected
`withdrawal-invalid`, and a `take-back-change` naming no change made at once at this stop `take-back-invalid`. The commands enter the journal, so a followed match replays
(§9.15): `Session.match` is never saved and is rebuilt by replaying them. An injury of a user's clone leaves
its side short to the end of the minute; the stop then waits for a substitution or `inId` null, which plays
short. With no substitution that can bring a clone on (made and called together at 3, or an empty bench) the stop does not wait,
lists the injured clone, and the next `advance-match` leaves his side a clone short. A change made at once at a stop is recorded when play
restarts, so `take-back-change` drops it whole. `finish-match` fills such a slot as WM-162 does. The match screen's End plays on with `finish-half` to half-time or `finish-match` to the end, so a match ended with End gives the world of the same match simulated (`MAT-131`). When the league match ends and the user's club
plays a cup match on the date, the career stops on the cup day (§7.1, WM-262), and `open-match` there opens that match: a followed
date shows one match. `nextStep` answers `finish-match` while a match is open. The protocol carries the commands (`PRT-012`, `PRT-018`, `PRT-019`).

### 8.3 Validate, then apply (T3)

Each command has a handler pair in `commands.ts`:

```ts
interface Handler<C extends Command, P> {
  validate(session: Session, cmd: C): Rejection | { plan: P }   // reads only; no mutation
  apply(session: Session, plan: P): EngineEvent[]                // mutates; cannot fail on a valid plan
}
```

- `applyCommand` runs `validate` first. A rejection returns before any write, so the world, the
  journal, `Derived` and `version` are untouched. `api.security.ts` asserts `worldHash`,
  `journal.length` and `version` before and after every rejected command.
- `validate` computes everything `apply` needs (`plan`): the lineup to store, the negotiation step to
  record, the deal to complete. `apply` contains no checks that can fail, so a valid command is applied whole.
- Amounts and ids reach the engine already typed (the worker decoder checks types, §11.4), but the
  engine re-checks domain ranges (`invalid-amount`, `invalid-length`, `unknown-negotiation`, unknown
  ids), because `api.ts` is also called by the harness and the tests. A counter sent when the
  negotiation waits for the other party, or a second answer on the same day, is `not-your-turn`
  (WM-99).
- An exception during `apply` is a bug, not a rejection: the worker host discards the session, pushes `fault`
  (`engine-fault/exception`) and opens the career's last save in its place (§13.4, DEC-9).

### 8.4 Mutation strategy (DEC-9)

The world is one mutable object owned by the worker. Reasons:

- A matchday touches one result per fixture, the injury state of every starter and every injured clone's counter;
  copying a world of 800 clones per command buys nothing the validate/apply split does not already
  give.
- Immutable updates would need either a structural-sharing dependency (Immer) or hand-written
  copies of nested records, both larger than the validation they replace.
- Determinism does not need immutability: the RNG is keyed (§6.3) and the journal replays from the
  seed.

Accepted commands are appended to `session.journal` after `apply`. `replay()` re-runs a journal
from `createCareer` and is the reproduction tool for bug reports and the golden-save test (SAV-010).

### 8.5 Events

```ts
type EngineEvent =
  | { type: 'phase-changed'; phase: Phase }
  | { type: 'matchday-played'; season: Season; matchday: number; division: DivisionId; fixtures: FixtureIndex[] }   // one per division, in DivisionId order
  | { type: 'match-opened'; competition: Competition; fixture: FixtureIndex }
  | { type: 'match-stopped'; competition: Competition; fixture: FixtureIndex; minute: number; plus: number; cause: StopCause; cloneId: CloneId | null }   // WM-160
  | { type: 'match-ended'; competition: Competition; fixture: FixtureIndex }
  | { type: 'injury'; cloneId: CloneId; clubId: ClubId; matchdays: number; cause: 'match' | 'training' }
  | { type: 'friendly-played'; season: Season; day: number; opponentId: ClubId; home: boolean }   // the result is in SeasonState.friendlies
  | { type: 'decision-required'; decision: Decision }
  | { type: 'transfer-news'; item: TransferNews; arrival?: true }                  // every completed deal, release and expiry (WM-113); arrival: G367 later-joining deal arrives
  | { type: 'negotiation-updated'; negotiationId: NegotiationId; status: 'opened' | 'countered' | 'agreed-fee' | 'completed' | 'closed' }   // user's club only
  | { type: 'merit-paid'; clubId: ClubId; amountK: number }                        // WM-100
  | { type: 'attendance'; fixture: FixtureIndex; clubId: ClubId; attendance: number; capacity: number }   // WM-101: the user's club's home league match, after its matchday's money
  | { type: 'season-ended'; season: Season; championId: ClubId }                   // the champion of the user's division
  | { type: 'clone-retired'; cloneId: CloneId; dnaId: DnaId; returnsSeason: Season }
  | { type: 'youth-drafted'; cloneId: CloneId; clubId: ClubId; round: number; pick: number }
  | { type: 'draft-picked'; cloneId: CloneId; clubId: ClubId; round: number; pick: number
      reveal: 1 | 2 | 3 | null }                                                  // reveal the user's pick of stature 6, 6.5 or 7 (DEC-37), null otherwise
  | { type: 'squad-redrawn'; clubId: ClubId; cloneIds: CloneId[] }               // WM-220: the user's 18 as they came, the ex-players first
  | { type: 'stars-changed'; cloneId: CloneId; clubId: ClubId | null; category: VisibleCategory; from: Stars; to: Stars }   // WM-74
  | { type: 'issue-published'; key: IssueKey }                                     // a newspaper issue (§9.17)
  | { type: 'moment'; moment: Moment }                                            // a moment of the user's club decided on this league matchday (§9.9b)
```

Events carry ids and match facts only, never ability values. The host turns them into push
messages; the P3 allow-list (§10) covers event payloads too.

### 8.6 Queries

```ts
type Query =
  | { type: 'clubs' }                                  // ClubListView: the league, for New Career
  | { type: 'draft' }                                  // DraftView: round, role, quotas, picks so far
  | { type: 'draft-picks' }                            // DraftPicksView: every round's picks so far, read once by a screen resumed mid-draft
  | { type: 'career' }                                 // CareerView: season, phase, window day, user club, budget, next fixture, next cup match, last cup date, decisions, version, moments (§9.9b)
  | { type: 'squad'; clubId: ClubId; sort?: SquadSort; filter?: SquadFilter }   // SquadView
  | { type: 'clone'; cloneId: CloneId }                // CloneCardView
  | { type: 'lineup'; lineup?: Lineup }               // LineupView: formation, slots, starters, bench, problems, tactics, the formations;
                                                       // with `lineup` the view of that draft, draft true, validateLineup's
                                                       // problems, nothing written; a malformed draft is query-rejected invalid-lineup
  | { type: 'slot-candidates'; slotIndex: number }     // SlotCandidatesView
  | { type: 'standings' }                              // StandingsView
  | { type: 'fixtures'; matchday?: number }            // FixturesView
  | { type: 'scorers' }                                // ScorersView
  | { type: 'matchday-result'; matchday: number }      // MatchdayResultView: the league matchday, its gate on the cup day
  | { type: 'cup-day-result'; date: number }           // CupDayResultView: the cup date's matches in the user's league cup and the continental cups, his own in full
  | { type: 'match-result'; division: DivisionId; index: number }   // MatchResultView: a played league fixture's stored result, in full
  | { type: 'match-result'; cup: CupId; date: number; homeId: ClubId; awayId: ClubId }   // MatchResultView: a played cup tie's stored result, in full
  | { type: 'match-record'; competition: number; fixture: number }   // MatchRecordView: a match's result and its record from kick-off, for the
                                                     // date's matches the engine records (the day's friendlies, the user's division's fixtures, the user's matches)
  | { type: 'market'; filter: MarketFilter }           // MarketView: clones with market value, wage, contract years, listed flag; the open window (day, deadline day) or the next one, and the user's budget, wage bill, squad of 30 and open negotiations of 3
  | { type: 'negotiations' }                           // NegotiationsView: the user's open negotiations, last offers and counters; `ended`, this window's that ended, with how
  // CloneCardView.release, on the user's clone in a window: WM-88's cost and the minimum a refused release would break (GQ-2)
  // CloneCardView.signing, on a free agent of 16 or more in a window while the user has a club: his demand (wage, years)
  | { type: 'transfers'; window?: 'summer' | 'winter' | 'rollover'; season?: Season; clubId?: ClubId }   // TransfersView: the WM-113 records
  | { type: 'newspaper'; issue?: IssueKey }            // NewspaperView: the latest issue, or an archived one (§12.9)
  | { type: 'newspaper-archive' }                      // NewspaperArchiveView: this season's issues and earlier review issues
  | { type: 'finances'; clubId?: ClubId }              // FinancesView: revenue by source, wage bill, fees, budget; last season and the user's wage room
  | { type: 'club-kits'; clubId: ClubId }              // ClubKitsView: the club's home and away kits from the pack, as the match view's `kits`
  | { type: 'contracts' }                              // ContractsView: the user's contracts by end season, renewal candidates
  | { type: 'season-summary' }                         // SeasonSummaryView
  | { type: 'retirements' }                            // RetirementsView
  | { type: 'youth-draft' }                            // YouthDraftView
  | { type: 'history' }                                // HistoryView
  | { type: 'honours'; competition: Competition }      // HonoursView: a division's or cup's winners by season, titles by club and all-time scorers
  | { type: 'honours-table'; season: Season; division: DivisionId }   // HonoursTableView: a past season's final table
  | { type: 'user-seasons' }                           // UserSeasonsView: each manager the user had, the one at work first, with his seasons, trophies and best league finish
  | { type: 'legends'; text: string; who: 'players' | 'coaches' }   // LegendListView: search of the Almanac of the legends, those who played or who coached
  | { type: 'legend'; dnaId: DnaId }                   // LegendPageView: a legend and the clones of its DNA, its player and its coach part
  | { type: 'world-almanac'; text: string }            // WorldAlmanacView: search of the retired clones
  | { type: 'retired-clone'; cloneId: CloneId }        // RetiredCloneView: one record
type SquadSort = { key: 'age' | 'condition' | 'marketValue' | 'wage' | 'contractEnd' | VisibleCategory; dir: 'asc' | 'desc' }   // never an ability aggregate or a rating (P3)
```

Queries never mutate and never consume randomness. Each returns a view model from `views.ts`
(§10).

---

## 9. Per-module design

Each module lists its inputs, outputs, algorithm, the WM rules it implements, its invariants and
its failure modes. "Throws" means a programming error (an invariant broken by engine code);
user-facing failures are rejections (§8.3).

### 9.1 `constants.ts`

- **Content:** one exported object per WM rule, named by its ID, carrying exactly the values of
  `docs/world-model.md`, plus `LEAGUE_SIZE` re-exported from the contract.

```ts
export const WM2 = { min: …, mode: …, max: … } as const      // clone fidelity
export const WM5 = { physical: { f16: …, plateau: [… , …], decline: … }, … } as const
export const WM18 = { '4-4-2': ['GK', 'LDF', …], … } as const satisfies Record<FormationId, readonly Slot[]>
```

- **Rules:** a value appears once, here, with its rule ID beside it; no other module holds a
  gameplay literal. `constants.test.ts` parses `docs/world-model.md`, extracts every numeric value of
  the rules it can read mechanically (tables of WM-5, WM-18, WM-20, WM-21, WM-22, WM-28,
  WM-32, WM-36, WM-55, WM-106) and asserts equality, so the document and the module cannot diverge.
- **Failure mode:** a calibration changes a value here and in `docs/world-model.md` in the same
  commit; the test fails otherwise.

### 9.2 `rng.ts`, `hash.ts`, `math.ts`

- **Inputs:** seed string, key parts. **Outputs:** `Rng`, hashes.
- **Algorithm:** §6.1–§6.5.
- **Invariants:** `stream(s, …k)` yields the same sequence for the same arguments in any process;
  `next()` ∈ [0, 1); `poisson(λ)` is monotone in λ for a fixed stream position.
- **Failure modes:** `poisson` with λ ≤ 0 or non-finite throws; `canonicalJson` throws on
  non-serializable values (§6.5).

### 9.3 `clone.ts` — WM-2, WM-3, WM-4, WM-6, WM-7, WM-8, WM-145, WM-146

```ts
function createClone(dna: RuntimePlayer, args: { id: CloneId; birthSeason: Season; clubId: ClubId | null; seed: string; name: CloneName; birthYear?: number }): Clone
function nameClone(world: World, pack: PackIndex, dna: RuntimePlayer, id: CloneId): CloneName
```

1. `rng = stream(seed, 'clone', id)`.
2. `F = rng.triangular(WM2.min, WM2.mode, WM2.max)`.
3. For each sub-attribute `a` in ATTR order: `potential[a] = clampByte(round(DNA[a] × F × (1 + ε_a)))`
   with `ε_a = WM3.noise × (2 × rng.next() − 1)`, floor per WM-3.
4. `G` from the clone's own potential (WM-6 growth score); `R = clamp(WM6.base + WM6.perZ × z(G) + WM6.sd × rng.normal(), WM6.min, WM6.max)`.
5. `devShift` (WM-7) and `declineMult` (WM-8) from `z(G)`, `z(naturalFitness)` and `z(professionalism)`, each on
   the clones' scale: the WM mean and standard deviation × the mean fidelity of WM-2.
   `primeShift` (WM-188) and `longevityShift` (WM-189) from the DNA's `primeYear`, `careerEnd` and `playing`
   and the legend's `birthYear`, which `addClone` passes from the person; without `birthYear` both are 0.
6. Copy `role`, `mainPosition`, `otherPositions` (proficiency → `level`), `footedness` from the DNA
   (DEC-12). The almanac's reader takes the role from the main position's line (DM, MF and AM are midfielders), the
   file's own role only when the position is off the list; `decodeWorld` puts right a saved clone whose role disagrees.
7. `addClone` calls `nameClone` before `createClone`, for the pool, the academy seed and the intake
   alike: `stream(seed, 'clone-name', id).int(0, n − 1)` picks one of the n ids of `PackIndex.dnaIds`,
   whose `firstName` gives the clone its first word, split on whitespace so a hyphenated name stays whole
   (DEC-42), and a first word of exactly `El` keeps the word after it (DEC-44); `dnaCode` is the pack's for this DNA (DEC-38);
   `bank.generations[dna.id]` rises by 1 and gives the generation. The name draw has its own stream,
   so it shifts no other draw, and `createClone` stays a pure function.

- **Invariants:** every `potential[a]` within the WM-3 clamp; `R`, `devShift`, `declineMult` within
  their WM clamps; the DNA object is not modified (DEC-3); the same `(dna, id, seed, name)` yields an
  equal clone.
- **Failure modes:** a DNA missing a sub-attribute throws (the contract guarantees presence, T1).

### 9.4 `ageing.ts` — WM-4, WM-5, WM-6, WM-8, WM-71, WM-72, WM-123, WM-188…WM-190

```ts
function ageOf(clone: Clone, season: Season): number                       // season − birthSeason, the whole age
function seasonPoint(world: World): number                                 // WM-123: season + matchdays played / 38
function ageFactor(category: AgedCategory, age: number, c: { devShift: number; declineMult: number
                   growthYears: number; declineDelay: number; primeShift?: number; longevityShift?: number }, spared?: number): number
function spareDecline(dev: Development, from: number, to: number, later: number): void   // WM-190, one matchday from 30
function currentAttributes(clone: Clone, season: Season, out?: Uint8Array): Uint8Array   // season may be a season point
```

1. `ageFactor` implements the WM-5 curve: the smaller of the rising line at the effective age
   `age + devShift + growthYears − primeShift`, floored and capped at 1, and the declining line from
   `age − declineDelay − longevityShift`, its rate scaled by `declineMult`, with its floor; for the seven attributes of
   WM-190 the declining line also starts `spared` years later, `development.spared` of their category. A clone is created with
   `growthYears = declineDelay = 0`, and `applyDevelopment` (`development.ts`) moves both with each matchday played.
2. `currentAttributes`: Intangibles copy `potential` (WM-4); every other sub-attribute is
   `clampByte(round(potential × R × ageFactor(its category, age, …)))` (WM-6). With a season point
   the age is fractional and the curve reads it unrounded (WM-123).
3. `seasonPoint` counts the season's played results: 0 matchdays in the summer window, 19 in the
   winter window, 38 at season end; the rollover adds 1 to the season and returns the count to 0, so
   the point, and every curve age, is unchanged across it. On a cup day (§19.2) the matchday is not closed and is not counted. Every rule other than WM-5 reads the
   whole age `ageOf` (eligibility, retirement, the experience baseline, the youth bonus, load,
   injury and recovery terms).

- **Invariants:** `current ≤ potential` for every non-Intangible sub-attribute (factor ≤ 1, R ≤ 1),
  whatever the development state (Decision 3); `current` changes only when the season point or the
  development state changes, that is after a matchday; pure function of its inputs.
- **Use:** `Derived` caches `currentAttributes` at `seasonPoint(world)` for every living clone and
  rebuilds it at load and after every matchday (§9.6, §9.9a).

### 9.5 `visible.ts` — WM-1, WM-9, WM-10, WM-11

```ts
function categoryValue(current: Uint8Array, category: VisibleCategory): number    // mean of 10, exact (engine-internal)
function categoryStars(current: Uint8Array, category: VisibleCategory): Stars     // toStars(mean) (WM-1, WM-9)
function expectedGrowth(category: VisibleCategory, age: number): number          // 1 / the WM-5 factor with no shift up to 21, then 1 (WM-11)
function projectedValues(current: ArrayLike<number>, age: number): Float64Array    // current × expectedGrowth per visible category, at most 255 (WM-11)
```

- **Invariants:** no projected peak exists and no stream is drawn for one (WM-11); the projected
  values read the current values and the age alone, so `draftScore` (WM-10) reads no hidden value, and
  no view carries them (§10, DEC-88).
- `toStars` and `starMidpoint` live in `packages/contract/src/stars.ts`, the one definition of the star scale (WM-1).

### 9.6 `positions.ts`, `strength.ts`, `hungarian.ts`, `lineup.ts`, `derived.ts`, `coach.ts` — WM-17, WM-19…WM-24, WM-227…WM-230

```ts
function proficiency(clone: Clone, slot: Slot): 1 | 2 | 3 | 4                  // WM-19, DEC-6
function proficiencyFactor(level: 1 | 2 | 3 | 4): number                      // WM-20
function proficiencyFactorOf(clone: Clone, slot: Slot): number                // WM-20 with the levels learned (WM-193) and versatility on unlisted slots (WM-192)
function awkwardAt(clone: Clone, slot: Slot): boolean                         // WM-20: a proficiency value below 85, the band the Squad shows in red
function learningNeed(clone: Clone): number                                   // WM-193: minutes for one level
function learnsAt(clone: Clone, slot: Slot): boolean                          // WM-193: outfield clone, outfield slot, level below 3
function phaseRatings(current: Uint8Array): PhaseRatings                      // WM-21: attack, midfield, defence, goalkeeping
function slotValue(d: Derived, cloneId: CloneId, slot: Slot): number          // WM-21, cached
function teamPhases(d: Derived, lineup: Lineup): PhaseRatings                 // WM-22, line-count term
function offence(p: PhaseRatings): number; function resistance(p: PhaseRatings): number   // WM-23
function clubStrength(p: PhaseRatings, means: LeagueMeans): number            // s, WM-17
function validateLineup(world: World, clubId: ClubId, lineup: Lineup, competition?: Competition): LineupProblem[]   // WM-24: 11 distinct eligible clones; academy clones only for the open places; none suspended (WM-179); the league by default
function autoLineup(world: World, d: Derived, clubId: ClubId, means: LeagueMeans, opts: { rotation: boolean; competition?: Competition; manager?: ManagerTerms | null }): Lineup   // WM-24, WM-75, WM-179, WM-228, WM-230; the league by default
function formationLineups(world: World, d: Derived, clubId: ClubId, opts: { rotation: boolean; competition?: Competition; pool?: readonly Clone[]; manager?: ManagerTerms | null }): Lineup[]   // every formation's assignment, FORMATION_IDS order
function bestLineup(world: World, d: Derived, lineups: readonly Lineup[], means: LeagueMeans, manager?: ManagerTerms | null): Lineup   // WM-24, WM-228
function openingLineups(world: World, d: Derived, clubIds?: readonly ClubId[], competition?: Competition, managers?: Managers, formations?: (k: ClubId) => readonly Lineup[]): { means: LeagueMeans; lineups: Record<ClubId, Lineup> }   // matchday 1's auto-lineups and their means
// coach.ts: what a manager brings; every rule reads its neutral value at the user's club and at a club with none (DEC-78)
interface ManagerTerms { formations: readonly FormationId[]; develop: number; motivate: number }   // WM-227's formations, the preferred first, WM-226's two z values
type Managers = (clubId: ClubId) => ManagerTerms | null                       // NO_MANAGERS: none anywhere
function coachFormations(world: World, pack: PackIndex, coachId: CoachId): FormationId[]  // WM-227: the profile's stored formations (DEC-83, DEC-82), then era draws from stream(seed, 'coach-formation', coachId) until his count
function coachFormation(world: World, pack: PackIndex, coachId: CoachId): FormationId  // the first of coachFormations, his preferred
function managersOf(world: World, pack: PackIndex): Managers                   // every club's manager at once: the AI clubs' coach clones, the user's club's user manager (WM-233) with develop and motivate 0; null at an empty bench and at the user's club without one
function managerTerms(world: World, pack: PackIndex, clubId: ClubId): ManagerTerms | null
function managerChoice(m: ManagerTerms | null, best: FormationId, sBest: number, sHis: number): FormationId   // WM-228: his formation within 0.035 of s below the best
function youthBonus(m: ManagerTerms | null): number                           // WM-230: 6 × clamp(1 + 0.5 z_D, 0, 2); 6 with none
function coachTerm(m: ManagerTerms | null, formation: FormationId): number    // WM-229: 0.006 × (1 with one formation; 2/3 on the preferred, 1/2 on each other with several) + 0.002 z_M; 0 with none
function cardKey(competition: Competition): Competition                      // DEC-70: LEAGUE for a division, the cup itself otherwise
function isSuspended(clone: Clone, competition: Competition): boolean        // WM-179: a suspension still to serve there, under cardKey
function available(world: World, clubId: ClubId, competition?: Competition): Clone[]   // the club's clones not injured and not suspended there, academy included
function emergencySign(world: World, d: Derived, clubId: ClubId, competition: Competition): CloneId[]   // ai/transfers.ts, WM-185: the free agents signed
function solveAssignment(cost: Float64Array, rows: number, cols: number): Int32Array       // Hungarian, maximisation
```

1. Lines and sides come from the slot code (`GK`; DF/DM/MF/AM/FW; L/C/R). WM-19's fallback reads
   line distance and side; the footedness step applies to side slots.
2. `Derived` holds, at the world's season point (WM-123), `current` per clone, `phaseRatings` per
   clone, a `slotValue` table (clone × 16 slots) and the WM-78 body load. Current attributes change
   only after a matchday (WM-74), so the table is rebuilt there by `buildDerived(world)`. The
   listed levels are fixed per clone (DEC-12), but the minutes a clone plays below level 3 raise
   his level there (WM-193), so each rebuild re-reads every proficiency factor through
   `proficiencyFactorOf` with current values, phase ratings, slot values and load. The `draftScore`
   cache lasts until the next rebuild.
3. `autoLineup`: eligible = club clones of eligible age, not injured, not suspended in the match's
   competition, not in the academy (WM-24, WM-39, WM-179), completed by uninjured academy clones when
   fewer than 11 remain (WM-24); with `rotation`, clones below the WM-75 rest condition leave the candidate set while 11
   others remain; for each WM-18 formation build the candidates × 11 matrix of `slotValue ×
   matchFactor` (WM-80), plus the WM-75 youth bonus with `rotation`, lower each cell whose clone is
   `awkwardAt` the slot by 1 + 11 × the matrix's highest cell, solve the optimal assignment, which
   so fields the fewest Awkward clones and, among those assignments, the highest total,
   compute `s` from the effective phases; keep the best formation, ties to the first listed;
   candidates enter the matrix in ascending clone id, so equal-value assignments resolve
   deterministically (WM-24). AI clubs always pass `rotation: true`. Under an AI club's manager the youth bonus is
   WM-230's and the choice is his formation's lineup when its `s` lies at most 0.035 below the best one's (WM-228); every
   caller that fields an AI club's eleven passes its manager: the league, the cups, the friendlies, `openingLineups` (and
   with it the shirts' elevens and the season's means), the AI market's view of a squad and the negotiation memo, all
   through `managersOf`. The user's club reads the user's manager the same way (WM-233): his formation by WM-228 in its
   matchday auto-lineup and in `auto-pick-lineup`, WM-229's knowledge term alone (motivating 0) and WM-230's bonus at 6
   (developing 0). While the pick after his retirement is pending the club has no manager and reads WM-24 and WM-75.
4. `teamPhases` multiplies each starter's phase ratings by its `matchFactor` (WM-78, WM-80) before
   the WM-22 weighting; at matchday 1 every condition is 100, so the WM-17 strength means carry only
   the in-match part; the WM-25 means that the harness measures the chain against (WM-163) are those
   of each matchday's 20 auto-lineups, the user's club included through its auto-lineup; the chain's
   own means come from the lineups that play (WM-152, §9.8).

- **Invariants:** `autoLineup` returns 11 distinct eligible clones; it is a pure function of the
  squad state (condition included), the means and the option; `validateLineup(autoLineup(…))` is
  empty; `validateLineup` never asks for a goalkeeper role in goal (GQ-5).
- **Failure modes:** a club with fewer than 11 clones available for a match, injuries and
  suspensions counted, signs free agents first (WM-185, `emergencySign`: a goalkeeper when none is
  available, then the role furthest below its WM-41 minimum, ties D, M, F, each the free agent highest
  that upkeep would sign at its demand, `emergencyChoice`): an AI club at once, the user's club at the stop before
  kick-off (WM-160); if fewer than 11 remain after that, `autoLineup` throws (an engine
  invariant), and `validate-world.ts` rejects such a snapshot.
- Cost: one Hungarian solve per WM-18 formation on a matrix of at most the WM-41 squad maximum × 11, per club per matchday;
  the reference simulation runs the whole matchday, ratings, experience and condition included, at about 19 ms of CPU (§14).

### 9.7 `world.ts`, `draft.ts`, `ai/draft.ts` — WM-10, WM-12…WM-17

```ts
function createWorld(pack: PackIndex, opts: { seed: string; userClubId: ClubId }): World
interface DraftState { order: ClubId[][]; cursor: { round: number; turn: number }; done: boolean }   // order[round]: the clubs in pick order
function draftStep(world: World, state: DraftState, choose: (clubId: ClubId, options: CloneId[]) => CloneId): DraftState
function fillSquads(world: World): void                                         // every club's 18 (WM-16, DEC-64)
function draftScore(world: World, d: Derived, cloneId: CloneId): number        // WM-10 (ai/draft.ts)
```

1. Pool per role (WM-12) sampled without replacement from `dnaIdsByRole` with WM-14 weights, ages by
   WM-13, from `stream(seed, 'pool')`; clones created in sampling order, ids 1…n.
2. Every club's 18 (WM-16, DEC-64): 2 GK, 6 DEF, 6 MID and 4 FW, in the world its ex-players first
   (WM-144); every place still open takes a free clone of its role drawn from `'fill'`, clubs in
   ascending id. Then seven rounds, GK, DEF, DEF, MID, MID, FW, FW: `stream(seed, 'draft')` shuffles
   each division tier and, in the world, every club; a round takes the tiers in turn (WM-126) or the
   order of every club, reversed in odd rounds; on its turn a club receives `choose(club, options)`,
   the options the free eligible clones of the round's role. `createWorld` runs the machine to the end with
   `ai/draft.ts` as `choose` for every club; `createCareer` stops on each user turn with a
   `draft-pick` decision, and `auto-draft-pick` and `auto-complete-draft` call the same AI choice
   (WM-16); ties to the lower clone id.
3. Leftovers become free agents (WM-12, WM-16).
4. Academy seed: two cohorts per WM-15, every club's pick by the AI choice, in one club order from
   `'academy-seed'`.
4a. Shirts: when the draft and the academy seed are over, `assignShirts` gives every clone at a club
   its number (WM-147, §9.10): the eleven `openingLineups` picks for each club (WM-17) takes the numbers
   `classicNumbers` sets for its slots, and the rest of the club takes 12 upwards in ascending id
   (DEC-42). Until then `shirt` is null.
5. Season-1 economy: heritage, popularity, capacity and budgets per club (WM-46, WM-103…WM-105),
   contracts from `'contract', cloneId` (WM-85), market value = V* (WM-107).
6. Fixtures positions for season 1 (§9.9); phase `summer-window` day 1.

- **Invariants:** each club meets the WM-15 quota exactly; no DNA has two living clones (WM-14);
  `worldHash` is identical for the same pack and seed.
- **Failure modes:** a role bucket smaller than its pool need throws `pack-too-small` at creation (the
  committed pack has more than enough; the synthetic pack is sized for it, §15.2).
- The draft is a step machine, so the user's turns (decision 1, §16) swap only `choose` for the
  user's club; pool, fill, round orders and AI choices are the same with or without them.

### 9.8 `match.ts`, `chain.ts` — WM-28, WM-31, WM-32, WM-56, WM-68, WM-151…WM-162, WM-168…WM-181, WM-184, WM-186, WM-187, WM-197, WM-232

```ts
// chain.ts
function openMatch(ctx: MatchContext): MatchState                       // kick-off: tempo, each starter's ε, team terms, live factors, lean
function advanceMatch(m: MatchState, toMinute: number, toPlus?: number): void   // to that minute and added minute; returns the next stop of WM-160
function chainMeans(d: Derived, lineups: readonly Lineup[]): ChainMeans // WM-152: the lineups that play on the date
function pickBench(world: World, d: Derived, clubId: ClubId, lineup: Lineup, competition: Competition): CloneId[]   // WM-180
// match.ts
function finishMatch(m: MatchState): MatchResult                        // to the end of normal time, no stops; the observer sees the match once
function settleMatch(world: World, m: MatchState, xp?: Map<CloneId, number>): MatchResult   // condition, form, last ratings, stats, experience, suspensions, injury lengths
function playMatch(ctx: MatchContext): MatchResult                      // openMatch, then finishMatch
function substituteClone(m: MatchState, outId: CloneId, inId: CloneId | null): void   // WM-161
function setMatchTactics(m: MatchState, tactics: Tactics): void         // the user's sliders at a stop, from the next minute
interface MatchSide { lineup: Lineup; bench: CloneId[]; tactics: Tactics; fit?: FitSet; ai: boolean; takers?: Takers; coach?: number }   // ai: WM-162 in full, otherwise for injuries only; fit: WM-54, 0 when absent; coach: WM-229's term, 0 when absent
interface Takers { penalty: CloneId[]; freeKick: CloneId[]; corner: CloneId[] }   // WM-173
interface MatchContext {
  seed: string; season: Season; fixture: Fixture; competition: Competition
  neutral: boolean; big: boolean                                        // WM-157 neutral venue; big: semi-finals and finals (WM-158)
  home: MatchSide; away: MatchSide
  means: ChainMeans; derived: Derived; world: World
  observer?: (m: MatchState) => void                                    // the harness only: called once, when the match is finished
  reference?: { home: PhaseRatings; away: PhaseRatings; offence: number; resistance: number }   // the WM-25 inputs, set only with an observer
}
interface ChainMeans {                                                  // WM-152, WM-155, WM-156, WM-170…WM-172, WM-177, WM-184, WM-194, WM-197
  ball: [number, number, number]; mark: [number, number, number]; finish: number; keeper: number; offence: number; resistance: number
  composure: number; longShots: number; crossing: number; heading: number; bravery: number   // over outfield clones
  lnDetermination: number                                               // the mean of ln(determination) over outfield clones (WM-156)
  penaltySaving: number; distribution: number                           // over the clones in the GK slot (WM-171, WM-187)
  flair: number                                                         // over the AM zones of each lineup, the clones covering each (WM-155)
  reachAttack: [number, number, number]; reachDefence: [number, number, number]   // reactions + anticipation of the clones covering each FW and DF zone, by lane (WM-197)
  keeperReactions: number                                               // over the clones in the GK slot (WM-197)
  captain: number                                                       // the leadership of each lineup's captain at kick-off (WM-194)
}
function bestLeader(d: Derived, ids: readonly (CloneId | null)[]): number   // WM-194: index of the highest leadership, ties to the lower id; −1 with none
function lineupCaptain(d: Derived, l: Lineup): number                   // WM-194: the named captain's index, otherwise the best leader's
interface MatchState {
  ctx: MatchContext; minute: number; plus: number; pending: number      // the minute, its added minute (0 in normal time), the added minutes due in the half
  elapsed: number                                                       // minutes played, added minutes included (WM-69, DEC-56)
  ball: 0 | 1; zone: number                                             // 0–14 the zones, 15 the goalkeeper (WM-151)
  sides: [SideState, SideState]; tempo: number; added: [number, number]
  goals: MatchGoal[]; cards: MatchCard[]; subs: MatchSub[]; injured: MatchInjury[]
  counts: Record<string, number>                                        // the match's events for the harness observer; never saved
  shootout: boolean                                                     // a tie settled on penalties
}
// for the followed match only (m.trace; null on the result-only path, which draws the same):
type ActionEnd = 'keep' | 'lost' | 'distribute' | 'goal' | 'own-goal' | 'save' | 'wide' | 'blocked' | 'foul' | 'offside'
  | 'throw-in' | 'corner' | 'goal-kick' | 'recycled' | 'cleared'
type MatchEventKind = ActionEnd | 'second-half' | 'extra-time' | 'extra-second' | 'added-time' | 'yellow' | 'second-yellow' | 'red'
  | 'error' | 'injury' | 'sub' | 'injury-sub' | 'short' | 'stop'
type StopCause = 'injury' | 'sending-off' | 'half-time' | 'before-extra-time' | 'user' | 'before-kick-off'   // before-kick-off: WM-185
interface MatchEvent {   // an action (act true) or an event; ids, zones and match facts only, never an ability value (P3)
  minute: number; plus: number; act: boolean; place: number; kind: MatchEventKind; side: 'home' | 'away'; zone: number
  cloneId: CloneId | null; otherId: CloneId | null
  toSide?; toZone?; shooterId?; makerId?; score?; setPiece?; takerId?; freeKick?; delivery?; keeperId?; restart?; shot?; cause?
  woodwork?; rebound?; afterWoodwork?; ratings?: [CloneId, number][]; stats?; penalty?; injury?; minutes?; freeKickZone?; stop?
  slide?   // a part lost to the clone it names, by a duel or at a restart with no cause: won with a slide, true with probability
           // sliding / (sliding + tackling) of his, the first draw of stream(seed, 'slide', season, matchKey, minute, plus, place)
}
// `restart` is what follows a shot wide (WM-175: corner, goal-kick or keeper), off the woodwork (WM-197: rebound, attack,
// defend, gather, throw-in, offside, foul, whistle, goal-kick or corner) or off the wall (WM-170: attack, defend, corner or throw-in).
// the `match-state` view (match-view.ts) carries every field above but the ability-free record's absent ones as null, and the
// match sheet (each side's formation, slots and appearances with slot, lineup index, minutes, starter, cards, sending-off and stronger
// foot) with the statistics' keys, so the chronicle screen builds the prototype's export from the views alone (VIS-029).
interface MatchStop { minute: number; plus: number; cause: StopCause; cloneId: CloneId | null; waits: boolean }
interface FollowedMatch { m: MatchState; side: 0 | 1; extra: boolean; stop: MatchStop | null; short: { i: number; app: MatchClone }[] }
function followMatch(m, side, extra): FollowedMatch; function advanceFollowed(f, toMinute): MatchStop | null
function substituteClone(f, outId, inId | null): void; function setMatchTactics(f, tactics): void; function finishFollowed(f): void
function matchSheet(m): MatchSheet   // formations, slots, appearances, bench, suspended now and next, added minutes, score, shots
function forkMatch(m): MatchState    // §6.3: a copy between two minutes that draws as the match draws until it differs
```

1. Open: `stream(seed, 'match', season, fixture, 0)` draws the tempo (WM-156), then the `ε` of each
   starter in lineup order, home then away (WM-158); then each side's captain (WM-194), the contest
   terms of WM-152, the live factors of WM-159 and the lean of WM-154. A captain who leaves the
   pitch passes the role to the clone on it with the highest leadership, ties to the lower id. Each
   side's coach term (WM-229, `coachTerm` of its manager and the formation it plays, set by the
   caller at kick-off and fixed for the match) adds to the captain's lead in every live factor of the
   side, substitutes included; it draws nothing and moves neither `s`, the means nor WM-25's reference.
2. Each minute and each added minute: `stream(seed, 'match', season, fixture, minute, plus)`; the
   kick-offs of WM-157 at 46' and 106' by the away side and at 91' by the home side; live factors
   (WM-159); the lean at its minutes (WM-154), with each side's lean gain (WM-232, `leanGain`, kept as
   `SideState.gain`); non-contact injuries (WM-178), and the clones hurt
   leave (WM-161); AI substitutions called at 60' and every 5 minutes after (WM-162); three actions
   (WM-153), after each of which, and after the hurt clones leave, a stoppage of play makes the changes called
   (WM-161, the kick-offs of 46', 91' and 106' make them too); at 45' and 90' the half's added time (WM-181). An added minute keeps its half's last
   minute: it costs no condition and holds no lean minute and no AI substitution minute.
3. An action: the contest of WM-152, in the AM and FW lines with WM-232's matchup term (the size × the
   side's lean gain less the other's, in `d`), with the contact injuries of WM-178; one draw for a restart: a
   foul with its card and injury (WM-168, WM-169, WM-178), a throw-in, a corner, a goal kick or an
   offside (WM-174…WM-176); otherwise a chance (WM-155), a long shot (WM-177) or a move (WM-153,
   WM-154). A free kick, penalty or corner is the next action, taken by the clone of WM-173 (WM-170…
   WM-172); so is a goal kick, long or short by the keeper's distribution, received by a team-mate or
   lost facing the landing (WM-187); a direct free kick not scored can hit the wall, and one more draw sends the
   ball on (WM-170); a wide chance can be a header (WM-184); the top share of a shot's off-target range hits the
   post or the bar, from the same draw (WM-186), and one more draw sends that ball back into play, to the side its clones
   in the zone more often reach first, or to a restart (WM-197). Ratings move with the events (WM-68). An injured
   or sent-off clone leaves at the end of the action; an injured one is replaced by the best bench
   clone while the side has substitutions left, otherwise the side plays short and recomputes its
   covers (WM-151, WM-161).
4. Settle (`settleMatch`): each clone that played loses condition by its regular minutes (WM-79,
   WM-159), updates its form and last 5 ratings (WM-158, WM-160) and adds its goals, and a starter
   adds its start, rating and result (WM-68); experience counts every minute on the pitch, added and
   extra minutes included, plus 15 for each clone on the pitch at the end of a tie settled on
   penalties (WM-69, DEC-56). An outfield clone adds his minutes on a slot below level 3 to what he
   has learned there (WM-193), and a clone counting his matches at a new club adds one, up to 10
   (WM-195). Then the two clubs serve their suspensions in the competition and the
   match's cards count (WM-179), a division's match under `cardKey`'s one league count (DEC-70), and each injury takes its length from `'match-injury'` (WM-178,
   WM-32); `injure(clone, matchdays)` sets the counter and, from 26 matchdays, lowers the physical potential (WM-191),
   as it does for a training injury (WM-30).

- **Output:** `MatchResult`. Every match runs the chain and keeps `events` for the followed match.
- **Invariants:** the result depends only on the context and the stop commands; a stop changes
  nothing before its minute; a clone is injured at most once per match; goalkeepers never score
  (WM-28); every rating is a half-step within 3.0–9.5 (WM-68); a clone that left does not return; a
  side makes at most 3 substitutions; with no stop and no user command `openMatch` + `finishMatch`
  equals `playMatch`; a match leaves the world unchanged until `settleMatch`.
- **Failure modes:** none at runtime; lineups and substitutions are validated before the call. A side
  with nobody in goal plays on with WM-155's −1.5, the value of an outfield clone in goal.
- **Layout:** the chain lives in `chain.ts` and `match.ts` keeps the streams, the result and
  the settlement. In the result-only path the user's club gets WM-162 for injuries only (§8.2,
  WM-160) and names its bench, takers and emergency signings by the AI rule, while a match the user plays takes them from his lineup; the harness
  gives the user's club the whole AI rule (`Session.harness.userAi`, WM-114). A bench place left by
  equal values goes to the lower clone id.
- **Text:** an event carries ids and a zone. The line of a minute is chosen in the app from the
  catalogue by kind and context (opener, equaliser, late winner), each with alternatives, so a quiet
  minute does not repeat.

WM-25…WM-27 stay in the harness as the reference of WM-163: the harness's observer computes, from the
context's `reference`, the expected goals and odds of each match beside the chain (§9.16). No engine
path draws from them, and the observer draws nothing.

### 9.8a `fatigue.ts` — WM-55, WM-78…WM-80

```ts
function inMatchLoad(current: Uint8Array, age: number, role: Role): number   // WM-78, body part: stamina, game management, age; a keeper's role term and stamina reference
function matchFactor(clone: Clone, current: Uint8Array, age: number): number   // WM-78 × WM-80, multiplies phase ratings
function conditionFactor(condition: number): number                       // WM-80, the condition multiplier of phase ratings (WM-152, WM-162, WM-180)
function injuryConditionMult(condition: number): number                   // WM-80's injury term, multiplies injury probability (WM-31, WM-178)
function liveFactor(app: MatchClone, minute: number, lead?: number): number   // WM-159, WM-80, WM-158, WM-194, WM-229: ln of the clone's factor at this minute; lead is the captain's plus the side's coach term
function applyMatchLoad(clone: Clone, load: number, pressing: SliderLevel, minutes: number): void   // WM-79, WM-159, WM-78 pressing term; minutes default 90
function recoverMatchday(world: World, except?: ReadonlySet<ClubId>): void   // WM-79, every clone but those of except, after training draws
function recoverHalfWeek(world: World, clubs: ReadonlySet<ClubId>): void     // WM-132: half a week for a cup date's clubs, before the date and after it
function winterBreak(world: World): void                                  // WM-79
```

- `inMatchLoad` reads the clone's current stamina and its four WM-78 game-management
  sub-attributes, so it lives beside `Derived` and is cached with it.
- `applyMatchLoad` runs for each clone that played after the match, by its regular minutes on the
  pitch: an added minute keeps its half's last minute, so it costs no condition (WM-159), and 90
  minutes cost exactly the whole-match load of WM-79 (15 × L × kP condition points). The pressing term (WM-78) replaces the pressing
  injury term of WM-55, so pressing costs only through condition.
- The injury term is `injuryConditionMult`, so "condition multiplier" in WM-152, WM-162 and
  WM-180 means WM-80's phase factor only.
- **Invariants:** `condition` stays within 0–100; a clone that does not play never loses
  condition; at neutral pressing the load equals the body load; rollover sets every condition to
  100.

### 9.9 `fixtures.ts`, `standings.ts`, `season.ts` — WM-17, WM-25, WM-28, WM-30, WM-33…WM-35, WM-69, WM-74, WM-79, WM-123

```ts
function schedule(positions: readonly ClubId[]): Fixture[]                     // WM-34 circle method
function startSeason(session: Session): void                                  // strength and slider means (WM-17, WM-54)
function playMatchday(session: Session): EngineEvent[]                        // one matchday
function standings(world: World, upToMatchday?: number): StandingRow[]        // WM-35
function scorers(world: World): { cloneId: CloneId; goals: number }[]      // every clone tied on top shares the award (WM-28)
```

`playMatchday`:

1. `out` = clones with `injuredFor > 0` at the start of the matchday (WM-33).
2. Lineups: the user's stored lineup (validated by the guard); AI clubs `autoLineup` with rotation
   (WM-24, WM-75) and AI sliders (WM-57). The league means of λ are the means of offence and
   resistance over the 20 clubs' `autoLineup` with rotation at the matchday's injuries and condition,
   each starter at its match factor; the user's club counts through its auto-lineup, not its stored
   lineup, and every formation is chosen against the matchday-1 strength means (WM-17, WM-25).
3. `playMatch` for each fixture of the matchday in fixture-index order; apply match injuries;
   add each starter's season and career stats; record its match experience in the matchday's
   experience map (WM-68, WM-69, `development.ts`); apply each starter's match load (WM-79).
4. Clones in `out` count down by 1; every other eligible, uninjured squad clone draws a training
   injury from `stream(seed, 'training-injury', season, matchday, cloneId)` with its condition
   multiplier (WM-30, WM-80); then every clone recovers condition (WM-79).
5. Money (`finance.ts`): each home club's tickets from its popularity, form and the visitor's
   popularity (WM-101); every club's media instalment (WM-100); running costs (WM-102); wages
   (WM-87); the negative-budget counter (WM-119). Then one market-value step (WM-107).
6. `applyDevelopment` with the matchday's experience map: development of every eligible clone, the
   `Derived` rebuild at the new season point and the `stars-changed` events (WM-70…WM-74, WM-123,
   §9.9a). After matchday 19 the winter break follows (WM-79).
7. Store results; emit `matchday-played`, `injury` and `stars-changed` events in that order; advance
   the phase (§7.2).

Standings sort by points; clubs level on points are ordered by the head-to-head mini-league among
them (points, then goal difference), then overall goal difference, then goals scored, then a seeded
order from `stream(seed, 'tiebreak', season)` (WM-35). The mini-league uses only the matches
between the tied clubs and is applied once to the whole tied group.

- **Invariants:** each club plays once per matchday; totals balance (Σ goals for = Σ goals against);
  Σ season starts of a club's clones = 11 × matchdays played; same seed and commands give identical
  standings.

### 9.9a `development.ts` — WM-69…WM-74, WM-123

```ts
function addExperience(result: MatchResult, ctx: { homeStrength: number; awayStrength: number }, xp: Map<CloneId, number>): void   // WM-69
function applyDevelopment(session: Session, xp: ReadonlyMap<CloneId, number>): EngineEvent[]   // WM-70…WM-73; rebuilds Derived; stars-changed
```

1. `addExperience`: per starter, the WM-69 experience from its rating, both lineups' strength `s`
   relative to the matchday-1 strength means (WM-17) and the result, into the matchday's experience
   map. The map lives only inside `playMatchday`; a clone stores only the experience it earns from 30, as
   `development.e30` (WM-190).
2. `applyDevelopment`: for each eligible clone (squads and free agents; academy clones excluded), at
   its whole age, the matchday score `u = (xp − share) / 19` against the WM-70 baseline share for
   its age, with `xp` 0 without a start; the WM-73 conversion by the sign of `u`; `growthYears` and
   `declineDelay` moved and clamped (WM-71, WM-72); from 30, `xp` added to `e30`, then `spareDecline` from the old
   season point (`session.derived.point`) to the new one: in technical, mental and tactical, the decline years the
   matchday added to the WM-5 line, at the new `declineDelay` plus `longevityShift`, times `1 − max(0, 1 − e30 / 50)`,
   are added to `spared`, which never exceeds the line's decline years (WM-190). Then `Derived` is rebuilt at the new season
   point (WM-123), and one `stars-changed` event is returned per clone and visible category whose
   stars (`toStars` of the category mean, WM-1) differ between the old and the new `Derived`, in
   clone id order, then `VISIBLE_CATEGORIES` order, with the clone's club. The Intangibles have no
   stars and emit none (WM-9).
3. Called by `playMatchday` after each of the 38 matchdays. Window days and the rollover call it
   never (WM-74).

- **Invariants:** no randomness; a clone with no starts and an age-baseline above 0 never gains;
  19 matchday steps whose scores share a sign move `growthYears` exactly as one step with their sum
  (WM-70); `current ≤ potential` after every call (§9.4); a `stars-changed` event carries only
  visible stars (P3); development reads hidden values (the growth
  Intangibles) only inside the engine and exposes none (§10).

### 9.9b `moments.ts` — WM-35, WM-127, WM-128, WM-131, WM-136, WM-248

```ts
type MomentKind = 'title' | 'promoted' | 'relegated' | 'qualified' | 'cup-won'
interface Moment { kind: MomentKind; season: Season; clubId: ClubId; division: DivisionId; matchday: number; date: number | null; cup: CupId | null }
function momentsAt(world: World, matchday: number): Moment[]   // the user's club's moments decided by league matchday `matchday`, in decision order
function newMoments(world: World, matchday: number): Moment[]  // those decided on `matchday` itself
```

A moment is a fact of the user's club's season that its division's table has made certain. The engine reads it from
`SeasonState` and stores nothing. `momentsAt` consumes no draw and changes nothing, so the golden hashes and the balance
output do not move.

Only the user's division counts. After league matchday m, a club c has p_c points from its results up to m and r_c matches
left, its fixtures of a later matchday or not yet played. Its maximum is M_c = p_c + 3·r_c, with 3 the win of WM-35. The
user's club u is certainly above c when p_u > M_c and certainly below c when p_c > M_u. Both tests are strict, because clubs
level on points go to WM-35's tiebreaks. The club's worst place is n − #{c : M_c < p_u} and its best place is
1 + #{c : p_c > M_u}. When no club of the division has a match left, the final table gives the place, tiebreaks included, and
the best and the worst place are that place. Each moment is decided on the first matchday its condition holds:

- `title`: the worst place is 1, in either tier.
- `promoted`: the division is a Liga Secunda and the worst place is within WM127.moves (3).
- `relegated`: the best place is among the last WM127.moves of a Liga Prima, or among the last WM128.exits of a Liga Secunda,
  whose clubs leave the world. One kind covers both. A league without Liga Secunda (WM-248) has neither promotion nor
  relegation.
- `qualified`: the division is a Liga Prima of a world of two or more leagues. With q = `continentalPlaces` (WM-131), the place
  is decided when the worst place is within 2q. Its cup is Calix Victorum when the worst place is within q, Calix Bellatorum
  when the best place is below place q, and null while both are possible. After a qualified moment with no cup, a second one
  with Calix Victorum comes on the matchday the worst place reaches q. A season holds at most two, and a Bellatorum one never
  follows one with no cup.
- `cup-won`: the user's club won a cup (`cupWinner`). Its matchday is the league matchday its final follows (WM-136,
  WM-264): 38 for the finals of dates 38 and 39, 33 for a league cup's final an older save holds. Its `date` is the cup date
  the final is stored at (WM-136, WM-264); it is null for every other kind.

The moments of one matchday come in the order title, promoted, qualified, relegated, cup-won. A world with no user's club has
none.

`matchdaySteps` ends each matchday, after the cup date and the winter break, with one `moment` event for each moment of
`momentsAt(world, md)` that `momentsAt(world, md − 1)` does not hold, compared by kind and cup. The event reaches `EventView`
as it is, and the allow-list (§10) holds `event:moment` and the nested `moment` shape.

`CareerView.moments` is `momentsAt` of the last league matchday played. It is empty before matchday 1 and without a club. In
the winter window it reads matchday 19, and through the summary it holds the season's moments. The rollover starts a new
`SeasonState`, so from the youth draft it is empty again.

- **Invariants:** a moment once decided stays in every later `momentsAt` of the season; each moment is one event over a
  played season, on the matchday its `matchday` names; `CareerView.moments` equals the season's `moment` events so far.

### 9.10 `lifecycle.ts`, `draft.ts` youth draft, `history.ts`, `shirts.ts`, the coach clones — WM-5, WM-11, WM-33, WM-36…WM-42, WM-79, WM-123, WM-147, WM-148, WM-223, WM-224, WM-227

```ts
function enterSummary(session: Session): EngineEvent[]        // final table, history record, merit share and popularity
function rollover(session: Session): EngineEvent[]            // §7.2 order: resets, ageing …; rebuilds Derived
function promoteRelegate(world: World): EngineEvent[]        // WM-127: `rank`, then 3 up and 3 down in each league of two divisions
function replaceLeavers(session: Session): { entered: ClubId[]; events: EngineEvent[] }   // WM-128: the Liga Secunda's 18th–20th leave, as many enter
function entryDraft(session: Session, clubIds: readonly ClubId[]): EngineEvent[]   // WM-128: the entering clubs' snake over the free agents
function leagueIntake(session: Session): CloneId[][]          // WM-37: each league's prospects; intake() gives them in one list
function youthOrder(world: World, league: LeagueId): ClubId[] // WM-38: the league's ranking reversed
interface YouthDraftState { order: ClubId[]; round: number; pick: number; prospects: CloneId[] }   // the user's league's draft
function youthDraftAdvance(session: Session, userChoice?: CloneId): EngineEvent[]   // AI picks until the user's turn or the end
function discardUndrafted(session: Session): void             // WM-38, WM-40 (GQ-1)
function upkeep(session: Session): EngineEvent[]              // AI clubs only (WM-42)
function squadProblems(world: World, clubId: ClubId): SquadProblem[]   // WM-41; the last-summer-day guard (WM-91)
function setClub(world: World, clone: Clone, clubId: ClubId | null): void   // every club change: WM-147 (shirts.ts)
function signClone(world: World, clone: Clone, clubId: ClubId, opts?: { arrival?: boolean }): void   // every signing: setClub, and WM-195's count from 0 (shirts.ts)
function assignShirts(world: World, elevens?: Record<ClubId, Lineup>): void   // WM-147 (shirts.ts)
function classicNumbers(formation: FormationId): number[]     // WM-147: the number of each slot, in lineup order
function coachRetireProbability(age: number): number          // WM-223: the coach table, never 1
function retireCoaches(world: World, ended: Season): EngineEvent[]   // step 2′
function freeLeavers(world: World): EngineEvent[]             // step 2e: a leaving club's manager goes free
function replaceCoaches(session: Session, ended: Season, retired: number): EngineEvent[]   // step 2e: newcomers aged 35, then fillBenches
function fillBenches(world: World, pack: PackIndex, letGo?: ReadonlyMap<ClubId, CoachId>): EngineEvent[]   // WM-224
```

0. Season stats reset, with the starts and rating halves kept in `lastSeason`; every condition set to
   100 (WM-79); injury counters down by the summer break (WM-33); season + 1, which ages every clone.
   No development: the last step ran after matchday 38 (WM-74), and the curve age is unchanged across
   the rollover (WM-123), so current values stay. The new season's `SeasonState` (WM-34 positions) is
   set here, and `Derived` is rebuilt at the new season point before the intake, which refreshes the
   whole-age inputs (load, the youth draft scores that read the age); each prospect is added to it.
1. Retirement: per clone `stream(seed, 'retire', s, cloneId)`, s the season just played, against its role's
   WM-36 table at the age after ageing minus its `longevityShift` (WM-189), none before 30; a free agent whose unsigned-season
   counter has reached the WM-36 limit before this rollover's increment retires, as in the reference.
2. Retired clones leave `clones` and their `CloneRecord` enters `history.retired` (WM-148, §9.14); their
   DNA enters `bank.cooldownUntil` until s + 5 (WM-40), and leaves it at the rollover into that season;
   `history.lastRollover` lists them. Every free agent left then counts one more unsigned season.
2′. Coach retirement (WM-223), in a world with coaches: per coach clone in id order `stream(seed, 'coach-retire', s,
   coachId)` against the coach table at his age in the new season. A retired coach leaves `coaches` with no record (decision
   16) and a `coach-retired` event; his DNA cools down until s + 5 (WM-40), with the players' DNA of this rollover.
2a. Contract expiry: every contract ending in the season just played ends; the clone becomes a free
   agent with an `expiry` transfer news item (WM-89).
2b. Promotion and relegation (WM-127), from the tables of the season just played: in each league of two divisions
   `rank` becomes the league ranking, the Liga Prima's final table (places 0–19) followed by the Liga Secunda's (20–39),
   and the Liga Secunda's 1st–3rd swap divisions with the Liga Prima's 18th–20th, with `promoted` and `relegated` events.
   The new season's positions (step 0) are drawn after this step, over the new divisions. The 20-club fixture, a league
   of one division, has no promotion and keeps its season-1 `rank`.
2c. Exits and entries (WM-128), `replaceLeavers`: in each league of two divisions the clubs ranked 37th–39th, the Liga
   Secunda's 18th–20th, leave the world, the user's club excepted until the sacking. Their eligible clones become free agents with
   no contract, no number and no unsigned season; their academy clones move, with their
   contracts, to the club that takes their club's place. As many clubs with a legend of the league's area outside the world, the leaving ones excluded, are drawn by
   heritage without replacement from `stream(seed, 'entries', season)`, league by league; the k-th takes the k-th leaving
   place in table order (its Liga Secunda, its league and its `rank`) under its own pack id, with `club-left` and
   `club-entered` events. The new season's positions and `Derived` follow this step.
2d. Entry draft (WM-128), `entryDraft`, after `Derived` is rebuilt: the entering clubs, shuffled by
   `stream(seed, 'entry-draft', season)`, draft from the free agents in one snake until a pass takes nobody, each turn the
   highest-`draftScore` free agent of a role below the club's WM-15 quota, ties to the lower clone id, one `entry-drafted`
   event per pick, each signed by `signClone`, so its count of matches at the club starts (WM-195); contracts at demand join (WM-96).
   A turn's choice is made among the free agents whose demand × 38 × the picks the club has left of its quota is at
   most its WM-108 wage room at the wages it has signed (each demand read once, as a free agent, before the first pick), and a
   club with none passes; then each entering club below WM-41's role minimums or its 22, in the snake's order, signs the free
   agents of the lowest demand that fill them, on the pass after the snake's last. `scaleToRoom` (WM-85) serves season one alone. The entering clubs hold the leaving clubs' `rank`, so they pick first in
   the youth draft.
2e. Coaches (WM-224), in a world with coaches: after step 2c the manager of each leaving club goes free (`coach-freed`, in
   coach id order); after step 2d one coach clone aged 35 joins the free coaches per retirement of step 2′, its DNA drawn
   uniformly from `stream(seed, 'coach-draw', s)` over the pack's coaches with no living clone, player or coach, and not
   cooling down; then `fillBenches` gives each AI club without a manager, the Liga Prima before the Liga Secunda, then by
   `rank`, then by league, the free coach with the most stars, ties to the lower coach id (`coach-appointed`). The intake of
   step 3 skips the living coaches' DNA (WM-14). A newcomer's formation is WM-227's draw on his id, like every coach
   clone's, and nothing about it is stored, so every save reads the same formations. The 20-club
   fixture holds 19 coach clones from `createWorld`, one per AI club and none free, drawn as WM-222 draws them at the end
   of the draft; its rollover runs the same steps (DEC-77).
3. Intake: DNA without a living clone and not cooling down, per role split, each place's stature from the role's whole bank
   (`drawIntakeDna`, WM-37), from `stream(seed, 'intake', season)`, league by league: a league of two divisions takes 80 prospects, the fixture's league 40;
   prospects hold `clubId: null`.
4. Youth draft, one per league over its own prospects: its ranking reversed (`youthOrder`), by `rank` in a league of two
   divisions, by the final table of the season's history record in the fixture's league, WM-38 rounds. The leagues other
   than the user's draft to their end at once; the user's league's draft sits in `YouthDraftState`. A club
   with a full academy (WM-39) passes; AI picks the highest `draftScore`, ties to the lower clone id;
   on the user's turn the machine stops with a `youth-pick` decision, and `auto-draft-youth` answers
   it with the AI choice. Each drafted prospect gets an academy contract (WM-86). Undrafted
   prospects leave `clones` and their DNA cools down until s + 5, the same base as a retirement in this
   rollover (GQ-1, WM-40).
5. Upkeep: AI clubs in ascending id sign free agents by `draftScore` at their demand until WM-41
   minima hold, with no fee, then release above the maximum without breaking a role minimum, paying
   the release cost (WM-42, WM-88, GQ-3). A signing sets the clone's joined season to the new season
   (WM-92). A signing takes the free agent of the needed role with the highest `draftScore` whose demand × 38
   fits the club's WM-108 wage room at that moment, else the one with the lowest demand, at its demand for its
   preferred length, with an `upkeep` item; a release carries a `release` item. The entry draft's picks (step 2d) and
   WM-185's emergency signings sign at their demand too. The user's club is not touched; `squadProblems` guards the last
   summer day instead (WM-91).
6. Shirts, the last step: `assignShirts` walks the clubs in ascending id and gives each clone with no
   number, in ascending id, the lowest free number from 1 (WM-147). A clone that stayed keeps its
   number. `elevens` holds the lineups of `openingLineups` of the clubs at their first assignment: every
   club at the end of the season-1 draft, and at a rollover each club none of whose clones wears a number,
   the clubs that entered (DEC-44), its division's lineups chosen against that division's means; each
   starter first takes the number `classicNumbers` gives its slot, from the table of WM-147 (DEC-42). Every club change of the career goes through `setClub`: the clone gives its number up at
   once and, in a window, takes the lowest free number at the new club; in the draft, the youth
   draft and the upkeep the number waits for `assignShirts`. Nobody is displaced, so no clash can
   arise, and the step draws nothing.

- **Invariants:** at most one living clone per DNA (WM-14); after `assignShirts` every clone at a club
  holds a number from 1 to 99, no two in a club alike, and no clone without a club holds one (WM-147);
  academy clones appear in a lineup only
  when fewer than 11 eligible clones are uninjured (WM-24) and never in an offer (WM-39); after upkeep every AI club satisfies WM-41; no prospect survives the youth
  draft without a club.

### 9.11 `finance.ts`, `contracts.ts`, `valuation.ts`, `negotiation.ts` — WM-42, WM-43, WM-46, WM-83…WM-107

```ts
// finance.ts
function payMatchday(session: Session, matchday: number): void                 // tickets, media, sponsor and commercial instalments, running costs, wages (WM-87, WM-100…WM-102, WM-239, WM-309)
function payMerit(session: Session, table: ClubId[]): EngineEvent[]            // WM-100 merit share, on entering summary
// lifecycle.ts
function trophyPopularity(world: World, tables?: ClubId[][]): void            // WM-104's trophy steps, on entering summary
// club-popularity.ts
function matchPopularitySteps(sHome: number, sAway: number, homeGoals: number, awayGoals: number, neutral: boolean): [number, number]   // WM-104, thousandths
function moveClubPopularity(club: Club, thousandths: number): void            // WM-104: the rest, the clamp
function applyDuePopularity(world: World): void                               // WM-104: the matchday's steps, at its close after the money
function wageRoomK(world: World, clubId: ClubId): number                       // WM-108; shared by AI clubs and the user's finances view
// contracts.ts
function seasonOneContracts(world: World, d: Derived): void                     // WM-85, WM-86; the seed is the world's
function academyContract(world: World, cloneId: CloneId): Contract             // WM-86
function expireContracts(world: World): TransferNews[]                         // WM-89
function releaseCost(world: World, cloneId: CloneId, matchdaysLeft: number): number   // WM-88
function demand(world: World, d: Derived, cloneId: CloneId): { wageK: number; years: number }   // WM-96, the same at every club; WM-84's fair wage times the role factor
// valuation.ts
function fundamentalValue(world: World, d: Derived, cloneId: CloneId): number  // V*, WM-106
function valueStep(world: World, d: Derived, step: number): void               // WM-107, one draw per clone
// negotiation.ts
function checkNegotiationCommand(session: Session, cmd: NegotiationCommand): Rejection | { plan }   // WM-99 order
function openNegotiation(session: Session, buyerId: ClubId, cloneId: CloneId,
                         offer: { feeK: number } | { wageK: number; years: number }): EngineEvent[]   // WM-92, WM-94
function stepNegotiation(session: Session, n: Negotiation, deadline: boolean, day: number, memo: Lineups): EngineEvent[]   // one answer (WM-93, WM-97)
function completeDeal(session: Session, n: Negotiation, wageK: number, years: number, day: number): EngineEvent[]   // re-checks, fee, contract, squad move, news
function windowDay(session: Session): EngineEvent[]                            // WM-91: the AI party's answers; leaving the deadline day closes the rest
function negotiationReplies(world: World, clubId: ClubId): Decision[]          // WM-92, GQ-9
function negotiationDraws(world: World, buyerId: ClubId, cloneId: CloneId): { n: number; u: number }   // §6.3
// ai/market.ts: the answers of the selling club and of the clone
function reservationPrice(world: World, d: Derived, c: Clone, lineup: Lineup | null, n: number): number   // WM-94
function feeAnswer(world: World, n: Negotiation, deadline: boolean): Answer    // WM-93
function termsAnswer(n: Negotiation, deadline: boolean): Answer                // WM-97, the length term included
function refuses(world: World, d: Derived, n: Negotiation, buyerLineup: () => Lineup | null): boolean   // WM-97
```

1. Money moves only through ledger lines (`Ledger`, §5.3): a payment adds to its source line and to
   `budgetK` in the same call, so `budgetK` = `startK` + revenue − running costs − wages − fees out
   + fees in − release costs at every step (FIN invariant, tested on every matchday).
2. `fundamentalValue` reads `draftScore`, the line of the clone's main position (`roleFactor`, `WM106.line`: goalkeeper
   0.70, defender 0.80, midfielder 0.90, forward 1), age, `seasonStats`, `lastSeason` and the contract: values an
   AI club may read (WM-10). It is hidden from views (§10): the card shows `marketValueK`.
3. `windowDay` order (WM-91), run by `advance-window-day` after the day's friendly and before the
   market-value step: every open negotiation whose turn is the AI party's answers once, oldest first,
   as the next day begins, so an offer made on day d is answered on day d + 1. AI renewals
   open on day 1 and AI clubs open negotiations in the order drawn from `'window', season, window, day`.
   On the winter window's first day, before the withdrawals, renewals and openings, each AI club
   in ascending id ends the loan of each of its loanees, ascending id, who is neither a starter nor a slot's bench
   cover, under WM-41's minimums and its budget and unless it has an open or agreed purchase of him; the day's
   market day is built after those returns.
   On the deadline day no negotiation opens; an offer made the day before is answered at the
   reservation figures (the seller counters ⌈R⌉, the clone asks his whole floor for the length offered (WM-97), and
   terms that open that day ask that floor at the preferred length), the user may accept on the deadline
   day itself, and a counter made on it is never answered. Leaving the deadline day closes every
   negotiation still open (`deadline`) and deletes `world.market`.
4. The reservation price R is set when a purchase opens, from the seller's current auto-lineup and
   the negotiation's normal draw; the reservation wage rw when personal terms open, from the demand
   and its uniform draw (§6.3). The selling club's lineup is WM-24's with rotation against the
   division's strength means: those WM-17 fixed at matchday 1, or in the summer window those the
   season would fix as the window day or the command begins. The means hold through the window day;
   the lineups are computed again after each completed deal. A clone with z(ambition) > 0.5 is
   checked for a refusal when terms open after the fee is agreed and before each of its answers.
5. A negotiation waits for the user when its `turn` is the user's club; `advance-window-day` is
   rejected `pending-decisions` while one waits (GQ-9), and `pendingDecisions` lists one
   `negotiation-reply` per such negotiation, clone by clone: the clones in the order of their first
   negotiation of the window with the club, ended ones included, and each clone's oldest first.
6. `completeDeal` re-checks squad size, budget and the seller's squad and role minima at completion. A
   seller below zero whose minimum would break first signs the WM-90 replacement (the free agent of
   the role with the lowest demand in no open negotiation, at its demand, without a fee, as a
   `free-agent` transfer news item); with no such free agent the deal fails `seller-minimum`. A bought
   clone and a free agent sign through `signClone` (WM-147's shirt, WM-195's count) on a contract from
   this season; a renewal keeps this season's wage and writes the new wage as `renewalWageK`, which
   the rollover's `expireContracts` applies (WM-98). A failure closes the negotiation without a deal and
   moves no money. Every completed purchase, signing and upkeep signing sets the clone's
   `joinedSeason`; a loan sets `lentSeason`, and `checkNegotiationCommand` rejects a second loan in the
   same season with `lent-this-season` (WM-92).
7. `release-clone` (WM-41, GQ-2), on a window day only (`wrong-phase` elsewhere): an eligible clone goes to free agency
   unless the release breaks the 22 minimum or a role minimum (`release-not-allowed`, as for an unknown clone, another
   club's or a free agent); its release cost is charged on the matchdays its contract still covers, 38 in the summer
   window and 19 in the winter one plus 38 for each later season (WM-88), and its `release` item carries the cost as its
   fee. An academy clone is released at any squad size at the same cost on its youth agreement and discarded: it leaves
   the world with no record, its DNA cools down until the current season + 5 (WM-40), and its `discard` item carries
   its name (WM-148).
8. `end-loan` (WM-270, WM-87), in `summer-window`, `matchday`, `cup-day` and `winter-window`
   (`wrong-phase` in the draft and at the season-end summary): `invalid-command` for a non-integer `cloneId`,
   `unknown-clone`, `not-on-loan-here` when the clone is not on loan at the user's club, `release-not-allowed`
   when an eligible loanee would leave the borrower below 22 eligible clones or a role minimum, its pending
   departures counted, and `insufficient-budget` when the cost is above 0 and above the borrower's budget. The
   cost is the borrower's share of the wage for the league matchdays still to be paid (38 in either window, 19
   in the winter window, and from the next matchday on a matchday or a cup day, a cup day paying the matchday
   before it), charged on the fees ledger lines; the clone returns at once with his matches at his owner, a
   shirt, no loan and a `loan-return` item of the window or matchday; the card's loan block at the borrower
   carries `endCostK` and `endRefusal`; purchase talks and pending transfers go on.

- **Invariants:** money is conserved inside the league for fees; it enters as media rights and
  tickets and leaves as running costs, wages and release costs; every eligible clone at a club has
  a contract and no free agent has one; a clone is in at most one open negotiation (WM-92); no club
  has more than 3 open purchase or free-agent negotiations; no clone is bought in a season in which
  it already joined a club (WM-92).
- **Failure modes:** none beyond rejections; a budget may be negative (WM-90).

### 9.12 `tactics.ts` — WM-53…WM-56

```ts
function sliderMeans(d: Derived, lineups: readonly Lineup[]): SliderMeans                                 // WM-54: startSeason, per division
function sliderFit(d: Derived, lineup: Lineup, slider: Slider, means: SliderMeans | null): number          // WM-54; null means (a summer friendly) 0
function fitSet(d: Derived, lineup: Lineup, means: SliderMeans | null): FitSet                            // WM-54, every slider
function goalMultipliers(own: Tactics, ownFit: FitSet, opp: Tactics, oppFit: FitSet): { own: number; opp: number }  // WM-55
function injuryMultiplier(t: Tactics): number                                                              // WM-55 k terms, WM-56
function pressLost(pressing: SliderLevel): number                                                          // WM-55's pressing row on the other side's contest loss
function matchTactics(d: Derived, clubId: ClubId, lineup: Lineup, means: SliderMeans | null, ai: boolean, own: Tactics,
  fixed?: { clubId: ClubId; tactics: Tactics }, style?: Tactics | null): { tactics: Tactics; fit: FitSet }   // WM-57 at kick-off, shifted by the manager's style (WM-234); fixed: the slider harness
```

- At neutral sliders every multiplier is exactly 1 (WM-53), so `playMatch` with neutral tactics
  equals a match with no sliders on the same streams (MAT-101).
- Sliders act after strength (WM-56): `clubStrength` and `autoLineup` never read tactics.
- `openMatch` reads each side's tactics and fit once: the chance rate × `goalMultipliers` (WM-155, WM-177), each clone's
  injury probabilities × `injuryMultiplier` (WM-178), its load × `pressingLoad` (WM-78), and the contest loss of the side
  pressed × `pressLost` (WM-55, beside WM-207). `settleMatch` takes the condition with the side's pressing (WM-79).
- `playMatchday`, the cups and the friendlies build each side with `matchTactics`: an AI side's sliders come from its
  lineup's fit at kick-off and are never stored on the club, so building a side writes nothing (MAT-106).
- With the tactics left to the user's manager (WM-257, `delegation.ts`), the club's sliders are `aiTactics` on the fit of
  the eleven that plays, the stored lineup passed through `keptLineup` for the competition, with the manager's style.

### 9.13 AI — WM-10, WM-16, WM-38, WM-42, WM-57, WM-108…WM-112

| Module | Function | Rule |
| --- | --- | --- |
| `ai/draft.ts` | `draftScore()`; `chooseDraftPick(world, d, clubId, options)` | WM-10, WM-16, WM-38 |
| `lineup.ts` | `autoLineup()` serves AI lineups (rotation on) and the user's auto-pick (rotation optional) | WM-24, WM-75 |
| `ai/market.ts` | `aiPlan(world, clubId)`: expected revenue, reserve, wage room, fee limit | WM-108 |
| `ai/market.ts` | `aiOpen(world, d, clubId, day, scan, open)`: one need per day, minimum fill, then the best affordable upgrade; skips clones that joined a club this season; `negotiation.ts`'s `aiOpenFor(session, clubId)` opens it at WM-110's first offer | WM-92, WM-109 |
| `ai/market.ts` | `aiBid(n, deadline)`, `feeAnswer()`, `aiTerms(n, max, deadline)`, `termsAnswer()`: limit, offers, counters, acceptance | WM-94, WM-97, WM-110 |
| `ai/market.ts` | `renewalsDue()` on window day 1, opened by `negotiation.ts`'s `aiRenewals(session, clubId)`; `isListed()`, with the starters paid above the median starter while the wage bill exceeds 68% of revenue | WM-95, WM-111 |
| `ai/market.ts` | below-zero behaviour: listing, discounted sales, minimum-only signings; `replacementFor()`, the free agent a seller at a minimum signs as the sale completes | WM-90, WM-112 |
| `ai/transfers.ts` | `aiUpkeep(session, clubId)` | WM-42 |
| `ai/sliders.ts` | `aiTactics(fit)` | WM-57 |

- **Input boundary (WM-10):** AI functions receive an `AiCloneView`: current sub-attributes,
  proficiency, age, injury, market value, wage, contract, season and last-season ratings (a young
  clone's projected values come from these, WM-11). `AiCloneView` has no
  field for Intangibles, `potential`, F, R, `devShift`, `declineMult` or `statureScore`, so the type
  system enforces WM-10; `ai.test.ts` asserts that two clones equal on `AiCloneView` and different on
  hidden values are ranked by clone id only.
- Ties: lower clone id for every AI choice (WM-10, GQ-7), through one helper in `ai/draft.ts`.
- **Clone decisions** (personal terms, refusals, renewal refusal: WM-96, WM-97) are the clone's
  choices, not a club's: `termsAnswer` and `refuses` in `ai/market.ts` read the clone's ambition and
  the negotiation only, and never reach an AI club's choice or a view.
- **AI-to-AI negotiations** run without the user: an AI buyer against an AI seller or a free agent
  resolves every round with the rules above, so the market moves at the same pace whether or not
  the user negotiates.

### 9.14 `history.ts`

Writes one `SeasonRecord` on entering `summary` and keeps `lastRollover`. Top scorers list every
clone tied on the highest count (WM-28, GQ-8). The record also holds every division's final table and the
top scorers of every division and cup, and `history.cupGoals` adds up each clone's cup goals. `honours.ts`
reads them: the winners by season, the titles by club, a past final table, and the all-time scorers, a
division's from the clones' season rows at the clubs of its final tables and a cup's from `cupGoals`, the
season in play added. A record from a version without these fields gives its champions and cup winners, and
the table and top scorers of the user's division alone. No per-clone star history is kept (decision 6, §16).

The clones' own record (WM-148): on entering `summary`, before the rollover resets
`seasonStats`, every living clone gains a `SeasonRow`, with its club at that moment, and every clone
aged 16 or more at a division champion or a cup winner gains a `TrophyRow`. A row with starts also keeps the season's average
rating in tenths, `round(ratingHalves / starts × 5)`, and no won, drawn or lost; a row with no start holds none, nor does a row
of an older save, whose card and record show a dash. The 20-club world plays one
division, so its only competition is 0 and the league champion is the only winner. At retirement
`retireClone` builds the `CloneRecord` from the clone. The rest is derived at view time: the clubs in
order, seasons per club and totals from the rows; the best season as the row with the most goals,
then the most starts, then the earliest; top-scorer seasons from `SeasonRecord.topScorers`.

The coaches' record (WM-238, G366): on entering `summary` every coach clone, then the user's manager, gains a row with the club
he manages (the user's club for the user's manager), its final league place and division (both absent when he has no club), and a
`TrophyRow` per competition that club won. When he retires, `retireCoach` appends his `CoachRecord` to `history.retiredCoaches`;
the queries `coach-almanac` and `retired-coach` read it by its place in that list. A coach's season row in a view carries the
club, its final place and division, and the trophies won that season; his page lists his seasons latest first.

The managers at work read the same rows: the user's manager at his club and each coach clone on a club's bench.
`coach-almanac` lists them in `working`, the user's first, then by trophies, seasons and name, at most 50, beside the retired `rows`,
and its `total` counts both. `manager-record` gives one's clubs, seasons and trophies by his club. The season in play has no stored
row before the summary, so the view adds it last, at his club, with no place, division or trophies; at the summary its row is there and is counted once, on his card
(`manager-card`) too. A season without a club counts no club in either list.

`nameOf(world, cloneId): CloneName | null` reads `clones`, then `history.retired`. A `discard` item
of `market.news` carries its own name, because that clone leaves no record; it arrives with
`market.news`. A null name renders as "Clone #id" (`clone.unknown`); it can only happen for an
academy clone that started a match and left the same season.

### 9.15 `codec.ts`, `validate-world.ts`, `replay.ts`

```ts
type CloneJson = Omit<Clone, 'potential'> & { potential: number[] }          // integers 1–255 in ATTRS order
type WorldJson = Omit<World, 'clones'> & { clones: Record<number, CloneJson> }
function encodeWorld(world: World): WorldJson                                  // shares every object but the clones with world
function decodeWorld(json: unknown): { world: World } | { errors: WorldError[] }   // no pack: drift is binding.ts's (§13.7)
type WorldErrorCode = 'shape' | 'version' | 'range' | 'unknown-club' | 'duplicate-dna' | 'clone-placement'
  | 'lineup' | 'phase' | 'ledger' | 'contract' | 'negotiation' | 'ids' | 'press' | 'identity' | 'transfers'
interface WorldError { code: WorldErrorCode; path: string; detail: string }
```

The only typed array of a world, a clone's `potential`, becomes an integer array; every other value is JSON already, so
`worldHash` hashes `encodeWorld`'s form and a decoded world has the hash of the world it came from (SAV-001). A clone's `form`
and `lastRatings` are world state and enter the save. The day's value lives in the match state and is drawn again. A save
holds no match events and is never taken while a followed match is open (§13.4). `replay.ts` feeds the commands of a followed
match from the journal like any other.

`decodeWorld` runs `validateWorld` and stops at 50 errors. First the shape: the schema names every key of every world type,
typed against the type itself, so a field added to the world fails the type-check of `validate-world.ts` until the save carries
it; a key missing, unknown or of the wrong type is `shape`, a value outside its range `range` (potentials 1–255, the clamps of
WM-2, WM-6, WM-7, WM-8, WM-188 and WM-189, condition 0–100, slider levels of WM-53, a window day within its window, position
levels 1–4, popularity 0–255, non-negative counters, stats and capacities, positive wages); `worldVersion` is `version`. Then,
on a world of the right shape, the rules between records, each under its code:

- `ids`: every record under its own id; `nextCloneId` above every living and retired clone; coaches below `nextCoachId`;
  negotiation ids ascending and below their counter.
- `unknown-club`: every club in exactly one division and one league, with a rank; every club a clone, a coach, the user, a
  job offer or a draft order names is a club of the world; `noClub` present exactly while the user has no club.
- `duplicate-dna`: one living clone per DNA (WM-14).
- `clone-placement`: the youth draft's prospects are distinct living free agents.
- `lineup`: a stored lineup names 11 starters and no clone twice, its captains among them, and every clone of it and of the
  takers' lists is a clone of the world, living or retired: a clone who left stays in the user's held lineup until the next
  squad phase refills it (`keepUserLineup`), through the youth draft.
- `phase`: the season state is the world's season with its divisions; the draft only in season 1 with its cursor in the order;
  the youth draft's round and pick inside it; each division's positions are its clubs and its results their fixtures; the
  matchdays played and unplayed agree with the phase, the youth draft counting as the new season's start (it runs after the
  rollover).
- `ledger`: every club's budget is its season ledger's sum.
- `contract`: a contract exactly at a club once the season-1 draft has ended, running to this season or later, except for the
  clone of a pre-agreed purchase, whose contract runs on until he moves (WM-245).
- `negotiation`: a closed one has its end; an open one names clubs of the world, a seller exactly for a purchase, its clone at
  the seller (purchase), the buyer (renewal) or free (signing), a turn of its stage, and no second open one of its buyer for
  its clone.
- `press`: this season's issues in ascending order, `newsCursor` within `market.news`, every reference resolving (§9.17).
- `identity`: every clone, record, coach, referee, manager and news name has a first name, a code of three capitals and a
  generation from 1 to `bank.generations[dnaId]`; shirt numbers are 1–99, unique in a club and held only at a club; season rows ascend; trophy rows name a competition
  from 0 to 13; no id is both living and retired. Repeated names are not checked, because a later pack may move a code (§13.7).
- `transfers` (WM-113): the moves kept of the ended seasons in ascending seasons, each before the world's season (a move of
  the world's season only at its rollover, WM-128's), its day
  within its window (0 at the rollover), its clone below `nextCloneId`, at least one club, and a fee only with both clubs; every
  item of `news` of the world's season.
- `almanac`, checked with the shape: a repository and its commit of 40 hex both set or both null, a fingerprint
  `sha256:<64 hex>`; the envelope compares it with the pack (§13.6, §13.7).

Not checked, because the engine does not hold them in every saved world: pre-agreed purchases, which lapse as
their window opens when their clone left the seller or retired or their club left the world (`pending.ts`); and WM-41's squad
sizes; a number for every clone at a club, because a clone the Accord sells on a matchday (WM-241) joins with none until the
rollover (WM-147). It then builds the `World`, converting `potential` arrays to `Uint8Array`. The world after every command of a synthetic
career, from `createCareer` to summer-window day 2 of season 2, decodes to its own hash (SAV-001), and every check has a
negative fixture (SAV-006).

### 9.16 Harness (`harness/*.ts`, `bin/balance.ts`)

```
node packages/engine/bin/balance.ts --seasons N --seed S [--pack runtime-pack.json] [--out dir]   # make balance
node packages/engine/bin/balance.ts --metrics latest.json [--out dir]                             # re-evaluate saved seasons
node packages/engine/bin/balance.ts --long --runs R --years Y --seed S [--bands lifecycle|all]   # make balance-long
node packages/engine/bin/balance.ts --sliders --seasons N --seed S [--workers J]                   # make balance-sliders
node packages/engine/bin/balance.ts --tactics --seasons N --seed S [--workers J]                   # make balance-tactics
node packages/engine/bin/balance.ts --signal --seasons N --seed S [--workers J]                    # make balance-signal: WM-165, WM-166 on matches forked at minute 60
```

- Pack: without `--pack` the CLI reads the pack `make runtime-pack` builds; `--pack` reads a runtime pack file and refuses
  a different `runtimeVersion`. The report names the pack by the first 16 hex digits of its SHA-256.
- Season mode: N independent careers on seeds S…S+N−1, each `createCareer` with an auto policy
  (`nextStep` with automatic answers: auto-complete draft, auto lineup with rotation, the AI market
  rules for the user's club in every window, auto youth pick: WM-114), one season each, summer and
  winter windows included; metrics per WM-17, WM-59…WM-66, WM-76 (starters only), WM-163, WM-167,
  WM-182, WM-183, WM-186 and WM-197. The user's club is the league
  club with the most pack legends linked to it, ties to the lower id (WM-114). Each figure is computed
  per season (population standard
  deviations; Spearman on ordinal ranks with ties in ascending club id; an injury counts its whole
  drawn duration) and a band reads the mean over the seasons; the WM-66 shares are pooled over every
  club-season. The chain's figures come from an observer the harness passes in `Session.harness`,
  which reaches each `MatchContext` with the WM-25 inputs of both lineups: per match it reads WM-25's
  expected goals, WM-27's odds, shots, shots on target, possession (the home side's share of the
  minutes with the ball), goal minutes, the chain's events and the added time, and it draws nothing,
  so a season plays the same with and without it (BAL-011). They pool over every match and
  club-season as the reference simulation's `chainFacts` pools them: WM-163 compares goals and
  results with WM-25…WM-27 and regresses club points on expected points (`3H + D` summed over a
  club's matches); WM-167 reads shots, conversion, shots on target, the population sd of possession
  over matches and the largest gap of a quarter hour's share of goals to Wyscout's (added time in the
  last quarter of each half); WM-182 the defenders' and own goals' shares; WM-183 the restart counts
  per match (sendings-off are second yellows plus reds, first yellows each clone's first yellow card of
  the match, headed shots every header) and each half's mean added time. WM-61 (DEC-57), WM-163's home-win, draw
  and away-win gaps (DEC-136) and its slope are judged on 100 seasons or more and printed on fewer; the
  report marks them.
- User coach: each harness career's user manager is the pack coach at place ⌊u × n⌋ in ascending id, u from
  stream(seed, 'harness-user-coach'); when he retires the harness picks the free coach (`freeCoaches`) at place ⌊u × n⌋, u
  from stream(seed, 'harness-user-coach', season).
- Coach attributes (WM-231): at matchday 1 the harness reads each AI club's manager through `managersOf`, the
  formation its auto-lineup plays, and, at the summary, each club's league starts by clones aged 21 or less. An AI
  club-season with a manager gives his z values, whether it plays his formation, its young starts, its points and its
  expected points (`3H + D`, as WM-163), so it exists only with the observer. Pooled over the fixture's seasons, or over
  every division-season of the world, the report's `coachAttributes` rows read the share on his formation (45–70%), the
  OLS slope of young starts on z_D, the slope of points less expected points on z_M and the difference of that surplus
  on his formation and off it, each over its standard error with a floor of 2; the share is judged in both reports, the
  three effects in the world's and printed in the fixture's. WM-138's most chosen formation is judged in every Liga
  Secunda (DEC-76).
- `--metrics` reads the `perSeason` list of an earlier `latest.json` and evaluates it again without
  playing; exit 2 when the pack or the metrics file cannot be read, 64 on a usage error.
- Long mode: R careers of Y seasons on seeds S…S+R−1 through the career API with the WM-114 policy.
  Between seasons the harness sends `continue`, answers each `youth-pick` with `auto-draft-youth`, and
  on summer-window day 1 applies `aiUpkeep` to the user's club, after the AI clubs' upkeep (WM-114
  gives the user's club the AI upkeep rule; the engine has no upkeep stage for it, GQ-3). When upkeep
  finds no free agent of a needed role and the user's squad still fails WM-41 on the last summer day,
  the harness opens matchday 1 as that day does (`passDeadline`), because no AI club is held at the
  deadline and the reference simulation plays club 0 short. Figures read
  at matchday 1 of every season: league strength `ln(Ō / Ō₁) + ln(R̄s / R̄s₁)` of the means over the
  clubs of their 4-4-2 auto-lineups (the reference takes the log of the means), mean age of the eligible
  clones at clubs, smallest and largest eligible squad (WM-67), the top-3 share of the 50
  highest-`draftScore` eligible clones (WM-50), and the WM-77 shares of outfield clones at 23 whose
  season starts at ages 18–22 are all known; over the season, the WM-115 match figures and the WM-116
  spread as in season mode, and the starts and per-start condition multiplier of the matchday-1
  starters (WM-81, WM-82, with the recovery rate and body load at season end). A season band holds when
  every season's mean over the runs lies inside it; WM-77, WM-81 and WM-82 read the facts pooled over
  every run. The identity band (WM-150) counts, after each window (before matchday 1 and before the
  first matchday after the winter window), a second living clone of a DNA, a number repeated in a
  club, a clone at a club with no number in 1–99 and a number held with no club; at the end of the
  run it counts repeated names and repeated pairs of code and generation over the living clones and
  `history.retired`. Each count is a run band with limits 0–0, summed over the runs, and the report
  adds the clones created, living at the end and retired with a record. `--bands lifecycle` judges
  WM-67 mean age and squads, WM-77, WM-81, WM-82 and WM-150 and prints the others; `--bands all` (the
  default) judges every band. The economy and market figures (WM-117…WM-122) follow the reference's
  `ecoSeason`, at season end over the clubs (in the four-league world over each Liga Prima's, one row
  per Liga Prima): league wages over league revenue, the season ledgers' `wagesK` against media equal,
  popularity and merit shares plus tickets (WM-117), and the richest club's revenue over the median
  club's (WM-119); the purchase, free-agent and upkeep items of the season's `world.news` (its rollover,
  summer and winter windows) into the clubs, per club, and the share of those purchases with neither
  side the user's club (WM-118); the population sd of popularity after the summary's step (WM-120);
  `corr(ln M, ln V*)` and `exp(median |ln M − ln V*|) − 1` over the eligible clones at the clubs, M the
  market value and V* `fundamentalValue` (WM-121); the expiry items from the clubs, per club (WM-122).
  WM-122's free agents are the eligible clones with no club at the opening of summer-window day 1,
  the world's one pool × 20 / its clubs. WM-118 and WM-122 read the seasons from season 2
  (`fromSeason`). WM-119's run below Cr 0 is a run band: the
  most consecutive matchdays below Cr 0 of any club of the world (`negativeMatchdays` read after every
  matchday), the longest over the runs.
- Slider mode (`harness/sliders.ts`): on seeds S…S+N−1 the career is played to the kick-off of
  matchday 1 with the WM-114 policy; from that world every club of the fixture in turn plays the season
  to matchday 38 once at neutral sliders and once for each slider, passing style and mentality included, and value
  1, 2, 4, 5 with its other sliders at 3, in every match (`Session.harness.tactics`), while every other
  club keeps its AI sliders (WM-57). A value's change is the club's league points per game against its
  neutral season on the same seed, so a club-season's 25 seasons share every draw until the sliders
  change a match (§6.4). WM-58 reads each value's mean change over the club-seasons and its
  best-choice share: a club-season's best value is the one with the largest change, neutral when none
  gains, ties split equally; neutral's share is printed and not judged. The club-seasons play in J
  worker threads (`--workers`, default up to 4 with two cores left free) and the report lists them in
  seed and club order, so J changes no figure. `make balance-sliders` plays `SLIDER_SEASONS` seeds, 4 by default.
- Tactics mode (`harness/tactics.ts`): on seeds S…S+N−1 the career is played to the kick-off of matchday 1 as the slider
  mode plays it, then the fixture's season with every club on its AI rule. At every league match, through the session's match
  observer, each side's lineup is placed against the other's by the coach's score (`coachScore`: the goal difference of the chain's
  stationary ball, a Markov chain of the 270 actions over the zones of the ball and each side's goalkeeper state, read on the engine's
  WM-152, WM-154, WM-155 and WM-232 values and the chain's means of that match, without live factors, home advantage or score term):
  up to 8 rounds of the best swap of two outfield clones of one role (`placeLineup`). The match is played again from its own context
  with the placed lineup (`playMatch`, the streams keyed by season, fixture and minute), then with each other formation the club can
  field (`formationLineup`, rotation on). WM-164 reads a club-season's league points with the placed lineups less its points as
  played, on the mean over the club-seasons, and each formation's best-choice share, the one played included and ties split; each
  other formation's mean change a season is printed. The seeds play in J worker threads and the report lists the club-seasons in
  seed and club order. `make balance-tactics` plays `TACTICS_SEASONS` seeds, 40 by default.
- Output: `reports/balance/latest.json` and `latest.md` (season), `long.json` and `long.md` (long),
  `sliders.json` and `sliders.md` (slider mode), `tactics.json` and `tactics.md` (tactics mode); one
  row per band with value, band, PASS/FAIL, whether it is judged, and, as information that decides
  nothing, the share of single seasons inside the band with the lowest and highest season; the JSON
  also keeps every season's figures, the chain's sums among them, and holds no clock reading, so equal
  flags write equal files; exit 1 on any judged FAIL.
  `bands.ts` reads the band limits from `constants.ts`, never from literals.

### 9.17 `news.ts` — WM-9, WM-68, WM-74, WM-113

```ts
type IssueKey =
  | { kind: 'draft'; season: Season }                                            // season 1, at career start
  | { kind: 'window'; season: Season; window: 'summer' | 'winter'; day: number }  // §12.9 cadence
  | { kind: 'matchday'; season: Season; matchday: number }                        // after every matchday
  | { kind: 'review'; season: Season }                                            // season end; built from History, never stored
interface PressState {
  issues: IssueRecord[]                   // the current season's published issues, oldest first; emptied at rollover
  pending: NewsItem[]                     // facts collected since the last issue, e.g. youth picks made over several commands
  newsCursor: number                      // length of market.news at the last publication
}
interface IssueRecord { key: IssueKey; number: number; items: NewsItem[] }   // the lead first, then the sections in order
type NewsItem =
  // references, resolved at view time from records that never change once written
  | { kind: 'user-match'; fixture: FixtureIndex }                       // SeasonState.results
  | { kind: 'round'; matchday: number }                                  // the matchday's other results
  | { kind: 'table'; afterMatchday: number }                             // standings after that matchday (WM-35)
  | { kind: 'transfer'; index: number }                                  // market.news[index] (WM-113)
  | { kind: 'more'; section: SectionId; count: number }                  // items past a section's cap
  // facts copied at publication, because later state changes them
  | { kind: 'title'; clubId: ClubId; points: number; matchdaysLeft: number }
  | { kind: 'draft-open' | 'window-open' | 'window-close'; count: number }   // rounds; window days; deals in the window
  | { kind: 'injury'; cloneId: CloneId; clubId: ClubId; matchdays: number; cause: 'match' | 'training' }
  | { kind: 'stars'; cloneId: CloneId; clubId: ClubId | null; age: number
      changes: { category: VisibleCategory; from: Stars; to: Stars }[] }    // one clone's stars-changed events of the matchday
  | { kind: 'youth-pick'; cloneId: CloneId; clubId: ClubId; round: number; pick: number }
  | { kind: 'retired'; cloneId: CloneId; dnaId: DnaId; clubId: ClubId | null; age: number; returnsSeason: Season }
  | { kind: 'record'; record: RecordKind; cloneId: CloneId | null; clubId: ClubId | null
      value: number; previous: { value: number; season: Season } | null }
  | { kind: 'legend'; cloneId: CloneId; dnaId: DnaId; fact: 'palmares' | 'career' | 'style' | 'origin'; index: number }
type RecordKind = 'season-goals' | 'career-goals' | 'biggest-win' | 'unbeaten-run' | 'record-fee' | 'points'
type SectionId = 'lead' | 'match' | 'round' | 'table' | 'scorers' | 'season' | 'market' | 'injuries'
  | 'growth' | 'retirements' | 'records' | 'legend'

type DecisionItem =                                                      // derived, never stored (§7.3)
  | { kind: 'decision'; decision: Decision; actions: DecisionAction[] }
  | { kind: 'renewal-prompt'; cloneId: CloneId; demandWageK: number; demandYears: number; actions: DecisionAction[] }   // WM-98
interface DecisionAction {
  id: 'accept' | 'counter' | 'walk-away' | 'renew' | 'auto-pick' | 'auto-complete' | 'open'
  command: Command | null                 // sent as it is, or after the user fills `inputs`; null for a link
  inputs: { field: 'feeK' | 'wageK' | 'years'; initial: number }[]   // Counter only; initial: the other party's last figure
  link: 'tactics' | 'draft-board' | 'youth-draft-board' | 'negotiation' | 'renewals' | 'market' | null
}

function collect(session: Session, events: EngineEvent[]): void          // after every accepted command: facts into press.pending
function issueDue(world: World, before: Phase): IssueKey | null          // the issue the command's phase change publishes
function publishIssue(session: Session, key: IssueKey): IssueRecord      // ranks, appends to press.issues, empties pending
function reviewIssue(session: Session, season: Season): IssueRecord      // from the season's SeasonRecord, on demand
function decisionItems(session: Session): DecisionItem[]
function newspaperView(session: Session, key?: IssueKey): NewspaperView  // §10.1
function archiveView(session: Session): NewspaperArchiveView
const PRESS = { caps, recordThresholds, legendRepeatGap: 10 }            // presentation values of §12.9; no WM rule
```

1. **Publication.** `applyCommand` passes the events of every accepted command to `collect`, which
   keeps what the next issue needs in `press.pending` (`stars-changed`, `injury`, `youth-drafted`).
   It then calls `issueDue`; when that returns a key, `publishIssue` builds the issue from the world
   and `press.pending`, empties `pending` and pushes `issue-published`. `createCareer`
   publishes the draft issue, the command that leaves a matchday and its cup day the issue of that matchday, and a command that enters a
   window issue day (§12.9) publishes that window issue: the end of a draft for summer day 1, and
   `advance-window-day` for the later days. The review issue is not stored: from `summary` to the end
   of the youth draft the latest issue is `reviewIssue` of the season just played, built from the
   `SeasonRecord` written on entering `summary` (§9.14). The rollover empties `press.issues` and
   keeps `pending`, so the youth draft reaches the first summer issue. Collection and publication
   read the world, the events and the pack, write only `press`, and draw only from
   `stream(seed, 'press', season, tag)` (§6.3).
2. **Ranking.** `publishIssue` gathers each section's candidates (§12.9), orders them (the user's
   club first, then the section's measure, then the lower id), cuts each section at its cap with
   one `more` item for the rest, takes the lead by the §12.9 lead order out of its section, and
   stores the lead first and the sections in their fixed order. No order uses a rating, a condition,
   `draftScore` or another ability aggregate (P3); the growth order uses the stars of one visible
   category, as `SquadSort` does.
3. **References and facts.** Items whose source never changes once written are stored as
   references: the current season's results, the table after matchday n (derived from those
   results) and `market.news` entries. What later state would change (the club of a clone that
   moves, injuries, star changes, records, the legend pick) is copied at publication, so an
   archived issue reads the same after later commands and after a save and load.
4. **Decision items.** `decisionItems` maps `pendingDecisions` (§7.3) to
   items in the §12.9 order. Each action holds the command the UI sends; Counter holds a command
   whose `inputs` the user fills. The engine validates them as any other command (§8.3); building an
   item reserves nothing, so a stale action is rejected with its usual code (`negotiation-closed`,
   `not-your-turn`, `wrong-phase`).
5. **Views.** `newspaperView` resolves references, joins names and legend prose from the pack
   (§13.7) and adds the decision items and the next match to the latest issue only. `archiveView`
   lists this season's issues newest first and one review issue per earlier season from
   `History.seasons`. A DNA missing from the pack drops its `legend` item; other items keep the clone's
   own name (§13.7).
6. **Farewell (WM-149).** A `retired` item joins its `CloneRecord` at view time, which never changes
   once written, so an archived issue reads the same. The view carries the name, age, clubs, seasons,
   starts, goals and trophies; `case` is `honours` when the record holds a trophy row and `plain`
   otherwise. Retirements past the section's cap count in its `more` item, as in any section.

- **Invariants:** the keys in `press.issues` belong to the current season and ascend strictly;
  `pending` is empty right after a publication; `newsCursor` ≤ `market.news.length`; every
  reference resolves; each `TransferNews` item is counted by exactly one published issue, selected
  or inside a `more` count; replaying the journal reproduces `press` (P1).

---

## 10. P3 enforcement at the boundary

**Rule (DEC-14):** only view models cross the worker boundary, and a view model carries abilities as
stars, never as 0–255 values or star ranges (DEC-88).

| Never crosses the protocol | Crosses as |
| --- | --- |
| `statureScore` | as a `reveal` level 1–3 on `draft-picked` for the user's own pick, and on the `transfer-news` or `negotiation-updated` event of the user's immediate signing or later arrival (DEC-37, G367); nowhere else, no card included (DEC-88) |
| the 10 Intangibles, current or potential | — |
| `potential`, F, R, `devShift`, `declineMult`, `primeShift`, `longevityShift` | — |
| `growthYears`, `declineDelay`, match experience, E30 (WM-69…WM-72, WM-190) | — (WM-9) |
| in-match load and match factor (WM-78, WM-80) | — |
| `condition` (WM-79) | integer 0–100 (a fitness state, shown, WM-9) |
| performance ratings (WM-68) | per starter in the match result; season average on the card (a performance statistic, never a sort key) |
| exact category means and sub-attribute values | `Stars` (half-steps 0.5–7.0, WM-1) |
| `draftScore`, `slotValue`, phase ratings, O, Rs, `s` | — (ability aggregates, P3) |
| market value (WM-107) | `marketValueK` (economic figure, allowed by P3) |
| contract wage and end season (WM-83), transfer-list flag (WM-95) | `wageK`, `contractEnd`, `listed` |
| club popularity, budget, ledger, capacity (WM-104, WM-105) | integers (economic facts) |
| fundamental value V* (WM-106) | — |
| reservation price, reservation wage, AI limit (WM-94, WM-97, WM-110) | — |
| the other party's last offer or counter in a negotiation | amount in k (the public part of a negotiation) |
| proficiency | value 0–255, shown as one of four words (WM-9, WM-20) |
| first name, DNA code, generation (WM-145, WM-146) | `CloneNameView`, with the DNA's `knownAs` beside them |
| shirt number (WM-147) | `shirt` |
| a retired clone's rows (WM-148) | `RetiredCloneView`: clubs, seasons, starts, goals, each season's and the career's average rating, trophies |

### 10.1 View-model types (`packages/engine/src/views.ts`)

```ts
type Stars = number                                     // 0.5…7.0, multiple of 0.5
type VisibleCategory = 'technical' | 'physical' | 'mental' | 'tactical' | 'goalkeeping'
interface CategoryView { category: VisibleCategory; stars: Stars }   // the current stars; no projected range (DEC-88)
interface CloneNameView { firstName: string; dnaCode: string; generation: number   // WM-145, WM-146
                          dnaName: string | null; dnaPrimeYear: number | null }     // the DNA's knownAs and primeYear (DEC-53); null when the pack lacks the DNA (DEC-12)
interface LegendView { dnaId: number; knownAs: string; firstName: string; lastName: string; nationality: string
                       birthYear: number; primeYear: number; role: Role; mainPosition: Slot   // role and position for the Almanac's rows
                       playingStyle: string | null; career: string | null
                       palmares: { competition: string; count: number }[]; noHonours: boolean
                       look: number }                                              // silhouette key: the DNA id
interface CloneRowView { kind: 'clone-row'; cloneId: number; name: CloneNameView; shirt: number | null; role: Role; age: number
                         mainPosition: Slot; categories: CategoryView[]; injuredFor: number
                         academy: boolean; clubId: number | null; marketValueK: number
                         wageK: number | null; contractEnd: number | null; listed: boolean   // WM-83, WM-95, WM-107
                         condition: number }                                              // 0–100 (WM-79)
interface SeasonStatsView { starts: number; goals: number; averageRating: number | null   // one decimal; null before a start
                            won: number; drawn: number; lost: number }
interface CloneCardView { kind: 'clone-card'; row: CloneRowView
                          subAttributes: { key: VisibleSubAttribute; stars: Stars }[]     // 50 (WM-9)
                          popularity: Stars                                              // the clone's popularity (WM-242)
                          proficiency: { slot: Slot; level: 1 | 2 | 3 | 4; learned: 2 | 3 | null }[]   // 17 (WM-19); learned: the whole level
                                                                                          // WM-193's minutes reached above level, else null
                          season: SeasonStatsView; career: CareerStatsView                // the career's average
                          seasons: CardSeasonView[]                                       // each finished season, oldest first (WM-148), with its average
                          dnaId: number                                                   // opens the legend's page
                          look: number                                                    // silhouette key: 32-bit hash of seed and clone id, not stored; no stature (DEC-88)
                          nationality: string | null }                                    // his DNA's country code, null for a DNA the pack lacks (WM-237)
interface MatchdayResultView { kind: 'matchday-result'; matchday: number
                               fixtures: { homeId: number; awayId: number; homeGoals: number; awayGoals: number
                                           scorers: { cloneId: number; name: CloneNameView; side: 'home' | 'away' }[]
                                           ratings: { cloneId: number; name: CloneNameView; side: 'home' | 'away'; slot: Slot; rating: number }[]
                                           injuries: { cloneId: number; name: CloneNameView; side: 'home' | 'away'; matchdays: number }[] }[]   // the match's injuries (WM-178)
                               gate: { fixture: number; clubId: number; attendance: number; capacity: number } | null }   // on the cup day, the user's home league match's gate; null otherwise
// the cup date's matches in the user's league cup and the two continental cups, the user's own in full
interface CupDayResultView { kind: 'cup-day-result'; date: number
                             cups: { cup: CupId; stage: CupStageName
                                     matches: { homeId: number; awayId: number; neutral: boolean; knockout: boolean; homeGoals: number; awayGoals: number
                                                extraTime: boolean; penaltiesWinner: number | null
                                                scorers: { name: CloneNameView | null; side: 'home' | 'away' }[] }[] }[]
                             own: ResultFixtureView | null }
// a played league fixture or cup match in full, for its report; division is null for a cup match, cup and stage are null for a league one
interface MatchResultView { kind: 'match-result'; fixture: ResultFixtureView
                            division: number | null; cup: CupId | null
                            matchday: number                                    // the fixture's matchday, or the cup date's league matchday
                            stage: CupStageName | null                          // a cup date's stage; null for a league match
                            neutral: boolean; extraTime: boolean; penaltiesWinner: number | null }   // a cup tie's ground and how it ended
// CareerView.nextCup: the user's next cup match at or after the next league matchday, or null
interface NextCupView { cup: CupId; stage: CupStageName; date: number                     // date: the league matchday it follows (WM-136)
                        opponentId: number | null; home: boolean | null; neutral: boolean } // opponent and venue once WM-131's draw fixes them
// CareerView.lastCup: the date of the last cup match the user's club played this season, null before its first
interface DraftView { kind: 'draft'; round: number; rounds: number; role: Role             // WM-16; round from 0
                      onTheClock: number | null                                           // club id; null when complete
                      pick: number; turns: number                                         // the turn on the clock in this round, from 0, and the round's turns
                      candidates: CloneRowView[]; quota: Record<Role, { have: number; need: number }>
                      squad: CloneRowView[]                                               // the user's club so far, its 18 first (DEC-64)
                      picks: { pick: number; clubId: number; cloneId: number; name: CloneNameView }[] // this round, in pick order (`DraftState.picks`); no level of any kind (DEC-37)
                      pickedRows: CloneRowView[] }                                       // the rows of `picks`' clones, in pick order: the screen lists them until the ticker plays each pick, then a second as taken
interface DraftPicksView { kind: 'draft-picks'; rounds: DraftPickView[][] }               // every round's picks so far, round 0 first
// candidates and squad show current stars only (DEC-64), as every row does (DEC-88)
interface NewspaperView { kind: 'newspaper'; latest: boolean
                          issue: { key: IssueKey; tag: string; number: number; leagueName: string }
                          decisions: DecisionView[]                                       // [] unless latest
                          lead: NewsItemView
                          next: NextMatchView | null                                      // latest issue only
                          sections: { id: SectionId; items: NewsItemView[]; more: number }[]
                          contractsEnding: NewsItemView[] }   // the user's contracts ending this season, from the world on every day of the season (WM-98)
type NewsItemView = { kind: NewsItem['kind']; key: string; case: string } & NewsItemFields
  // one field set per kind: ids as numbers joined with `name` (a CloneNameView) or `clubName`; `user-match` as a MatchdayResultView
  // fixture with ratings in lineup order; `round` the same without ratings; `table` as StandingsView rows;
  // `transfer` as the TransferNews fields; `legend` with the fact text from the pack; `retired` with age, clubs,
  // seasons, starts, goals, trophies and the return season, case `honours` or `plain` (WM-149)
interface DecisionView { kind: 'decision'; type: Decision['kind'] | 'renewal'; key: string
                         blocks: 'play-matchday' | 'advance-window-day' | null
                         clone: { cloneId: number; name: CloneNameView } | null; clubName: string | null
                         figures: { offerK: number | null; counterK: number | null; wageK: number | null; years: number | null }
                         problems: (LineupProblem | SquadProblem)[]; actions: DecisionAction[] }
interface NextMatchView { matchday: number; opponentId: number; opponentName: string; home: boolean
                          starters: { cloneId: number; name: CloneNameView; slot: Slot; condition: number }[] }   // [] outside the matchday phase
interface NewspaperArchiveView { kind: 'newspaper-archive'; issues: { key: IssueKey; tag: string; number: number }[] }   // newest first
interface TransfersView { kind: 'transfers'
                          items: (Omit<TransferNews, 'name'> & { name: CloneNameView | null; fromName: string | null; toName: string | null })[] }
interface LegendListView { kind: 'legend-list'; who: 'players' | 'coaches'; text: string; total: number   // the first 50 matches, by knownAs
                           rows: { dnaId: number; knownAs: string; role: Role | null; nationality: string; birthYear: number }[] }   // role null for a coach
interface LegendPageView { kind: 'legend-page'; legend: LegendView                        // who he is, then a part for each career he had;
                           player: LegendPlayerView | null; coach: LegendCoachView | null }   // no rating, no stature
interface LegendPlayerView { primeYear: number; role: Role; mainPosition: string; playingStyle: string | null; career: string | null
                             palmares: { competition: string; count: number }[]; noHonours: boolean; clubName: string | null   // the club of the almanac
                             clones: { cloneId: number; name: CloneNameView; living: boolean; clubId: number | null   // its club now, or its last,
                                       seasons: number; starts: number; goals: number; trophies: number }[] }   // named through the switch; by generation
interface LegendCoachView { spells: { team: string | null; nation: string | null; from: number | null; to: number | null; caretaker: boolean }[]   // by start year
                            honours: { competition: string; seasons: string[] }[]          // both [] when the bank holds none
                            mentality: number                                             // (WM-234): his style's sixth level, 1–5; 3 with a five-level style or none
                            clones: { name: CloneNameView; user: boolean; clubId: number | null; record: number | null   // at work, free or a retired coach's record
                                      seasons: number; clubs: number; trophies: number }[] }   // the user's manager included; by generation
interface LegendCareerView { kind: 'legend-career'; dnaId: number                         // one legend of the Almanac (§4.5); null when missing
                             career: { seasons: { season: string; clubName: string | null; apps: number | null; goals: number | null; conceded: number | null }[]
                                       national: { team: string; from: number | null; to: number | null; apps: number | null; goals: number | null }[]
                                       awards: { name: string; season: string; team: string | null }[] } | null }
                                       // the block's entry with the pack's club ids named and no `source` or `review` key: documented or drawn is never shown
interface WorldAlmanacView { kind: 'world-almanac'; text: string; total: number          // the first 50 matches, last retired first
                             rows: { cloneId: number; name: CloneNameView; retiredSeason: number; seasons: number
                                     starts: number; goals: number; trophies: number }[] }
// (WM-148): a finished season's or a career's average rating to one decimal, each season's weighted by its starts in a career's;
// null with no start, on a season with starts of an older save, and on a career that holds one
interface CardSeasonView { season: number; clubId: number | null; starts: number; goals: number; averageRating: number | null }
interface CareerStatsView { starts: number; goals: number; averageRating: number | null }
interface RetiredCloneView { kind: 'retired-clone'; cloneId: number; dnaId: number; name: CloneNameView; birthSeason: number; retiredSeason: number
                             clubs: { clubId: number | null; seasons: number }[]             // in the order joined; named through the switch
                             seasons: CardSeasonView[]                                       // each with its average
                             trophies: { season: number; competition: number }[]
                             totals: CareerStatsView                                         // the career's average
                             best: { season: number; starts: number; goals: number } | null
                             topScorerSeasons: number[] }
// also: ClubListView, CareerView, SquadView, LineupView, SlotCandidatesView, StandingsView, FixturesView,
// ScorersView, MarketView, NegotiationsView, FinancesView, ContractsView, SeasonSummaryView, RetirementsView,
// YouthDraftView, HistoryView, plus one payload type per push event
```

Every clone in a view carries a `CloneNameView`, so one component can show the clone's name or the
DNA's (§10.4). Lists sort by the clone's name, first name, then code, then generation, whatever the
switch shows. The card holds no legend block: it links to the legend's page, and its profile
text comes from the clone's visible stars, never from the legend's prose. Search text is folded
for case and accents.

### 10.2 Allow-list

`views.ts` exports `VIEW_KEYS: Record<ViewKind, readonly string[]>` (the exact key set of each view
object and nested object) and `FORBIDDEN_KEYS` (`statureScore`, every Intangible key, `potential`,
`current`, `fidelity`, `realisation`, `devShift`, `declineMult`, `growthYears`, `declineDelay`,
`experience`, `load`, `matchFactor`, `centre`, `truePeak`, `draftScore`, `slotValue`,
`strength`, `offence`, `resistance`, `phases`, `fundamentalValue`, `reservationK`,
`reservationWageK`, `limitK`, `hidden`). `statureScore` is allowed on no view (DEC-88), and `reveal`
only on the `draft-picked` payload, on an arrival's `transfer-news` and on a `negotiation-updated` event (DEC-37, G367). `rating` and `averageRating` are allowed only inside
`MatchdayResultView`, `SeasonStatsView`, the `user-match` item of `NewspaperView` and, `averageRating` alone, a finished season's
`CardSeasonView` and a career's `CareerStatsView` on the card and in `RetiredCloneView`; `SquadSort` and every list query reject them as a sort key. `assertViewShape(value)` walks a value
and fails on an unknown kind, a missing or extra key, a forbidden key at any depth, or a field typed
`Stars` that is not a half-step in 0.5–7.0.

### 10.3 How tests prove it

1. **Engine (VIS rows):** `views.test.ts` plays a synthetic career through every phase
   (season-1 draft, windows, matchdays, season end, youth draft), runs every `Query` variant at each phase
   and passes each result and each event payload through `assertViewShape`. A canary clone with
   Intangibles set to a distinct pattern and a pack `statureScore` of the maximum is included; its
   serialized views must contain none of those values in any ability field, and no view carries its
   stature (DEC-88).
2. **Worker (PRT-009):** the host test drives a season through messages and runs
   `assertViewShape` on every outgoing response and push. In development builds the host calls
   `assertViewShape` before each `postMessage`; production builds skip it.
3. **Type level:** `protocol.ts` types responses as unions of view types only; no engine domain type
   is reachable from a response type (`tsc` fails otherwise).

### 10.4 Screens that name a clone

One `CloneName` component renders every clone name through `cloneNameText(name, mode, form)`
(`game/src/i18n/names.ts`). `NameSwitch`, in the header of `ScreenFrame`, sets `mode` in the
`useNames` store. Changing it re-renders the screen with no worker request, and the engine never
sees it (DEC-25). The default mode is `clone`.

| Form | Mode `clone` | Mode `dna` | Used by |
| --- | --- | --- | --- |
| `full` | Kofi DSV-1 | Dosseva ’93 | every list and card |
| `first` | Kofi | Dosseva | the chronicle |
| `first-code` | Kofi DSV | Dosseva | the chronicle, for clones of one match who share a first name |

In mode `dna` the `full` form adds the DNA's `primeYear` as two digits after an apostrophe; the chronicle's forms keep the bare name so a line fits a phone's width (DEC-53). A null `dnaName` gives the mode-`clone` text in both modes. The Draft and YouthDraft rows lead with
the DNA's name in both modes, with the clone's name under it, because the DNA is what the user is
choosing. In mode `dna` a past list can repeat a name, so the legend's page and the Almanac of the
world keep a generation column.

The same switch names clubs: in mode `clone` a club shows its Latin name, in mode `dna` the name of its
original, the club of the almanac it stands for. Every fictional club has one
original, so the club views carry `realName` beside `name`, and a club's colours are the same in both
modes (DEC-55).

| Screen | View | Clones it names |
| --- | --- | --- |
| Squad | `SquadView` | every row, with its shirt number |
| PlayerCard | `CloneCardView` | the clone, with its shirt number |
| Draft | `DraftView` | candidates, the user's squad, the round's picks |
| Tactics, SlotCandidates | `LineupView`, `SlotCandidatesView` | starters, bench, candidates, lineup problems |
| Home (minimal) | `CareerView`, `NextMatchView` | the user's starters |
| MatchdayResult, CupDayResult | `MatchdayResultView`, `CupDayResultView` | scorers, ratings, injuries |
| Top scorers | `ScorersView` | every row; other divisions |
| Cups | `CupView` | scorers of a tie, the cup's top scorers |
| Newspaper Home, NewspaperIssue | `NewspaperView` | every item and decision; farewell articles |
| Transfers | `TransfersView` | every deal |
| Chronicle | the match view | the clone in control, the line of the minute, substitutions |
| Almanac, LegendPage, RetiredClone | `LegendPageView`, `WorldAlmanacView`, `RetiredCloneView` | clones of a DNA, retired clones |
| Market, NegotiationDialog, Negotiations, Bids, WindowReport | `MarketView`, `NegotiationsView`, `BidsView`, `WindowReportView` | every row and dialog |
| Renewals | `ContractsView` | every row |
| SeasonSummary | `SeasonSummaryView` | top scorers |
| Retirements | `RetirementsView` | every row |
| YouthDraft | `YouthDraftView` | prospects |
| History | `HistoryView` | past top scorers, through `nameOf` |

Start, NewCareer, Loading, PackError, NewspaperArchive, the League Table and Fixtures, Finances and
Saves name no clone.

**A name is a key to its card.** On every screen, sheet and report the name of a clone, of a
manager or of a referee opens his card over what is on screen, and closing the card gives the focus
back to the name. `NameKey` (`game/src/components/NameKey.tsx`) draws a name inside a row or a
sentence, `lineWithKeys` a catalogue line that names several, `CardName`, `ManagerKey` and
`RefereeKey` the names that stand alone. All open a clone through `openClone`
(`game/src/app/open-clone.ts`): the card of a clone of the world, the Almanac page of a retired one.
Back from that page returns to the screen as it was left (`useKept`).

- A name's tap area is at least 44 px high and wide and takes no room: no row is higher for it. Where
  two areas overlap, the name nearest the tap opens. Another key beside a name keeps its own area
  whole. A name scrolled out of sight or covered is no target.
- Where the whole row already opens the card (a list of the Market, of a Squad, of the Draft, of the
  Almanac, the top scorers), the row is the key. Where the row chooses a clone (the lineup, the stop
  sheet, the list for a captain or a taker), it keeps that action, and a card key stands at its end.
- The teletext pages (Home's news, an archived issue, Transfers) are built as rows of 40 characters;
  `keyed` (`game/src/components/terminal.ts`) finds the names on the built rows, so no line changes
  its text. While a page is being written a tap writes it whole; its names are keys once it is whole.
- In a followed match the clock waits while a card is open, whoever's it is.
- Text that stays text: the heading of a person's own card or page, the shirts on the pitch and the
  captains' and takers' keys (each selects him), the lines told during a match, a confirm's question,
  an own goal, and a coach or a first name before the career exists.

---

## 11. Worker protocol

`game/src/worker/protocol.ts`, `decode.ts`, `host.ts`, `client.ts`.

### 11.1 Envelope

```ts
const PROTOCOL_VERSION = 1
type Request =
  | { v: 1; id: number; kind: 'session'; body: SessionRequest }
  | { v: 1; id: number; kind: 'command'; body: Command }
  | { v: 1; id: number; kind: 'query'; body: Query }
  | { v: 1; id: number; kind: 'cancel' }                     // stops a running simulate-to
type SessionRequest =
  | { type: 'pack-status' }
  | { type: 'new-career'; clubId: number; seed: string | null; coachId: number; firstName?: string }   // coachId required
  | { type: 'list-careers' }                                 // the saved careers, the last saved first (§13.4)
  | { type: 'resume-career'; careerId: CareerId }             // a saved career opened (§13.6)
  | { type: 'delete-career'; careerId: CareerId }             // a career's save deleted
  | { type: 'to-start' }                                      // the career saved and dropped for the start screen
  | { type: 'save' }                                          // the career saved now (the app going to the background)
  | { type: 'simulate-to'; target: SimulateTarget }
  | { type: 'legend-career'; dnaId: number }                  // the host reads one almanac block (§4.5)
  | { type: 'end-career' }                                   // the draft's Restart: the host drops its career
type Response =
  | { v: 1; id: number; ok: true; result: ResultView }        // a view model or { events, career }
  | { v: 1; id: number; ok: false; error: ProtocolError }
type Push =
  | { v: 1; push: 'pack-progress'; stage: 'fetch' | 'decompress' | 'parse' | 'index'; done: boolean }
  | { v: 1; push: 'event'; event: EventView }
  | { v: 1; push: 'simulate-progress'; matchday: number; phase: PhaseView; passed: PhaseView; round: LiveRoundView | null }
  | { v: 1; push: 'simulate-day'; passed: PhaseView; round: LiveRoundView | null }   // a step that played no matchday or cup day
  | { v: 1; push: 'fault'; error: ProtocolError }
// the user's division as a step of simulate-to left it; null in the draft. `result` holds the scores of its last matchday
// played, none before the first; `moves[i]` is the places table.rows[i]'s club gained since the table of the matchday before
// (0 on matchday 1 and before it).
interface LiveRoundView { table: StandingsView; result: LiveResultView | null; moves: number[] }
interface LiveResultView { matchday: number; division: number; fixtures: { homeId: number; awayId: number; homeGoals: number; awayGoals: number }[] }
interface ProtocolError {
  code: 'protocol' | 'rejected' | 'pack' | 'save' | 'engine-fault' | 'busy'
  reason: string                      // catalogue key suffix: rejection.<code>, protocol.<reason>, save.<reason>, pack.<reason>
  details?: { cloneId?: number; askingK?: number; problems?: unknown[]; drift?: PackDriftView }
}
```

### 11.2 Request ids and ordering

The client allocates increasing integer ids from 1 and keeps a `Map<id, {resolve, reject}>`. The host
processes requests one at a time in arrival order. While `simulate-to` runs, the host answers
`cancel` and queries between simulation steps and answers any other request with `busy`; the UI
disables mutating controls while a simulation runs, so `busy` only guards against a stale click.

### 11.3 Versioning

UI and worker ship in one bundle, so a version mismatch means a stale cached worker. The host
rejects any `v` other than `PROTOCOL_VERSION` with `protocol/version`; the client reloads the page
once on that error. Engine and save versions are separate (§13).

### 11.4 Validation (DEC-13)

`decodeRequest(raw: unknown): Request | ProtocolError` is hand-written, one decoder per message type,
next to the types:

- plain object with exactly the declared keys (extra keys rejected);
- `v` equal to `PROTOCOL_VERSION`; `id` a safe positive integer;
- `kind` and `type` from closed lists (`unknown-type` otherwise);
- ids: safe positive integers; amounts and lengths: safe integers (the engine applies the WM-99 ranges);
  slider levels, formations, slots, sort keys: members of their unions;
- strings: bounded length (seed ≤ 64 characters, the user manager's `firstName` 1–20 characters, the engine checks its
  letters and refuses it as `rejected/invalid-first-name`; `choose-coach` takes the same `coachId` and `firstName`);
- `import-file` bytes: an `ArrayBuffer` within the import cap (§13.6).

No validation library: the message union has about 30 variants, and Zod or Valibot would add a
production dependency (T7) to replace a few hundred lines that tests enumerate. `protocol.test.ts`
holds one valid and several invalid samples per message type.

Two-layer validation for T3: the decoder rejects malformed messages before the engine sees them;
the engine rejects domain-invalid commands (§8.3). Both leave `worldHash` unchanged
(`protocol.security.ts`).

### 11.5 Host

```ts
interface HostDeps { loadPack(): Promise<PackIndex>; store: KeyValueStore; now(): string; randomSeed(): string; yieldToLoop(): Promise<void> }
function createHost(deps: HostDeps): { handle(raw: unknown): Promise<Response>; onPush(cb: (p: Push) => void): void }
```

- `engine.worker.ts` binds `self.onmessage` to `handle` and `postMessage` to `onPush`; `host.ts`
  holds no worker globals, so `host.test.ts` runs it in Node with an in-memory store and the
  synthetic pack.
- After an accepted command the host autosaves when the phase moved past a matchday, a cup day or a window
  step (§13.4), so entering the day of the user's cup match saves and so does closing it (`PRT-043`), then answers with `{ events, career: CareerView }`.
- `simulate-to`: loop `nextStep` (`autopilotStep` with `talks`, §7.4) → `applyCommand`, push `simulate-progress` per matchday and per cup day, with the matchday played (a date
  with a stop sends two with the same one, `CAR-065`), and `simulate-day` per other step (a window day, a stage of the season's end), await `yieldToLoop()` (a `MessageChannel` round trip) between steps, stop on a decision, the target or
  `cancel`; autosave once when the loop stops. Each of the two pushes carries `passed`, the phase the step played, and
  `round` (`liveRound`): the standings query's view of the user's division, the scores of its last matchday played as the
  matchday-result query gives them (without the match reports, which would make each push 40 times larger) and each row's
  places gained since the table of the matchday before, read between the step and the yield; the dev-build check of outgoing
  messages checks their shapes. Building and cloning it costs about 1 ms a step and 3 KB against about a second of engine work
  on a laptop.
- Engine fault: discard the session, reload the autosave slot, push `fault` with `engine-fault`.
- A host built without `store` answers `pack-status`, `new-career`, `simulate-to`,
  commands, queries and `cancel`, and an engine fault only discards the session. `store` brings
  the save requests, autosave and the reload on fault.

---

## 12. Game app

`game/`: React, Vite, TypeScript, Tailwind, Zustand
(architecture §2). No router library: the screen set is small and the app is not URL-addressable.

### 12.1 Screen map and navigation

NewCareer shows the drawn four-league world and the user picks a league and a club (§19.6);
the League tab gains a division picker and a Cups tab; a user without a club keeps every
tab (§19.4).

```
Start ──┬── a saved career's row (Continue, Export, Delete) ─────► Home
        ├── New career ─► NewCareer ─► Loading ─► Draft (season-1 draft by role) ─► Home
        └── PackError (runtime pack missing or invalid; reachable from boot)

Home (home tab): the latest newspaper issue (§12.9): masthead, decisions block, lead, next match,
                 section cards. Home has no action
                 bar; the Continue tab runs the phase's action, the next-fixture row holds Follow match
                 and a Simulate to… link, and the deadline and waiting lines head the page.
                 Beside the renewals', the sponsor's and the waits' notices, "Your club's
                 market" (`components/TransfersNotice.tsx`) lists each clone the user's club sold or signed in the
                 notice's cut: on a window day from the second, the window's deals dated the day before or that day; on
                 matchday 1, the summer window's deadline day and after; on matchday 20, the winter window's deadline day
                 and after; otherwise since the last league matchday it played (the whole window, or the season so far,
                 when none of the season is played). Newest first (`NewspaperView.ownDeals`): a "Sold" or "Signed" tag,
                 the clone's name (opens his card), his role, the other club (opens its squad) or "a free agent", the fee
                 or "free", and the date; a pre-agreement or a pre-contract is a line "Agreed" with the date the clone
                 moves, and leaves the list when its move is listed. A deal dated on matchday n (WM-113's `day`: the talks
                 as n is played, or the user's own on n's Home) stays until matchday n + 1 is played. The notice is no
                 decision: Simulate to… does not stop for it, and the newspaper keeps its lines. Its key "All this
                 season's moves" opens Market › Negotiations on its Completed switch (`NegotiationsView.completed`), which
                 lists all the club's moves of the season, newest first, with the same lines.
                 When the fill of WM-24 gives a starter's place to another clone (he left the club, is injured, or
                 is suspended in the competition of the next match), "Changes to your eleven"
                 (`components/LineupFillsNotice.tsx`) writes one line a place, "{taker} replaces the injured {starter}",
                 each name opening the clone's card, from `NewspaperView.lineupFills`: the records of the next league
                 matchday whose taker is still in the eleven, gone once that matchday is played. The lineup view's `fills`
                 holds the same lines, and Squad's pitch marks each taker's shirt with a green arrow up on the first visit
                 after the fill; the visit's marks are remembered on the device when Squad closes.
  Home ─► Tactics · Draft · YouthDraft · NegotiationDialog · Renewals   (from a decision; Back returns to Home)
  Home ─► MatchdayResult · CupDayResult · Competitions (from the news's Table key and the next cup's label)
         Home holds only the present; Transfers opens from the Market's head, and SeasonSummary,
         History and Retirements from the Almanac's World tab (Back returns to the Almanac); SeasonSummary still opens by
         itself after the last matchday
  Home ─► NewspaperArchive ─► NewspaperIssue (read-only)
  Home ─► Almanac (the head's button, Back returns to Home)
Bottom tabs: Home · Squad · Tactics · Tables · Market · Continue (Tables opens the Competitions page; Home's main action from any screen, under Home's guards,
             through `app/pacing.ts` and `app/advance.ts`; what holds it opens Home at the decisions block; in the
             season review, where Simulate to › Season end stops, it reads Next season, its title Start the next season, and
             its command stays `continue`, so the finished season's tables and figures stay to read until the player taps it)
  Squad ─► PlayerCard (a popup over the screen it was opened from, Squad or Draft; a tap outside it, its
           close key, Escape or the system Back closes it)
  Tactics: formation picker, pitch with 11 slots and each clone's condition ─► SlotCandidates sheet;
           sliders; auto-pick with the rotation toggle (WM-75)
  Competitions: three sections on one level, Leagues · National cups · International cups, the tab opening on the
          competition of the user's next match (a cup only when its date comes before his next league matchday, so Leagues
          through the season); route `{ name: 'league', open? }` opens a section and its division or cup
          Leagues: the league and division pickers, then Table · Fixtures/Results · Top scorers · Roll of honour (LeagueHonours: winners, most titles, all-time scorers, a past final table in a sheet); MatchdayResult (scores, scorers,
          ratings) from the issue or Fixtures/Results; Fixtures' Simulate to here on a later matchday of the user's division opens
          Simulate to with that matchday
          National cups: the league cups, the user's first; International cups: Calix Victorum and Calix Bellatorum; a
          continental cup has Table (its two groups' tables), Fixtures (its rounds or groups as the Cups pane) and Top
          scorers, a league cup Fixtures, Top scorers and Roll of honour, the pane chosen kept across sections and cups; a tap anywhere on a scorer's row opens his card; before the
          season starts, when the cups are not yet drawn (WM-131), the section says they start with matchday 1
  The competition label (`components/CompetitionLabel.tsx`, the tag from `components/competition-tag.ts`): the
          competition and its round on one flat slanted label, its kind by colour and glyph: a league's division sand
          (`--color-comp-league`), a national cup amber (`--color-comp-national`), an international cup sky (`--color-comp-international`),
          a friendly the raised fill. It names every match on Home's Next games and next cup, the pre-match, the match page's head
          (`PageMatch.comp`), the result and the match report, Fixtures, the round's results and page 100 (`compRow`, a teletext row
          in the kind's background)
  Moments (`components/MomentCard.tsx`, `stores/moments.ts`): each `moment` event (§9.9b), from a command's events or a
          Simulate-to push, plays once by its key as a full-screen card of flat polygons (P8): a slanted band with the season, the
          headline, the club and when it was decided, shards and a sign (crown, chevrons, diamond, cup) above it; a relegation, and
          leaving the world, is sombre: the raised fill, grey chevrons sinking under the band, no shards, a slower entry. A card
          waits while a deal reveal is queued, the game is busy or the match chronicle is on screen; a tap or Escape closes it, never
          a timer; no sound; under reduced motion it shows its last frame. Page 100 keeps the season's moments under This season.
          A cup won's line is dated by its final's display date, `formatDate(cupDate(season, date))` (`Won in the final on …`). A referee's card names a friendly by its day, a league match by its matchday, and a cup match by its cup and
          its display date (`app/referee.ts`).
  Market (open in windows; closed state names the next window and day): search ─► NegotiationDialog;
         Negotiations (the user's open negotiations, waiting for the user first, with an Open/Completed switch whose
         Completed lists all the club's moves of the season, newest first, from the Home notice's key); Renewals; Transfers
         (also between windows, the head's Transfers key)
  Market ─► Finances (revenue by source, wage bill, fees, budget, popularity)
  Home: Almanac · History; Careers: Start, the list of careers (Continue, Delete)
  Almanac: Legends (search ─► LegendPage) · World (search ─► RetiredClone; headed by the career's keys, SeasonSummary in
           the summary, History from the summary on, Retirements from the youth draft on)
  PlayerCard ─► LegendPage ─► RetiredClone or PlayerCard (the DNA's living clone)
Season end: the review issue is the Home through the summary and youth-draft stages; SeasonSummary opens by itself
            after the last matchday, and with Retirements from the Almanac's World tab; the youth-draft turn is answered in its decisions block or on the
            YouthDraft board; the new season opens on the summer window (matchday 1 waits for WM-41)
```

A saved career's row also has Export, which writes the career's save as a `.frsave` file; under New career, Import a
career reads a `.frsave` file, asks first, and adds it as a new career beside those on the device. In the Android app Export
opens the system's share sheet on the file.

| Screen | File | Main view model |
| --- | --- | --- |
| Start | `screens/Start.tsx` | `SlotListView` |
| NewCareer | `screens/NewCareer.tsx` | `ClubListView` |
| Loading | `screens/Loading.tsx` | pack-progress pushes |
| PackError | `screens/PackError.tsx` | `ProtocolError` |
| Draft | `screens/Draft.tsx` | `DraftView`, the `draft-picked` events |
| Home | `screens/Home.tsx` | `CareerView`; `NewspaperView` |
| NewspaperArchive, NewspaperIssue | `screens/Newspaper*.tsx` | `NewspaperArchiveView`, `NewspaperView` |
| Transfers | `screens/Transfers.tsx` | `TransfersView` |
| Squad | `screens/Squad.tsx` | `SquadView` |
| PlayerCard | `screens/PlayerCard.tsx` | `CloneCardView` |
| Tactics | `screens/Tactics.tsx` | `LineupView`, `SlotCandidatesView` |
| MatchdayResult, CupDayResult | `screens/MatchdayResult.tsx` | `MatchdayResultView`, `CupDayResultView` |
| Table, Fixtures, Scorers, Cups | `screens/League*.tsx` | `StandingsView`, `FixturesView`, `ScorersView`, `CupView` |
| Market, OfferDialog, Bids, WindowReport | `screens/Market*.tsx` | `MarketView`, `BidsView`, `WindowReportView` |
| SeasonSummary, Retirements, YouthDraft | `screens/Season*.tsx` | season-end views |
| History | `screens/History.tsx` | `HistoryView` |
| Almanac, LegendPage, RetiredClone | `screens/Almanac*.tsx` | `LegendListView`, `LegendPageView`, `LegendCareerView`, `WorldAlmanacView`, `RetiredCloneView` |

`app/screens.ts` defines `type Screen = { name: 'start' } | { name: 'squad'; clubId?: number } | …`
and `useNav` (a Zustand store with a stack, `push`, `back`, `reset`). The player card is no entry of the stack:
`useCard` holds the clone whose card is open over the screen, and opening it adds a browser history entry so the system
Back closes it. The Home follows the phase: after Play matchday
it shows the new issue, and through the season end it shows the review issue; `App.tsx` pushes no
season-end screen, and the issue links SeasonSummary, Retirements and YouthDraft. A screen
opened from a decision is pushed with `returnTo: { name: 'home', focus: 'news-decisions' }`.

**The scroll rule.** Screens scroll the window, and `app/scroll.ts` places it once for every screen:
- `useNav` keeps beside the stack the scroll each screen was left at (`ys`) and the last move (`move`); `App.tsx` places
  the scroll in a layout effect on each move.
- A push or a reset puts the window at the top before the next screen renders; a screen with an anchor (an element with
  `data-scroll-anchor`: the draft's ticker, from its head) opens at it. Back shows the screen underneath at the scroll it was
  left at. The anchor and the Back's place are applied by a ResizeObserver, after the browser's layout and before the first
  frame, so the tap's task reads no layout (P6); they are kept for 1.5 s while the screen draws its content again, with the
  browser's scroll anchoring off, and given up as soon as the user scrolls or taps.
- `useCard` keeps the scroll under the card; when the card closes on the screen it opened on, that screen is at the same
  spot. A legend page opened from the card reopens the card on Back over the restored spot.
- An action on the same screen keeps the place. When its result shows elsewhere on the screen, the screen calls `reveal`,
  which scrolls the result into the part of the viewport the sticky foot (`data-screen-foot`) leaves free: Home brings a
  new issue or the simulation's stop line into view, and the next decision after one is answered. `reveal` scrolls smoothly
  unless the user asks for reduced motion. `history.scrollRestoration` is `manual`.
- The draft: Play the draft draws the board in place of the intro and opens it at its anchor, as a screen opened,
  the ticker's top at the top of the screen, kept while the candidates and the squad draw a task later. After each pick of
  the user's (Pick or Auto-pick), while the other clubs' picks play, `reveal`'s `page-top` puts the window at the page's
  top, or as near it as shows the ticker whole above the screen's foot; at the user's turn `reveal` brings the candidates'
  head and first three rows into view (`reveal`'s `room`, the part of an element that must be in view). A turn that comes
  while a card is open leaves the page under the card where it is; its scroll runs once the card is closed and the screen
  is back at the card's spot, unless a new turn has come.

### 12.2 Zustand stores

Stores hold view models and UI-only state; they never compute a game outcome (P1).

| Store | File | Holds |
| --- | --- | --- |
| `useSession` | `stores/session.ts` | boot state (`booting`, `pack-error`, `ready`), pack progress, active slot, fault notices, pack drift notice |
| `useCareer` | `stores/career.ts` | `CareerView` (incl. `version`, phase, decisions), last command events |
| `useNews` | `stores/news.ts` | `NewspaperView` of the latest issue, `NewspaperArchiveView`, the open archived issue, `TransfersView` and its filters, unsent Counter amounts |
| `useSquad` | `stores/squad.ts` | `SquadView`, open `CloneCardView`, filter and sort UI state |
| `useTactics` | `stores/tactics.ts` | `LineupView` (saved, or a refused draft read back with its problems), the 11 slots' `SlotCandidatesView` read ahead, the open slot or bench place, Rotation |
| `useLeague` | `stores/league.ts` | `StandingsView`, `FixturesView`, `ScorersView`, `MatchdayResultView`, `CupDayResultView`, the six cups' `CupView`, a running Simulate to's last day passed and `LiveRoundView` |
| `useMarket` | `stores/market.ts` | `MarketFilter` (UI state), `MarketView`, `BidsView`, last `OfferOutcome` view |
| `useDraft` | `stores/draft.ts` | `DraftView`, the candidate table's sort, and the ticker's picks with the count played |
| `useSeasonEnd` | `stores/season-end.ts` | summary, retirements and youth draft views |
| `useNames` | `stores/names.ts` | the name switch's mode, read from `localStorage` at boot and written on change, both in `try`/`catch` |
| `useEndedTalks` | `stores/ended-talks.ts` | the user's talks ended without a deal by the other side or the engine, from the `talk` of a `negotiation-updated` event's view, the newest first, until he closes Home's panel; kept in `localStorage` under `fr-ended-talks:<careerId>`, every access in `try`/`catch` |
| `useAlmanac` | `stores/almanac.ts` | the two searches and lists, the open legend with its career, the open record; the Legends tab's filter and the part of each legend's page last shown |
| `useCareers` | `stores/careers.ts` | the saved careers' list, resume, delete, export and import |
| `useNav` | `app/screens.ts` | screen stack |

### 12.3 View-model flow

```
tap ─► store action ─► client.request(command) ─► worker: decode ─► engine validate/apply ─► events
                                                        │
UI renders ◄─ store.set(view) ◄─ client resolves ◄──────┴─ Response { events, career }  +  Push(event)…
```

After every accepted command the store sets the new `CareerView`; a mounted screen re-queries its
own view when `CareerView.version` changes. Rejections arrive as `ProtocolError { code: 'rejected',
reason }` and render `t('rejection.' + reason, details)` next to the control that sent them.

### 12.4 i18n (DEC-8)

- `i18n/en.ts`: `export const en = { 'start.continue': 'Continue', … } as const`; keys are
  dot-separated by screen or domain (`rejection.*`, `protocol.*`, `save.*`, `pack.*`, `phase.*`).
- `i18n/t.ts`: `t(key: keyof typeof en, params?: Record<string, string | number>)` with `{name}`
  interpolation and `.one`/`.other` plural keys; `formatMoney(k)` per WM-43; `formatStars(s)` returns
  the glyph string and an accessible label.
- `game/test/i18n.test.ts`: every `t('…')` literal in `game/src` exists in `en.ts`; every
  `RejectionCode`, `ProtocolError.reason` and `Phase.kind` has an entry; no JSX text node with letters
  outside `i18n/` (TypeScript AST scan).
- The game speaks nine languages: English, Italian, Spanish, Brazilian Portuguese, French,
  German, Turkish, Polish and Dutch. Their terms are fixed in `docs/glossary-<lang>.md`. `i18n/lang.ts` holds the language in force with its
  `table`, `commentary` and `countries` (English by default); `pickLang(kept, device)` takes the kept
  `fr-lang` value when it is one of `LANGS`, else the first device language whose primary subtag is one
  of `LANGS`, else English. `loadTexts(lang)` loads `i18n/<lang>.ts` as a chunk of its own (its table,
  `commentary.<lang>.ts` and `countries.<lang>.ts`) once and remembers it; `stores/lang.ts` keeps the choice and
  puts the texts in force synchronously, and `document.documentElement.lang` follows it. `main.tsx` puts
  the kept or device language in force before the first render; English needs no wait, and a chunk that
  cannot be loaded leaves English. A key a language lacks falls back to English in `t()`, the commentary
  per key and the country names, and a plural falls back with all its forms. Polish
  has a third plural form, `.few` (2, 3, 4, 22…), which only its catalogue holds.
- The formats follow the language: `formatOrdinal` gives `1º`, `formatCount` separates thousands
  with a point (`38.500`), and `formatFixed`/`formatDecimal` give the decimal mark (a comma in every
  language but English) for every shown number, from `NUMBER_FORMATS`; `upper`, `lower` and `capital`
  follow the language's own rules (Turkish `i`/`İ`, `ı`/`I`), and `weekdayStamp` and `monthStamp` give
  short names that never repeat in a year; `formatMoney`, `formatCredits`, `formatCreditsPair` and the star values use
  them. `LanguageKey` is the flag of the language in force alone (`Flag.tsx`, 24 × 16 with a 1 px
  muted outline), a 44 × 44 px key labelled "Language: English"/"Lingua: Italiano"; its sheet lists
  each language's flag and own name with a tick on the current one, switches the language, closes
  before the screen's texts are taken, and morphs them as the name switch does (`snapshot`, `begin`,
  `morphChanged`), with no story row. It stands at the right of the links in Start's footer, and at the very end of Home's content, at the right above the tabs, with no plate as on the website,
  and never in the live view; the top-right key is gone.
- On the build setting `COOKIE_DOMAIN` and its subdomains the choice is the cookie `fr-lang` (`CONSENT_COOKIE_ATTRS`:
  the whole domain, a year), which the website reads and writes too. `keptLang()` takes the cookie before
  localStorage and keeps the value again in both, so its year restarts and the framed pages, which read
  localStorage, follow it. In the app and in local builds localStorage alone holds it.
- The match page (`game/pages/match/page.html`) and the intro (`game/pages/intro/page.html`,
  built by `assemble.mjs`) read the game's language in `game/pages/shared/lang-pages.js`: `PAGE_LANG` takes
  `fr-lang` when it is one of `PAGE_LANGS`, else the first device language whose primary subtag is one, else
  English; a page opened alone stays English. `tr()` translates their keys with `{0}`/`{1}`
  interpolation and falls back to English, and `trPage()` translates static text and the `aria-label`,
  `title` and `data-w` attributes. The hosted match page reloads when the language changes while its
  frame is staged hidden (`pageFrame.ts`), and the hosted page's commentary comes from the game's
  language through the match record. English output is unchanged.
- On the phone Start's footer sets its four links in Saira's 75% width with tighter tracking
  and side padding, so they stand on one row in every language (`flex-wrap` remains under 360
  px). The hosted intro shows one flag key with no plate (`btn-intro-lang`) at the page's bottom right, under the text;
  its menu (`role="menu"`) lists the languages from `PAGE_LANGS` (flag, own name, the current one
  `aria-checked`), opens upward, and closes on a choice, a tap outside or Escape without advancing
  the scene. `setPageLang`/`trPage` keep each original English key, so the page and the current
  scene's text change in place both ways without a reload, and `{ fr: 'intro-lang', lang }` reaches
  the game, where `Intro.tsx` calls the store's `setLang`.
- `i18n/t.ts`'s `positionCode(id)` shows a position or slot's code in the language in force from the `position.<ID>` keys, an id the catalogue lacks as it is.

### 12.5 Design tokens and layout

- Portrait first: design width 360–430 px; content column `max-width: 480px` centred on wider
  screens; bottom tab bar; one primary action per screen, placed in thumb reach.
- Tokens in `styles/index.css` under Tailwind's `@theme`, read from `docs/style-guide.md`:
  the colour tokens of §2 (`bg`, `surface`, `lit`, `shade`, `raised`, `line`, `text`, `muted`,
  `accent`, `accent-shade`, `on-accent`, `own`, `rust`, `ochre`, `success`, `warning`, `danger`, the
  terminal's `glass`, `tt-frame`, `tt-ring`, `tt-bar`, `tt-bar-text`, and the pitch's and figures'),
  the 14 club colours of §2, Saira and IBM Plex Mono bundled with their licences (§3), the type scale
  12/14/15/22/40–52 px (§3), a 4 px spacing scale, the buttons' 9 px slant and the panels' 14 px
  sliced corner with no rounding (§4), `--touch-min: 44px`. Crests come from
  `game/src/components/crest.ts` (§6).
- Components use roles, never raw colours, so a later theme changes one file.

### 12.6 Accessibility rules

- Contrast WCAG 2.2 AA for text and controls in the theme the tokens define.
- Touch targets ≥ 44 × 44 px.
- State never by colour alone: injured = icon + text; own club = highlight + bold + "You" label.
- Stars: `aria-label` "4.5 of 7 stars"; no view shows a range (DEC-88).
- Semantic elements: `button` for actions, `table` with header cells for the league table, `dialog`
  with focus trap and Escape for confirmations.
- Loading and results announced through one `aria-live="polite"` region.
- `prefers-reduced-motion` disables transitions.

### 12.7 Playwright conventions

- Every screen root: `data-testid="screen-<name>"` (kebab-case screen name).
- Actions: `btn-<action>` (`btn-play-matchday`, `btn-simulate-season-end`, `btn-auto-pick`, `btn-name-switch`).
- Repeated rows: `row-clone-<cloneId>`, `row-club-<clubId>`, `row-fixture-<index>`, `row-bid-<bidId>`,
  `row-legend-<dnaId>`, `row-retired-<cloneId>`.
- Pitch slots `slot-<index>`; sliders `slider-<tempo|width|pressing|line-height>`; dialogs
  `dialog-<name>`; rejection messages `msg-rejection-<code>`.
- Specs import `game/src/i18n/en.ts` to assert copy; they never hard-code strings.
- Test titles start with their spec row ID (`UI-030 play 3 matchdays …`); `scripts/e2e-game.sh`
  writes `reports/e2e/playwright.json` (JSON reporter).
- Viewport 390 × 844, Chromium, fixed seed `e2e-1` unless a row says otherwise.

### 12.8 `make game`

`scripts/game.sh` runs `make runtime-pack` when `build/runtime-pack.json.gz` is missing or older than what it is built
from, copies it to `game/public/data/` and `build/almanac/` to `game/public/data/almanac/`, then starts Vite on `HOST:PORT`
with `strictPort`. `HOST` defaults to `127.0.0.1` and may be one address of the machine; the script exits 1 on
`HOST=0.0.0.0` or `::`. `PORT` defaults to 2101 and may be set. `GAME_SERVE=preview` builds the app and serves the build
with `vite preview` instead of the dev server; `scripts/e2e-game.sh` uses it. `vite.config.ts` sets
`host`, `port`, `strictPort` and `allowedHosts: [HOST]` for both servers, refuses `0.0.0.0` and `::`, and
sets `worker.format: 'es'`.

### 12.9 Weekly newspaper (DEC-19)

**First part.** The Home reads the query `newspaper` (`news.ts`), whose first fields are derived from the world at query time and never stored: the kick-off news of the user's next match (venue, both clubs' places, points and last five league results, the players each side misses through injury or a league ban; on a cup day his cup match of the day with its `cup` fields, the bans read being the cup's), the user's last result with its scorers, the round's other results, the table round the user's club (from the rollover until the new season's first matchday is played the table is the season before's final table, `tableSeason` naming its season), the season's deals and the user's injured players. `ownDeals`, the deals of the user's club in the notice's cut (on a window day from the second, the window's deals dated the day before or that day; on matchday 1 the summer window's deadline day and after; on matchday 20 the winter window's deadline day and after; otherwise since the last league matchday played, the season's so far when none is), newest first: each purchase, free-agent or upkeep signing that took a clone to it or from it, and each pre-agreement or pre-contract whose move is not among them; the Home's "Your club's market" notice lists them (§12.1). The `negotiations` query's `completed` lists all the club's deals of the season, newest first, for the Market's Completed switch. Page 100 writes them from the top in a panel that grows with its rows, and the decisions block beside it answers each decision with ordinary commands.

**Second part.** The stored issues live in `world.press` and are published by `press.ts` (`collect`, `issueDue`, `publishIssue`, `afterCommand`, called by `applyCommand` after every accepted command, and by `createCareer` for the draft issue). An `IssueRecord` holds `lead` and `sections` ({id, items}), and the references `user-match`, `round` and `table` carry their division. The `newspaper` view adds `issue` (the latest issue resolved, or the review issue from the summary to the end of the youth draft) and `renewals` (the renewal prompts; the card's `renewal` and the `contracts-ending` notice); the queries `newspaper-archive` and `newspaper-issue` {season, tag} serve the archive and the read-only issue. The review issue is led by a `champion` item and carries the final table, the scorers, the user's finish and a `points` record. Publication never changes any other part of the world: the hash of the world without `press` equals that of the same career played without the paper (NWS-007). The other-division, other-leagues, cups, moves and offers sections of §19.7 are built (NWS-013, NWS-014, NWS-022, NWS-023).

**A sale waiting for a replacement.** Every
line about a deal that waits for the seller's replacement (WM-99) names the role, its WM-41 minimum (2 goalkeepers, 6 defenders, 6
midfielders, 4 forwards) and the last day as a date, and says that otherwise the deal falls through and the clone stays, in plain
sentences: Home's waiting notice, with a key that opens the Market on that role; the agreed terms (`terms.waits`); the answer that
the move waits and its end for want of one; and a sale of the user's that fell through. The newspaper's `AnswerView` and
`TransferItemView` carry `waits` (`NegotiationWaitsView`: the clone's role, the window whose end closes the wait, the season) for
those answers and that fell-through item, read at query time; an answer's window comes from the page that tells it (`news.ts`,
`answerWaits`).

**World sections.** The five sections of §19.7 follow the user's own in `SECTION_ORDER` (`press.ts`), before the legend. Their references are `other-division` {division, afterMatchday, formerClubId}, `other-league` {league, matchday}, `cup-match` {cup, date, index}, `move` {move, clubId, league}, `job-offer` {offerId, clubId}, the lead `user-sacked` {clubId} and the lead `manager-retired` {record, clubId} (his place in `History.retiredCoaches` and the club of his last season, resolved to his name, the club's names, his age, his seasons at the club and their trophies; History keeps no past wins or losses, so the story names none); `move`, `job-offer` and `user-sacked` resolve with the club's names, because a club that left the world is no longer in the clubs list. The other division's rows are places 1, 3 and 18 of a Liga Secunda (1 and 3 marked promotion, 18 exit) or 1, 17 and 18 of a Liga Prima (18 marked relegation), plus the user's former club. The cups section is published on the matchday issue whose matchday is followed by a cup date. The review issue at the summary carries the moves the rollover will make, computed by `plannedMoves` (`lifecycle.ts`) from the standings and the entries draw; after the rollover the summer day-1 issue carries the collected events; reviews of older seasons carry none. Transfers (page 120) writes the newest 25 deals of each window and a button under the page writes 25 more of each, because a season of the four-league world holds hundreds of deals (P6).

The Home tab shows the latest issue of a weekly newspaper. The engine publishes each issue as
ranked facts and references (§9.17); the app writes the text from catalogue templates. The
decisions block at the top of the latest issue is where the user answers offers, renewals, draft
turns and lineup problems. Market, Negotiations, Renewals, Tactics and the draft boards stay for
work the user starts.

**Issues**

| Issue | Published | Lead (the first rule that applies) | Sections |
| --- | --- | --- | --- |
| Draft (season 1, issue 1) | `createCareer` | `draft-open` | legend |
| Window | entering summer day 1, 3, 5, …, 21 or winter day 3, 5, 7, 9, 10 | `user-sacked` after a sacking; `manager-retired` when the user's manager retired at the rollover; the user's club's largest completed deal since the last issue; a `record-fee` record; `window-close` on the deadline day; the league's largest fee since the last issue; `window-open` | market, growth (summer day 1: the youth draft), retirements (summer day 1), records, legend |
| Matchday n | `play-matchday` n | `title` when the champion was decided on matchday n (the leader's points exceed the second club's by more than 3 × the matchdays left); otherwise the user's match | match, round, table, market, injuries, growth, records, legend; matchday 19 also carries `window-open` in its market section |
| Season review | entering `summary`; built from the `SeasonRecord`, never stored | the champion | table (final), scorers, season, records, legend |

Deals compare by fee, then wage, then the lower clone id. A season stores 54 issues, 38 for matchdays
and 16 for window days; the review issue is built on demand, and season 1 adds the draft issue.

**Window cadence.** A window day stands for about three and a half days: the 21 summer days cover
the eleven weeks of a real summer window and the 10 winter days about five weeks (WM-91). Two window
days are about one week, the interval between matchdays (WM-33), so a window issue appears every
second window day and on the deadline day, when every open negotiation closes. That gives 11 summer
issues and 5 winter issues; winter day 1 follows matchday 19 directly, and the matchday-19 issue
opens the winter window. Each window issue covers every transfer completed since the previous issue, so no deal is
skipped; deals closed on a deadline day appear in the next matchday's issue. The decisions block
does not wait for an issue: on a day without one, the Home keeps the last issue and refreshes the
block and the pacing guards (the Continue tab and Simulate to…) after every command, because
an offer waits for an answer on the day it arrives (GQ-9).

**Masthead.** The league name (the pack's competition name), the issue number (from 1 each season, in the order the season's issues came out, the season-1 draft issue being issue 1; the stored record keeps 0 for it) and the date line. Home's band reads `<LEAGUE> NEWS · ISSUE 12`, or `<LEAGUE> NEWS · SEASON REVIEW` for the season review; page 141 gives `<LEAGUE> NEWS` alone under the screen title that names the issue. The engine has no calendar dates (§5.5); the
date line adds a display-only calendar computed in the app from the step: season s runs in the
football year 7862+s/7863+s, matchday 1 falls on the last Sunday of August, matchdays follow weekly
with a two-week winter break after the matchday that opens the winter window, and window days map
evenly onto the window's weeks. Examples: "Matchday 14 · Sunday 29 November 7863 · Season 1",
"Summer window · Day 5 of 21 · 12 July 7864 · Season 2", "Season review · June 7866". The date is
flavour only: no rule reads it. An Archive button opens the list of issues. A contract's end is the last day of its
last season, 30 June of the year 7863+s, and the game writes it as that date with its season wherever it shows one (the card's
Contract ends, Finances' Contracts list, the Home's notice, the newspaper's contracts-ending item, the terms sheet of a renewal):
"30 June 7865 · season 2" (`contractEnd` in `game/src/i18n/t.ts`). The Home's head (page 100's first row) shows the season
before the date stamp, "SEASON 1 · SUN 30 AUG 7863".

**Sections**

| Section | Content | Order inside | Cap | Source |
| --- | --- | --- | --- | --- |
| match | the user's match: score, scorers, injuries, the attendance of a home match (WM-101), each starter's rating in lineup order (WM-68) | — | 1 | `SeasonState.results` |
| round | the matchday's other nine results with scorers | fixture index | 9 | `SeasonState.results` |
| table | the top three, the user's club with the clubs directly above and below it, the bottom three | table order (WM-35) | 9 rows | standings after matchday n; the final table in the review issue |
| scorers | every clone tied on the most goals (GQ-8) | clone id | — | `SeasonRecord.topScorers` |
| season | the user's finish, merit share and popularity change (WM-100, WM-104) | — | 1 | `SeasonRecord` |
| market | transfer news since the last issue | the user's club first, then the highest fee, the highest wage, the lower clone id | the user's club's items and 5 more | `market.news` (WM-113) |
| injuries | the matchday's match and training injuries | the user's club first, then the longest absence, then the lower clone id | the user's club's items and 3 more | results, training injuries (WM-29, WM-30) |
| growth | the matchday's star changes, one item per clone; on summer day 1 the first youth pick and the user's picks | the user's club first; then clones aged 21 or younger, the highest new star value among their rises first, then the lower clone id | the user's club's items and 3 more | `stars-changed` (WM-74), `youth-drafted` |
| retirements | summer day 1: one farewell article per item, from the clone's record (WM-149), with the season its DNA returns (WM-40); the user's manager's `manager-retired` when a sacking leads the issue | the user's manager first, then the user's club, then the oldest, then the lower clone id | the user's club's items and 5 more | `History.lastRollover`, `History.retired` |
| records | records first broken since the last issue | record order below | 3 | results, `History`, `market.news` |
| legend | one fact about the original legend of a clone named in the issue | — | 1 | the pack (`LegendView`) |

On screen the order is: decisions block (latest issue), lead, next match (latest issue), then match,
round, table, scorers, season, market, injuries, growth, retirements, records, legend. On a cup day page 100 leads
with the match of the day in place of the latest issue's lead: a headline naming the clubs and the ground and a
standfirst naming the cup, its round and that the match is played today, while the archive's latest issue keeps its own
headline. The
next-match strip names the next fixture in every phase that has one and, before a matchday, lists
the user's starters with their condition (WM-79). A section without items is left out, and the
lead's item leaves its section. A `more` item renders "N more" and links to the full screen: round
to MatchdayResult, table to the League table, scorers to Top scorers, market to Transfers,
retirements to Retirements. Transfers (`screens/Transfers.tsx`) lists every `TransferNews`
item of the career, the current window first, filtered by club and window; it replaces the transfer
news feed screen.

In the four-league world the round and table sections cover the user's division, and §19.7 adds
the other-division, other-leagues, cups, moves and offers sections.

**Records**

| Record | Published when | Repeats |
| --- | --- | --- |
| `season-goals` | a clone's goals this season pass the most goals of any top scorer in `History` | once per clone per season |
| `career-goals` | a clone's career goals reach a multiple of 50 | at each multiple |
| `biggest-win` | a margin of 4 goals or more exceeds every earlier margin of the season | each time |
| `unbeaten-run` | a club's league run without a defeat this season reaches 10, 15, 20, … matches | at each step |
| `record-fee` | a completed purchase's fee exceeds every earlier fee of the career | each time |
| `points` | review issue: the champion's points exceed every earlier season's highest total | once |

These thresholds, the caps and the cadence shape the paper only and change no simulation; they live
in `news.ts` as `PRESS`.

**Legend trivia.** The candidates are the clones named in the issue's other items, the user's
clones first. A draw from `stream(seed, 'press', season, tag)` picks one, skipping any DNA used by the
legend item of the previous 10 issues, then picks a fact that DNA has: a palmares entry, or the
nationality with the birth and prime year. The career text and the playing style are left out, because
one legend in eight is named in them and DEC-25 keeps the legend's name to the Almanac and the DNA view
(VIS-017). With no candidate left, the section is left out.

**Decisions block**

| Item | Source | Inline actions (command) | Link |
| --- | --- | --- | --- |
| lineup problem | `lineup-invalid` | — | Tactics |
| squad below the WM-41 minimum | `squad-illegal` | — | Market |
| offer for the user's clone | `negotiation-reply`, the user selling | Accept (`accept`), Counter with a fee (`counter`), Reject (`walk-away`) | NegotiationDialog |
| counter to the user's offer | `negotiation-reply`, the user buying, fee stage | Accept, Counter with a fee, Walk away | NegotiationDialog |
| a clone's terms | `negotiation-reply`, terms stage of a purchase, free-agent signing or renewal | Accept, Counter with a wage and a length, Walk away | NegotiationDialog |
| youth-draft turn | `youth-pick` | Auto-pick (`auto-draft-youth`) | YouthDraft board |
| season-1 draft turn | `draft-pick` | Auto-pick (`auto-draft-pick`), Auto-complete (`auto-complete-draft`) | Draft board |

- Items follow the table order; negotiations go clone by clone, each clone's oldest first.
- A blocking item names what it blocks ("Blocks Play matchday", "Blocks Next window day"). Every item blocks the
  pacing action and Simulate until answered; the bar says "N decisions waiting" in one line that moves the focus to the block. Each clone's name in an
  item and on the terms sheet opens his card over the block or the sheet.
- A contract in its last season is no item. The renewal notice (`contracts-ending`, in the market section of summer day
  1's issue and of the issue that opens the winter window, each listing only the contracts ending this season; a clone on
  loan is in his owner's list, not the borrower's, and a clone with a renewal agreed or a pending transfer is left out)
  shows on page 100 with the notices and beside the block as a list of names, each opening the card. While talks with the
  user's clone may open (CloneCardView `renewal`), the card's action bar holds Renew contract as its primary action, which
  opens the terms sheet over the card. The notice reads the `newspaper` view's `contractsEnding`, the same list computed
  from the world on every day of the season (the summer window, matchdays, cup days and the winter window; empty in the
  draft and at the season's end), so a renewal agreed, a release, a sale or an agreed move on a later day leaves the list at
  once; the issue keeps the list it printed. The list is headed by its end, "Ending 30 June 7864 · season 1".
- Figures are the public part of a negotiation: the other party's last offer or counter and the
  clone's demand (WM-9).
- Counter opens an amount field inside the card, prefilled with the other party's last figure; Send
  posts the command, and a rejection shows next to the field (§12.3).
- A link opens the full screen; its Back returns to the issue with focus on the decisions block, on
  the next item when the decision is gone.
- New career still opens the Draft board, because the season-1 draft gives the user 25 picks; the
  Home's draft item serves a user who leaves the board. The youth draft gives the user two picks,
  which the decisions block covers.

**Templates and variants**

- Catalogue keys `news.<kind>.<case>.<n>`, with `n` from 1. Every case has at least 3 variants with
  the same placeholders; a lead also has `news.<kind>.<case>.standfirst.<n>`. The view names the
  case: for `user-match` `win`, `draw`, `loss`, and `big-win` or `big-loss` for a margin of 3 goals or
  more; for `injury` `match`, `training`, and `long` for 8 matchdays or more; for `stars` `up` and
  `down`; for `retired` `honours` and `plain` (WM-149); one case per `TransferNews` kind, per record and
  per legend fact.
- `pickVariant(season, tag, itemKey, count)` returns the FNV-1a 32-bit hash of `season|tag|itemKey`
  modulo `count`. `tag` is `d0`, `s<day>`, `w<day>`, `m<matchday>` or `r`; `itemKey` comes from the
  view (`user-match`, `injury:<cloneId>`, `transfer:<index>`, …). An issue reads the same on every
  render, after a load and on another device. The function lives in `game/src/news/variant.ts` and
  uses no randomness.
- Templates name a clone with `{name}`, which `cloneNameText` fills in the switch's mode (§10.4,
  DEC-25), and otherwise say "the clone";
  `i18n.test.ts` fails on he, she, him, his, her or hers inside `news.*`.
- Tables, results and ratings are formatted data, not templates; money and stars go through
  `formatMoney` and `formatStars` (§12.4).

**Layout (portrait phone)**

- Front page: masthead, decisions block, lead (headline 24 px, standfirst 16 px, a score box when
  the lead is a match), next-match strip.
- Below it, one card per section in the order above, each with a heading, its items and the "N
  more" link.
- No action bar. The Continue tab runs the phase's pacing action; the next-match row
  holds Follow match and Simulate to…; the deadline-day and waiting lines head the page; while the
  game moves on, the progress and Stop sit above the tab bar.
- While a Simulate to run is on, from its first step to its stop, the page gives way to the live panel
  (`LiveRun`, `live-run`): the day the run last passed, then the results of the user's division's last matchday played (his own
  first and marked) and its table, side by side from 1000 px wide and one under the other below. Each table row shows ↑ or ↓
  with the places gained or lost since the matchday before, and on a new matchday the rows slide to their places in 300 ms
  (style guide §7); under reduced motion they jump. Below 600 px the table leaves out won, drawn and lost. The page stays
  mounted under the panel and comes back as it was when the run stops. It reads `useLeague.live`, set from the run's pushes.
- Simulate to… stays on while only the club's decisions wait, its sheet then offering Season end alone; the pick of
  the next manager, a job offer and the season-1 draft turn it off. After a Season end run the panel "While you were away" sits
  under the run's stop: the matches the manager picked the side for, then Sales, Contracts and Squad, 6 lines of each with Show
  all, every clone's name a key to his card. It reads `report` of the newspaper query and goes with the user's own next window day
  or match.
- When the decisions block scrolls out of view, a chip such as "2 decisions" stays under the
  masthead and scrolls back to the block.
- Widths follow §12.5. An archived issue opens on its own screen and is read-only: no decisions
  block, no next-match strip, no action bar.

**Archive and save size**

- `press.issues` keeps every issue of the current season, and the rollover empties it. Earlier
  seasons keep their review issue only, rebuilt from `History.seasons`: their results are not kept
  (§5.5), so their matchday issues could not be resolved.
- A season's frozen facts and references, as JSON, measured 29–31 KB raw and 2.5–2.7 KB gzip on
  three seeds of season 1. The archive does not grow with the length of the
  career, so at season 30 it takes about 0.5% of the 512 KB save budget; §14.2 caps it at 8 KB
  compressed.
- Star changes live in the season's issues only and leave at the rollover, so `press` keeps no
  per-clone star history (§16, decision 6).

**P3.** Items carry stars and star changes, condition, ratings, goals, injuries, economic figures,
the public part of negotiations and pack prose, never a hidden value. No list is ordered by a
rating, a condition or an ability aggregate, and the paper names no best-rated clone.
`assertViewShape` covers `NewspaperView`, `NewspaperArchiveView` and `TransfersView`; `rating` is
allowed inside the `user-match` item only (§10.2).

**Accessibility**

- The issue is an `article`; the masthead is its `header`, with the league name as `h1`; the lead
  headline is an `h2`; each section is a `section` labelled by its `h3`.
- The decisions block is a `section` named "Your decisions this week" with the count; a change in
  the count is announced through the shared `aria-live` region (§12.6).
- Inline actions are `button` elements of at least 44 × 44 px; the Counter field has a visible
  `label` and a numeric keyboard.
- The table excerpt is a `table` with header cells and a caption, and the own club row carries the
  "You" label (§12.6). Ratings and star changes have text labels ("rating 7.5", "Technical up from
  4 to 4.5 stars").
- Focus returns to the decisions block after a link's Back; the chip and the archive list work from
  the keyboard; `prefers-reduced-motion` disables the scroll animation.

**Test ids** (§12.7)

- Screens: `screen-home`, `screen-newspaper-issue`, `screen-newspaper-archive`, `screen-transfers`.
- Masthead `news-masthead`, date line `news-date`, `btn-archive`; decisions block `news-decisions`,
  chip `btn-decisions-jump`.
- Decision rows: `row-decision-negotiation-<negotiationId>`, `row-decision-renewal-<cloneId>`,
  `row-decision-lineup`, `row-decision-squad`, `row-decision-youth-pick`, `row-decision-draft-pick`;
  inside a row, `btn-decision-<action>` (`accept`, `counter`, `walk-away`, `renew`, `auto-pick`,
  `auto-complete`, `open`), the counter field `input-decision-<field>` and `btn-decision-send`.
- Lead `news-lead`; next-match strip `news-next`; sections `news-section-<id>`; items
  `news-item-<itemKey>`; "N more" links `btn-more-<section>`; archive rows `row-issue-<tag>`.


### 12.10 Shirt sponsors' names, logos and links

WM-239 gives each club a sponsor as a brand index 0…47, kept in the save. The engine never reads a name, a logo or a link: the app
shows them for an index from a list, so a change to the list changes every career on every device, past news included.

**Where the list lives.** The build carries one, and a publisher can serve another at the address in the build setting
`SPONSORS_URL` (game/README.md), with its logos under `/sponsors/` on the same origin. That server answers the list and the logos
with `Access-Control-Allow-Origin` naming the game's origin. With `SPONSORS_URL` empty the game asks for no list.

**Its format.** `{"version": 1, "sponsors": [{"slot": 0, "name": "…", "logo": "/sponsors/….svg", "link": "https://…/"}, …]}`, one
object per slot that is taken. `slot` is the brand index, an integer 0…47; `name` is 1 to 40 printable characters; `logo` is a path
on the list's own origin under `/sponsors/`, ending in `.svg` or `.png`; `link` is an `https://` address, absent for the setting's
invented companies. The game uses a list only when `version` is 1. It ignores an entry whose slot or name is bad or whose slot came
before, and drops a bad logo or link from its entry; it never fails on the list.

**When it is read.** With `SPONSORS_URL` set, when the game opens and every hour while it stays open, the app sends one GET for
the list, with no credentials, no referrer, no query string and nothing about the player or the career, then one GET for each logo
it names, the same way. The worker never reads the list. A list that is read replaces the one shown at once, and the screens that
show a sponsor draw it again.

**When it is kept.** The list and the logos it read are kept in Cache Storage, in the cache `fr-sponsors-v1`, each answer under
its own address; a list read later replaces them, and logos it no longer names are deleted. A logo that could not be read is not
kept. At the next opening, offline or before the list answers, the game shows the kept list. The service worker keeps its own
caches and leaves `fr-sponsors-v1` alone. Where Cache Storage is missing (a page served over plain HTTP from an address other
than 127.0.0.1 or localhost), the list read lives until the page closes.

**The default.** The build's own list is `game/src/sponsors/default-list.json`, with its logos in `game/src/assets/sponsors/`: the
setting's invented companies in 43 slots, and slots 3, 13, 23, 33 and 43 left out for a publisher's sponsors. The build setting
`SPONSORS_DIR` names a folder whose `list.json` and logos replace it; a logo that folder lacks comes from the game's own. A device
that has never read a list, or has none kept, shows the build's list. Each invented company's logo has a mark of its own shape,
the trade guiding the shape it gets, and the generator refuses to write two marks of one shape.

**What a missing slot or logo shows.** A slot the list leaves out shows the setting's invented company of
`game/src/i18n/sponsors.ts`, with no logo and no link. A logo that cannot be read (a failed request, a type other than SVG or PNG,
more than 256 KB) shows the sponsor's name in text in its place.

**How a link opens.** In a new tab, `target="_blank" rel="sponsored noopener noreferrer"`, with no word beside it saying the link
is paid, since the sponsors do not pay for it. In the
Android app a sponsor's link opens in the phone's browser, never inside the app. A sponsor the list links opens from the three
places where its logo stands still: Finances, the sponsor news on the Home and the print on its club's pre-match shirt. The
match page's boards show the logos without links, because they move during the match and a tap there is meant for the match. A
sponsor the list gives no link opens nothing anywhere.

**Where sponsors show.** The finances (the user's club's sponsor with its logo, name and link); the sponsor news on the Home, beside
page 100; the pre-match, printed on each club's shirt, its logo or its name, with its link; the match page, on boards round the pitch (the home club's sponsor, the away
club's, then the other clubs of the home club's league, in turn). The match page's head and the season summary show no sponsor. A club's brand comes from the query
`finances` with its `clubId`, read once per career and season.

**The pre-match's two sides.** The home club's side stands first, on the left (on top when the two stack), and the away
club's second, as the match page and the fixtures order them; on an away match the user's club stands second.

**The pre-match shirt.** Each club's shirt stands beside its name, on its left, 64 px wide (a
name with a word too wide to stand beside it goes under it): the kit it wears on the match page, chosen by `matchKit` of
`game/pages/match/kits.mjs` over the two clubs' kits (the query `club-kits`) and colours, the home club first, so the away
club wears its away kit when the home kits clash. It is drawn front on in flat polygons, the body in the shirt colour with the kit's
pattern, the sleeves, collar and cuffs in the kit's colours. Across the chest it carries the sponsor's logo when the list in force
gives one the game could read, else the sponsor's name as the list gives it, on one line or on two split at a space, sized to
the chest. The print takes the first of the kit's
trim, shorts, socks and sleeves whose contrast is at least 3:1 against every colour under it, else white or black when one of them reaches it.
The print is always in one colour: on a striped shirt a band in the shirt colour, as wide as the torso, covers the stripes
behind it; on a hooped shirt it lies inside the middle hoop, which is the shirt colour; on a halved or sashed shirt it lies on both
colours where one print colour reads on both, else on the same band. A club with no sponsor shows a plain shirt.
The app reads both clubs' kits, sponsors and logos as soon as the next opponent is known (`components/warm-shirts.ts`), so the pre-match
draws its shirts from the first frame; one opened before they are read holds the shirt's place.

**The logo on the shirt.** The app draws the logo into a canvas once per address and reads its pixels. A logo with
transparency (a tenth of its pixels or more under half opacity) is printed from its shape: its alpha is a mask filled with the print
colour. A logo with none, which such a mask would turn into a solid block, has its background keyed out first: when nine tenths
of its border pixels or more lie within 24 (distance in RGB) of one colour, each pixel within 36 of that colour turns transparent,
each 72 or more away keeps its opacity and those between fade in proportion, so antialiased edges stay smooth, and the logo is then
printed from its shape as above. The key is refused when more than a quarter of the logo's other pixels lie between 24 and 72 from
the background, ink too close to the background's colour to survive it; such a logo, and one whose border is not of one colour, is
printed in its own colours where the name would lie, on the band of a striped shirt and inside the middle hoop of a hooped one.
Every logo is keyed alike, the real companies' too, since a shirt carries its sponsor in one colour. Either way the logo is cut to the box its ink fills (its
pixels at half opacity or more; on an opaque logo, those that differ from the colour of its top-left pixel), with a margin of a tenth
of that box's height, and scaled to fit the chest, so its empty border takes no room; the part cut out is kept as an image of its
own, drawn at 1024 px on the logo's longer side so it stays sharp on a 3× screen. A logo the canvas cannot read back is printed
whole in its own colours; one that cannot be drawn at all prints the name. The shirt's image (its `svg`, role `img`) is labelled
with the club and the sponsor. When the list links the sponsor, an HTML link lies over the print, beside the image rather than inside
it so the keyboard and a screen reader reach it: as wide as the torso, as tall as the print and at least 24 px, opening the sponsor's
site as every sponsor's link opens, labelled `sponsor.link`.

---

## 13. Persistence

`game/src/persistence/` runs inside the worker (DEC-15): the
world never crosses `postMessage` for a save, and IndexedDB, `CompressionStream` and
`crypto.subtle` are available in workers.

### 13.1 Snapshot envelope

```ts
interface SaveEnvelope {
  format: 'football-reborn-save'
  saveVersion: number                    // CURRENT_SAVE_VERSION; forward-only migrations (§13.5)
  engineVersion: string                  // ENGINE_VERSION, packages/engine's package.json version (diagnostics only)
  pack: { runtimeVersion: number; sourceGeneratedAt: string; fingerprint: string }   // §4.4
  career: CareerStart                    // what replay starts the journal from: seed, user club, coach, first name, league, redraws;
                                         // a smaller world's size and the players, coaches and clubs generated for it
  meta: SaveMeta
  world: WorldJson                       // §9.15
  journal: Command[]                     // P1 reproduction; replay needs the same pack fingerprint
  reports?: KeptReport[]                 // the user's club's match reports of the season; absent when none
}
interface KeptReport { season: number; competition: number; fixture: number; data: string }   // data: match-record view's JSON, gzipped, base64
interface SaveMeta {
  clubId: number | null; clubName: string | null; coach: CloneName | null
  season: number; matchday: number; phase: string; day: number | null; savedAt: string
}
```

`meta.savedAt` comes from the worker clock (`HostDeps.now`), outside the engine. `meta` is what the start screen lists:
the coach's name, the club, the season, the league matchdays played, the phase and its window day, from which the game's date
follows, so listing careers never decompresses a world. `day` is the window's day, or the cup date on the cup day, null
otherwise; the start screen's row shows the cup day's date as `cupDate(season, day ?? matchday)`. The career's pointer holds the meta of the envelope it saved (§13.3).

`reports` holds the `match-record` view of each match of the user's club (league, cups, and friendlies followed or not) of the season being played, one entry per match, its JSON gzipped and base64-encoded by the worker after each date; the worker packs
the date's records synchronously into the session's `packing`, then gzips and appends them to the session's `reports` as
`{ season, competition, fixture, data }` before the save that follows the date. The engine keeps the view's result's `report`
flag true while the world still holds the result, and `match-record` reads a kept entry when the session has no current record:
it decodes the base64, gunzips under a 4 MB cap, parses the JSON and checks it against `assertViewShape`, dropping the entry and
rejecting `no-record` on any failure. The envelope writes `reports` only when non-empty; opening a save keeps only entries of
the world's season with integer `season`, `competition` and `fixture` at least 0 and base64 `data` of at most 100,000
characters, no duplicate competition and fixture, the first 120, dropping all others without refusing the save. The first
season change drops the reports of the season played.

### 13.2 Compression and stores

- Bytes = gzip (`CompressionStream('gzip')`) of `JSON.stringify(envelope)`. Canonical ordering is
  not needed for storage; `worldHash` recomputes canonically. The JSON is taken at once, because `encodeWorld` shares the live
  world's objects; the gzip is fed in slices of 512 KB with a pause for the worker's queue between them (`gzipText`), so
  a save holds the worker only for the JSON.
- IndexedDB database `football-reborn`, version 1 (`idb-store.ts`), opened by the worker on the first request that reads
  or writes a save; a browser that refuses storage leaves the career playing unsaved. The page asks for persistent storage at
  boot (`navigator.storage.persist()`, offered in a secure context). The tests run the host on `memory-store.ts`:

| Store | Key | Value |
| --- | --- | --- |
| `snapshots` | `snap-<counter>` | `{ careerId, bytes: Uint8Array, size, sha256 }` |
| `careers` | `career-<counter>` | `{ current: string \| null, previous: string \| null, meta, fingerprint }` (the pack's) |
| `counters` | `'snapshot'`, `'career'` | next counter |

- `store.ts` defines the only interface the rest of the code uses:

```ts
interface KeyValueStore {
  get(store: StoreName, key: string): Promise<unknown | undefined>
  put(store: StoreName, key: string, value: unknown): Promise<void>
  delete(store: StoreName, key: string): Promise<void>
  keys(store: StoreName): Promise<string[]>
  transaction(ops: TxOp[]): Promise<void>         // all-or-nothing; IndexedDB readwrite transaction
}
```

`memory-store.ts` implements it with fault injection (`failOn({ op, store, key, after })`, one-shot; a failing transaction
applies none of its ops) for the T4 tests in Node.

### 13.3 Atomic write (T4)

```
saveTo(store, careerId, bytes, { meta, fingerprint }):
  1. key = 'snap-' + next('snapshot')
  2. put(snapshots, key, { careerId, bytes, size: bytes.length, sha256: sha256(bytes) })
  3. read back snapshots[key]: its length and sha256 against the record (the world is not decoded)
  4. transaction([ put(careers, careerId, { current: key, previous: old.current, meta, fingerprint }) ])
  5. delete(snapshots, old.previous); sweepOrphans()      // keep current and previous only
```

The read-back compares the bytes stored with those written and does not open them. Opening the bytes an envelope gave is
the codec's round trip (`SAV-002`, `SAV-012`), and `load` runs every check of §13.6 again, falling back to `previous`. A
decode at every save would take a third of the save's time in the browser's worker.

A failure in steps 1–3 leaves the career's pointer untouched and returns `{ saved: false }`; a failure in step 4 rolls the
transaction back; a failure in step 5 keeps the new save (`{ saved: true, pruned: false }`) and leaves a snapshot no pointer
names, which the next save of any career collects (`sweepOrphans()` deletes the snapshots no pointer names). `load` opens
`current`, then `previous`, and reports `fellBack: true` when it had to use `previous`. `deleteCareer` removes the pointer and
both snapshots in one transaction.

### 13.4 One save per career

- Each career has one save, always overwritten through the atomic write: no manual slots, no slot names, no confirmation
  before overwriting. New Career takes a new career id; Restart in the draft (`end-career`) deletes the
  career's save.
- The host saves after every accepted command that moved the calendar (the draft's end, a window day, a matchday, a
  season-end stage); during `simulate-to`, once when the loop stops; on `to-start`, before dropping the career for the start
  screen; and on `save`, sent when the app goes to the background or closes. Nothing is saved while a followed match is
  open, so a career closed mid-match resumes at its pre-match.
- A save after a calendar move is taken once `beforeLookAhead` resolves, as the window day computed ahead (§11.5), or at once
  when the next mutation comes first, so the answer never waits for the envelope's JSON. Saves run one at a time, in order.
  A calendar move made while a save is being written is saved once that write ends, with every move made meanwhile in
  it; `to-start` and `save` take their save at once. A career whose session has not changed since its last save is not
  written again. `save` is answered during `simulate-to` too, so the app going to the background mid-run keeps the last
  matchday played.
- Session requests: `list-careers` (each career's meta and `bank`, the kind, name and version of the DNA bank its pointer
  records, the last saved first, with no save opened), `resume-career { careerId, download? }` (the career on its own
  bank and `{ fellBack, almanac, bank, start }`, `start` the seed, coach, club, first name, league and redraws it was started
  with, or `save/<reason>`, or `almanac/not-on-device` when its community bank is not kept on the device and `download` is not
  set, or `almanac/<reason>` when its bank cannot be downloaded or checked; §13.7), `delete-career { careerId }`, `to-start`,
  `save`. A resume that downloads pushes `bank-progress { stage: download | check, received }`, the bytes received.
  An unknown id is rejected `unknown-career`.
- A career's file is `<name>.frsave`, the stored snapshot's gzip as it is. `export-career { careerId }` answers
  `{ exported: { bytes, career } }`, the bytes of the current snapshot when its record's checks pass and it opens, else the
  previous one's, else `save/<reason>`; the career is the `SavedCareerView` of the snapshot chosen. When the career is the one
  open in the session it is saved first as `save` does, so the file holds its latest state; exporting a stored career changes
  nothing in the store. An unknown id is rejected `unknown-career`. `check-import { bytes }` (a non-empty `Uint8Array`; over
  32 MB is `save/oversized` before any gunzip, any other shape `protocol/invalid-field`) runs every check of §13.6 and then
  checks the envelope's meta against its world: club, season and phase equal the world's, `clubName` at most 80 characters, the
  coach's names at most 40 characters each and `savedAt` a valid ISO date, refusing `save/format`; it answers
  `{ staged }` (the career as `SavedCareerView` without `careerId`) and holds the checked bytes in the worker's memory, one
  file at a time (a new check replaces the earlier one; a refusal leaves nothing staged), writing nothing to the store.
  `import-career` writes the staged bytes as a new career through `saveTo`, in the save queue, with the `ListEntry` (meta,
  fingerprint, almanac) the checked envelope and world give, empties the staging and answers `{ imported: { careerId } }`;
  with nothing staged it is rejected `nothing-staged`, and a store failure answers `save/store`, keeps the staging and leaves
  every other career as it was with no pointer to a half-written career (a failed write may spend a career id). After an
  import `pruneUnused` keeps the bank the imported career names. `drop-import` empties the staging and answers
  `{ dropped: true }`. These requests follow `delete-career`'s mutation-queue and `busy` rules.
- On an engine exception the host pushes `fault`, discards the session and opens the career's last save in its place
  (`PRT-011`); with no save, or one that cannot be opened, the session stays discarded.

### 13.5 Migrations

```ts
interface Migration { from: number; to: number; migrate(envelope: unknown): unknown }   // pure JSON → JSON
const MIGRATIONS: Migration[] = [/* 1 → 2, 2 → 3, … */]   // game/src/persistence/migrations/index.ts; the 1 → 2 runs closeSeasonNews (SAV-017); 2 → 3, 3 → 4, 4 → 5 and 5 → 6 change nothing (SAV-021, SAV-022, SAV-023, SAV-024)
function migrateToCurrent(envelope: { saveVersion: number }): { envelope: unknown } | { error: 'future-version' | 'gap' }
```

Each step goes from `n` to `n + 1`; the chain is applied in ascending order; a missing step returns
`gap`; a `saveVersion` above `CURRENT_SAVE_VERSION` returns `future-version`. `saveVersion` bumps
whenever `WorldJson` or the envelope changes shape, together with a migration and a SAV row. A
migration test loads a committed fixture of every earlier version. The step from 3 to 4 changes nothing: the envelope may
hold `reports`, and a version-3 save opens with none.

A world saved on the day of the user's cup match holds the phase `{ kind: 'cup-day'; date }` and `seasonState.cupDay`
(§7.1, §19.2). `validate-world` accepts the field on that phase alone and asks that the date belongs to the matchday played last
and that the user's club has a match without a result on it. The save format moves from 4 to 5 with a step that changes nothing:
a version-4 save holds no such day, and its stored finals are read from their rounds (§19.2), while an older build refuses a
version-5 save as newer. `SAV-023` opens saves a version-4 build wrote before matchday 33, between 33 and 38 and at the summary.

A clone may hold `loan` and `loanListed`, and the season's news the kinds `loan` and `loan-return` with `share`. The save
format moves from 5 to 6 with a step that changes nothing: a version-5 save holds no loan, while an older build refuses a
version-6 save as newer. `SAV-024` opens a save a version-5 build wrote at summer-window day 1 of season 2.

A club may hold `popularityRest` and `popularityDue` (WM-104) and a ledger `commercialK` (WM-309). The save format moves from 10 to 11 with
a step that changes nothing: a version-10 save holds none of them, read as 0, while an older build refuses a version-11 save as
newer. `SAV-028` opens SAV-024's save.

A clone and a negotiation's `hidden` may hold `notForSale` (WM-95). The save format moves from 11 to 12 with a step that changes
nothing: a version-11 save holds neither, while an older build refuses a version-12 save as newer. `SAV-029` opens SAV-024's save.

### 13.6 Opening a save (T2)

`decodeEnvelope(bytes, caps)` opens a stored save, each step refusing with a `save/<reason>` code (`SAVE_ERROR_REASONS`), before
any of it becomes a career; `readSnapshot` first compares the record's length (`truncated`) and SHA-256 (`garbled`):

1. the compressed bytes ≤ 32 MB (`oversized`), more than six times the four-league world's season-30 budget of §19.8 (5 MB);
2. gunzip with a running byte count, stopped above 128 MB decompressed (`too-large`) against decompression bombs, about four
   times that world's JSON at season 30; a stream that is not gzip or ends early is `garbled`;
3. `JSON.parse` (`garbled`); `format` equal to `football-reborn-save` and an integer `saveVersion` (`format`);
4. `migrateToCurrent` (`future-version`, `gap`);
5. the envelope's other fields (`format`);
6. `decodeWorld` (§9.15; `invalid-world`, with its errors).

A career of a smaller world carries in `career` its size (`size`: the areas of its leagues and whether
they keep their Liga Secunda) and, when the almanac lacked players, coaches or clubs for it, the part the game generated
(`generated`: the seed and the generated people, players, coaches, real and fictional clubs, and their clubs.json rows). Step 5
checks their outline; on opening, the worker checks the part's records against the official almanac's records of each kind
(a generated club has no real kit, so `kit`, `homeKit` and `awayKit` are not required of it), its ids as new and its references
as kept inside the part (`generatedPartProblem`, `format` otherwise), adds it to the career's own bank (`withGenerated`),
checks the result as New Career checks a community bank, the one-league rule left out, and plays the career on that pack, whose
fingerprint is the bank's with the size and the seed.

The binding check (§13.7) runs on the opened save and reports drift without refusing it. An imported file runs these
same checks in `check-import`, then the meta checks of §13.4 against its world, before its bytes are staged in the worker's
memory; `import-career` writes the staged bytes as a new career only after they pass, and `export-career` writes the stored
snapshot's gzip as it is to `<name>.frsave`.

### 13.7 Save ↔ pack binding (DEC-12)

| Kept by value in the save | Read from the pack by id at view time |
| --- | --- |
| clone `potential`, F, R, `devShift`, `declineMult` | DNA `knownAs`, names, nationality, birth and prime year |
| clone `role`, `mainPosition`, `otherPositions`, `foot` | `playingStyle`, `career`, `palmares`, `noHonours` |
| clone `condition`, `development`, season and career stats | — |
| clone `name` (first name, code, generation), `shirt`, season rows, trophy rows; `history.retired` | the DNA's `knownAs` for the name switch |
| the 20 league club ids and their budgets, lineups, tactics | club `name`, `shortName`, `longName`, `country` |
| results, standings inputs, history records | competition name |
| cooldown bank (DNA ids with their return season), `bank.generations` | which DNA exist for future intakes |

On load the binding check compares `envelope.pack.fingerprint` with the loaded pack:

- Same fingerprint: no drift.
- Different fingerprint, same `runtimeVersion`: the career loads. `binding.ts` counts living clones
  and history records whose DNA id is missing, clubs whose id is missing, and cooldown entries for
  missing DNA, and returns a `PackDrift` report that the UI shows once as a notice. Missing DNA: the
  clone plays on with its own name and numbers; `dnaName` is `null`, so the name switch shows the
  clone's name, and the card shows no link to a legend. Missing club: the UI shows "Club #id". Cooldown entries for missing DNA are dropped at the
  next rollover. DNA added by the new pack join the bank for later intakes. A DNA whose ratings
  changed affects only clones created after the change. A code changed in the almanac (DEC-38) renames
  no clone and reaches only later clones of that DNA. If a new pack gives a used code to another
  legend, that legend's generations restart from its own count, so a code and a generation can repeat
  in one career, and a full name only when the first names match as well.
- Different `runtimeVersion`: the pack itself fails `checkRuntimePack` first; no career loads.
- `replay()` refuses a journal whose fingerprint differs from the loaded pack, because intakes read
  the current DNA bank.

**The career's almanac (SAV-015).** A pack read from an almanac carries the fingerprint of the almanac's build
(`sha256:<64 hex>`): a downloaded almanac's from its build, and the official pack the build ships the one its pin
names (`game/official-almanac.json`), which the host gives the pack once loaded. The loader's SHA-256 of the runtime pack's
bytes stays the fingerprint only when the pin cannot be read, and a career then records no almanac. So a save's
`pack.fingerprint` names the almanac its career was played on, and a pin moved to another official build shows as a changed
fingerprint, while a game build that changes only how the runtime pack is built does not.

- `world.almanac` records the almanac (name, repository, commit, fingerprint, version, description). §9.15 checks it: the
  repository and its commit of 40 hex both set or both null, the fingerprint `sha256:<64 hex>`. An almanac opened from a file has
  no repository and its own fingerprint for commit.
- An almanac opened from a file (`open-almanac { file, name }`, plain or gzipped) passes the checks of a downloaded one and is kept
  in the same database under `file@<fingerprint>`, with its record and the time it was opened. It stays until the player deletes
  it (`remove-almanac`), which a saved career on it prevents, or opens another of its name while no career uses it. Another build with
  the fingerprint of one in use is refused `almanac/changed`, and one the device cannot store `almanac/not-kept`. `almanac-files`
  lists them. A career whose file is not on the device is refused `almanac/no-file`, whatever `download` says.
- A community bank's build, once it passes New Career's checks, is kept on the device as downloaded and gzipped, in
  IndexedDB's database `football-reborn-banks` (store `builds`), under `<repo in lower case>@<commit>`
  (`game/src/persistence/bank-store.ts`). The device keeps the builds its saved careers' pointers name, the bank in force and New
  Career's last download; the others are removed when a build is kept or a career deleted, and nothing is removed while a
  career's bank cannot be told.
- `resume-career` opens a save on its own DNA bank, the one `world.almanac` names: the official pack the build ships, with
  nothing downloaded; a community bank read from the device, gunzipped, read and checked
  as New Career reads it. A community bank not on the device is refused `almanac/not-on-device`, with nothing asked of GitHub.
  With `download` it is downloaded at the commit the record names, read and checked, refused `almanac/changed` when its build no
  longer carries the record's fingerprint, kept, and opened. A bank that cannot be downloaded or checked is refused
  `almanac/<reason>`; the career stays saved. The bank loaded is the one in force afterwards, so New Career's views and a
  legend's page read it. A career on the official bank plays on the build the game ships now, and its
  world's record moves to that build when the fingerprint moved.
- A record names the official bank when its repository is the pin's or its fingerprint is one of the pin's `earlier`, the
  fingerprints of the official builds the game pinned before. Such a career opens on the build the game ships, and no old
  commit is fetched.
- The career's pointer carries the record (`CareerPointer.almanac`), so `list-careers` names each career's bank without opening
  its save; a pointer without one has its save read for it.
- `decodeEnvelope` does not compare `world.almanac` with `pack.fingerprint`. A save whose world names another bank than its pack
  opens on the world's bank.
- `checkBinding` returns the save's record in `PackDrift.almanac` when the pack is another almanac's (SAV-015). No
  resume opens a save on another bank, and the player sees no notice of drift.
- The engine plays on a pack that lacks some of a save's legends or clubs (SAV-016): a coach clone whose legend the pack
  no longer holds manages as a coach without data (develop and motivate 0, no style, discipline and reading 0) and comes last
  by stars when benches are filled; a club whose fictional club is gone is named `Club #<id>` in the clubs query. The worker
  writes every engine exception to the console with its stack before it pushes `fault`.

---

## 14. Performance and memory budgets

### 14.1 Measured parts

Node 24 on an 8-core laptop with 15 GB of RAM. The figures depend on the machine and its load.

| Operation | Measured |
| --- | --- |
| runtime pack parse (`TextDecoder` + `JSON.parse`) | 64–90 ms |
| gunzip of the runtime pack | 29–39 ms |
| SHA-256 of the runtime pack | 12.5–12.8 ms |
| `PackIndex` build | 16.7–17.1 ms |
| heap of the parsed pack | 15.5 MB |
| 760 clones as JSON (potential + scalars) | 361 KB raw, 91 KB gzip |
| one season of results as JSON | 21 KB raw, 3.5 KB gzip |
| one season of newspaper issues as JSON (frozen facts and references, §12.9) | 29–31 KB raw, 2.5–2.7 KB gzip |

### 14.2 Budgets

The rows are of the 20-club fixture unless they say otherwise; the four-league world has its own budgets in §19.8.

| Operation | Budget (Node) | Budget (tablet worker) | Last measured |
| --- | --- | --- | --- |
| pack load: fetch + gunzip + digest + parse + index | — | ≤ 1.5 s | tablet 1,000 ms; Node 376–577 ms |
| `createWorld`, then `createCareer` | ≤ 250 ms | ≤ 1 s | `createWorld` mean 33.8 ms, p95 53.3 ms |
| one matchday (ratings, experience, condition, the development step) | ≤ 40 ms | ≤ 150 ms | mean 27.6 ms, p95 42.0 ms |
| publishing one matchday issue on the four-league world, the World sections of §19.7 included | ≤ 40 ms | ≤ 150 ms | median 1.8 ms, p90 4.9 ms, maximum 10.6 ms |
| development step after a matchday: WM-70…WM-73 for every clone, the `Derived` rebuild and the star comparison | ≤ 10 ms | ≤ 40 ms | mean 5.1 ms, p95 8.0 ms |
| one window day: every open negotiation one round, AI renewals and openings for 19 AI clubs, one market-value step | ≤ 60 ms | ≤ 250 ms | at most 36.9 ms with 60 open negotiations |
| one summer window (21 days) | ≤ 1.2 s | ≤ 5 s | over 30 seasons mean 173.6 ms, p95 263.9 ms |
| rollover with intake, youth draft, AI upkeep | ≤ 150 ms | ≤ 600 ms | mean 13 ms, maximum 22 ms |
| one full season including windows and rollover | ≤ 2.5 s | ≤ 8 s | 915–1,729 ms |
| `make balance SEASONS=20` | ≤ 60 s | — | 55.7 s on 4 workers |
| one 30-season career in the harness | ≤ 60 s | — | 50.1 s |
| `make balance-long RUNS=10 YEARS=30` | ≤ 10 min | — | 492.3 s on 3 workers |
| `make balance-sliders`, six sliders | ≤ 30 min (DEC-152) | — | 1,445 s on 4 workers, peak memory about 2 GB |
| save: encode + gzip + atomic write | ≤ 100 ms | ≤ 400 ms | 131–300 ms at season 30: above the budget |
| save size at season 30 | ≤ 512 KB compressed | same | 545–546 KB: above the budget |
| newspaper issues of a full season (`press`) | ≤ 8 KB compressed | same | 2.5–2.7 KB |
| worker heap after pack load and a 30-season career | ≤ 64 MB | same | 27 MB after the pack load, 14 MB of it the index |
| query round trip (squad, standings, newspaper) | — | ≤ 50 ms | at most 10.0 ms; the market query on the four-league world 72.6–98.2 ms: above the budget |

SAV-012 prints the fixture's save size and time and does not judge them.

### 14.3 Measured on a tablet and in Node, four-league world

The bench (`make game-bench`, `/bench.html`; §19.8) plays a career of the four-league world through the game's worker.

| Run | Figures |
| --- | --- |
| tablet, 1 season, page in front | pack load 1,000 ms; `createCareer` 232 ms; matchday median 314 ms, p90 386 ms, maximum 471 ms; window day median 8.6 ms; summer window 434 ms; full season 13,225 ms; save encode and gzip 476 ms; save 2.1 MB gzip |
| tablet, 10 seasons | matchday median 318 ms, p90 804 ms; window day median 133 ms; summer window median 2,573 ms; rollover median 455 ms; full season median 15,486 ms; save encode and gzip 682 ms; save 2.7 MB gzip |
| Node, 30 seasons, `make game-bench SEASONS=30 SEED=1`, at a 1-minute load of 1.5–2.7 | pack load 209 ms; `createCareer` 115 ms; matchday median 300 ms, p90 401 ms, maximum 824 ms; friendly day median 470 ms; window day median 223 ms, p90 361 ms, maximum 1,705 ms; summer window median 7.7 s, p90 9.7 s; winter window median 2.7 s; rollover median 292 ms; full season median 23.3 s, p90 25.9 s, maximum 27.4 s; save 915 ms; save at season 30 4,312,872 bytes gzip (29.3 MB of JSON); worker heap 204.4 MB |

A tablet takes 0.7–0.97 times a laptop's headless Chromium on the engine's operations and 1.8–1.9 times on the pack load, so
the game's P6 timing helper keeps 4× CPU throttling, which is stricter than the device.

---

## 15. Testing architecture

### 15.1 Tiers (`run_tests.sh`)

| Tier | Command | Runs |
| --- | --- | --- |
| unit | `./run_tests.sh unit` | `node --test 'packages/*/test/*.test.ts'`; `node --test 'game/test/*.test.ts'`; `node scripts/check-world-model.ts`; `node scripts/check-layers.ts`; `tsc -p tsconfig.json`; `tsc -p game/tsconfig.json` |
| e2e | `./run_tests.sh e2e` | game Playwright (`scripts/e2e-game.sh`) |
| conformance | `./run_tests.sh conformance` | every area of `specs/INDEX.tsv` through `specs/adapters/<area>.ts` |
| security | `./run_tests.sh security` | `scripts/security.ts`: T1–T7 against their mapped tests |
| balance | `./run_tests.sh balance` | `node packages/engine/bin/balance.ts --seasons 20 --seed 1` |

`./run_tests.sh` with no argument runs unit, e2e, conformance, security and balance in that order.
`make balance SEASONS=100`, `make balance-long` and `make balance-sliders` are calibration targets
outside the default run; `docs/balance-report.md` holds their results.

### 15.2 Test packs

| Pack | Built by | Used by |
| --- | --- | --- |
| contract fixture (2 players, 21 clubs) | `packages/contract/test/fixture.ts` | PCK rows, T1 |
| synthetic runtime pack | `packages/engine/test/synthetic-pack.ts` | engine unit tests, CAR/VIS/SAV/PRT rows, host tests, golden seeds |
| the game's runtime pack | `make runtime-pack`: `build/runtime-pack.json` | DRF band rows, harness, balance tier, e2e |

```ts
function syntheticRuntimePack(opts?: { perRole?: Partial<Record<Role, number>>; seed?: number }): RuntimePack
```

It writes a content pack in the schemaVersion 15 shape (one league of 20 fictional clubs plus one outside club,
DNA with every required field and all 66 ratings on the rubric ladder, statureScore spread over the
pack's range, central and wide main positions, some `otherPositions`, all three feet) and returns
`buildRuntimePack()` of it after `validateContentPack()` returns no error, so it can never drift from
the contract. Its default size covers the WM-12 pool, the WM-15 academy seed and ten seasons of
WM-37 intakes; its ratings are derived from the seed by `cyrb128`, so the pack is identical on every
run. Unit tests never read the game's pack, so a new almanac cannot break them.

### 15.3 Spec areas

`specs/INDEX.tsv` lists every area with its file, prefix and number of rows; `specs/adapters/<area>.ts` executes it. The engine's
areas are `contract` (PCK), `clone` (CLN), `draft` (DRF), `match` and `match-user` (MAT), `season` (SEA), `career` (CAR),
`balance` (BAL), `lifecycle` (LIF), `finance` (FIN), `negotiation` (NEG), `market` (MKT), `news` (NWS), `views` (VIS),
`protocol` (PRT) and `save` (SAV); the cups, the Almanacs, the careers and the world size have their own. The UI rows (UI) sit in
`game-ui.tsv` and in one `game-ui-<group>.tsv` file per screen group.

`specs/adapters/game-ui.ts` executes a UI row by reading `reports/e2e/playwright.json`: the row
passes when exactly one Playwright test whose title starts with its ID passed in a report newer than
every file under `game/src` and `game/e2e`; a missing or stale report fails the row with a message
naming `./run_tests.sh e2e`. The full run executes e2e before conformance (DEC-16).

Every area stays under the 40-row cap of `scripts/conformance.ts`; an area that would pass it splits in two.

### 15.4 Golden seeds

`packages/engine/test/golden.test.ts` records `worldHash` on the
synthetic pack for seeds `golden-1…golden-3` after world creation, after matchday 1, after the last
matchday, after rollover and after the first window day of season 2, in
`packages/engine/test/golden.json`. A behaviour change re-records the file in the same commit and
names the changed WM rule or module in the commit body. Runs on the game's pack are checked by bands, never by
hashes, because the pack changes with the almanac.

### 15.5 Security flow mapping

`scripts/security.ts` maps each threat to a list of verifications `{ component, file, tests,
optional? }`, each applicable once its component exists.

| Threat | File | Tests (names start with the threat ID) |
| --- | --- | --- |
| T1 | `packages/contract/test/runtime-pack.security.ts` | five malformed-pack cases |
| T1 | `packages/contract/test/almanac.security.ts` | wrong version, game rating, number with no source, number on a period row, club outside the pack, block outside the index or its folder, non-object → rejected, the previous folder stays |
| T1 | `packages/contract/test/header.test.ts` via `game/test/protocol.security.ts` | stale or malformed runtime pack → `pack` error |
| T2 | `game/test/persistence.security.ts` | oversized, garbled, truncated gzip, decompression bomb, wrong format, future version, invalid world → rejected, slots unchanged |
| T3 | `packages/engine/test/api.security.ts` | wrong phase, unknown ids, NaN/negative/fractional/overflow amounts, lengths outside 1–5, own clone, clone in talks, unknown negotiation, counter out of turn, illegal lineups → rejected, `worldHash` unchanged |
| T3 | `game/test/protocol.security.ts` | unknown type, wrong version, extra keys, non-finite numbers, oversized import, bad club id; lineup and negotiation cases through the host |
| T4 | `game/test/persistence.security.ts` | failure after the new key, during the pointer swap, during pruning → previous snapshot loads, pointer unchanged |
| T5 | `game/test/static.security.ts` | no `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `eval`, `new Function` in `game/src` |
| T5 | `specs/game-ui.tsv` UI-013 (e2e, not mapped by the flow) | hostile name renders literally |
| T6 | `game/test/static.security.ts` | `scripts/check-no-deploy.sh` exits 0 on the repo and 1 on a temporary tree with `netlify.toml` |
| T7 | `game/test/audit.security.ts` (optional) | `npm audit --omit=dev --audit-level=high`; skipped with the reason when offline |

### 15.6 Balance tiers

| Tier | Bands | Seasons | Gate |
| --- | --- | --- | --- |
| `./run_tests.sh balance` | WM-17, WM-59…WM-66, WM-76, WM-163, WM-167, WM-182, WM-183, WM-186, WM-197; WM-61 (DEC-57), WM-163's home-win, draw and away-win gaps (DEC-136) and its slope printed | 20 | every full test run |
| `make balance SEASONS=100` | same, WM-61 and WM-163's three outcome gaps and slope judged | 100 | |
| `make balance-long RUNS=10 YEARS=30` | WM-50, WM-67, WM-77, WM-81, WM-82, WM-115…WM-122 | 300 | |
| `make balance-sliders` | WM-58 | per §9.16 | |

A failing band stops the change; widening a band is a recorded DEC (P4).

---

## 16. Gameplay decisions and their architectural impact

For each decision: the outcome, what the design carries, and what keeps the change local.

### Decision 1 — the user drafts their own club in season 1

- **Outcome:** the user picks on their own turns in the draft (by role since DEC-64), with an auto-pick button and an
  auto-complete command; AI clubs keep WM-16.
- **Change:** `createCareer` returns a session in the `draft` phase before `summer-window` step 1
  (§7.1); the reserved `draft-pick` decision is raised on the user's turn (§7.3); commands
  `draft-pick`, `auto-draft-pick` and `auto-complete-draft` (§8.2); the `draft` query and `DraftView`
  (§10.1); a Draft screen between Loading and Home (§12.1), whose candidate list the YouthDraft screen
  reuses.
- **Kept local by:** `draftStep(world, state, choose)` (§9.7). `createWorld` still runs it with
  `ai/draft.ts` as `choose` for every club; `createCareer` stores `DraftState` in the phase and stops
  when the club on turn is the user's. Pool, fill, rounds, AI choice and golden seeds of AI-only steps
  are unchanged.

### Decision 2 — growth depends on playing; the user has no training lever

- **Outcome:** each start earns experience from the clone's rating, the opponents' and teammates'
  strength and the result (WM-69). After every matchday that experience, measured against an age
  baseline and scaled by the growth Intangibles, moves the clone along its WM-5 curve, and the
  curve age advances by 1/38 of a year (WM-123): young
  regulars reach their peak sooner, unused young clones stay below the base curve, veterans who keep
  playing decline later (WM-70…WM-74). The ceiling is unchanged. The AI lineup policy gives
  youngsters starts within a slot-value margin (WM-75); the user's auto-pick offers the same policy as
  a toggle. There is no other user lever.
- **Change:** `Clone.development` and `Clone.seasonStats` (§5.2); `development.ts` (§9.9a);
  experience and a development step after each matchday, where `Derived` is rebuilt and
  `stars-changed` events are emitted (§5.2, §9.9); bands WM-77 (development spread) in long mode.
- **Kept local by:** `currentAttributes()` stays the single function that turns stored inputs into
  current values (§9.4); development adds two offsets to its age argument, and the season point
  makes that argument fractional. Match, market and views
  read `Derived` and do not change.

### Decision 3 — a clone almost never exceeds its legend

- **Outcome:** unchanged. Fidelity ≤ 1 (WM-2), noise within WM-3, realisation ≤ 1 (WM-6);
  development (WM-71, WM-72) moves a clone along its own curve and never above `potential`.
- **Change:** none.
- **Kept local by:** every bound lives in `constants.ts`; CLN rows read their bounds from the
  constants.

### Decision 4 — the match produces a performance rating per starter

- **Outcome:** each starter receives a rating from 3.0 to 10.0 in half-steps (WM-68), shown in the
  match result and as a season average on the player card. It is a performance statistic: no screen
  sorts by it. Each clone keeps current-season stats (starts, goals, rating sum, results of its
  starts) and career totals (starts, goals).
- **Change:** `MatchResult.ratings` (§5.5); `SeasonStats` and `careerStats` on `Clone` (§5.2);
  `MatchdayResultView.ratings` and `SeasonStatsView` (§10.1); band WM-76 in the balance tier.
- **Kept local by:** ratings come from the match events and draw nothing (WM-68, DEC-24); they feed
  experience (WM-69), market value (WM-106), the AI (WM-162) and views.

### Decision 5 — wages adopted (DEC-18)

- **Outcome:** the economy has wages, contracts, negotiations over window days, an AI-to-AI
  market, media rights, tickets and popularity (WM-83…WM-122). No club has a purchase cap or a
  budget cap.
- **Change:** `Finance`, `Contract` and the market types of §5.3 and §5.6; window phases counted in
  days (§7); negotiation commands and the `negotiation-reply` decision (§7.3, §8.2); five modules
  (§9.11, §9.13); four views (§8.6); FIN, NEG and MKT spec areas (§15.3).
- **Kept local by:** money moves only through ledger lines (§9.11); every AI market choice sits in
  `ai/market.ts` behind `AiCloneView`; hidden negotiation numbers sit in `Negotiation.hidden`, a key
  the view allow-list forbids (§10.2).

### Decision 6 — no per-season star history

- **Outcome:** none is kept. Growth is readable through the season stats, the performance ratings and the
  stars, which move with playing time.
- **Change:** none; `history.ts` keeps season records only.
- **Kept local by:** —

### Fatigue

- **Rule:** in-match load from stamina, four game-management attributes and age, raised by pressing
  (WM-78); a season condition per clone that drops after each start and recovers between matchdays
  and in the breaks (WM-79); low condition lowers phase ratings and raises injury risk (WM-80). The
  AI lineup policy rests tired clones (WM-75). Condition is visible on the squad, card and lineup
  views; simulate-to never stops for it.
- **Change:** `Clone.condition` (§5.2); `fatigue.ts` (§9.8a); `matchFactor` inside `autoLineup` and
  `buildLineup` (§9.6); bands WM-81 and WM-82 in long mode.
- **Kept local by:** condition is plain state read by `fatigue.ts`; it never enters `Derived`, so
  the development step after each matchday stays the only `Derived` rebuild during a season.

---

## 17. Component inventory

The components of the runtime.

| Path | Responsibility | Public API | Depends on |
| --- | --- | --- | --- |
| `packages/contract/src/schema.ts` | pack and runtime-pack types, attribute taxonomy, `SCHEMA_VERSION`, `RUNTIME_VERSION` | `ContentPack`, `RuntimePack`, `CATEGORY_GROUPS`, `RATING_FIELDS` | — |
| `packages/contract/src/validate.ts` | content-pack validation (T1) | `validateContentPack()` | schema |
| `packages/contract/src/runtime.ts` | field projection | `buildRuntimePack()` | schema |
| `packages/contract/src/write.ts` | `make runtime-pack`'s writers; the gzip copy | `writeRuntimePack()`, `writeAlmanac()`, `readAlmanac()` | validate, runtime, `node:*` |
| `packages/contract/src/header.ts` | the worker's re-check of a runtime pack (T1) | `checkRuntimePack()` | schema |
| `packages/contract/src/stars.ts` | ★ scale | `toStars()`, `starMidpoint()` | — |
| `packages/contract/src/almanac.ts`, `almanac-clubs.ts` | the Almanac's blocks and index; clubs.json (T1, P3) | `validateAlmanacBlock()`, `validateAlmanacIndex()`, `almanacBlockFile()` | schema |
| `packages/contract/src/open-almanac.ts`, `open-almanac-game.ts` | an Open Football Almanac's built file as a content pack and as the game's data | `readOpenAlmanac()`, `openAlmanacGame()` | validate, runtime |
| `packages/contract/src/legends.ts` | each player joined to its person | `legendsOf()` | schema |
| `packages/engine/src/constants.ts` | every WM value, keyed by rule id | `WM2` … `WM255`, one object per rule | contract |
| `packages/engine/src/types.ts`, `ids.ts`, `attrs.ts` | domain types, ids, attribute index | §5 types, `ATTR_INDEX`, `clampByte()` | contract |
| `packages/engine/src/math.ts`, `rng.ts`, `hash.ts` | transcendental wrappers, sfc32 streams, canonical JSON | `ln`, `exp`, `pow`, `sqrt`, `cos`; `stream()`, `cyrb128()`; `canonicalJson()`, `hash128()` | — |
| `packages/engine/src/pack-index.ts`, `club-index.ts` | lookup indexes over the pack and over the world's clones | `buildPackIndex()`, `clonesOfClub()` | contract |
| `packages/engine/src/clone.ts`, `ageing.ts`, `visible.ts` | clone creation and name, age curves, stars | `createClone()`, `nameClone()`, `ageOf()`, `ageFactor()`, `currentAttributes()`, `categoryStars()`, `expectedGrowth()` | rng, constants, attrs |
| `packages/engine/src/positions.ts`, `strength.ts`, `hungarian.ts`, `lineup.ts`, `derived.ts` | proficiency, phase ratings, assignment, lineups, the season-point cache | `proficiency()`, `phaseRatings()`, `slotValue()`, `clubStrength()`, `solveAssignment()`, `validateLineup()`, `autoLineup()`, `buildDerived()` | ageing, constants |
| `packages/engine/src/world.ts`, `draft.ts`, `ai/draft.ts` | the season-1 world, the draft by role, the AI's choice | `seedWorld()`, `seedFourLeagueWorld()`, `startDraft()`, `draftStep()`, `youthTurn()`, `draftScore()`, `chooseDraftPick()` | clone, lineup |
| `packages/engine/src/generate.ts`, `new-career.ts` | the world sizes, what an almanac lacks, the views before a career exists | `generateWorld()`, `sizeChoices()`, `worldSizesView()`, `worldDrawView()`, `coachListView()` | world, contract |
| `packages/engine/src/match.ts`, `chain.ts`, `fatigue.ts` | the match: its chain, stops, substitutions, ratings; load and condition | `finishMatch()`, `playMatch()`, `settleMatch()`, `followMatch()`, `advanceFollowed()`, `substituteClone()`, `matchFactor()`, `applyMatchLoad()` | strength, rng |
| `packages/engine/src/fixtures.ts`, `standings.ts`, `season.ts`, `development.ts`, `moments.ts` | schedule, table, scorers, the season loop, development after each matchday, the user's moments | `schedule()`, `standings()`, `scorers()`, `openSession()`, `startSeason()`, `playMatchday()`, `applyDevelopment()`, `momentsAt()` | match, lineup, fatigue |
| `packages/engine/src/cups.ts`, `friendlies.ts` | the league and continental cups; the summer friendlies | `openCups()`, `playCupDate()`, `cupState()`, `drawFriendlies()`, `playFriendlies()` | season, match |
| `packages/engine/src/career.ts`, `commands.ts`, `events.ts`, `api.ts`, `replay.ts` | the phase machine, command handling, replay | `createCareer()`, `nextStep()`, `pendingDecisions()`, `applyCommand()`, `replay()` | season |
| `packages/engine/src/queries.ts`, `views.ts` | P3 view models and the query entry point | `runQuery()`, `VIEW_KEYS`, `assertViewShape()` | all domain modules |
| `packages/engine/src/lifecycle.ts`, `history.ts`, `shirts.ts`, `ai/transfers.ts` | season end, rollover, intake, youth draft, records, shirt numbers, AI squad upkeep | `enterSummary()`, `rollover()`, `intake()`, `startYouthDraft()`, `youthDraftAdvance()`, `recordSeason()`, `setClub()`, `signClone()`, `aiUpkeep()`, `emergencySign()` | draft, ageing |
| `packages/engine/src/finance.ts`, `contracts.ts`, `valuation.ts`, `popularity.ts`, `sponsors.ts` | budgets and ledgers, contracts, fundamental and market value, popularity, shirt sponsors | `payMatchday()`, `payMerit()`, `wageRoomK()`, `expireContracts()`, `releaseCost()`, `demand()`, `fundamentalValue()`, `valueStep()`, `afterMatch()`, `openSponsors()` | constants, strength, rng |
| `packages/engine/src/negotiation.ts`, `pending.ts`, `offers.ts`, `accord.ts`, `ai/market.ts` | window days, negotiation rounds, pending transfers, job offers, the Accord's sale order, the AI side of the market | `windowDay()`, `openNegotiation()`, `stepNegotiation()`, `completeDeal()`, `checkNegotiationCommand()`, `pendingTransfers()`, `acceptOffer()`, `accordStep()`, `aiPlan()`, `aiBid()`, `feeAnswer()`, `termsAnswer()` | contracts, finance, shirts |
| `packages/engine/src/tactics.ts`, `ai/sliders.ts`, `familiarity.ts`, `opponent.ts` | slider fit and effects, the AI's sliders, a club's familiarity with each formation, the choice by the opponent | `sliderFit()`, `goalMultipliers()`, `matchTactics()`, `aiTactics()`, `familiarityOf()`, `opponentLineup()` | constants |
| `packages/engine/src/coach.ts`, `user-manager.ts`, `people.ts`, `delegation.ts`, `autopilot.ts`, `manager-report.ts` | the managers, the user's manager, the people a screen names, what the user leaves to his manager, Season end on autopilot | `coachFormations()`, `managerTerms()`, `appointUserManager()`, `managersView()`, `managerChooses()`, `autopilotStep()` | clone, lineup |
| `packages/engine/src/news.ts`, `press.ts`, `rumours.ts`, `transfer-record.ts` | the Home's news, the newspaper's issues, the window's rumours, the career's transfers | `newspaperView()`, `archiveView()`, `issueDue()`, `publishIssue()`, `rumours()`, `closeSeasonNews()` | standings, career, contracts, rng |
| `packages/engine/src/almanac.ts`, `match-view.ts`, `report.ts` | the Almanacs' views, the followed match as the chronicle reads it, the match record | `legendListView()`, `legendPageView()`, `legendCareerView()`, `recordView()`, `matchRecord()` | views |
| `packages/engine/src/codec.ts`, `validate-world.ts` | snapshot codec, world validator (T2) | `encodeWorld()`, `decodeWorld()`, `validateWorld()` | types |
| `packages/engine/src/harness-policy.ts` | the user's policy of the harness and the bench (WM-114) | `harnessCareer()`, `harnessAnswer()` | api |
| `packages/engine/harness/*`, `bin/balance.ts` | balance harness: season, long, sliders, tactics and signal modes, on worker threads | CLI, `evaluate()`, `runSeasons()`, `runLong()`, `runSliders()`, `runTactics()`, `runSignal()` | api |
| `packages/engine/test/synthetic-pack.ts`, `golden.test.ts`, `api.security.ts` | deterministic test pack, recorded world hashes, T3 engine tests | `syntheticRuntimePack()` | contract, api |
| `game/src/worker/protocol.ts`, `decode.ts` | message types, validation | `Request`, `Response`, `Push`, `PROTOCOL_VERSION`, `decodeRequest()` | engine types |
| `game/src/worker/host.ts`, `pack-loader.ts`, `engine.worker.ts`, `bench-run.ts` | worker session, pack loading, the bench's career | `createHost()`, `loadPack()` | engine, contract |
| `game/src/worker/almanac-loader.ts`, `almanac-source.ts`, `almanac-choice.ts` | a legend's career block, the almanacs a career may use: the official pin and GitHub's list | `createAlmanacLoader()`, `createAlmanacSource()`, `readChosen()` | contract, persistence |
| `game/src/worker/client.ts`, `release.ts` | UI-side client; the build's release and the address of its files | `EngineClient`, `ownFile()` | protocol |
| `game/src/persistence/{envelope,gzip,store,memory-store,slots,binding,bank-store,idb-store}.ts`, `migrations/index.ts` | snapshot envelope, capped gzip, the store interface and its memory and IndexedDB implementations, one save per career with the atomic write, the binding to the career's almanac, the kept community banks, migrations | `encodeEnvelope()`, `decodeEnvelope()`, `saveTo()`, `load()`, `listCareers()`, `deleteCareer()`, `checkBinding()`, `openIdbStore()`, `migrateToCurrent()` | codec |
| `scripts/check-layers.ts` | layer imports, engine forbidden APIs | CLI, `checkLayers()` | typescript |
| `scripts/security.ts`, `scripts/check-no-deploy.sh` | threat → tests; no deploy configuration (T6) | CLI | node:test |
| `scripts/conformance.ts`, `specs/adapters/*.ts` | spec-row runner and one executor per area | CLI | specs |
| `scripts/official-almanac.ts`, `game/official-almanac.json` | the game's data from the pinned official almanac | CLI, `readPin()` | contract |
| `scripts/game.sh`, `scripts/e2e-game.sh`, `game/playwright.config.ts`, `game/vite.config.ts`, `game/build-tools/*` | `make game`, the game's build and its Playwright run, the offline copy | CLI | Vite, Playwright |
| `.github/workflows/{ci,e2e,balance}.yml`, `scripts/ci/*` | the tests on GitHub's runners | — | the scripts above |
| `game/src/app/*`, `main.tsx`, `i18n/*`, `styles/index.css`, `components/{ScreenFrame,TabBar,Spinner,ErrorPanel}.tsx` | app shell, catalogue, tokens | `App`, `useNav`, `t()` | client |
| `game/src/stores/*.ts` | view-model stores (§12.2) | `useSession`, `useCareer`, `useCareers`, `useSquad`, `useDraft`, `useTactics`, `useLeague`, `useMarket`, `useNews`, `useMatch`, `useAlmanac`, `useFinances`, `usePeople` and others | client |
| `game/src/screens/{Start,Intro,NewCareer,WorldSize,Draw,FirstName,Coach,Loading,PackError,Home}.tsx` | boot, the start screen's list of careers, New Career, the first Home | — | stores |
| `game/src/components/{CloneName,NameSwitch}.tsx`, `i18n/names.ts`, `stores/names.ts` | the clone name in every form, the switch (§10.4) | `CloneName`, `NameSwitch`, `cloneNameText()`, `useNames` | stores |
| `game/src/screens/Draft.tsx`, `components/DraftList.tsx` | season-1 draft: candidate list, picks, auto-pick, quota | — | stores |
| `game/src/screens/{Squad,PlayerCard,Tactics}.tsx`, `components/card/*`, `components/{Stars,RoleShirt,Radar,InjuryTag,ConditionBar,Pitch,SliderControl,SlotSheet,LineupEditor}.tsx` | squad and card, lineup, bench, captain, sliders; right of Auto-pick a Ratings/Contract switch turns the four lists' numbers line to age, value, wage a season and the contract's last season, the card's own texts, kept on the device as `fr-squad-view` | — | stores |
| `game/src/screens/{MatchdayResult,RoundResults,PreMatch,League*}.tsx`, `components/RatingBadge.tsx` | matchdays, ratings, the league's tables, fixtures, scorers and cups | — | stores |
| `game/src/screens/MatchChronicle.tsx`, `components/match/*`, `stores/match.ts`, `i18n/commentary.ts` | the followed match: the match page in a frame (`/match-page`), the record it plays, the stop sheet | `useMatch` | stores |
| `game/src/screens/{Home,NewspaperIssue,NewspaperArchive,Transfers}.tsx`, `components/{Terminal,NewsTerminal,DecisionsBlock}.tsx`, `news/{templates,variant}.ts`, `stores/news.ts` | weekly newspaper Home, decisions block, archive, transfers list | `pickVariant()`, `useNews` | stores |
| `game/src/screens/Market.tsx`, `components/market/*`, `components/{DealFrame,Money,ConfirmDialog,NegotiationDialog,FinancesPane}.tsx` | transfer windows: search, market values, negotiations, renewals, finances | — | stores |
| `game/src/screens/{SeasonComplete,SeasonRetirements,SeasonYouthDraft,SeasonHistory}.tsx` | season end, history | — | stores |
| `game/src/screens/{Almanacs,Almanac*}.tsx`, `stores/almanac.ts` | the two Almanacs, a legend's career block, the choice of the career's almanac | `useAlmanac` | stores, contract almanac |
| `game/src/sponsors/{list,store,load}.ts`, `stores/brands.ts`, `components/{SponsorMark,SponsorNotice}.tsx` | the shirt sponsors' list (§12.10): read, kept, shown | `parseSponsorList()`, `useSponsors`, `startSponsors()`, `useBrand()` | stores |
| `game/src/bench/*`, `game/bench.html` | the engine bench: a page and a Node runner | `make game-bench` | worker |
| `game/test/*.security.ts` | T2 and T4 (persistence), T3 (protocol), T5 and T6 (static), T7 (audit) | — | host |
| `docs/balance-report.md` | the balance harness's results | — | harness |
| `game/android/`, `capacitor.config.ts` | the Android app | `make android` | game build |

---

## 18. Facts the rules fix for the runtime

Each row is a fact the runtime needs, with the rule that fixes it and the place that applies it. The code cites a row by its id.

| ID | Fact | Where the design isolates it |
| --- | --- | --- |
| GQ-1 | Prospects left undrafted when a club with a full academy passes (WM-38, WM-39) are discarded; their DNA returns to the bank after the WM-40 cooldown. | `discardUndrafted()` in `lifecycle.ts` |
| GQ-2 | No release may break the squad minimum or a role minimum (WM-41). The user may release academy clones, which are discarded into the cooldown (WM-40). | `release-clone` validate step; rejection `release-not-allowed` |
| GQ-3 | An AI club that cannot pay signs the free agents it needs at zero fee; upkeep signs at the clone's demand (WM-42, WM-90). The user has no upkeep stage: the squad must meet WM-41 before matchday 1, so `advance-window-day` from the last summer day is refused until it does (WM-91). | `aiUpkeep()`; `advance-window-day` guard |
| GQ-4 | No club has a purchase cap; a club has at most 3 open purchase or free-agent negotiations (WM-92). | `checkNegotiationCommand`, reason `negotiation-limit` |
| GQ-5 | Any eligible clone may fill the goalkeeper slot and plays with its own proficiency and goalkeeping attributes; a legal lineup is 11 distinct eligible clones of the club (WM-24). | `validateLineup()`, no goalkeeper problem |
| GQ-6 | Simulate-to stops with `lineup-invalid` when an injury makes the user's lineup illegal. Low condition never stops the loop. | `nextStep()` |
| GQ-7 | Every AI tie-break uses the lower clone id: drafts, transfers, upkeep signings and releases (WM-10). | `ai/*` tie-break helper |
| GQ-8 | Clones tied on the highest count share the top scorer award (WM-28). | `history.ts` |
| GQ-9 | Every AI offer or counter waiting for the user must be answered before the window day advances (WM-91, WM-92). Every decision blocks every advancing command (§7.3); a renewal is a decision only once the clone has answered (`negotiation-reply`). | `advance-window-day` guard, decision `negotiation-reply` |
| GQ-10 | The reference model divides by the means of the 20 lineups that play each matchday (WM-25) and adds a goal count shared by the two sides, 12% of the lower rate, which brings draws and 0-0 to football's rates (WM-27). | the harness's reference of WM-163 (§9.16) |

---

## 19. Four-league world (DEC-21)

The game offers one world: four leagues (Mare Nostrum, Oceanus, Septentrio, Novus Orbis), each with a
Liga Prima and a Liga Secunda of 20 clubs, four league cups (Calix Maris Nostri, Calix Oceani,
Calix Septentrionis, Calix Novi Orbis) and two continental cups (Calix Victorum, Calix Bellatorum).
The 20-club league of §5–§18 stays as the engine's test and calibration fixture: every rule keeps
its fixture behaviour, and the world is the same engine run over 8 divisions and 6 cups. The rules
are WM-124…WM-142.

An almanac may name 2 to 4 areas of its own and keep clubs out (format 1.2). The runtime pack then holds `areas`, the names, and on
a fictional club `area`, an index into them, and `playable: false` with heritage 0; `areaOfClub` (`world.ts`) is the only function
that says a club's area. The world of a career begun on such an almanac holds `ownAreas: true`. The host opens a saved world without
it on `packByCountry(pack)`, the pack without the two fields, so its areas, names and entering clubs stay those it began with.

### 19.1 Competition model

```ts
type LeagueId = 0 | 1 | 2 | 3                               // Mare Nostrum, Oceanus, Septentrio, Novus Orbis (WM-124)
type Tier = 0 | 1                                           // Liga Prima, Liga Secunda
type DivisionId = number                                    // 2 × league + tier
type CupId = { kind: 'league'; league: LeagueId } | { kind: 'continental'; cup: 0 | 1 }   // Calix Victorum 0, Calix Bellatorum 1

interface World {                                           // fields added to §5.2 (worldVersion 2)
  leagues: { clubIds: ClubId[] }[]                          // the 40 clubs of each league, pack ids; an entering club takes a leaving club's place under its own id (WM-128)
  divisions: { clubIds: ClubId[] }[]                        // 8 × 20, rewritten at every rollover (WM-127)
  rank: Record<ClubId, number>                              // place in the league ranking at the last season end, 0–39; season 1 the heritage order (WM-126)
  userClubId: ClubId | null                                 // null after a sacking until an offer is accepted (WM-134, WM-135)
  noClub?: { league: LeagueId; offers: JobOffer[] }         // present exactly while userClubId is null: the league of the last club managed and the open offers
  coaches?: Record<CoachId, CoachClone>                     // the 200 coach clones; the 20-club fixture's 19, one per AI club (DEC-77); absent in a world saved before them
  nextCoachId?: number                                      // the next CoachId, from 1
  userManager: UserManager | null                           // WM-233: the user's manager; null while the pick after his retirement is pending, and in createWorld's all-AI world
  retiredManager?: UserManager                              // the manager who retired, present exactly while the pick of the next is pending (decision choose-coach)
  lineupFills?: LineupFill[]                                // (WM-24): each place the fill of the user's eleven gave, the next matchday's; absent until the first
}
interface LineupFill { season: Season; matchday: number; outId: CloneId; inId: CloneId; reason: 'injured' | 'suspended' | 'left' }
interface UserManager {                                     // WM-233: the clone of the coach the user chose; not a coach clone, retires by WM-223's table
  coachId: number; dnaId: DnaId; name: CloneName            // the pack coach, his person, the name by value (bank.generations counts the generation)
  birthSeason: Season                                       // season of the pick less an age from stream(seed, 'user-coach-age', season), 35 to 70
  formation: FormationId; develop: 0; motivate: 0           // the profile's stored formation (DEC-83), else E[⌊|E|u⌋] over his career's era (WM-227), u from stream(seed, 'user-coach-formation', coachId)
}
interface CoachClone {                                      // WM-222: a clone of a coach of the pack, named as a player clone is (WM-145, WM-146)
  id: CoachId; dnaId: DnaId; name: CloneName; birthSeason: Season   // his age is the season less birthSeason
  clubId: ClubId | null                                     // the club he manages; null while free; never the user's club
  seasons: { season: Season; clubId: ClubId | null; place?: number; division?: DivisionId }[]   // WM-238, G366: one row per finished season; place and division are the final league position and division (absent on a row without a club or an older save); the user's manager has the same two lists
  trophies: TrophyRow[]                                     // WM-238: one row per competition his club won
}
interface SeasonState { cups?: CupState[] }                 // §5.5: the season's six cups, competitions 8–13 in order, opened when matchday 1 starts
interface CupState {
  cup: CupId
  rounds: CupRound[]                                        // draws and results, appended as dates are played
  groups?: { clubIds: ClubId[]; results: (MatchResult | null)[] }[]   // continental: two groups of four in their drawn positions, the 12 results of their circle-method fixtures (WM-131)
}
interface CupRound { date: number; ties: { homeId: ClubId; awayId: ClubId; neutral: boolean; result: CupResult | null }[] }
interface CupResult extends MatchResult { extraTime: boolean; penaltiesWinner?: ClubId }    // WM-131
interface JobOffer { offerId: number; clubId: ClubId }    // open until accepted or declined
```

`SeasonState` (§5.5) holds one `positions` array and one result list per division; standings,
fixtures and scorers are derived per division as before. The fixture list of every division uses
the WM-34 circle method with its own seeded positions. A club's matches across competitions share
one condition and injury state. A division's league matches are its competition: each is measured
against the means of its own division, the WM-17 strength means for the formation choice and WM-69
experience and the WM-152 chain means of the lineups that play, and draws from its competition's
streams (§6.3). On entering the summary every eligible clone of each division's champion gets a
trophy row with competition = the division id (WM-148).

### 19.2 Calendar

The calendar stays a `Phase` value (§7). Cup dates sit between league matchdays: after matchday n
the engine plays the cup date assigned to n, if any, before the next matchday (WM-136).

| After league matchday | Cup date |
| --- | --- |
| 2, 6, 11, 17, 24, 38 | league cups: preliminary round, last 32, last 16, quarter-finals, semi-finals, final (neutral) |
| 3, 5, 8, 10, 13, 15 | continental cups: group matchdays 1–6 |
| 28 | continental semi-finals |
| 39, the Sunday after matchday 38's Wednesday | continental finals (neutral) |

A Liga Prima club in a continental cup plays at most 38 + 5 + 8 = 51 dates; a Liga Secunda club at
most 38 + 6 = 44. A club with a midweek match recovers half a week before it and half after
(WM-132). Matchday 38 has two dates (WM-264): the league cups' finals on its Wednesday, whose clubs
recover half a week before it and half after it and every other club a week before it, then the continental finals on date
39 with no recovery before them; its money,
values and development follow the last of them. A final is read from the round that holds a neutral tie,
never from the calendar, so an older career keeps a league cup's final stored at date 33 and
continental finals stored at 38, and `drawCupDate` draws no round a cup already holds.

`matchdaySteps` (`season.ts`) is the league's Sunday, then for each date of the matchday the draw and the recovery before it,
the cup matches and the half-week after them, then the close. When the user's club plays one of the matches drawn for a
date, and the harness does not play it, the matchday stops there (WM-262): the phase is `{ kind: 'cup-day'; date }`,
`seasonState.cupDay` holds the experience so far, and `play-cup-day`, or the end of the match `open-match` opened, goes on with
`cupDaySteps` from the date. On every other date `play-matchday` plays the cup matches and the close in one command. While `cupDay`
is held `seasonPoint` counts one matchday fewer and the open session rebuilds `Derived` on entering the day, so a world saved on
the day and opened again closes to the same hash (CUP-016); the cup match then reads the values learned on slots on Sunday.
The session keeps the records of Sunday's matches through the cup day, so their reports open beside the cup match's.

`lastCupDate(world, club)` is the date of the last cup match the club played this season, from the stored results of the groups
and rounds; `matchday-result` holds no cup matches (CUP-013) and on the cup day carries the gate of the user's home league
match in `gate` (CUP-017), while `cup-day-result` reads the matches of one date in the user's league cup and the two continental
cups, the user's own in full, and rejects a date outside 1–39 `unknown-matchday`. The game's `lastPlayed` reads `career.lastCup`
for the last match a step played: a cup date opened by Result only or Watch opens its own summary (`CupDayResult`), whose Continue
opens the cup date's round (`RoundResults` with `kind: 'cup'`), while a Simulate to run opens that round directly; the league
matchday's summary and round hold no cup match.

**The day on screen.** On a cup day `career.nextCup` is the match of the day and its `date` tells date 38 from 39; `career.nextFixture`
is the league match of the matchday after. `cupToday` (`game/src/app/pacing.ts`) reads the first, and the pages that name the next match
read it before the fixture: the Home's date line, kick-off news, Next games and Opponent key, the line of a Next decision run, and the
pre-match, where Watch sends `open-match` and Result only `play-cup-day`. The foot's Watch and Result only, the holds of an invalid lineup and a
short squad, Squad and Tactics work as before a league matchday; the pre-match draws no tab bar. A club's place on the cup's pre-match names its division, since the two clubs may play
in different ones; page 100 prints the places only when they share one. On the cup day page 100 leads with the match of the day in place
of the latest issue's headline, the issue being the one before Sunday's match. The purchase window, the winter window's matchday and the talks read
the day as its matchday, and their texts say that the other side answers after the cup match. A career saved on the day keeps
the cup date in its meta and lists on Start with that date; a cup won's line and the referee's card date a cup by its display
date.

The matches are read from the rounds and groups that hold them without a result, Sunday's lineups from the league results.
The cup date draws its league-cup round, every club fields its stored lineup when it is valid for the
cup and otherwise its auto-lineup, and each cup emits one `cup-result` after its matches.
`cupState(world, cup)` returns a cup's `CupState` for `CupView`, `null` in the 20-club fixture.

### 19.3 Rollover

The §7.2 rollover order gains three stages between contract expiry and the intake: promotion and
relegation (WM-127), exits and entries with the entry draft (WM-128), the budget and expected
revenue of every club that moved (WM-129). The youth intake and the youth draft run once per league
(WM-37, WM-38): 80 prospects, the league ranking reversed, 2 picks per club. §9.10 steps 2b to 2d, 3 and 4 give the
engine's order. Cup qualifiers and
league-cup seeding come from the league ranking at the season end (WM-131). A sacking happens at
the rollover in which the user's club leaves (WM-134).

The coach clones change at the rollover in three places, §9.10 steps 2′ and 2e: after the players' retirement each coach
retires with the coach table's probability at his age (WM-223); after the exits a leaving club's manager goes free; after the
entry draft one coach aged 35 joins the free coaches per retirement, and every AI club without a manager takes the free coach
with the most stars (WM-224). There are always 200: 159 managers and 41 free coaches while the user has a club, 160 and 40
while he has none. A club whose offer the user accepts frees its manager at once. No manager is sacked for results.

### 19.4 Career with an empty club

`userClubId` may be `null`. While it is:

- `noClub` holds the league of the last club the user managed and the open offers; `userLeague` and
  `userDivision` return that league and its Liga Prima, which the season's record (`userClubId: null`),
  `season-ended`, the youth draft and the newspaper read (§19.7);
- every view and `simulate-to` work; the user's club fields of the views are `null` and the views
  say "no club";
- commands that act for a club (`draft-pick`, `auto-draft-pick`, `auto-complete-draft`, `redraw-squad`,
  `set-lineup`, `auto-pick-lineup`, `set-tactics`, `play-friendly`, `watch-friendly`, `draft-youth`, `auto-draft-youth`,
  and the negotiation commands and `release-clone`, and `end-loan`) are rejected `no-club` before any other check;
  `play-matchday`, `advance-window-day` and `continue` advance the world with the AI playing every club,
  its youth picks and its upkeep included; no friendly is drawn (WM-214 draws the user's club's);
- `pendingDecisions` lists one `job-offer` decision per open offer and no other; 3 new offers arrive at the
  opening of every summer and winter window, drawn from `stream(seed, 'offers', season, opening)` (0 summer,
  1 winter) uniformly without replacement among the Liga Secunda clubs in ascending id, ids
  3 × (2 × season + opening) + k (WM-135); the summer window of the sacking's `continue` brings the first 3;
- `advance-window-day` is rejected `pending-decisions` while an offer is open (GQ-9), and while any decision of §7.3 waits.

`accept-offer` makes the offer's club the user's club at once, with its squad, contracts and budget
as the AI left them; the other offers close. `decline-offer` closes one offer; with all three declined
the user waits for the next window's. A closed or unknown offer, or any offer while the user has a club,
is rejected `unknown-offer`. Neither command emits an event of its own; in the four-league world `accept-offer` returns the
`coach-freed` event of the club's manager (§19.5).

### 19.5 Commands, events and rejections

```ts
  | { type: 'accept-offer'; offerId: number }               // WM-134, WM-135
  | { type: 'decline-offer'; offerId: number }
type RejectionCode = … | 'no-club' | 'unknown-offer'            // and 'pending-decisions' while an offer is open (§19.4)
type Decision = … | { kind: 'job-offer'; offerId: number }
type EngineEvent = … | { type: 'promoted' | 'relegated'; clubId: ClubId; league: LeagueId }
                     | { type: 'club-left' | 'club-entered'; clubId: ClubId; league: LeagueId }   // a club id is its pack id
                     | { type: 'entry-drafted'; cloneId: CloneId; clubId: ClubId; round: number; pick: number }   // WM-128
                     | { type: 'cup-result'; cup: CupId; date: number }
                     | { type: 'user-sacked' } | { type: 'job-offer'; offerId: number }
                     | { type: 'coach-retired'; coachId: CoachId; dnaId: DnaId; clubId: ClubId | null; returnsSeason: Season }   // WM-223
                     | { type: 'coach-freed'; coachId: CoachId; clubId: ClubId }        // a leaving club's manager, or the manager of the club whose offer the user accepts
                     | { type: 'coach-appointed'; coachId: CoachId; clubId: ClubId }    // an empty bench filled at the rollover (WM-224)
                     | { type: 'user-manager-retired'; coachId: number; dnaId: DnaId; returnsSeason: Season }   // WM-233: at the rollover, after the coach clones
                     | { type: 'user-manager-chosen'; coachId: number; dnaId: DnaId }   // the user's pick of the next manager
function managerOf(world: World, clubId: ClubId): { id: CoachId; name: CloneName; age: number; dnaId: DnaId } | null   // null at the user's club and at an empty bench
```

A rollover returns the coaches' events in its order: the `coach-retired` events after the players' `clone-retired`, the
`coach-freed` events after the exits, the `coach-appointed` events last. `accept-offer` stays without an event of its own and
returns the `coach-freed` event of the club's manager (§19.4). New Career's coach draw and a new coach aged 35 emit none.

At the sacking's rollover the events run, league by league, the `club-left` events, `user-sacked` in the
user's league, then the `club-entered` events; the `job-offer` events follow when the summer window opens.

`createCareer(pack, { seed, league, userClubId, clubs })` takes the league and the club the user chose
(WM-125: the world is drawn first, so New Career shows the drawn clubs of `careerWorld(pack, seed)`), and
`clubs.json` for the ex-players (WM-144); a replay passes the same options. The draft's end draws the 200 coach
clones after the players (WM-222). With `coach`, required (WM-233), the user's manager is made before every draw, and
`blockedDna` holds his DNA, so the pool, the ex-players, the redraw, the academy seed, the intakes and every coach draw leave
it out (WM-14). He goes with the user: a sacking leaves him unchanged, and the club whose offer the user accepts frees its
own manager and reads his terms. The harness passes the
highest-heritage club of Mare Nostrum (WM-114) and, after a sacking, accepts the first offer.

### 19.6 Views and screens

| View | Content | Screen |
| --- | --- | --- |
| `WorldDrawView` (`world-draw`) | the four leagues' drawn clubs by division, with heritage, popularity in stars and seats | NewCareer (league tabs, club list) |
| `StandingsView(division)` | as §10.1, for any division | League ▸ division picker |
| `FixturesView(division)` | as §10.1 | League ▸ division picker |
| `CupView(cup)` | rounds, ties, results and groups, shown a round at a time (WM-131 draws each round at its date) | Tables ▸ Cups |
| `OffersView` | open offers with club, division, budget and squad strength stars | Home decisions block, Offers |
| `CareerView` | gains `userClubId: number \| null` and the user's league and division | Home |

### 19.7 Newspaper sections

The masthead names the user's league; a user without a club reads the edition of the league of
the last club the user managed until an offer is accepted. Sections added to §12.9:

| Section | Content | Cap | Source |
| --- | --- | --- | --- |
| other-division | the other division of the user's league: leader, the user's former club when it plays there, promotion and exit places | 5 rows | standings |
| other-leagues | each other league's Liga Prima leader and the matchday's largest win | 3 items | standings, results |
| cups | the cup date's results: the user's tie first, then upsets by a Liga Secunda club, then the remaining ties of the user's cups | the user's items and 4 more | `CupState` |
| moves | at the season review and on summer day 1: promoted, relegated, leaving and entering clubs of every league | 12 per league | `club-left`, `club-entered`, `promoted`, `relegated` |
| offers | the open job offers; on the issue after a sacking the lead is `user-sacked` | 3 | `JobOffer` |

### 19.8 Budgets for 160 clubs

The matchday, the rollover and the save grow with the clubs. The window day grows faster, because every AI club weighs
candidates from the whole world's market each day (WM-109, WM-110), a cost that grows with the clubs times the clones; the
candidate search is indexed by role and slot value. The Node figures are those of `make game-bench SEASONS=30 SEED=1`
at a 1-minute load of 1.5–2.7, where no other source is named.

| Operation | Budget (Node) | Budget (tablet worker) | Last measured |
| --- | --- | --- | --- |
| `createCareer` with the 160-club draft | ≤ 2 s | ≤ 8 s | tablet 194–232 ms; Node 115 ms |
| one matchday of 8 divisions with its cup date, the development step and the issue | ≤ 320 ms | ≤ 1.2 s | tablet median 314 ms, p90 386 ms, maximum 471 ms; Node median 300 ms, p90 401 ms, maximum 824 ms |
| one window day: every open negotiation one round, 159 AI clubs | ≤ 480 ms | ≤ 2 s | tablet median 133 ms, p90 347 ms; Node median 223 ms, p90 361 ms, maximum 1,705 ms |
| one summer window (21 days) | ≤ 9.6 s | ≤ 40 s | tablet median 2,573 ms, p90 6,864 ms; Node median 7.7 s, p90 9.7 s |
| rollover with promotion, relegation, exits, the entry draft, four intakes and four youth drafts | ≤ 1.2 s | ≤ 4.8 s | tablet median 455 ms, maximum 579 ms; Node median 292 ms, maximum 477 ms |
| one full season including windows and rollover | ≤ 27.8 s (DEC-140) | ≤ 64 s | tablet median 15,486 ms; Node median 23.3 s, p90 25.9 s, maximum 27.4 s |
| `make balance SEASONS=20 WORLD=1` | ≤ 8 min | — | 269.5 s on 1 worker of a GitHub runner |
| `make balance-long RUNS=10 YEARS=30 WORLD=1` | ≤ 80 min | — | 3,984.1 s on 1 worker of a GitHub runner, 31 of 31 judged bands pass |
| save: encode + gzip + atomic write | ≤ 4 s | not set | tablet 682 ms at season 10; Node 915 ms at season 30 |
| tap to first visible response (P6) | — | ≤ 100 ms | at most 80 ms in the P6 rows of the Playwright suite at 4× CPU throttling |
| tap to a screen's content on display, with no loading state (P6) | — | ≤ 200 ms | the same runs: at most 137 ms |
| a legend's career in the Almanac, block read included (P6) | — | ≤ 200 ms | 39–66 ms, `game/e2e/almanac.spec.ts` at 4× CPU throttling |
| save size at season 30 | ≤ 5 MB compressed | same | 4,312,872 bytes gzip (29.3 MB of JSON) |
| worker heap after pack load and a 30-season world career | ≤ 384 MB | same | 204.4 MB in Node; a tablet's worker reports none |

The medians of the Node rows are within their budgets. The season's budget is its parts' budgets added (DEC-140): 38 matchdays
at 320 ms, the summer window's 9.6 s, a winter window of 10 window days at 480 ms and the rollover's 1.2 s come to 27.8 s.

The tablet budgets of the other rows are eight times the §14.2 budgets, one per division. The heap budget scales the clone
share of the fixture's 64 MB by the clone count at season 30 (643 to 4,884) and keeps the 15.5 MB pack. The wire caps of §13.6
are 32 MB compressed and 128 MB decompressed. The §14.2 budgets apply to the 20-club fixture, which the engine tests and the
balance harness run.
