# Adding a language

The game speaks English and eight other languages. English (`game/src/i18n/en.ts`) is the source: every other language has the same
keys. This guide uses Swedish, `sv`; replace the code and the names with yours. Open an issue first, so that two people do not translate the
same language.

## 1. Write the glossary

Copy a glossary of a language close to yours, such as `docs/glossary-de.md`, to `docs/glossary-sv.md` and decide the words before the
texts: how the game addresses the player, the football terms, the short forms, the plurals.

## 2. Translate the three files

| File | Copy it from | What it holds |
|---|---|---|
| `game/src/i18n/sv.ts` | `de.ts` | Every text of the screens and the news |
| `game/src/i18n/commentary.sv.ts` | `commentary.de.ts` | The lines of the match commentary |
| `game/src/i18n/countries.sv.ts` | `countries.de.ts` | The names of the countries |

Rename what the files export: `sv`, `COMMENTARY_SV`, `COUNTRY_NAMES_SV`. Translate from the English, not from the German.

Rules the tests check:

- every key of the English file is there, and no other;
- the words in braces, such as `{club}`, stay as they are, all of them; their order may change;
- no text is empty, and the apostrophe is `’`, not `'`;
- the commentary has as many lines for each key as the English, in the same order, because the animated pitch reads the move from a line's
  place; a line that starts with `STOP:` stays one;
- the codes of the positions (`position.GK` and the others) have at most three characters and are all different.

Rules the tests cannot check:

- names of clubs, leagues, cups, sponsors and people are not translated;
- a sentence with `{club}` or `{name}` must read well with any name in it;
- keys, tabs, headings and labels have little room: on a phone the page is 360 pixels wide. Keep them about as long as the English.

## 3. Add the language to the lists

| File | What to add |
|---|---|
| `game/src/i18n/lang.ts` | The code in the type `Lang`, the language's own name in `LANGS`, its loader in `LOADERS` |
| `game/src/i18n/t.ts` | The decimal mark, the thousands mark and the ordinal in `NUMBER_FORMATS` |
| `game/src/components/Flag.tsx` | The flag, drawn as a 24 × 16 SVG |
| `game/pages/shared/lang-pages.js` | The language and the same flag in `PAGE_LANGS`, and the texts of the match page and the intro in `PAGE_TEXTS` |
| `game/test/lang.test.ts`, `game/test/lang-pages.test.ts` | The language in the lists they compare |

A `.one` text is used for 1 and `.other` for every other number. French also uses `.one` for 0, and Polish has a third form, `.few`, for the
numbers ending in 2, 3 and 4. If your language needs another form, say so in the issue: `pluralForm` in `t.ts` and the parity test change with it.

## 4. Check it

```bash
npx tsc -p game/tsconfig.json
node --test game/test/i18n.test.ts game/test/lang*.test.ts
make game
```

The tests name each key that is missing or wrong. In the game, change the language with the flag on the first page and look at the
squad, the tactics, the market, the news, the finances and a match, on a narrow window (360 pixels) and on a wide one.

In the pull request, say whether you speak the language as a native and which pages you looked at.
