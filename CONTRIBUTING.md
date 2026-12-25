# Contributing

You can help in three ways: a translation, a bug report, or code. Everyone taking part follows the
[code of conduct](CODE_OF_CONDUCT.md).

## Rules for every contribution

- **It is your own work**, and you accept that it is published under the [MIT licence](LICENSE). You keep your copyright.
- **No real footballer, coach, referee, club or crest**, in the code, the data, the tests, the texts and the pictures. This also
  covers a name changed by a letter and a picture that recalls a real one. Test names are invented.
- Material made by others (a font, a sound, a picture, a package) comes with its source and its licence, and is added to
  [`THIRD_PARTY.md`](THIRD_PARTY.md). Open an issue before adding a package.

## A translation

To correct a text, edit the language's file in `game/src/i18n/` and open a pull request. To add a language, follow
[`docs/adding-a-language.md`](docs/adding-a-language.md). `docs/glossary-<language>.md` lists the words each language uses.

## A bug

Open an issue with the bug form. It asks for the version, the device, what you did and what happened. A save makes most bugs
quick to find: in the game's first page, Export writes the career to a `.frsave` file. Attach one only if the career was started on Made-Up
Legends, the game's own bank.

A security problem is reported in private, as [`SECURITY.md`](SECURITY.md) says.

## Code

1. **Discuss a rule of the game first.** A change to how the game plays (a value, a formula, a new mechanic, a new screen) starts
   with an issue. A fix that makes the game do what `docs/world-model.md` already says needs none.
2. **Set up.** `npm ci`, then `make game`. The [README](README.md) says where things are.
3. **Write the test first** when you fix a bug: it fails before the fix and passes after it.
4. **Keep the documents true.** A change to a rule changes its `WM-n` entry in `docs/world-model.md` in the same pull request.
   The numbers are never reused.
5. **Run the quick checks** of the README and the tests of what you touched.
6. **Open the pull request** and fill in its form.

What the review looks at:

- The engine stays deterministic: the same seed and the same commands give the same world. No `Math.random`, no clock and no
  browser API in `packages/engine/src` (`scripts/check-layers.ts` checks it).
- The screens show what the engine gives them and compute no result.
- Every text a player reads is in `game/src/i18n/`, in every language. If you do not speak one, write the English text there and say
  so in the pull request.
- A comment states the rule in force, with its `WM-n` or `DEC-n` where there is one.

### A change to the engine's results

If your change alters what the engine produces, the pull request carries the balance report before and after. Commit your work, then:

```bash
make balance-baseline REF=origin/main SEASONS=20 SEED=1 OUT=reports/before
make balance SEASONS=20 SEED=1
```

The first command writes the report of the main branch to `reports/before/`, the second writes yours to `reports/balance/`. Paste the two
`.md` files in the pull request and say which figures moved and why. A band that fails must be brought back inside before the merge; changing a
band is a rule of the game and is discussed in an issue first. A change to the matches, the market or the seasons also
needs 100 seasons, which a maintainer can start on GitHub.

### Tools that write code

You may use an AI tool. You answer for what it writes as for your own work, and it follows [`AGENTS.md`](AGENTS.md).
