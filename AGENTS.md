# Rules for AI contributors

For any AI tool that writes code, tests, texts or documents here. The person who opens the pull request answers for the result.
`CONTRIBUTING.md` holds the rules for everyone; these come on top.

## Before writing

- Read `PRINCIPLES.md`, then the parts of `docs/world-model.md` (`WM-n`) and `DECISIONS.md` (`DEC-n`) that your change touches. The code
  cites them by number.
- A change to a rule of the game needs an issue where the maintainers agreed to it. Without one, stop and say so.
- Read the code around the change and reuse what is there. Add no package.

## Never

- Write the name of a real footballer, coach, referee or club, or a variant of one, anywhere: code, comments, tests, data, texts, commit messages.
  Invent the names of the tests.
- Copy code, text, data or pictures whose licence you do not know.
- Weaken a test, a band or a check so that it passes. If a test is wrong, say why in the pull request.
- Edit what is generated: `build/`, `game/dist/`, `game/public/data/`.
- Put a key, a password, an address of a private machine or a person's data in a file.
- Change `game/official-almanac.json`, the workflows or the Android signing settings unless the issue asks for it.

## The code

- The layers are contract ← engine ← worker and saves ← screens. `scripts/check-layers.ts` refuses an import that breaks them.
- In `packages/engine/src`: no `Math.random`, clock, locale, network or browser API. Randomness comes from `rng.ts`, with a purpose key; a new
  kind of draw takes a new key, so that the others do not move. Do not change the text of an existing key: it changes every career.
- `Math.exp`, `Math.log`, `Math.pow` and the like go through `packages/engine/src/math.ts`.
- A command is checked in full before it changes the world: `validate` only reads, `apply` cannot fail.
- `packages/` and `game/test/` run on Node without a build: no `enum`, no `namespace`, no parameter properties, and imports with the `.ts` extension.
- A change to what a save holds needs a new `saveVersion` and its migration.
- Every value that grades a person or a club is 0–255 in the engine and stars on screen. No screen shows an overall number.
- Every text a player reads has a key in `game/src/i18n/en.ts` and in every other language.
- A comment states the rule in force in one or two lines, with its number. It does not tell the history of the change.

## Tests

- For a bug, write the test that fails, then the fix.
- The tables in `specs/` say what each area does; a changed behaviour changes its row. The titles of browser tests that start with `UI-` keep that number.
- Run the tests of what you touched, then the quick checks of the README. The full suites are long and use several gigabytes of memory: leave them to GitHub, and
  run one heavy command at a time.
- If the engine's results change, follow "A change to the engine's results" in `CONTRIBUTING.md`.

## The pull request

- One subject for each pull request, as small as it can be.
- Say what changed, which commands you ran and what they answered. Say what you did not check.
- Write in plain sentences. No slogans.
