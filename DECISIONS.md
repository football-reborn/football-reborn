# Decisions

The technical and design decisions in force, numbered `DEC-n`. The code, the specs and the other documents cite them by number.
The rules of the game are in [`docs/world-model.md`](docs/world-model.md) (`WM-n`); a decision here says which choice a rule rests
on. The architecture's first choices, ADR-1 to ADR-7, are in [`architecture.md`](architecture.md) §9.

- An entry is in force unless its heading says it is replaced.
- A new decision takes the next free number. A number is never reused; the missing ones are not decisions of this repository.
- A decision that changes another says so in both entries.
- "Wyscout" is the open match data named in [`docs/match-priors.md`](docs/match-priors.md).

## Technical foundations

## DEC-1: The game reads a compact runtime pack
**Decision:** `packages/contract` validates the data and writes `build/runtime-pack.json` with only the fields the engine and the screens use; the game loads that file and nothing else.
**Consequence:** a field the engine needs goes through the contract.
**Principle:** P2

## DEC-2: The world lives in memory; saves are versioned JSON snapshots
**Decision:** the engine keeps the world as plain objects inside the Web Worker. An adapter writes a compressed snapshot with its `saveVersion` to IndexedDB, and migrations go forward only. This replaces ADR-5 for the game.
**Consequence:** nothing outside `game/src/persistence/` may assume a storage engine.

## DEC-3: Clones derive from DNA, and the DNA never changes
**Decision:** a pack player is DNA in the DNA bank. Every player in the game is a clone with its own id, age, potential and current attributes, derived from that DNA by the rules of `docs/world-model.md`.
**Consequence:** one legend can exist as several clones over time; ageing, growth and injuries change the clone only.
**Principle:** P2

## DEC-4: npm workspaces cover `packages/*` and `game`
**Decision:** the root `package.json` declares the workspaces `packages/*` and `game`, with one lock file. A tool that makes almanacs stays outside and shares only files with the game.
**Principle:** P2

## DEC-5: Packages are tested with `node:test` on Node's own type stripping
**Decision:** the tests of `packages/*` run with `node --test`. Source uses erasable TypeScript only (no `enum`, `namespace` or parameter properties) and imports with the `.ts` extension; `tsc --noEmit` checks the types; Playwright tests the game's behaviour. No Vitest or Jest.

## DEC-6: Proficiency falls back from the slot to the line
**Decision:** the proficiency in a slot is Natural for `mainPosition`, the listed value for a slot of `otherPositions`, otherwise a fallback by line (same line on the other side, adjacent line, any other), adjusted by the foot on the side slots. WM-19 holds the values.

## DEC-7: The first league was authored content (replaced by DEC-27)

## DEC-8: The game's texts live in catalogues
**Decision:** every text a player reads comes from `game/src/i18n/`; components hold no copy of their own. English (`en.ts`) is the source and every other language is one more catalogue. The game ships in nine languages, and a text a language lacks falls back to English.

## DEC-9: The engine changes one world in place, after validating the whole command
**Decision:** the worker owns one mutable `World`. Every command has a `validate` step that only reads and returns a plan, and an `apply` step that cannot fail on a valid plan. Accepted commands go into a journal. An exception during `apply` is an engine fault: the worker drops the session and reloads the autosave (`docs/runtime-design.md` §8.3–§8.4).
**Consequence:** every check lives in `validate`; the tests compare `worldHash`, the journal's length and the session's version before and after each rejection.
**Principle:** P1

## DEC-10: Randomness comes from sfc32 streams keyed by purpose; the world stores only its seed
**Decision:** `packages/engine/src/rng.ts` implements sfc32 seeded by a 128-bit string hash (`cyrb128`) of the world's seed and a purpose key (season, matchday, fixture, clone id and so on). No generator state is saved. Poisson draws use inversion (`docs/runtime-design.md` §6).
**Consequence:** a new kind of draw takes a new key and leaves the others unchanged. A bug report is the seed, the pack's fingerprint and the journal.
**Principle:** P1

## DEC-11: Determinism holds within the V8 family, through one maths module and a canonical hash
**Decision:** every transcendental call in `packages/engine/src` goes through `math.ts`. `worldHash()` hashes the canonical JSON of the encoded world (sorted keys, shortest round-trip numbers). `scripts/check-layers.ts` forbids `Math.random`, the clock, locale and host APIs in the engine.
**Consequence:** the golden hashes hold on Node, Chromium and Android's WebView; a build for another JavaScript engine needs a portable `math.ts` and its own golden file.
**Principle:** P1

## DEC-12: A save keeps clone numbers by value and reads names from the pack by DNA id
**Decision:** a clone stores its derived numbers and the DNA fields the engine reads (`role`, `mainPosition`, `otherPositions`, foot) when it is created; the legends' and clubs' names are read from the loaded pack by id. A save whose pack fingerprint differs still loads, with a fallback label for what is missing and a notice; a different `runtimeVersion` refuses the pack (`docs/runtime-design.md` §13.7). DEC-27 says which clubs a career stores.
**Consequence:** a new pack changes only the shown texts and the future intakes of a running career; a journal replays only on the same fingerprint.
**Principle:** P2

## DEC-13: The worker's messages are validated by hand-written decoders
**Decision:** `game/src/worker/decode.ts` holds one strict decoder for each message type (closed keys and enums, safe integers, bounded strings, byte caps), tested on valid and invalid samples. The engine then validates the command (DEC-9). No validation library.
**Consequence:** a new message type comes with its decoder and its samples.

## DEC-14: Only view models cross the worker boundary, and abilities cross as stars
**Decision:** the engine turns every query result and event into a view model of `packages/engine/src/views.ts`. Abilities appear only as half-step stars. Tests check a list of allowed keys (`VIEW_KEYS`) and a list of forbidden ones over every query, event and message (`docs/runtime-design.md` §10).
**Consequence:** a new field on screen needs an entry in the list; hidden values are read through the harness.
**Principle:** P3

## DEC-15: Persistence runs inside the worker; snapshots are gzip JSON without derived values
**Decision:** the worker's host calls `game/src/persistence/`. A snapshot is a versioned envelope (save version, engine version, pack fingerprint, metadata, encoded world, journal) compressed with `CompressionStream('gzip')`. Current attributes, slot values and other caches are computed again on load (`docs/runtime-design.md` §13).
**Consequence:** the format changes only when the stored state changes, and each `saveVersion` comes with its migration.
**Principle:** P1

## DEC-16: Game modules without DOM code are tested with `node:test`; the screens' rows run through Playwright
**Decision:** `game/test/*.test.ts` and `*.security.ts` run with `node --test`, in the `unit` and `security` tiers. Playwright executes the `game-ui` rows of `specs/`, and their adapter reads its JSON report.
**Consequence:** `./run_tests.sh conformance` alone needs a fresh e2e report for the screens' rows.
**Principle:** P1

## DEC-17: A static check enforces the layers
**Decision:** `scripts/check-layers.ts` checks every import against contract ← engine ← worker and persistence ← screens, with the engine free of host APIs, in the `unit` tier (`docs/runtime-design.md` §3).
**Consequence:** a new layer or an exception changes the check and this entry.
**Principle:** P1, P2

## The world and the setting

## DEC-18: The economy has wages, contracts, negotiations and a market between AI clubs
**Decision:** every clone has a wage and a contract of 1 to 5 seasons. Transfers are negotiations over the days of a window: a fee, with a hidden reservation price, then the clone's personal terms. AI clubs trade with each other through the same protocol. Revenue comes from media rights (equal, popularity and merit shares) and tickets. A club's popularity derives from its heritage. A hidden fundamental value drives the visible market value. There is no cap on the budget or on the purchases of a window (WM-83…WM-122).
**Why:** with no recurring cost and no trade between AI clubs, talent gathers in few clubs over the seasons with nothing to spread it again.
**Principle:** P1, P3, P4

## DEC-19: The newspaper is the Home and the place where the user answers decisions
**Decision:** the Home shows the latest issue of a newspaper that the engine publishes at the career's start, after every matchday, on every second window day and the deadline day, and at the season's end. An issue carries the user's match with its ratings, the round's results, a part of the table, the transfer news, injuries, records and a fact about a legend. A block near the top answers offers, renewals, draft turns and line-up problems with the usual commands. The other screens stay for the work the user starts (`docs/runtime-design.md` §9.17, §12.9).
**Consequence:** the world's `press` field holds the season's issues as facts and references. DEC-61 gives the form.
**Principle:** P1, P3

## DEC-20: Every club that plays in the game is fictional, with a Latin city name
**Decision:** each club of the almanac has a club of the clone world: the Latin name of a city plus an invented name, an invented crest and two colours. The clone world's club takes the almanac club's heritage, the number of legends who played for it, which seeds popularity and stadium. The almanac's own clubs never play in it. DEC-55 gives the colours.
**Principle:** P2, P5

## DEC-21: The world is four leagues with eight divisions, two continental cups and four league cups
**Decision:** New Career generates one world: Mare Nostrum, Oceanus, Septentrio and Novus Orbis, each with a Liga Prima and a Liga Secunda of 20 clubs, 3 up and 3 down. Each league draws its clubs at random from its area, weighted by heritage. The 1st and 2nd of each Liga Prima play the Calix Victorum, the 3rd and 4th the Calix Bellatorum, and each league has its own cup (Calix Maris Nostri, Calix Oceani, Calix Septentrionis, Calix Novi Orbis). Every competition's name is Latin, the divisions with the league in the genitive. The bottom 3 of each Liga Secunda leave the world and 3 clubs drawn from the area replace them. A user whose club leaves the world may accept another club's offer, or stay without a club and watch.
**Consequence:** the world holds 160 clubs and 14 competitions a season; fixtures, standings, rollover, bands and views are per competition.
**Principle:** P1, P4

## DEC-22: The look is a modernised flat-polygon futurism, minimal and readable on a phone
**Decision:** the visual style modernises the flat-polygon vector look of the early 1990s. Each screen shows the information needed to choose and nothing else. The base layout is the phone's.
**Consequence:** older games are influences only; no art, palette, screen or character is copied from them.
**Principle:** P3

## DEC-27: The world is generated at New Career; the 20-club league is only a test fixture
**Decision:** the game draws its clubs from the pack's clubs of each area (WM-125). The pack's 20-club competition serves only as the engine's test and calibration fixture, and `LEAGUE_SIZE` checks that fixture alone. A career stores the ids of the clubs in its world and changes them only through WM-128; a new pack never changes them. This replaces DEC-7 and the club clause of DEC-12.
**Principle:** P1, P2

## DEC-32: Each club starts with its own ex-players, drawn at random in every career
**Decision:** a club's first clones are drawn at random among the legends who played for it (WM-144), differently in each career. A club with many legends starts stronger. DEC-64 fills the places still open and sets the draft.
**Why:** a first session does not start with 25 picks, and a random draw leaves strong legends to wait for in later seasons.
**Principle:** P2, P6

## DEC-51: An earlier setting, in the year 3863 (replaced by DEC-52)

## DEC-52: The setting is 7863, on an Earth without humans
**Decision:** the game is set in 7863, six thousand years after the first written rules of football (1863), and season 1 is the first season of the Accord. No human lives on Earth: the planet grew too hot, and four centuries ago the last humans left for colonies around other stars. Four artificial intelligences, built by the old blocs of Mare Nostrum, Oceanus, Septentrio and Novus Orbis, run the world and need more energy and cooling water than the Earth can give all four. They are equal, so each has computed that a war would cost every side more than it could win. The Accord divides energy and water through football, which none of them can compute or control: its players are human, its goals are rare and the weaker side often wins. Each bloc runs a league, and the blocs whose clubs win the continental cups take the larger share. Footballers are clones of legends; the managers follow DEC-71. The machines may not make a club's choices. Clones live, train and play under domes. Clubs carry the Latin names of the old world's cities, with no explanation.
**Consequence:** season 1 starts on Sunday 30 August 7863. The share of energy and water is narrative: no rule reads it.

## DEC-61: The newspaper is a terminal of numbered pages
**Decision:** the game's news medium is the Accord's terminal: numbered pages on a 40-column grid, a header row, coloured bars over headings, and text that appears line by line, in the game's palette and typefaces (DEC-22). A page holds at most four lines of story, then the facts one per line. It also tells the start of a career, with the world draw as one page per bloc. The issues, their contents and the decisions block stay as in DEC-19.
**Consequence:** the screens where the user works (club list, draft boards, Market, Tactics) keep their own layout.

## DEC-62: The clones are grey; the Legends view paints the legend over them
**Decision:** every clone has no pigment, the same short crop in a dark grey and no beard. The Legends view recognises each clone's DNA and paints over it the face, skin, hair, beard and name of its legend. In the story the Accord makes it for the human colonies that receive the matches. One switch drives names and look together; passing from one to the other repaints the figures with a scan from the feet up and a short flicker, at once under reduced motion.
**Consequence:** no rule changes. Coaches and referees follow the same views (DEC-85).

## DEC-63: The stands hold the colonists' 3D seats, and the header shows the page and the date
**Decision:** a colonist buys a seat and is there in 3D, so attendance, capacity and ticket revenue (WM-101, WM-105) stand as they are. The terminal's header shows the page number and, against the right edge, the date: `300                   SUN 14 JUN 7863`. The newspaper's masthead reads `<LEAGUE> NEWS · ISSUE 12`. No text names the teletext.

## DEC-64: Every club starts with 18 clones, and the draft goes by role, one pick at a time
**Decision:** (1) every club starts with 18 clones, 2 GK, 6 DEF, 6 MID and 4 FW: its ex-players drawn as WM-144 says, then every open place filled by a clone drawn at random in that role. (2) Every club drafts the same 7 places, 1 GK, 2 DEF, 2 MID and 2 FW, in rounds by role: in each round every club picks one clone of that role, in snake order, the Liga Prima tier first. (3) Lists show current stars only, with no peak range and no tag for an ex-player.
**Consequence:** the draft keeps the gap between Liga Prima and Liga Secunda at 0.164 on average over 400 leagues (WM-126).

## DEC-69: Four friendlies in the summer window, played as cup matches
**Decision:** every club plays 4 friendlies in the summer window, on window days 5, 9, 13 and 17, each against a club of another league, with opponents and grounds drawn at random. A friendly counts as a cup match: ratings, form, experience, injuries and condition as in a league match, no points and no league statistics; a draw ends at 90 minutes; a card leads to no suspension. The user plays it on the match screen or simulates it. Its draws have a stream of their own.
**Consequence:** WM-214…WM-219.

## The clones, their names and the almanac

## DEC-25: A clone's name is a first name, the legend's DNA code and the generation
**Decision:** every legend has a unique `dnaCode` of letters. A clone's name joins the first name of a random legend, the code and the generation, as in `Kofi DSV-1`. Clones have no surname and the user cannot rename them. A switch shows the legend's name in place of the clone's everywhere. The legends live in a read-only Almanac, which shows no game rating.
**Principle:** P2, P5

## DEC-29: The Almanac holds each legend's career, season by season, outside the runtime pack
**Decision:** a career is a list of seasons, with a rule per league for the leagues that run in a calendar year. A season with no figures shows the club only, and a total known for a whole stay is shown as a total and never divided. The Almanac's files are blocks beside the runtime pack, read one at a time when a legend's page opens.
**Consequence:** the Almanac never touches the game's results and adds nothing to the start-up load.
**Principle:** P2, P3, P6

## DEC-31: An animation when a strong legend comes up in the draft (replaced by DEC-37)

## DEC-35: A career row carries its source, and a correction by hand is kept
**Decision:** each row of a career names its source. A row changed or added by hand has the source `editor`, and no import overwrites it. The built Almanac files come from the almanac's data and are never edited.
**Principle:** P2, P3, P6

## DEC-36: A stature shown on the user's own clones (replaced by DEC-88)

## DEC-37: The animation for a legend of stature 6, 6.5 or 7 plays after the pick
**Decision:** once such a legend has been taken in the draft an animation plays, in three levels, and a tap skips it. Nothing shows before the choice, so the draft does not tell whom to take. The result of a pick carries the level; `DraftView` does not.
**Principle:** P3, P6

## DEC-38: A DNA code is three capital letters, held by one legend only
**Decision:** a code is exactly three capital letters. The contract refuses an almanac where two people hold the same code. A code changed in the almanac does not rename the clones already born in a saved career.
**Principle:** P2, P5

## DEC-39: A list of honours counts the dated honours of a career
**Decision:** each row of a player's palmarès counts his dated honours in one competition. An honour enters a career with its year and its source; the contract accepts the sources its list names.

## DEC-40: A club row reads as its league ran, and a supercup as the season it opens
**Decision:** a club row carries a single year only in a league that ran inside that year (`CALENDAR_YEARS`) or in a short league between two calendars (`YEAR_LABELS`). Any other one-year row takes the season its months name, and with no months the rows around it decide (`settleSeasons`). The supercups listed in `honourOptions` take the season they open, except where one moved to the middle of the season. Rows with the source `editor` are never moved or merged.
**Consequence:** `packages/contract/src/seasons.ts` holds the rule. Intercontinental and world club cups, and national teams, keep their year.

## DEC-42: A clone takes one word of first name, and squads start with the classic numbers
**Decision:** a clone's first name is the first word of the drawn legend's `firstName`. At a club's first assignment the starting eleven take 1 to 11 by role (1 goalkeeper, 2 right back, 3 left back, 4 to 6 centre backs and holding midfielder, 7 right wing, 8 midfielder, 9 centre forward, 10 attacking midfielder, 11 left wing) and the rest take 12 upwards. Later arrivals take the lowest free number, and a clone that stays keeps its own (WM-145, WM-147).

## DEC-43: National supercups follow DEC-40, and a season counted twice is counted once
**Decision:** every national supercup takes the season it opens where its league runs from autumn to spring. Two rows of a club's season with the same figures are one season and keep one row.

## DEC-44: "El" stays with the next word of a first name, and clubs that enter later take the classic numbers
**Decision:** a first name whose first word is "El" keeps the word after it. A club that enters the world later takes the classic numbers at its first assignment, as the clubs of the first draft do.
**Consequence:** WM-145 and WM-147.

## DEC-53: With the legends' names on, a clone's full name carries the legend's prime year
**Decision:** in the mode `dna` the `full` form of a name adds the DNA's prime year as two digits after an apostrophe, as in `Name ’93`, in line-ups, scorers, cards, the draft and the Almanac. The commentary's `first` and `first-code` forms keep the bare name, so a line fits a phone. It is a year and not a season, because `primeYear` is a single year.
**Consequence:** the views that carry `dnaName` carry `primeYear` too.

## DEC-55: With the legends' names on, a club shows its name in the almanac
**Decision:** a club wears the two colours the almanac gives it, from the palette's 14. Two clubs may share colours, and a crest too. In the mode `dna` every screen names a club by its almanac name instead of its Latin name. Crests and kit designs are invented.

## DEC-58: Each person is held once, and a player, a coach or a referee is a profile of a person
**Decision:** a person holds the names, nationality, birth year, DNA code and look; the code is unique across people. A player's profile holds role, positions, foot, stature, prime year and the attributes. A legend's DNA is its person: `DnaId` is the person's id. A person may be both a player and a coach.
**Consequence:** the pack carries `people` beside `players`, `coaches` and `referees`; the contract refuses a profile with no person.

## DEC-59: A team trophy belongs to its team, and a player holds it when a source says so
**Decision:** a trophy is one competition won by one team, a club or a country, in one season. Its winners are the players and coaches a source names, whatever their season rows say. Individual awards stay as rows of the career's `awards`.

## DEC-60: The runtime pack carries each legend's career end
**Decision:** each runtime player carries `careerEnd`, the end year of the legend's last playing season in the almanac, and `playing` when the legend still plays. A legend with no known end carries neither and has a longevity shift of 0 (WM-189). The Almanac's seasons stay out of the runtime pack.

## DEC-85: The referees are clones of legendary referees
**Decision:** a referee is the clone of a referee of the almanac, named as every clone is (`{firstName} {dnaCode}-{generation}`); a person lives as one clone at a time (WM-14). The Clones and Legends views treat him as any clone. A referee changes no result.

## DEC-88: No screen shows a clone's stature or a projected range
**Decision:** no view carries `statureScore`; the reveal after a draft pick (DEC-37) is the only place that tells a legend's level. Every row and card shows the clone's current stars per category and no projection. WM-11's projection stays inside the engine, where the AI's draft score reads its centre (WM-10). This replaces DEC-36.
**Principle:** P3

## DEC-112: The game reads almanacs in an open format
**Decision:** the game reads almanacs in the [Open Football Almanac](https://github.com/football-reborn/open-football-almanac) format through `readOpenAlmanac` in `packages/contract`. It ships with Made-Up Legends, whose repository, commit and fingerprint are in `game/official-almanac.json`. A player may add another almanac from a repository; each save records the almanac and the commit it was started on. The values only this game uses are in the format's `extensions`, under the key `footballReborn` (`docs/almanac-extensions.md`). The game reads from the bank: for a player the role, positions, foot, stature, attributes, prime year, career and national-team years; for a coach the stature, formations, characteristics and spells; for a club its names, country, colours, crest and kit; for a referee the identity alone.
**Consequence:** the game reads only the fields of the format, and what an almanac leaves out the game fills by its own rules.
**Principle:** P5

## The match

## DEC-23: Matches are played on the slots of the formation, with a ball that has a place
**Decision:** the zones are the slots of WM-18. Each step decides who controls the ball, in which zone and what happens; chances come from the forward zones. The match stops for an injury to a user's clone and on the user's request, for substitutions and tactics. "Result only" runs the same engine with no stops. The screen shows the zone and the commentary together, with no percentages. DEC-26 replaces its minute step and its anchor on the expected goals.
**Principle:** P1, P3, P4

## DEC-24: Ratings come from the match's events, and a hidden form makes a substitution a decision
**Decision:** a clone's rating moves live with its match events. Each clone has a hidden form carried between matches and a value for the day, with a spread set by `consistency` and a shift from `bigGameTemperament` in semi-finals and finals; both join the match factor. Condition falls minute by minute. A stop shows the rating, the condition and the mean of the last 5 ratings of every clone. AI clubs also replace tired or poorly rated clones from minute 60.
**Consequence:** WM-68, WM-69, WM-78…WM-80, and bands proving that a low rating at minute 60 is a useful signal (WM-165, WM-166).
**Principle:** P3, P4

## DEC-26: Goals come from a free causal chain calibrated on the season
**Decision:** a match runs three actions a minute and shows one line a minute. A goal comes from a chance in a forward zone, with no anchor match by match. WM-25 and WM-27 stay as the reference: on the same clubs the chain must reproduce their mean goals, results and points. Play leans towards the zone where the side in possession has the advantage, so placing a clone against a weak opponent pays. Every match runs the chain; the other matches of a date are played at kick-off and shown by the minute beside the user's.
**Principle:** P1, P3, P4

## DEC-41: Fouls, cards and set pieces are in the match, with a bench of 7 and 3 substitutions
**Decision:** the chain has fouls, yellow and red cards, corners, free kicks, penalties, throw-ins, goal kicks and offside, with rates from Wyscout and outcomes from the clones' attributes. A red card suspends for 1 match. In the league a clone's 4th yellow card suspends it for 1 match and its count starts again; in a cup, 2 yellow cards in different matches do, each cup with its own count. A suspension is served in the competition where it was earned (DEC-70 says what one competition is). A red card to a user's clone stops the match as an injury does. The user sets ordered lists of 3 takers for penalties, free kicks and corners. The bench is 7 clones and a side makes at most 3 substitutions, AI clubs included. A reloaded save replays the same match for the same choices. Injuries change no attribute.
**Consequence:** WM-168…WM-183.

## DEC-45: Each half has added time from its stoppages, and the match stops at half-time
**Decision:** each half's added time is the sum of its stoppages (goals, substitutions, injuries, cards) in whole minutes, fitted to Wyscout's means of 1.34 minutes after the 45th and 3.72 after the 90th, shown at 45' and 90' and played as ordinary minutes. The user's match stops at half-time, for substitutions and tactics.
**Consequence:** WM-157, WM-178.

## DEC-46: Match injuries come from contests and fouls, beside the non-contact ones
**Decision:** part of the match injuries are non-contact and follow condition and age. The others arise in the contests a clone takes part in, with a higher risk when the contest is a foul. The shares come from research on football injuries, and the number of injuries a season stays where WM-29 and WM-65 put it. An injury changes no attribute.

## DEC-47: Chances also come from the midfield line, as long shots
**Decision:** a contest won in the MF line can be a long-range chance, rarer and with a lower chance of a goal than in the forward zones, fitted to Wyscout's shot origins and conversion by distance.
**Consequence:** WM-151, WM-153.

## DEC-48: How ratings, cards, set pieces, injuries and the bench read the match
**Decision:**
1. A penalty, a direct free kick, a set-piece header and a long shot count as shots in the rating. A foul that gives a penalty is an error (−0.30). Fouls, yellow cards and offsides move nothing. The rating shown runs from 3.0 to 9.5. DEC-65 gives the cost of a sending-off.
2. The band for the gain from tactics is 6 to 10 points a season.
3. Fouls and cards rise with `aggression` and fall with `sportsmanship`, with the means held at 26.3 fouls and about 4 cards a match; `tackling` plays no part.
4. A penalty reads the taker's `composure` against the goalkeeper's `penaltySaving`, a direct free kick `longShots`, a corner or a crossed free kick `crossing`, a header `heading`. DEC-66 says who takes a set piece when no listed taker is on the pitch.
5. A long shot is every shot from outside the penalty area.
6. `injuryResistance` scales the contact injuries, age and condition the non-contact ones, the tempo slider all of them.
7. The two yellow cards of a sending-off do not count toward the league's 4 or a cup's 2.
8. Yellow counts start again at the season's end. A suspension not yet served carries to that competition's next match, in the next season if needed. A clone that changes club keeps its counts and its suspension.
9. The bench of 7 holds a reserve goalkeeper and at least one defender, one midfielder and one forward; the other 3 are the best by value and condition, for AI clubs and for the user's auto-pick, which the user can change.
10. Each goal adds 0.5 minutes to the added time, the means staying those of DEC-45. Extra time has no added time.
11. The bands hold the defenders' share of goals at 11.2% ± 2.5 points, own goals at 3.2% ± 1 point, each count a match within ± 10% and each mean added time within ± 0.3 minutes.
**Consequence:** WM-68, WM-164 and WM-168…WM-183.

## DEC-49: Crosses, throw-ins, booked clones, substitutions and a club with fewer than 11
**Decision:**
1. The season's bands and the 30-season bands hold together with the tactics band; no band is widened to reach it (P4).
2. A cross from a wide lane in open play can end in a header, fitted to the data's 1.71 headed shots a match from open play; WM-183 keeps 3.24–3.96 for all headed shots.
3. About 25 throw-ins a match, below the data's 43.8, because more are tedious to watch; WM-183's band is 25 ± 10%.
4. After a yellow card a clone's foul rate falls by a factor of its `stability` and `tacticalDiscipline`, with the second yellow per foul at the data's 0.067.
5. The goalkeeper is not among the fallback takers.
6. Non-contact injuries are 0.20 a match, as research measures, and contact injuries fill the rest of the season's count.
7. AI clubs make about 2.85 substitutions a side, as in the data.
8. A club with fewer than 11 available clones, academy included, signs free agents before the match, the best of each missing role at its demand, with no fee and with the window closed: AI clubs automatically, the user's club at a stop where the user picks.
**Consequence:** WM-155, WM-160, WM-162, WM-164, WM-168, WM-169, WM-173, WM-174, WM-178, WM-181, WM-183…WM-185.

## DEC-54: The gain from tactics has a mechanism of its own
**Decision:** the chain's parameters alone do not bring the gain from placing clones per opponent into WM-164's 6–10 points a season without moving other bands out, so the gain comes from the matchup term of WM-232 and the band is not widened.
**Consequence:** DEC-150 holds the size in force.

## DEC-56: Added time, extra time and a shoot-out give experience
**Decision:** a clone's match experience counts every minute it spent on the pitch, added minutes and extra time included, as `xp × minutes / 90` with no cap. A tie settled on penalties adds 15 minutes for each clone on the pitch at the end of extra time.
**Consequence:** WM-69. Added minutes cost no condition (WM-159).

## DEC-65: A sending-off costs more the earlier it comes
**Decision:** a sending-off at minute t of a 90-minute match takes 1.0 + 1.08 × (90 − t) / 90 from the clone's rating, 1.08 being Wyscout's cost of 90 minutes a man down at WM-68's value of a goal; it takes 1.0 in the second half's added minutes and in extra time. The side with ten concedes as Wyscout measures: a side with n more clones draws each chance as 1 + 1.2 × n tries (WM-169).

## DEC-66: Who acts on the pitch follows the data's shares by class
**Decision:** each clone has a class on the pitch, GK, CB, FB, MF or FW (WM-210), and the draws by class have a stream of their own. With no listed taker on the pitch a class is drawn at Wyscout's shares and its clone highest on the attribute takes the set piece (WM-173). The clone caught offside is drawn by class and is not the passer, and the action after a throw-in is never offside (WM-176). The thrower is drawn by class for the third (WM-174). Set-piece headers weigh centre-backs over full-backs (WM-172). A kick-off's first action leads to a long shot at the measured share (WM-157). A defender's slot takes a defender or a midfielder from the bench, never a forward (WM-162).

## DEC-68: A forward's and a midfielder's moves back go to the DF line more often
**Decision:** a term by the passer's class weighs where his moves back go: the DF line's entry × exp(term), the lower lines rescaled so that the share of moves back does not change (WM-211). The term is 1.47 for a forward and 1 for a midfielder, none for the others. With it a forward's next clone in control is a defender in 29.3% of cases, Wyscout's share.

## DEC-86: Twenty-five formations
**Decision:** WM-18 lists 25 formations. Twenty-two use 15 slot types, a central slot holding two or three clones where the shape asks: 4-4-2, 4-3-3, 4-2-3-1, 4-1-2-1-2, 3-5-2, 5-3-2, 4-4-1-1, 4-1-4-1, 4-5-1, 4-3-1-2, 4-3-2-1, 4-2-2-2, 4-6-0, 3-4-3, 3-4-2-1, 3-4-1-2, 3-3-1-3, 5-4-1, 2-3-5, 3-2-2-3, 2-3-2-3 and 4-2-4. The last three use the libero (`LIB`): 1-3-3-3, 1-3-3-1-2 and 3-5-2 with libero (`1-2-5-2`). The order of the list is the order of display and of ties, and new ones go at the end.
- The false nine (4-6-0) has no FW slot; the chain covers its FW zones from the AM slots, as it covers every empty line (WM-151).
- The libero is a variant of the DF line in the centre lane, not a sixth line. He differs from a centre-back by his WM-22 weights and by WM-19: one level below his CDF level unless the pack lists him as a libero.
- A club with a manager chooses only among the formations its manager knows, a club with none among the first six (WM-228).
- A coach for whom a bank stores no formation draws one of his career's era (WM-227).

## DEC-130: The mentality slider and the counter-attacks
**Decision:**
1. The mentality acts on the side's chances (× (1 + 0.07·d)) and on the breaks and one-on-ones the other side makes against it (an exponential in d, whose size DEC-134 sets). The match page draws the clones accordingly; no clone moves between the chain's lines.
2. The mentality is the only tactical term of a break's chance.
3. Balls lost in the MF line start breaks, as those lost in AM and FW do.
4. WM-156, WM-198 and WM-199 hold for both sides.
5. About 1.30 one-on-ones a match.
6. The FW line's conversion and WM-171's penalty scale come down to make room for them.
7. The goalkeeper's foul on a forward who has gone round him is carded at Wyscout's shares: in the area yellow 26% and red 5%, outside it red 40% and yellow 60%.
**Consequence:** a sixth slider in Tactics, at the stops of the match, on the manager's card and in the Almanac. The AI managers move it with the score and the minute. A career saved before it opens with 3 on every club. WM-300…WM-308.

## DEC-131: The mentality gives more crosses and corners, and no load
**Decision:** a step also multiplies by (1 + 0.07·d) the share of a side's wide chances that are a headed cross (WM-184) and the corner a side wins on a contest it wins (WM-175's `k₁`). It adds no match load: a side's running stays with pressing (WM-78).

## DEC-132: The details of the break and the one-on-one
**Decision:** a break with no chance ends 40% in the ball lost, 10% in a foul by the defender in the attacking side's AM line with WM-169's card, and 50% with the attacking side keeping the ball in its AM line. A ball lost in a break starts none. The goal in the empty net moves with the forward's and the goalkeeper's attributes, `σ(logit(0.238) + 0.5 ln(x / x̄) − 0.5 ln(g / ḡ))`, and the other outcomes share the rest at the data's proportions. The goalkeeper's card has neither his foul factor nor his manager's discipline. A user whose tactics are his manager's (WM-257) and who sets the sliders at a stop plays his own mentality for the rest of the match. WM-234's style term does not count the mentality. The breaks and the one-on-ones draw from a stream of their own.

## DEC-133: A smaller cut for the side ahead (replaced by DEC-134)

## DEC-134: The size of the breaks, of the mentality step and of the cut for the side ahead
**Decision:** WM-302's `p` is 0.192 in the MF line, 0.304 in AM and 0.285 in FW; WM-300's `conceded` is 0.47; WM-303's `c` −1.95; WM-304's `share` 0.12, `round` 0.15 and `c` −1.53; WM-305's `goal` 0.211; WM-199's cut 0.3. When the breaks sit inside WM-307's bands no cut holds WM-308's interval for two goals behind as well, and the bands of the season win.
**Consequence:** over 100 harness seasons the seven bands of WM-307 pass.

## DEC-135: The breaks and one-on-ones have no home term
**Decision:** WM-302 to WM-305 read no home advantage. A season therefore has slightly fewer home wins and goals than without them, inside the bands of `make balance`.

## DEC-142: The goal constant follows the keepers' condition
**Decision:** a goalkeeper tires less than the others (WM-78), and WM-155's `c` is 0.07 higher in every zone of the AM and FW lines to keep the goals a match. The fit is on the goals and not on WM-163's gap, because WM-25's reference reads each starter's condition at kick-off and moves with it.

## DEC-144: The penalty scale follows the throw-in's lanes
**Decision:** WM-174's lane factors change where the fouls fall, so WM-171's scale was refitted from 0.80 to 0.77 to keep the penalties a match. The one-on-ones' share of DEC-130 (a ratio of 0.9125) applies on top, giving 0.703.

## DEC-145: How the match page draws an opponent who presses or cuts out a pass
**Decision:** no contest on the match page is made longer to let an opponent arrive.
1. The opponent who presses the clone before a ball goes out keeps his pace when it brings him within 2.2 m of the clone 0.65 s before the out. Otherwise he takes the slowest faster pace that does, up to the page's top speed (35.4 m/s along the pitch).
2. The opponent who cuts out or reads a pass starts at least 3.5 m from its path and runs as fast as he needs, up to the top speed.
3. From 1.5 s before such a pass until the take, every other opponent of his side keeps 3.5 units off the path.
4. The play is never held for an opponent a restart held off the ball. A ball lost in open play less than 2.2 s after the side's own goal kick, free kick or penalty needs no opponent within 2.5 m at the out when none could be there even at the top speed; the nearest must then be nearer to the clone at the out than any was at the restart.
**Consequence:** UI-902 and UI-1161 check it.

## DEC-147: The user's auto-pick ranks set-piece takers by the attribute plus an offset of class
**Decision:** the auto-pick ranks each outfield starter by the list's attribute plus an offset of his class (WM-210): penalties (`composure`) CB −57, FB −35, MF −22, FW 0; free kicks (`longShots`) CB +31, FB +28, MF 0, FW 0; corners (`crossing`) CB −40, FB −19, MF 0, FW −6. The first takers' classes then follow Wyscout's shares, and a clone of another class still heads a list when his attribute is above the others' by more than the gap. The draw of the AI clubs in a match does not change.
**Consequence:** `WM173.offset`. A release of the almanac that moves the shares out of UMG-032's tolerances needs the offsets fitted again.

## DEC-149: A lead of two goals or more is cut as a lead of one
**Decision:** WM-199 cuts the leading side's chances by the same factor (× 0.7) from one goal up. A seed outside a band is accepted as sampling when the mean of the six reference seeds is inside and the seed is within two standard errors of the bound.

## DEC-150: Placing clones per opponent is worth WM-164's points
**Decision:** WM-232's `size` is 3.5 and WM-198's `score` 0.035.
**Consequence:** placing the clones per opponent gains 7.75 ± 0.35 points a season, inside 6–10. The late changes, the first scorer's wins and the half-time losers' draws move toward Wyscout's figures.

## Managers, coaches and boards

## DEC-71: Every manager is a clone of a coach of the almanac
**Decision:** every manager is a clone of a coach, named as a player clone is, `{firstName} {dnaCode}-{generation}`, the generation counted together with the player clones of that DNA. A person lives as one clone at a time, a player or a coach. New Career draws 200 coach clones aged 35–70 after the players; by stars as a coach the best manage the Liga Prima's AI clubs, the next the Liga Secunda's, and the rest stay free. Coaches retire by WM-223's table and are replaced by clones aged 35; an empty bench takes the free coach with the most stars.
**Consequence:** WM-222…WM-225. DEC-77 covers the 20-club fixture, DEC-81 the user's club, DEC-84 the record of a retired coach, DEC-126 the sackings.

## DEC-76: A coach's attributes, and the manager's formation
**Decision:** each coach develops and motivates by two z scores the contract measures on his career in the almanac (WM-226) and knows one formation or more (WM-227). An AI club plays among its manager's formations (WM-228); its clones gain on the live factor while it plays one he knows, and with his motivating (WM-229). WM-75's youth bonus follows his developing (WM-230). WM-231's bands check each rule.

## DEC-77: The 20-club fixture has a coach clone at every AI club
**Decision:** New Career in the fixture draws 19 coach clones, one per AI club, after the players; all are managers and none is free. WM-223's retirements and WM-224's replacements apply as in the world.

## DEC-78: A club with no manager reads neutral coach attributes
**Decision:** where a club has no manager, every rule that reads a coach's attribute reads its neutral value. The user's club reads its manager's (DEC-81).

## DEC-81: The user's manager is the clone of a coach he chooses
**Decision:** at New Career, before the world draw, the user chooses any coach of the pack, and his manager is that coach's clone, `{firstName} {dnaCode}-{generation}`. The first name is offered drawn, and the user may draw another or type one (1 to 20 characters: letters of any script, spaces, hyphens and apostrophes, no digit, a capital first letter). That DNA is not drawn as a player or as another manager (WM-14). The clone carries his legend's formations, developing, motivating, style, discipline and game reading. When the user accepts a job (WM-135) the clone goes with him and that club's manager goes free. The clone ages and retires by WM-223; when he retires the new season waits until the user picks another coach, at the same club. The user's auto-pick chooses the formation by WM-228. Every career has a user's manager.
**Consequence:** WM-233.

## DEC-82: A coach knows one formation or several, and the bonus is shared among them
**Decision:** with one formation, WM-229's knowledge term is paid in full when his side plays it. With several, the preferred pays 2/3 of it and each of the others 1/2. The pack stores the preferred as `formation` and the rest as `otherFormations`; with no preferred, the first of the others is the preferred. DEC-116 says which ones he knows.
**Why:** a versatile coach gives up a third of the bonus on his preferred formation and gains half of it on each of the others.

## DEC-83: A coach's stored formation comes before a drawn one
**Decision:** a coach may store a formation, one of WM-18's; the contract refuses one off the list (`coach-formation`). A coach clone whose profile stores one knows it. Nothing is saved in the world: the formation is read from the pack.

## DEC-84: The archive keeps the record of a retired coach
**Decision:** when a coach clone retires, the archive keeps his clubs, seasons and trophies as it keeps a retired player's, and the news and the almanacs may cite them. The record changes no result.

## DEC-96: A coach's developing from the almanac stops at z −1
**Decision:** the developing z that the almanac's figures give is raised to −1 where it reads lower (`WM226.developFloor`); +2 stays reachable, and a value the pack stores stands. Missing figures therefore never read as a very poor coach.

## DEC-98: The scale of a coach's card
**Decision:** WM-234's `coachRating` takes, for s stars, a base of 5.75 − 0.5 × (7 − s) and a top of 7 − 0.25 × (7 − s): z ≥ 0 rises linearly from the base to the top at +2, z < 0 falls 0.75 a unit. A 5-star coach reads 3.0, 4.0, 4.5, 5.5 and 6.5 at levels −2 to +2, a 4-star one 2.5, 3.5, 4.0, 5.0 and 6.0. No coach holds more than two values of 7.0. Motivating from the almanac's figures stops at z −1, as developing does (DEC-96). An average manager reads z 0 in the match.

## DEC-102: A 7-star coach's card is not under a 6.5-star coach's, and a slider with no stored row reads 3
**Decision:** no 7-star coach's mean of the four card values is under any 6.5-star coach's, and each 7-star coach holds at least one 7.0 (PCK-102). A slider with no stored value reads 3, the middle (`WM234.sliderDefault`); discipline and game reading with no stored value keep their draw.
**Consequence:** at an AI club WM-57's choice is shifted only by the sliders the almanac states, and WM-229's style term counts the sliders played at those levels.

## DEC-113: A club's familiarity with each formation
**Decision:** a club's familiarity with a formation (WM-254) rises by 5 a match when its manager knows the formation and by 4 when he does not, in every competition, friendlies included, on the formation the club kicked off in. A newcomer moves the buyer's values toward those of the club he left; a free agent, an academy clone, a draft pick and a departure move nothing. The AI weighs it in its choice of formation. Tactics shows the value as a bar in percent. DEC-115 holds the starting values and the fall.

## DEC-115: Familiarity starts at 30%, 40% or 50%, falls a little each match and never under 15%
**Decision:** after each match, each formation the club stores above 38 of 255, other than the one it kicked off in, falls by 1 when a draw says so, the more often the higher the value (WM-254). Every formation of WM-18 is stored from New Career, at 77 or above. A formation that an older save lacks or holds under 38 reads 38.

## DEC-116: A coach knows the formations his bank stores and no other
**Decision:** a coach clone and the user's manager know exactly the formations the bank stores for their legend, the preferred first. WM-227's draw serves only a coach for whom a bank stores none, because the format leaves the field optional and a manager must field a formation. The user's manager keeps the ones saved in his career.

## DEC-117: An AI club chooses its formation by the opponent, among its manager's own
**Decision:** in league and cup matches an AI club weighs its manager's formations against the opponent (WM-255); one who knows a single formation always plays it. In friendlies it plays its usual formation. The AI reads the opponent's probable eleven and never the line-up the user has set.

## DEC-126: Boards, sackings and the empty bench
**Decision:** a board sets a cup objective only for the six clubs of a league it expects to go far in the league cup, and none for a continental cup. A manager may be sacked after his 10th league match at a club, during the season only up to the second-last matchday; the last is left to the season's review. The rollover's bench round asks coach clones only, and the user is asked from the summer window's first day. WM-135's drawn offers come from the 12 clubs whose popularity is nearest the user's reputation, and only when no offer is open. A club does not ask again a manager it sacked in the season or the one before.
**Consequence:** WM-280…WM-287. A career saved before the boards gets them when it is opened, with confidence 160 and no league match counted.

## Money and the market

## DEC-89: Wages a season from Cr 100k to Cr 10M and more, and renewals negotiated
**Decision:** WM-84's fair wage is `max(100, 625 × role × (slotValue / 150)^7)` k a season, with a factor by line, fitted to the gross wages of the top European leagues around 2000–2005. The engine keeps the wage per matchday and every screen shows it a season. The smallest wage is 3k a matchday and the youth agreement 1k. A renewal is a negotiation of personal terms, as a signing's (WM-97): the clone accepts, counters or walks away, and a renewal that ended without agreement cannot be opened again in the same window (WM-98). DEC-90 sets the factor of every other sum.

## DEC-90: The economy factor is 0.8
**Decision:** WM-43's economy factor is 0.8, on media pots, ticket prices, starting and entering budgets, cup prizes and the base and floors of the values. Wages do not take it. With it a league's wages stay inside WM-117's and WM-142's shares of its revenue.

## DEC-91: Market values in bands of Cr 10M, the strongest clones in Cr 90–99M
**Decision:** WM-106's exponent is 7.25, and the fundamental and the market value stop at Cr 99.9M. WM-235 names the bands. On every long run the most valuable clone at a season's end is worth at least Cr 40M in the lowest season and no more than Cr 99.9M in the highest.

## DEC-92: One shirt sponsor a club, its fee from division and popularity
**Decision:** every club holds one of 48 shirt sponsors, none shared within a league, on a 3-season contract. The fee is 18% of a club's equal media share in its division times its popularity over its division's mean to the power 2.5. It is paid with the league matchdays, each trophy of the season pays 25% of the fee on top, and running costs take 30%. An ended contract, or a change of division, renews at the popularity of the moment; an entering club draws a free sponsor (WM-239).

## DEC-93: Season-1 contracts fit the club's wage limit
**Decision:** after the season-1 contracts at demand, a club whose wage room is negative scales all its senior wages by one factor so that the room is about 0, no wage below 3k a matchday (WM-85). A clone signed below his demand asks for it at his renewal.

## DEC-95: A clone's popularity on 0–255, priced into value and wage
**Decision:** a clone starts from his legend's stature and his age, with noise, so that the stars do not give the hidden stature away. Each league or cup match moves him by his rating and goals, weighted by both clubs' popularity; the season's end rewards trophies and the division's top scorer and pulls him toward a base set by his club's popularity and his starts. The value and the wage demand carry a factor of 0.9–1.2, 1.00 at the clones' mean. A negotiated signing lends the club 5% of the gap (WM-242…WM-244). The card shows it in stars.

## DEC-99: A lively market: 3 bids for one clone, a fast deadline day and a transfer list
**Decision:** up to 3 clubs hold a purchase bid for one clone while every bid is in its fee stage; the seller answers them together (WM-93). On the deadline day the talks run in rounds within the day with 3 answers a side, and each AI club may open 2 more. An AI club may bid for another club's surplus clone that beats its bench cover by 8 or more points. The user lists or unlists any clone outside the academy, and a listed clone costs less (WM-94). AI clubs buy upgrades from season 1 (DEC-154). DEC-107 says how a seller answers, DEC-111 when a club may join another's talks.
**Consequence:** WM-91…WM-95, WM-109, WM-113; WM-118 holds the bands.

## DEC-100: Purchases agreed between the windows move as the next window opens
**Decision:** on a matchday the user and the AI clubs may open a purchase; a free agent still signs only in a window. Each side answers once per matchday. Agreed personal terms make a pending transfer (WM-245): the clone stays at the seller, the fee is committed from the buyer's budget, and the clone is in no other talks, sale, release or expiry. Agreed on matchdays 1–19 it moves as the winter window opens, later as the next summer window opens. It lapses with no fee when the clone retired or left the seller, or a club left the world.
**Consequence:** the views show the committed fees and the pending arrivals and departures.

## DEC-101: The user's club holds 12 open negotiations; AI clubs hold 3
**Decision:** the user's club holds at most 12 open purchase and free-agent negotiations (`WM92.maxOpenUser`); renewals do not count. AI clubs hold 3 (`WM92.maxOpen`). The user's club played by the harness follows the AI's limit.

## DEC-103: A sale below the seller's squad minimum waits for the seller's replacement
**Decision:** a purchase whose sale would leave the seller below 22 eligible clones or a role minimum (WM-41) runs as any other; at completion it is agreed and waits (`Negotiation.waiting`) until the seller's replacement has joined, the oldest first. It closes `no-replacement` at the end of the window's deadline day or after the season's last matchday. An AI seller looks for that replacement once the deal waits; the user as a seller waits for his own. AI buyers skip a candidate whose sale breaks its club's minimum.

## DEC-104: The bands on purchases per club and on the deadline day
**Decision:** purchases per club from season 2 are between 4 and 7.72 a season. The deadline day's share of the window's deals is between 20% and 30% over seasons 2–10 together, because a single quiet winter window can sit under 20% (WM-118). DEC-148 covers season 1.

## DEC-105: An accepted sale that falls through is news on the Home
**Decision:** a sale of a clone of the user's club whose fee was agreed and that ends without the move publishes a `fell-through` item (WM-113), and the clone can be bid for again. The item is not a deal of the Transfers page. DEC-108 adds the clone's reason.

## DEC-106: AI clubs skipped a clone who would refuse them (replaced by DEC-107)

## DEC-107: In a transfer no party knows the other's answer
**Decision:** the seller's hidden price R follows its situation: the clone's place, listed or not, the club's money, the clone's age, the buyer's wealth, the window and a noise of 0.38 (WM-94). It answers an offer F with one seeded draw: a yes with chance 1 / (1 + exp(−ln(F / R) / 0.3)), the end of the talks with chance 0.4 / (1 + exp(ln(F / R / 0.6) / 0.2)), otherwise a counter at the larger of R and F + 10%; on the deadline day F is read against 90% of R (WM-93). No offer is refused on its size and none is sure of a yes. The clone scores the move from his place, the club's level and the wage, weighted by his age and ambition, plus a taste drawn per season (sd 0.5) and per talks (sd 0.3); he refuses below −1 and names his main reason (WM-97). An AI club estimates the chance that he joins without the taste, and bids when it passes 0.2 for a need, 0.35 for an upgrade and 0.5 for a bench clone; its bid limit and first offer use its own view of the value, exp(0.45 × N(0,1)) (WM-109, WM-110).
**Consequence:** a low offer can succeed, a high one can fail, and the user never learns R.

## DEC-108: A clone's refusal names his main reason
**Decision:** when a sale the user accepted fails on the clone's terms, the Home gives the part of his score that weighed most against the move: his place, the club's level, the wage, or that he prefers to stay. The reason comes after the answer, never before a bid.

## DEC-109: Before an offer the user sees the market value and the Listed mark only
**Decision:** the talks panel says nothing of the seller's money, of its likely price or of the clone's mind; the seller's counter tells the user the price. The estimate the AI buyers use (WM-94, WM-110) is shown nowhere.

## DEC-111: The user may bid for a clone in another club's talks
**Decision:** a club may bid while another negotiates personal terms. The seller answers the new bid by WM-93's chance, read against the higher of its price and the agreed fee. A fee agreed closes no other bid: the clone holds personal terms with every club whose fee was agreed and joins the one he prefers (WM-93, WM-97). An AI club may bid in the same way against the user, for a listed clone. The cap of 3 bids counts the AI clubs' only, so the user's bid is never refused for others' bids. The market's rows carry an "In talks" tag, and the offer sheet says how many other clubs are in talks and whether one has agreed a fee, naming no club. WM-92 lists what still bars an offer.

## DEC-120: An entering club drafts what its wage room pays
**Decision:** a club that enters the world drafts by draftScore among the free agents whose demand fits the wage room left for its remaining picks, and fills WM-41's minimums with the cheapest when too few fit. There is no ceiling on ability (WM-128).

## DEC-137: A loan's level is the gap in popularity alone
**Decision:** a loan's level is `0.5 × clamp(1 + z, 0, 2) × 0.8 × (the borrower's popularity − the owner's) / 51` at every age, in the clone's score and in a club's estimate that he joins (WM-273). WM-97's level, with the clubs' strength and division, stays for purchases, signings and pre-contracts.
**Why:** a loan is a season to play somewhere; read at the level of a permanent move, young clones would refuse almost every loan to a weaker club.

## DEC-148: The floor of season 1's deadline day is 5%
**Decision:** season 1's deadline-day share is at least 5%. Seasons 2–10 keep DEC-104's band.

## DEC-153: A stronger club counts a veteran's age when it buys
**Decision:** a club stronger than the clone's own takes up to 45 slot-value points off his gain at 35, none at 30 or under, in full from a strength gap of 0.05 (WM-109's needs (3) and (4)). There is no bonus for the young. No clone is barred, and prices do not move with the term.
**Consequence:** the shares of moves to a stronger club by age group are 70%, 52% and 23%.

## Discipline, squads and the user's choices

## DEC-70: A league suspension follows the clone across divisions and leagues
**Decision:** the league matches of every division of every league are one competition for the yellow-card count and for suspensions: a league suspension is served in the clone's next league match, after a promotion, a relegation or a change of club too. Each cup keeps its own count and its own suspensions (WM-179). The rule follows article 21 of the Italian federation's sports justice code.

## DEC-97: The user may field and bench his academy clones at any time
**Decision:** a line-up the user sets may hold any fit clone of his club, academy clones included, in every competition (`validateLineup`'s `user` rule). Automatic line-ups keep WM-24's shortage rule (`auto`). A fielded academy clone is treated as any other by the match, injuries, suspensions, condition and statistics, and develops from the match (WM-70). Academy clones stay outside WM-41's squad size, cannot be transferred, and turn eligible at 16.

## Balance: how a band is judged

## DEC-28: The world's market and popularity bands derive from its club count and heritage
**Decision:** WM-143 gives the four-league world its own values, derived and not fitted: the share of purchases that touch the user keeps the fixture's range of half to twice `2 / N`, with N = 160, and the lower popularity bound keeps the fixture's ratio to the starting spread. A Liga Prima keeps WM-117's wage band and a Liga Secunda uses WM-142's. WM-117, WM-118 and WM-120 keep their values for the 20-club fixture.
**Consequence:** a Liga Prima's wage ratio below 54% is a calibration failure to fix, not a band to widen.
**Principle:** P4

## DEC-57: WM-61 is judged on 100 seasons
**Decision:** WM-61's band stays, and it is judged on `make balance SEASONS=100` together with WM-163's slope; the 20-season tier prints it without judging it, because seasons vary by 1.6 points and a 20-season mean crosses the limit by chance.

## DEC-67: How a band is widened
**Decision:** when a band fails on the two reference samples (seeds 1–100 and 101–200) and the change that moved it is accepted, it is widened to the extreme of the two, at least half a step beyond it and rounded outward to the step: a tenth of a point for shares, points and spreads, a hundredth of a goal for goals a match, a thousandth for the strength's sd, a whole clone for counts. Every widening is a decision with its number. By this rule WM-200's won by three or more has its floor at 14.0%, WM-202's club top scorer's share its ceiling at 28.9% and the top two's at 46.5%. The keeper's spell on the ball stays the GK row's own entry (WM-196).
**Principle:** P4

## DEC-72: WM-115's floors in long mode, for the 20-club fixture
**Decision:** each season's draw share is judged against 19.4–30%, and the champion's points against the floor of DEC-80, read from `WM115` in `constants.ts`. WM-60's and WM-62's limits stay for the season tier.

## DEC-73: The four-league world's limits in the long run
**Decision:** by DEC-67's rule, only in the four-league world's long run and per tier (`WM115.world`, `WM116.world`, `WM143`): goals a match at most 3.42 in a Liga Prima (DEC-119 gives the Liga Secunda's); draws at least 16.9% and 17.5%; away wins at most 37.2% and 37.0%; the strength's sd at most 0.113 and 0.122; WM-143's share of purchases between AI clubs at least 97.1%. The 20-club fixture keeps its own limits.

## DEC-74: WM-138's draws floor for the Liga Secunda in season 1
**Decision:** by DEC-67's rule the floor is 20.2%, read from `WM138`. The formation row is judged as DEC-76 says.

## DEC-75: The possession spread with the AI's sliders
**Decision:** by DEC-67's rule WM-167's band for the possession's sd rose to 5–10.3 points; DEC-94 holds the ceiling in force. WM-200's won by three or more stays at 14.0% and WM-201's won by five or more at 2.0%.

## DEC-79: WM-200's won by three or more under the managers' formations
**Decision:** the floor stays at 14.0% with the managers choosing the formations.

## DEC-80: The champion's floor and the free agents' ceiling in the long run
**Decision:** by DEC-67's rule, in long mode WM-122's free agents have their ceiling at 161, for the fixture and the world, and WM-115's champion's points their floor at 79.6 in the fixture and 75 in the world. WM-62's 81 stays for the season tier.

## DEC-94: The 2-1, the possession spread and the late changes
**Decision:** by DEC-67's rule WM-167's ceiling for the possession's sd is 10.5 points and WM-201's floor for the results changed after 80' is 14.0%. DEC-114 holds the band of the 2-1.

## DEC-114: The 2-1, the spread of points and the champion's points
**Decision:** by DEC-67's rule WM-200's 2-1 is 13.6–16.6%, WM-201's sd of points 16.5–20.0 and WM-201's champion's points 84.9–98.

## DEC-118: The hat-tricks' ceiling is 18.5 every 380 matches
**Decision:** WM-202's ceiling is 18.5.

## DEC-119: The Liga Secunda's goals ceiling in the world's long run is 3.51
**Decision:** by DEC-67's rule on the worst season, rounded outward to the hundredth. The Liga Prima's 3.42 and the fixture's limit stay.

## DEC-136: WM-163's home, draw and away gaps are judged on 100 seasons
**Decision:** the three gaps are judged on `make balance SEASONS=100`, as DEC-57 says for WM-61; the 20-season tier prints them. The goals gap is judged on every run.

## Budgets and the look of the values

## DEC-30: Screens are measured against time budgets on the tablet
**Decision:** P6 sets 100 ms from a tap to a first response and 200 ms to a screen's content on a mid-range tablet, with no loading state between screens. Advancing time (a matchday, a window day, a season) has the budgets of `docs/runtime-design.md` §19.8, because it is an action and not a move between screens.
**Principle:** P6

## DEC-87: The exceptions to P7's 0–255 and stars
**Decision:**
- A clone's proficiency in a slot (WM-19, WM-193) is 0–255 inside and shown as four words, Awkward, Competent, Accomplished and Natural, because four levels are what a user needs to choose a line-up.
- Condition (WM-79) is a percentage, because it is how much a clone has left today and not a quality.
- The match rating (WM-68) is 3.0–9.5, because it judges one match as a newspaper's marks do.

**Consequence:** any other graded value on another scale is a bug against P7.

## DEC-140: The budget of a four-league season on Node is 27.8 s
**Decision:** the season's budget is the sum of its parts' budgets (`docs/runtime-design.md` §19.8). The matchday's 320 ms and the tablet's 64 s a season stay.

## DEC-151: An earlier budget of the slider mode, 18 minutes (replaced by DEC-152)

## DEC-152: The budget of the slider mode is 30 minutes
**Decision:** `make balance-sliders` has 30 minutes (`docs/runtime-design.md` §14.2). The seasons each slider value plays do not change.

## DEC-154: Clubs start with budgets of their own and buy starters from season 1
**Decision:** a club's starting budget follows its popularity and its heritage, with a seeded draw of up to 2 million either way and at least 1 million (WM-46), in both divisions and for the user's club too. AI clubs buy upgrades of their starters from the first summer (WM-109).
**Why:** with equal budgets, and upgrades from season 2 alone, none of the 50 most valued clones changed club in season 1.
**Consequence:** squads change more after matchday 1, so the final table follows the strength of matchday 1 less: WM-64's lower limit is 0.50.

## DEC-155: Starting budgets by division
**Decision:** a club's starting budget is a third of its popularity stars squared, plus half its heritage in a Liga Prima and a third of it in a Liga Secunda, plus 2 million, with DEC-154's seeded draw and minimum (WM-46).
**Why:** heritage counts for more than popularity, and for more in the first division than in the second.
**Consequence:** the first divisions start with about as much as before and the second divisions with about a quarter less. A redraw that moves a club to the other division changes its budget.

## DEC-156: Heritage is weighted by the DNA bank
**Decision:** heritage is the number of a club's legends everywhere it is shown. The starting budget, popularity and seats read it weighted by one percentage for the whole world, which brings the mean of the world's clubs to the reference (WM-315).
**Why:** a bank with few clubs gives each of them many legends, so its clubs started with two to three times the money of the same clubs in a large bank.
**Consequence:** the two large banks at full size start as before. Smaller worlds and small banks start with budgets of the same level. Careers already started do not change.

## DEC-157: Pre-contracts beside other clubs' talks
**Decision:** a pre-contract opens beside other clubs' purchase and loan talks, and a purchase or a loan opens beside other clubs' pre-contract talks; a deal agreed and waiting still bars both, and a club holds one talk with a clone. The first deal done ends the others: a pre-contract signed ends the purchases and loans `signed-elsewhere`, a purchase done ends the pre-contracts `chose-other`, a loan done ends them `lent`. The user's club and the AI clubs follow the same rule (WM-92, WM-253). An ended pre-contract follows WM-98's retry bar: in a window 3 days after the day it ended, outside one until the next matchday drops it; the card's `preContractBlock` names why a pre-contract is barred and when it opens again.
**Why:** a clone in his last season could not be offered a pre-contract while another club was in talks to buy or borrow him, though his contract was ending.
**Consequence:** the offer sheet offers a free move for next season beside those talks; a deal waiting for a place or the seller's replacement still bars it.

## DEC-158: A move for next season needs no place today
**Decision:** a deal that joins in the next season's summer is agreed whatever the squad's size, and its arrival counts in next season's 32 only. In the summer it joins if the club has a place; otherwise it waits for one until the window closes. The user's club and the AI clubs follow the same rule (WM-41, WM-245, WM-253).
**Why:** a club at 32 clones lost the players it had agreed for the summer, when contracts that end free the places they need.
**Consequence:** a club can sign for next season more clones than it will have places for; those without a place by the last day of the summer window are lost.

## DEC-159: A clone chooses among the loans his club accepts
**Decision:** the owner may accept several loan offers for one clone; he answers them together and joins the club he scores highest. An AI owner's yeses of one day reach him together; the user's wait for the next day (WM-271).
**Why:** with an answer at each yes, the order in which the owner accepted decided where he went; purchases already leave the choice to him (WM-97).
**Consequence:** a loan the user's club accepts completes the day after, not at once.

## DEC-160: A free agent hears several clubs and chooses
**Decision:** several clubs may hold signing talks with one free agent, the user's and up to three AI clubs. He agrees no sooner than two days after the first offer, then answers all of them together and signs with the club he scores highest (WM-92, WM-97). An AI club may pay a free agent, as wages, half of what it could spend on a fee (WM-108).
**Why:** with one club at a time, whoever opened first on the window's first day had him for his demand and could sell him for his full value. The best free agents ask wages few clubs had room for, while the clubs' fee money stayed unspent.
**Consequence:** the user may lose a free agent he opened with first. A club short of a minimum turns first to free agents nobody is talking to (WM-109).

## DEC-161: A loaned clone can be bought or pre-contracted from his owner
**Decision:** any club, his borrower included, may buy a clone on loan from his owner by the ordinary purchase (a fee with the owner, then the clone's terms); the loan runs to its end and the move is a pending transfer for next season's summer window (WM-92, WM-245, WM-270). A loaned clone whose contract ends this season may open a pre-contract with any club but his owner, his borrower included (WM-253). New loans of a loaned clone stay refused `on-loan`, and an expiring clone is not bought after the winter window, on loan or not (WM-92). The user's club and the AI clubs follow the same rule.
**Why:** a club could not buy a loaned clone unless it was his borrower, though the owner could sell him, and a borrower could not sign a loaned clone on a pre-contract, which left him with fewer choices than a clone not on loan.
**Consequence:** a loaned clone's owner may receive bids from any club, and a loaned clone in his last season may choose among any club but his owner; the loan and its wage split stay until the rollover.
