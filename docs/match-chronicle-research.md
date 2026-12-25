# Match chronicle — research

Sources on how to simulate a match as a chain of moves of the ball, and to tell it in words. "Not opened" marks a claim that rests on a search summary or a secondary page.

## Stochastic models of a match

| Model | States | Generates a match? | Source |
| --- | --- | --- | --- |
| Hirotsu & Wright (2002) | 4: A scores, A has the ball, B has the ball, B scores | Goal and points distributions | [summary](https://plus.maths.org/formulaic-football); paper not opened |
| López Peña (2014) | 4 states with a keep loop; about 0.75–0.80 keep and 0.014–0.019 shot per action | Fits possession length, only approximately | [arXiv 1403.7993](https://arxiv.org/pdf/1403.7993) |
| Rudd (2011) and the StatsBomb extension | Pitch zones; StatsBomb uses 38 zones with and without pressure, plus 8 set-piece states | Values actions | [StatsBomb](https://blogarchive.statsbomb.com/articles/soccer/attacking-contributions-markov-models-for-football/) |
| Expected Threat, Singh (2018) | 16 × 12 grid, with move and shot probability, a move matrix and goal probability per zone | Values actions | [karun.in](https://karun.in/blog/expected-threat.html) |
| VAEP, EPV | Actions or tracking data | Value actions | [VAEP](https://arxiv.org/abs/1802.07127), [EPV](https://arxiv.org/abs/2011.09426) |
| Mendes-Neves (2024) | Event tokens, 11 features, no team or player identity | Yes; shows win and over/under curves for one match only | [arXiv 2402.06820](https://arxiv.org/html/2402.06820v2) |

No paper found validates the season goals and scorelines of a forward zone chain against reality. Nor
did the search find a published way to tie individual player ratings or tactics to transition
probabilities; `docs/world-model.md` designs both.

**Pitfalls:**
- Independent Poisson goals give too few draws, and goals are overdispersed and correlated ([arXiv 2103.07272](https://arxiv.org/pdf/2103.07272)); WM-27 exists for this reason.
- A constant keep probability underestimates long possessions (López Peña).
- Scoring rates depend on score and time (Dixon & Robinson 1998, not opened).

**Calibration figures:**
- Wyscout: 1,941 matches, 1,682 events per match, about 50% passes, shots about 1.5% of events, events 3.59 s apart ([Pappalardo 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6817871)).
- Premier League: 915–945 passes per match at 80–81.5% accuracy; 27.6 shots per match and 11.88% conversion in 2023/24 (not opened).
- About 56–57 minutes of ball in play, and 90–100 possessions per team (both not opened).

**Data:** Wyscout (Pappalardo 2019) is CC BY 4.0, so commercial use is allowed with attribution. StatsBomb Open Data's README offers it for research, so treat commercial use as not permitted. Metrica's sample data names no licence.

## Open-source engines

Licences, the OpenFootManager document and Bygfoot's `live_game_get_area` were read at the source. The rest was read in code by the survey.

| Project | Licence | Ball model | Text | What we may take |
| --- | --- | --- | --- | --- |
| [OpenFootManager](https://github.com/openfootmanager/openfootmanager) (Rust, 1,176 stars, active) | GPL-3.0 | 5 zones, 1–3 actions per minute, then a midfield possession contest; `skill / (skill + press)` | Typed events plus templates in the i18n catalogue | Design only |
| [Bygfoot](https://github.com/tstellar/bygfoot) (C) | GPL-2.0+ | 3 areas as a Markov chain, weighted by team-strength ratios with an exponent | XML templates with `_P1_` and `[a\|b]` alternatives | Design only |
| [ESMS](https://github.com/eliben/esms) (C++) | LGPL-3.0 file, GPL header | One shot probability per team per minute | `language.dat` | Design only |
| [ZenGM](https://github.com/zengm-games/zengm) (TS, Web Worker) | Custom, "not open source"; no distributed builds | Ordered event checks per possession, factor constants as calibration knobs | Event objects; text built in the UI | Design only |
| [football-simulator](https://github.com/tbleckert/football-simulator) (TS) | MIT | 22 agents on x/y | `Commentator.ts` maps events to sentences | Code, keeping the notice |
| [footballSimulationEngine](https://github.com/GallagherAiden/footballSimulationEngine) (JS) | MIT file, ISC in `package.json` | x/y per player; not seedable | Raw log strings | Code, little of use |
| [open-football](https://github.com/ZOXEXIVO/open-football) (Rust) | Apache-2.0 | 2D physics, 10 ms tick, about 165k lines | None | Too heavy for a phone |

OpenFootManager is the closest case:
- It began with 15 zones, transition matrices and event chains, and simplified to 5 zones and actions per minute, so an instant match takes about 2 ms ([`docs/MATCH_SIMULATION.md`](https://github.com/openfootmanager/openfootmanager/blob/main/docs/MATCH_SIMULATION.md)).
- It pins its shot accuracy and goal totals in tests against Premier League figures.
- Its live mode accepts substitutions and tactical changes between minutes.

Copying GPL code or templates would oblige us to release the whole game under the GPL if it is ever distributed, so every line of code and every line of commentary is written for this project.

## Published games

- **Championship Manager:** Oliver Collyer kept text because "if you leave it to the imagination you can do a much better job of creating a football match in your head"; the early games imitated radio broadcasts with one-line commentary ([Game Developer](https://www.gamedeveloper.com/design/the-ingredient-that-turned-i-football-manager-i-into-a-massive-hit)). No source says whether its text came from a simulated ball or was added after the result.
- **Football Manager:** players complain when the text is "SO disconnected from what the match engine is actually showing" ([Steam thread](https://steamcommunity.com/app/1100600/discussions/0/3338785229812382222)). It offers full match, extended highlights or key events (manual not opened).
- **Hattrick:** each half is a series of attacks; midfield decides who gets each one, the attack is then compared with the defence in the same sector (left, middle, right), and only attacks that come close to goal are reported (official pages not opened; [Match basics](https://hattrick.org/Help/Rules/MatchBasics.aspx)).
- **SofaScore Attack Momentum:** one graph shows who is on the attack and when, on a phone screen ([SofaScore](https://www.sofascore.com/news/how-sofascore-attack-momentum-changed-sport-analysis)).
- **ZenGM spectator mode:** the player controls the speed and stops at chosen moments ([zengm.com](https://zengm.com/blog/2020/08/spectator-mode/)).
- **Commentary research:** Rocco, MIKE and Byrne generated commentary from simulator data ([abstract](https://aitopics.org/doc/journals:51C62C04)); nothing on pacing or event selection was verified.

## Test of a free causal chain

Input to DEC-26. A throwaway simulation asked whether goals can come from a chain with no anchor match by match. It used 200 seasons of 20 invented clubs with the strength spread of WM-17, and no injuries, fatigue, sliders or real formations, so it shows feasibility and the harness repeats it on the full world.

**Model:** possession, four stages (build-up, midfield, final third, shot) and three lanes. Each action is a logistic contest between the two clones facing each other, and the ball leans towards the lane with the advantage. Values fitted by coordinate search: 270 actions per match, build-up `b0` 2.5, final third `b2` −0.8, shot `gam` −2.0, contest sharpness `K` 2.92, shot sharpness `Kf` 3, home edge 0.05, effect of the score 0.015, match tempo 0.007, lean 8.

| Measure | Band | WM-25/27 | Chain |
| --- | --- | ---: | ---: |
| Goals per match (WM-59) | 2.45–3.30 | 2.67 | 2.61 |
| Home wins (WM-60) | 39–48% | 43.7% | 43.4% |
| Draws (WM-60) | 21–30% | 24.8% | 24.4% |
| Away wins (WM-60) | 26–36% | 31.5% | 32.1% |
| 0-0 (WM-61) | 4–10% | 8.3% | 7.2% |
| Champion points (WM-62) | 81–100 | 85.0 | 84.5 |
| 20th-place points (WM-63) | 12–32 | 22.2 | 22.4 |
| Spearman (WM-64) | 0.60–0.90 | 0.870 | 0.869 |

- The chain makes 20.6 shots per match at 12.6% conversion. With 90 actions it makes 8.5 shots at 33.4%, and 0-0 falls to 4.4%.
- Without WM-27's shared count the formula's draws fall from 24.8% to 23.2% and its 0-0 from 8.3% to 7.2%, both inside the bands, so the chain needs no new corrective for draws.
- Season points gained by placing clones per opponent, ignoring roles, so a ceiling: 0 with the formula alone; +1.4 with the chain when the clones of a line differ by 3%, and +4.1 when they differ by 6%. A segment model with a facing-slot factor gave +2.5 and +8.5, but that size is set by a chosen number.
- One match in the chain, even teams: a winger 10% stronger on the side of a full-back 10% weaker raises the win from 53.2% to 58.4% and goals scored from 1.73 to 1.95.
- Time for 80 matches on a laptop, in Node: 0.015 ms for the formula, 0.92 ms for the chain, 1.31 ms with ratings, condition and AI substitutions. Only the watched match needs commentary text.
