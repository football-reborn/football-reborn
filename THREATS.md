# Threat model of the game

Scope: `packages/contract`, `packages/engine`, `game/`. The game is single-player and has no accounts and no server of its own. It uses the
network to load its files and, when the player asks for one, an almanac from a public repository. `scripts/security.ts` maps each threat to
the tests that verify it; `bash run_tests.sh security` runs them.

## Components and data flows

1. An almanac (the official one, pinned in `game/official-almanac.json`) → `packages/contract` → `build/runtime-pack.json` and `build/almanac/`
   (build time).
2. `build/runtime-pack.json` → Web Worker (engine) at career start; a legend's page reads one block of the almanac.
3. An almanac the player adds (downloaded, opened from a file, handed over by the online editor's page, or chosen from the editor's list in the same browser, read from the editor's hidden `/shelf` frame) → `packages/contract` in the worker → a second IndexedDB database on the device.
4. UI (React, Zustand) ⇄ Worker through the typed command protocol (`game/src/worker/protocol.ts`).
5. Worker → persistence adapter → IndexedDB snapshots; snapshot ⇄ `.frsave` file (export and import).
6. Build → `game/dist` and the Android app.

Trust boundaries: the almanac or pack (anyone may write one), the messages of the page that opened the game and of the hidden `/shelf` frame of the editor's page, the save file (any file the user picks), the UI→worker command channel, and the
distribution of builds.

## Threats

### T1 — Malformed or hostile content pack
**Asset:** engine integrity, app availability · **STRIDE:** Tampering, Denial of service
**Failure:** a pack with a wrong `schemaVersion`, missing required fields, out-of-range ratings, dangling club/competition references, a repeated DNA code, or non-JSON content crashes world-gen or yields an illegal world. An almanac file with a wrong `almanacVersion`, a game rating, a number with no source, a block name that leaves its folder or a club missing from the pack breaks a legend's page or P3.
**Control:** `validateContentPack()` in `packages/contract` runs before any runtime pack is written; the game re-checks the runtime pack header and shows an error screen. `writeAlmanac()` validates every block and the index before it replaces the almanac's folder. An almanac the player adds goes through `readOpenAlmanac()` and the same checks. Messages are heard from one origin, `EDITOR_ORIGIN` in `game/build-tools/origins.ts`, and from the window that opened the game; the player confirms before the almanac is read. The hidden frame of the editor's page `/shelf` is heard from `EDITOR_ORIGIN` and from that frame's window only, each field checked for type and length; only the online build makes the frame. The app build hears none.
**Verification:** security flow negative tests (`packages/contract/test/runtime-pack.security.ts`, `packages/contract/test/almanac.security.ts`): each malformed case is rejected with a named error and `build/runtime-pack.json` is not written or overwritten, and the previous almanac folder stays. `game/test/almanac-file.security.ts`: a bad file, a message from another origin or window, and the editor's list heard from another origin, window, id, type or version or with a malformed entry leave nothing kept or listed.

### T2 — Malformed, oversized or future-version save
**Asset:** the user's careers · **STRIDE:** Tampering, Denial of service
**Failure:** a stored save that is garbled, truncated, multi-hundred-MB, a decompression bomb, of another format, of a newer `saveVersion` or with an invalid world crashes the worker, hangs the tab or is opened as a career; an imported file does the same or replaces another career.
**Control:** the snapshot's length and SHA-256 checked against its record, a cap on the compressed bytes before reading and on the bytes gunzip gives while it reads, the format and `saveVersion` checks, then the engine's world validator (`decodeWorld`, runtime-design §9.15); each refusal names its reason (§13.6). An import goes to a staging slot, swapped only after the same checks.
**Verification:** security flow negative tests (`game/test/persistence.security.ts`): each case is refused with its reason, and the other career on the store loads unchanged.

### T3 — Invalid commands on the UI→worker channel
**Asset:** world-state integrity · **STRIDE:** Tampering
**Failure:** a command with an unknown type, a non-existent id (clone, club or negotiation), a NaN, negative, fractional or overflowing amount, a contract length outside 1–5 seasons, a counter or acceptance out of turn or on a closed negotiation, a decision action sent after its decision is resolved, a match command out of order, a substitution outside a stop or over the limit, or an illegal lineup (not 11 distinct clones of the club, or an injured or suspended clone in it, an academy clone included; a fit academy clone may stand in a lineup the user sets, DEC-97) mutates the world. Any clone may fill the goalkeeper slot (WM-24), so a lineup without a goalkeeper is legal.
**Control:** the worker validates every command against the protocol and the world before applying it; a rejected command leaves state untouched.
**Verification:** security flow negative tests (the engine's API in `packages/engine/test/api.security.ts`: match commands, negotiation and seller commands, and no event, decision or rejection carrying a negotiation's hidden part; the protocol in `game/test/protocol.security.ts`: line-ups, stops, negotiations, and a decision action sent after its decision is resolved): rejection asserted and a world hash taken before and after is identical.

### T4 — Save lost on an interrupted write
**Asset:** the user's career · **STRIDE:** Denial of service (data loss)
**Failure:** the tab closes or storage throws mid-autosave and the only copy of the career is half-written.
**Control:** atomic write — write the new snapshot under a new key, read it back and verify, then move the pointer; keep the previous snapshot.
**Verification:** security flow negative tests (`game/test/persistence.security.ts`, on the in-memory store that injects faults): a write or read-back failing after the new key is taken and a fault during the pointer's move leave the pointer unchanged and the career loadable from the snapshot it had; a fault while pruning keeps the new save and the one before, and the next save prunes and sweeps the orphan.

### T5 — Markup injection through pack strings
**Asset:** the user's browser session · **STRIDE:** Tampering, Elevation of privilege
**Failure:** a name or prose field such as `<img src=x onerror=…>` (anyone may write an almanac) executes script when rendered.
**Control:** pack strings render as React text only; `dangerouslySetInnerHTML` is forbidden in `game/src`. An almanac's area names, shown as leagues' names, are cut of control and direction characters and refused over 40 characters (`packages/contract`), and the match page writes them with `textContent`.
**Verification:** security flow: a static check fails on any `dangerouslySetInnerHTML` in `game/src`, and an e2e case renders a hostile name as literal text.

### T6 — Real names or crests in the repository or in a build
**Asset:** legal standing of the project (P5) · **STRIDE:** Information disclosure
**Failure:** the code, the tests, the documents, the data or a build names a real footballer, coach, referee or club, or shows a real crest or likeness; or a build made from other data than the official almanac is published from this repository.
**Control:** a contributor states in the pull request that the change holds none, and a reviewer looks for them (`CONTRIBUTING.md`). `game/official-almanac.json` pins the almanac a build ships by commit and fingerprint. The repository holds no hosting configuration, its workflows publish nothing, and `game/dist`, `game/dist-app` and the APKs are gitignored. The key that signs the app is not in the repository.
**Verification:** security flow static check `scripts/check-no-deploy.sh`: it fails on hosting configuration (`netlify.toml`, `vercel.json`, `firebase.json`, `wrangler.toml`), on a workflow that is not one of the listed test workflows, on a workflow that names a deploy, and on a tracked `game/dist` or `game/dist-app`. Names are checked by people: no script here knows the names of real people.

### T7 — Vulnerable runtime dependency
**Asset:** the shipped bundle · **STRIDE:** Tampering
**Failure:** a production dependency of `game/` carries a known high-severity advisory.
**Control:** lockfile committed; production dependency set kept small.
**Verification:** optional check `npm audit --omit=dev --audit-level=high` at the workspace root; needs network, reported as skipped with the reason when unavailable.

Not applicable: Spoofing and Repudiation — there are no identities, accounts or multi-party actions in an offline single-player game.

### T8 — The page of the desktop app reaches the computer
**Asset:** the player's computer · **STRIDE:** Elevation of privilege
**Failure:** a text of an almanac or a fault of Chromium lets the page of the Windows or Linux app read files, start programs or open another site inside the app.
**Control:** the page runs in Chromium's sandbox, isolated, without Node, under a Content-Security-Policy, from an origin of its own (`app://game`); navigation, new windows and permissions are refused, except the wake lock and https links, which open in the browser. The preload exposes one constant and no channel. Electron's fuses are closed. Started with no sandbox, the Linux app closes. Electron is one of its three supported major versions.
**Verification:** security flow static checks (`game/test/desktop.security.ts`); `game/desktop/test/shell.test.mjs` tries a navigation, a new window and a permission in the built app; the public workflow `desktop.yml` checks on Windows and Ubuntu that the sandbox is on and that Electron's version is supported.
