# Principles

Read these before you design a change and before you write it. A change that departs from one needs an exception in `DECISIONS.md`.
Scope: the game (`packages/`, `game/`).

## P1: The engine is deterministic and headless
Every random draw goes through the seeded generator passed into the engine. The engine never reads `Math.random`, the clock or the DOM, and
the UI never computes a game outcome itself. A bug report is a seed plus a sequence of commands.
Non-goal: a real-time or physics-based match simulation.

## P2: The game reads its data only through the contract
The game reads an almanac or a content pack through `packages/contract`, which validates it and builds the runtime pack. A change of shape
goes through `schemaVersion`. The engine never writes back to the data.
Non-goal: a game that edits the almanac.

## P3: No single overall number is ever shown
The player sees category stars and position proficiency (ADR-2). `statureScore` and the Intangibles stay hidden; DEC-36 shows the stature on
the cards of the user's own squad. Market value is an economic figure and may be shown. No list sorts by an ability aggregate.
Non-goal: an "OVR" column, badge or sort.

## P4: Balance is measured before features are built on it
A mechanic is done when the balance harness shows the league inside the bands of `docs/world-model.md`. A feature that pushes a band out
waits until it is brought back. Widening a band is a decision recorded in `DECISIONS.md`.
Non-goal: tuning constants without a harness run.

## P5: No real footballer, club or crest
The game, its code, its tests and its documents name no real footballer, coach, referee or club, and show no real crest or likeness. The
official almanac holds invented people and clubs. An almanac that a player adds is that player's own choice, and the game does not host it.
Non-goal: a build that carries real names.

## P6: Every screen is immediate on a tablet
On a mid-range Android tablet a tap answers within 100 ms, a screen is ready within 200 ms, and moving between screens shows no loading state
(DEC-30). Heavy work stays in the worker, and data used by one screen stays out of the start-up load. A screen above budget does not ship
until it meets the budget or the maintainers accept the measured value. Work that does not wait on the user's next choice is computed ahead,
while the user is on another screen or follows a match.
Non-goal: a spinner or a skeleton that hides a slow screen.

## P7: Every graded value is 0–255 inside and stars on screen
A value that grades how good or how much a person, a clone or a club is at something is an integer 0–255 in the engine and is shown in stars
by WM-1's `stars(x)`, 0.5 to 7.0. A player's attributes, a coach's characteristics and a team's knowledge of a formation are such values.
Settings the user chooses (the sliders, WM-53), money, counts, ages, dates and percentages of a measured outcome are not graded values. The
exceptions are in DEC-87, each with its reason.
Non-goal: a 1–20, 1–100 or percentage grade on any screen.

## P8: Everything drawn is flat polygons
The intro, the crests, the marks, the icon, the clones' silhouettes and the match view are made of flat polygons in solid colours, cut with
straight edges, in the spirit of Éric Chahi's *Another World* (1991). The palette is dystopian (DEC-52): smog greys and near-blacks, ochre and
rust, sodium amber, and one neon per picture. `docs/style-guide.md` holds the colours. Wear, age and light are shown by the choice of flat
colours and by the cuts of the polygons.
Non-goal: gradients, textures, noise, photos, raster art, drop shadows, glows or outlines added as effects.

## What a reviewer looks at

| Criterion | Published source | What to check | Where |
|---|---|---|---|
| C-TEST | [Kent Beck, Test Driven Development: By Example](https://www.informit.com/store/test-driven-development-by-example-9780321146533) | A bug has a test that failed before the fix; a new behaviour has a test. | `packages/**`, `game/**` |
| C-SMELL | [Martin Fowler, Code Smell](https://martinfowler.com/bliki/CodeSmell.html) | Look for a concrete problem behind a smell; the smell alone does not justify a change. | Changed code in `packages/**`, `game/**` |
| C-INTERFACE | [John Ousterhout, Code Review](https://web.stanford.edu/~ouster/cs190-winter24/lectures/codeReview2/) | Prefer simple interfaces that hide how they work; look at what a caller must know. | Exports of `packages/contract` and `packages/engine`, and `game/src/worker/protocol.ts` |
| C-LANGUAGE | [Eric Evans, Domain-Driven Design Reference](https://www.domainlanguage.com/wp-content/uploads/2016/05/DDD_Reference_2015-03.pdf#page=10) | Use the words of the game: DNA, clone, DNA bank, academy, window, matchday. | `packages/engine/**`, `docs/world-model.md` |
| C-FEEDBACK | [Don Norman, Touch and Gesture Systems](https://jnd.org/opportunities-and-challenges-for-touch-and-gesture-based-systems/) | An action can be found, its result is shown and it can be undone or recovered from. | Changed screens in `game/src/**` |
| C-PREVENT | [Jakob Nielsen, Ten Usability Heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/) | A slip with a cost is prevented or confirmed. | Actions that release players, overwrite saves or spend budget |
| C-SEAM | [Michael Feathers, Working Effectively with Legacy Code](https://www.informit.com/articles/article.aspx?p=359417&seqNum=2) | Find a seam that isolates a dependency and keeps the present behaviour. | Changes to `run_tests.sh` and `Makefile` |
| C-THREAT | [Adam Shostack, Threat Modeling](https://shostack.org/resources/threat-modeling) | Ask what can go wrong, what prevents it and how that is verified. | Loading of data, the worker protocol, saves and their files (`THREATS.md`) |
