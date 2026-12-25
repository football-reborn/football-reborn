# Balance report

The balance runs of v0.6, on the official almanac (Made-Up Legends).

Each band's value, unit and sources are under its rule's heading in `docs/world-model.md` (`### WM-n`), which the Rule column names. Shares are fractions: 0.25 is 25%.

## Results

| Run | Command | Judged bands passing |
| --- | --- | ---: |
| Season mode, 20-club fixture, seeds 1–100 | `make balance SEASONS=100` | 63 of 63 |
| Season mode, 20-club fixture, seeds 201–300 | `make balance SEASONS=100 SEED=201` | 63 of 63 |
| Slider mode, 20-club fixture, seeds 1–4 | `make balance-sliders` | 40 of 40 |
| Long mode, 20-club fixture, 10 careers × 30 seasons, seeds 1–10, lifecycle bands judged | `make balance-long RUNS=10 YEARS=30` | 11 of 11 |
| Long mode, four-league world, 10 careers × 30 seasons, seeds 101–110 | `make balance-long RUNS=10 YEARS=30 BANDS=all WORLD=1 SIZE=4s SEED=101` | 70 of 70 |
| Long mode, three-league world, the same careers | the same with `SIZE=3s` | 70 of 70 |
| Long mode, two-league world, the same careers | the same with `SIZE=2s` | 70 of 70 |

Season mode judges each band over its 100 seasons. Long mode judges each band on every season's mean over the 10 careers, and a band's value is the season mean nearest an edge or furthest past it. A single career's season can therefore lie outside a band that the run holds.

WM-139 holds on the three world sizes: promoted clubs are relegated after their first Liga Prima season 22.3%, 22.8% and 22.5% of the time on four, three and two leagues (band 20–60%), and finish 12.5th, 12.5th and 12.4th on average (band 12–17.5).

## Open gaps

Single careers of 25 seasons miss four bands that the 10-career runs hold. Seeds 101–104 on the four- and two-league worlds; each value is the career's worst season.

- **WM-115, 20th-place points, floor 12.** Liga Prima 11.0 and 9.5 (two leagues, seeds 103 and 104); Liga Secunda 11.75 (four leagues, seed 101), 11.5 and 11.5 (two leagues, seeds 101 and 103). In the 10-career runs, 88–90% of the Liga Prima's run-seasons (one career's season) and 90–92% of the Liga Secunda's lie inside the band.
- **WM-116, club strength sd.** Liga Prima 0.1155 (four leagues, seed 101) and 0.120 (two leagues, seed 101) against a ceiling of 0.113; Liga Secunda 0.138 (two leagues, seed 103) against 0.122. In the 10-career runs 91–94% of the Liga Prima's run-seasons and 96–97% of the Liga Secunda's lie inside the band.
- **WM-115, champion points, floor 75.** Liga Prima 74.75 (four leagues, seed 104), 73.5 and 74.5 (two leagues, seeds 102 and 104); Liga Secunda 72.5 and 71.5 (two leagues, seeds 102 and 103). In the 10-career runs 88–92% of the Liga Prima's run-seasons and 92–93% of the Liga Secunda's lie inside the band.
- **WM-118, signings per Liga Prima club, ceiling 10.** The busiest season is 10.2–10.5 on six careers of eight. In the 10-career runs 82–90% of the Liga Prima's run-seasons lie inside the band.

Judged bands passing per single career, of 70: 63, 67, 66 and 68 on four leagues; 63, 66, 63 and 63 on two leagues.

## Printed bands outside, not judged

- **WM-231, points less expected points on the manager's formation against off it.** −2.41 and −1.18 standard errors on seeds 1–100 and 201–300, against a floor of 2. WM-231 prints this band and judges it in neither the fixture nor the world.
- **The 20-club fixture's long run, whose command judges the lifecycle bands only.** WM-115's draws 0.1913 against a floor of 0.194, WM-116's club strength sd 0.1092 against a ceiling of 0.10, and WM-120's popularity sd 19.98 against a floor of 25.5. The world runs judge the same measures for each tier against the world's limits (draws from 0.169, club strength sd up to 0.113, popularity under WM-143) and hold them.

## Season mode, 20-club fixture, 100 seasons

`make balance SEASONS=100` on seeds 1–100 and 201–300: one season a seed, every band judged over the 100 seasons. WM-61, WM-163's home-win, draw and away-win gaps and its slope, and WM-200 to WM-202 are judged only from 100 seasons on (DEC-57, DEC-136).

| Rule | Measure | Band | Seeds 1–100 | Result | Seeds 201–300 | Result |
| --- | --- | --- | ---: | --- | ---: | --- |
| WM-231 | AI club-seasons on their manager's preferred formation at matchday 1 | 0.45 to 0.7 | 0.6189 | pass | 0.6305 | pass |
| WM-17 | club strength sd | 0.05 to 0.1 | 0.0779 | pass | 0.0781 | pass |
| WM-59 | goals per match | 2.45 to 3.3 | 2.806 | pass | 2.803 | pass |
| WM-60 | home wins | 0.39 to 0.48 | 0.4496 | pass | 0.4467 | pass |
| WM-60 | draws | 0.21 to 0.3 | 0.2219 | pass | 0.228 | pass |
| WM-60 | away wins | 0.26 to 0.36 | 0.3286 | pass | 0.3253 | pass |
| WM-61 | 0-0 share | 0.04 to 0.1 | 0.0715 | pass | 0.0717 | pass |
| WM-62 | champion points | 81 to 100 | 89.07 | pass | 86.56 | pass |
| WM-63 | 20th-place points | 12 to 32 | 20.85 | pass | 20.94 | pass |
| WM-64 | strength–rank correlation | 0.6 to 0.9 | 0.725 | pass | 0.7075 | pass |
| WM-65 | player-matchdays lost per club-season | 100 to 170 | 132.5 | pass | 132.2 | pass |
| WM-65 | injuries per club-season | 20 to 35 | 31.81 | pass | 31.78 | pass |
| WM-65 | share of injuries lasting 5 or more matchdays | 0.15 to 0.3 | 0.2487 | pass | 0.2483 | pass |
| WM-66 | largest share of clubs one formation is the best choice for | 0 to 0.45 | 0.1035 | pass | 0.083 | pass |
| WM-76 | mean starter rating | 5.9 to 6.3 | 6.176 | pass | 6.175 | pass |
| WM-76 | rating sd | 0.7 to 1.2 | 0.8551 | pass | 0.8494 | pass |
| WM-76 | share of ratings ≥ 8.0 | 0.02 to 0.1 | 0.0504 | pass | 0.0494 | pass |
| WM-163 | goals per match, chain − WM-25 | −0.15 to 0.15 | −0.0687 | pass | −0.0515 | pass |
| WM-163 | home wins, chain − WM-27 | −0.025 to 0.025 | 0.0161 | pass | 0.0143 | pass |
| WM-163 | draws, chain − WM-27 | −0.025 to 0.025 | −0.0228 | pass | −0.0178 | pass |
| WM-163 | away wins, chain − WM-27 | −0.025 to 0.025 | 0.0067 | pass | 0.0035 | pass |
| WM-163 | slope of club points on expected points | 0.9 to 1.1 | 0.9989 | pass | 0.9724 | pass |
| WM-167 | shots per match | 22 to 29 | 23.89 | pass | 23.79 | pass |
| WM-167 | conversion | 0.09 to 0.13 | 0.1175 | pass | 0.1178 | pass |
| WM-167 | shots on target | 0.32 to 0.4 | 0.352 | pass | 0.3515 | pass |
| WM-167 | possession sd over matches | 0.05 to 0.105 | 0.1021 | pass | 0.1013 | pass |
| WM-167 | largest gap of a quarter hour's goal share to Wyscout, points | 0 to 2.5 | 1.577 | pass | 1.398 | pass |
| WM-182 | defenders' share of goals | 0.087 to 0.137 | 0.1121 | pass | 0.1091 | pass |
| WM-182 | own goals' share of goals | 0.022 to 0.042 | 0.027 | pass | 0.0275 | pass |
| WM-183 | fouls per match | 23.67 to 28.93 | 26.76 | pass | 26.69 | pass |
| WM-183 | first yellow cards per match | 3.447 to 4.213 | 3.875 | pass | 3.879 | pass |
| WM-183 | sendings-off per match | 0.1575 to 0.1925 | 0.1727 | pass | 0.1729 | pass |
| WM-183 | free kicks per match | 26.19 to 32.01 | 30.73 | pass | 30.7 | pass |
| WM-183 | penalties per match | 0.27 to 0.33 | 0.3193 | pass | 0.3126 | pass |
| WM-183 | corners per match | 8.955 to 10.95 | 10.81 | pass | 10.78 | pass |
| WM-183 | throw-ins per match | 22.5 to 27.5 | 26.66 | pass | 26.74 | pass |
| WM-183 | goal kicks per match | 14.76 to 18.04 | 15.21 | pass | 15.2 | pass |
| WM-183 | offsides per match | 3.798 to 4.642 | 4.292 | pass | 4.325 | pass |
| WM-183 | headed shots per match | 3.24 to 3.96 | 3.526 | pass | 3.496 | pass |
| WM-183 | added minutes, first half | 1.04 to 1.64 | 1.34 | pass | 1.333 | pass |
| WM-183 | added minutes, second half | 3.42 to 4.02 | 3.688 | pass | 3.679 | pass |
| WM-186 | woodwork per match | 0.45 to 0.75 | 0.4992 | pass | 0.5029 | pass |
| WM-197 | woodwork back in play | 0.6 to 0.7 | 0.6587 | pass | 0.6515 | pass |
| WM-213 | passes per match | 771.6 to 943 | 860.6 | pass | 859.7 | pass |
| WM-213 | passes completed | 0.803 to 0.853 | 0.8265 | pass | 0.8263 | pass |
| WM-213 | take-ons per match | 24.75 to 30.25 | 27.61 | pass | 27.53 | pass |
| WM-213 | take-ons won | 0.576 to 0.626 | 0.5974 | pass | 0.5974 | pass |
| WM-200 | 0-0 | 0.055 to 0.087 | 0.0715 | pass | 0.0717 | pass |
| WM-200 | 1-1 | 0.084 to 0.131 | 0.0924 | pass | 0.0964 | pass |
| WM-200 | 2-1 | 0.136 to 0.166 | 0.1414 | pass | 0.1399 | pass |
| WM-200 | seven goals or more | 0.016 to 0.044 | 0.0402 | pass | 0.0416 | pass |
| WM-200 | won by three or more | 0.14 to 0.205 | 0.1574 | pass | 0.1517 | pass |
| WM-201 | won by five or more | 0.02 to 0.034 | 0.0291 | pass | 0.0265 | pass |
| WM-201 | the first scorer wins | 0.656 to 0.744 | 0.7307 | pass | 0.7226 | pass |
| WM-201 | the side behind at half-time draws | 0.118 to 0.205 | 0.1361 | pass | 0.1433 | pass |
| WM-201 | the result changed after 80' | 0.14 to 0.187 | 0.1437 | pass | 0.1446 | pass |
| WM-201 | points' sd over the clubs | 16.5 to 20 | 17.87 | pass | 17.47 | pass |
| WM-201 | the champion's points | 84.9 to 98 | 89.07 | pass | 86.56 | pass |
| WM-202 | hat-tricks every 380 matches | 7 to 18.5 | 17.18 | pass | 16.75 | pass |
| WM-202 | the league's top scorer, goals | 28 to 34 | 29.43 | pass | 29.57 | pass |
| WM-202 | a club's top scorer, share of its goals | 0.249 to 0.289 | 0.2676 | pass | 0.2651 | pass |
| WM-202 | a club's top two scorers, share of its goals | 0.415 to 0.465 | 0.4306 | pass | 0.4285 | pass |
| WM-202 | goals by clones off the bench | 0.05 to 0.12 | 0.0985 | pass | 0.0989 | pass |

Printed, not judged (WM-231 judges only the first of its four bands in the fixture):

| Rule | Measure | Band | Seeds 1–100 | Result | Seeds 201–300 | Result |
| --- | --- | --- | ---: | --- | ---: | --- |
| WM-231 | slope of starts by clones aged 21 or less on the manager's developing, in standard errors | ≥ 2 | 6.461 | pass | 6.461 | pass |
| WM-231 | slope of points less expected points on the manager's motivating, in standard errors | ≥ 2 | 11.03 | pass | 10.76 | pass |
| WM-231 | points less expected points on the manager's formation less off it, in standard errors | ≥ 2 | −2.411 | fail | −1.176 | fail |

## Slider mode, 20-club fixture

`make balance-sliders` on seeds 1–4: every club of the fixture, 80 club-seasons, plays the season from matchday 1 at neutral sliders and once for each slider value, the other sliders at 3 and every other club on its AI sliders. A value's change is the club's points per game against its neutral season on the same seed. WM-58 judges each value's mean change and the share of club-seasons it is the best choice for (neutral when no value gains, ties split).

| Slider | Value | Mean change, points per game | Band | Result | Best choice for | Band | Result |
| --- | ---: | ---: | --- | --- | ---: | --- | --- |
| tempo | 1 | 0.0118 | −0.15 to 0.15 | pass | 0.2729 | 0 to 0.6 | pass |
| tempo | 2 | −0.0197 | −0.15 to 0.15 | pass | 0.1583 | 0 to 0.6 | pass |
| tempo | 4 | 0.0138 | −0.15 to 0.15 | pass | 0.1979 | 0 to 0.6 | pass |
| tempo | 5 | 0.0332 | −0.15 to 0.15 | pass | 0.2208 | 0 to 0.6 | pass |
| tempo | 3 (neutral) | — | — | — | 0.15 | 0 to 0.6 | printed |
| width | 1 | 0.0207 | −0.15 to 0.15 | pass | 0.1854 | 0 to 0.6 | pass |
| width | 2 | 0.0217 | −0.15 to 0.15 | pass | 0.1917 | 0 to 0.6 | pass |
| width | 4 | 0.0316 | −0.15 to 0.15 | pass | 0.2417 | 0 to 0.6 | pass |
| width | 5 | 0.0401 | −0.15 to 0.15 | pass | 0.225 | 0 to 0.6 | pass |
| width | 3 (neutral) | — | — | — | 0.1562 | 0 to 0.6 | printed |
| pressing | 1 | 0.0967 | −0.15 to 0.15 | pass | 0.3063 | 0 to 0.6 | pass |
| pressing | 2 | 0.1102 | −0.15 to 0.15 | pass | 0.3 | 0 to 0.6 | pass |
| pressing | 4 | −0.003 | −0.15 to 0.15 | pass | 0.175 | 0 to 0.6 | pass |
| pressing | 5 | −0.0306 | −0.15 to 0.15 | pass | 0.075 | 0 to 0.6 | pass |
| pressing | 3 (neutral) | — | — | — | 0.1437 | 0 to 0.6 | printed |
| lineHeight | 1 | 0.0444 | −0.15 to 0.15 | pass | 0.2562 | 0 to 0.6 | pass |
| lineHeight | 2 | 0.0283 | −0.15 to 0.15 | pass | 0.2562 | 0 to 0.6 | pass |
| lineHeight | 4 | 0.0171 | −0.15 to 0.15 | pass | 0.2188 | 0 to 0.6 | pass |
| lineHeight | 5 | −0.0191 | −0.15 to 0.15 | pass | 0.0938 | 0 to 0.6 | pass |
| lineHeight | 3 (neutral) | — | — | — | 0.175 | 0 to 0.6 | printed |
| passingStyle | 1 | 0.1043 | −0.15 to 0.15 | pass | 0.3438 | 0 to 0.6 | pass |
| passingStyle | 2 | 0.0536 | −0.15 to 0.15 | pass | 0.2313 | 0 to 0.6 | pass |
| passingStyle | 4 | 0.0079 | −0.15 to 0.15 | pass | 0.1 | 0 to 0.6 | pass |
| passingStyle | 5 | −0.0648 | −0.15 to 0.15 | pass | 0.175 | 0 to 0.6 | pass |
| passingStyle | 3 (neutral) | — | — | — | 0.15 | 0 to 0.6 | printed |

## Long mode, 20-club fixture

`make balance-long RUNS=10 YEARS=30`: 10 careers of 30 seasons on seeds 1–10. The command judges the lifecycle bands (WM-67's age and squads, WM-77, WM-81, WM-82, WM-150) and prints the others. WM-118 and WM-122 read the seasons from season 2; WM-77, WM-81 and WM-82 read the facts pooled over every career; WM-119's run below Cr 0 is the longest of any club in any career.

| Rule | Measure | Band | Value | Judged | Result |
| --- | --- | --- | ---: | --- | --- |
| WM-50 | top-3 share of top 50 | 0.15 to 0.4 | 0.318 | printed | pass |
| WM-67 | league strength | −0.1 to 0.1 | 0.0641 | printed | pass |
| WM-67 | mean age | 23 to 27 | 24.37 | yes | pass |
| WM-67 | smallest squad | ≥ 22 | 22.2 | yes | pass |
| WM-67 | largest squad | ≤ 32 | 31.5 | yes | pass |
| WM-77 | development spread | 0.06 to 0.14 | 0.0863 | yes | pass |
| WM-81 | veteran workload | 0.55 to 0.85 | 0.6028 | yes | pass |
| WM-82 | fatigue cost | 0.02 to 0.08 | 0.0488 | yes | pass |
| WM-115 | goals per match | 2.45 to 3.3 | 3.066 | printed | pass |
| WM-115 | home wins | 0.39 to 0.48 | 0.4589 | printed | pass |
| WM-115 | draws | 0.194 to 0.3 | 0.1913 | printed | fail |
| WM-115 | away wins | 0.26 to 0.36 | 0.3597 | printed | pass |
| WM-115 | champion points | 79.6 to 100 | 81.8 | printed | pass |
| WM-115 | 20th-place points | 12 to 32 | 14 | printed | pass |
| WM-116 | club strength sd | 0.05 to 0.1 | 0.1092 | printed | fail |
| WM-117 | league wages / revenue | 0.54 to 0.8 | 0.5912 | printed | pass |
| WM-118 | signings per club | 3 to 10 | 9.82 | printed | pass |
| WM-118 | AI-to-AI share of purchases | 0.8 to 0.95 | 0.9162 | printed | pass |
| WM-119 | longest run of matchdays below Cr 0, one club | ≤ 76 | 30 | printed | pass |
| WM-241 | longest run of matchdays below −Cr 10.0M without a sale, one club | ≤ 8 | 0 | printed | pass |
| WM-119 | richest club revenue / median | ≤ 2 | 1.218 | printed | pass |
| WM-120 | popularity sd | 25.5 to 63.75 | 19.98 | printed | fail |
| WM-121 | corr(ln M, ln V*) | ≥ 0.95 | 0.9974 | printed | pass |
| WM-121 | median \|M / V* − 1\| | 0.03 to 0.15 | 0.074 | printed | pass |
| WM-122 | expiries per club | 0.5 to 4 | 0.585 | printed | pass |
| WM-122 | free agents at the summer window | 40 to 161 | 132.9 | printed | pass |
| WM-235 | most valuable clone at a season end, Cr M, lowest season | ≥ 40 | 50.58 | printed | pass |
| WM-235 | most valuable clone at a season end, Cr M, highest season | ≤ 99.9 | 99.9 | printed | pass |
| WM-150 | repeated names | = 0 | 0 | yes | pass |
| WM-150 | repeated code and generation | = 0 | 0 | yes | pass |
| WM-150 | DNA with two living clones | = 0 | 0 | yes | pass |
| WM-150 | repeated shirts in a club | = 0 | 0 | yes | pass |
| WM-150 | shirts outside 1–99 or held with no club | = 0 | 0 | yes | pass |

## Long mode, the four-, three- and two-league worlds

`make balance-long RUNS=10 YEARS=30 BANDS=all WORLD=1 SIZE=<4s, 3s, 2s> SEED=101`: 10 careers of 30 seasons on seeds 101–110, every league with its Liga Secunda, every band judged. A band of a tier reads its divisions in every career and a band of the world every club; WM-126 is the lowest season mean of a league's gap; WM-139 pools the promotions and entries of every season; WM-140 and WM-141 read every season's cups. Where a band depends on the world's size, each cell gives its own. Every value below passes its band.

| Rule | Measure | Band | 4 leagues | 3 leagues | 2 leagues |
| --- | --- | --- | ---: | ---: | ---: |
| WM-50 | top-3 share of top 50, Liga Prima | 0.15 to 0.4 | 0.2575 | 0.302 | 0.25 |
| WM-67 | league strength, Liga Prima | −0.1 to 0.1 | 0.0609 | 0.0627 | 0.0663 |
| WM-67 | mean age, Liga Prima | 23 to 27 | 24.42 | 24.33 | 24.36 |
| WM-67 | smallest squad, Liga Prima | ≥ 22 | 22 | 22.03 | 22 |
| WM-67 | largest squad, Liga Prima | ≤ 32 | 31.25 | 31.33 | 31.25 |
| WM-115 | goals per match, Liga Prima | 2.45 to 3.42 | 2.696 | 2.718 | 2.716 |
| WM-115 | home wins, Liga Prima | 0.39 to 0.48 | 0.4518 | 0.4533 | 0.4532 |
| WM-115 | draws, Liga Prima | 0.169 to 0.3 | 0.2083 | 0.2095 | 0.2078 |
| WM-115 | away wins, Liga Prima | 0.26 to 0.372 | 0.3505 | 0.3455 | 0.3434 |
| WM-115 | champion points, Liga Prima | 75 to 100 | 81.2 | 81.33 | 80.55 |
| WM-115 | 20th-place points, Liga Prima | 12 to 32 | 25.48 | 26.33 | 25.6 |
| WM-116 | club strength sd, Liga Prima | 0.05 to 0.113 | 0.0965 | 0.0963 | 0.0993 |
| WM-117 | league wages / revenue, Liga Prima | 0.54 to 0.8 | 0.5893 | 0.5987 | 0.5939 |
| WM-118 | signings per club, Liga Prima | 3 to 10 | 9.971 | 9.528 | 9.817 |
| WM-119 | richest club revenue / median, Liga Prima | ≤ 2 | 1.492 | 1.483 | 1.486 |
| WM-143 | popularity sd, Liga Prima | 16.32 to 63.75 | 29.43 | 27.05 | 27.55 |
| WM-121 | corr(ln M, ln V*), Liga Prima | ≥ 0.95 | 0.9974 | 0.9974 | 0.9975 |
| WM-121 | median \|M / V* − 1\|, Liga Prima | 0.03 to 0.15 | 0.0739 | 0.0744 | 0.0744 |
| WM-122 | expiries per club, Liga Prima | 0.4 to 4 | 0.5225 | 0.42 | 0.4925 |
| WM-50 | top-3 share of top 50, Liga Secunda | 0.15 to 0.4 | 0.3005 | 0.3027 | 0.313 |
| WM-67 | league strength, Liga Secunda | −0.1 to 0.1 | 0.0374 | 0.0308 | 0.033 |
| WM-67 | mean age, Liga Secunda | 23 to 27 | 25.78 | 25.82 | 25.87 |
| WM-67 | smallest squad, Liga Secunda | ≥ 22 | 22 | 22 | 22 |
| WM-67 | largest squad, Liga Secunda | ≤ 32 | 30.95 | 30.93 | 30.75 |
| WM-115 | goals per match, Liga Secunda | 2.45 to 3.51 | 3.275 | 3.212 | 3.22 |
| WM-115 | home wins, Liga Secunda | 0.39 to 0.48 | 0.4555 | 0.4562 | 0.4599 |
| WM-115 | draws, Liga Secunda | 0.175 to 0.3 | 0.1984 | 0.1976 | 0.1955 |
| WM-115 | away wins, Liga Secunda | 0.26 to 0.37 | 0.3558 | 0.355 | 0.3579 |
| WM-115 | champion points, Liga Secunda | 75 to 100 | 82.62 | 82.43 | 81.9 |
| WM-115 | 20th-place points, Liga Secunda | 12 to 32 | 19.32 | 25.1 | 26.2 |
| WM-116 | club strength sd, Liga Secunda | 0.05 to 0.122 | 0.1012 | 0.0999 | 0.105 |
| WM-142 | league wages / revenue, Liga Secunda | 0.5 to 1 | 0.6562 | 0.6592 | 0.6599 |
| WM-118 | signings per club, Liga Secunda | 3 to 10 | 4.112 | 3.975 | 4.355 |
| WM-119 | richest club revenue / median, Liga Secunda | ≤ 2 | 1.582 | 1.551 | 1.6 |
| WM-143 | popularity sd, Liga Secunda | 11.73 to 63.75 | 28.34 | 25.79 | 26.05 |
| WM-121 | corr(ln M, ln V*), Liga Secunda | ≥ 0.95 | 0.997 | 0.9968 | 0.9969 |
| WM-121 | median \|M / V* − 1\|, Liga Secunda | 0.03 to 0.15 | 0.0753 | 0.0739 | 0.0737 |
| WM-122 | expiries per club, Liga Secunda | 0.4 to 4 | 0.5338 | 0.5367 | 0.57 |
| WM-122 | free agents at the summer window | 40 to 161 | 43.46 | 45.77 | 46.1 |
| WM-143 | AI-to-AI share of the world's purchases | by size | 0.9927 (band 0.971 to 0.994) | 0.989 (band 0.9613 to 0.992) | 0.9825 (band 0.942 to 0.988) |
| WM-142 | median Liga Prima revenue / median Liga Secunda revenue | 1.5 to 4 | 1.653 | 1.629 | 1.622 |
| WM-77 | development spread | 0.06 to 0.14 | 0.0911 | 0.0912 | 0.0908 |
| WM-81 | veteran workload | 0.55 to 0.85 | 0.5638 | 0.5688 | 0.5613 |
| WM-82 | fatigue cost | 0.02 to 0.08 | 0.0548 | 0.0543 | 0.0538 |
| WM-119 | longest run of matchdays below Cr 0, one club | ≤ 76 | 35 | 52 | 31 |
| WM-241 | longest run of matchdays below −Cr 10.0M without a sale, one club | ≤ 8 | 0 | 7 | 0 |
| WM-235 | most valuable clone at a season end, Cr M, lowest season | ≥ 40 | 74.56 | 73.57 | 66.93 |
| WM-235 | most valuable clone at a season end, Cr M, highest season | ≤ 99.9 | 99.9 | 99.9 | 99.9 |
| WM-150 | repeated names | = 0 | 0 | 0 | 0 |
| WM-150 | repeated code and generation | = 0 | 0 | 0 | 0 |
| WM-150 | DNA with two living clones | = 0 | 0 | 0 | 0 |
| WM-150 | repeated shirts in a club | = 0 | 0 | 0 | 0 |
| WM-150 | shirts outside 1–99 or held with no club | = 0 | 0 | 0 | 0 |
| WM-126 | Liga Prima level above its Liga Secunda at matchday 1, lowest season mean of a league | > 0 | 0.1099 | 0.1176 | 0.1266 |
| WM-139 | promoted clubs relegated after their first Liga Prima season | 0.2 to 0.6 | 0.2227 | 0.2284 | 0.2247 |
| WM-139 | promoted clubs' mean place in their first Liga Prima season | 12 to 17.5 | 12.51 | 12.5 | 12.4 |
| WM-139 | entering clubs leaving after their first season | 0 to 0.5 | 0.3661 | 0.3728 | 0.3845 |
| WM-140 | Liga Secunda wins of its league-cup ties against the Liga Prima | 0.15 to 0.4 | 0.3056 | 0.2955 | 0.3056 |
| WM-140 | Calix Victorum titles of the most successful league | by size | 0.3033 (band 0 to 0.6) | 0.41 (band 0 to 0.6833) | 0.59 (band 0 to 0.85) |
| WM-140 | Calix Bellatorum titles of the most successful league | by size | 0.3033 (band 0 to 0.6) | 0.4067 (band 0 to 0.6833) | 0.5633 (band 0 to 0.85) |
| WM-141 | match dates started by the continental clubs' matchday-1 starters aged 24–29 | 0.6 to 0.9 | 0.759 | 0.7629 | 0.7577 |
| WM-225 | coach clones, fewest | by size | 200 (band = 200) | 150 (band = 150) | 100 (band = 100) |
| WM-225 | coach clones, most | by size | 200 (band = 200) | 150 (band = 150) | 100 (band = 100) |
| WM-225 | AI clubs without a manager, most | = 0 | 0 | 0 | 0 |
| WM-225 | coach DNA free at matchday 1, lowest | 0.05 to 1 | 0.4841 | 0.5979 | 0.7209 |
| WM-137 | goalkeepers' DNA free at the season-1 draft and the youth draws, lowest | 0.05 to 1 | 0.1968 | 0.3937 | 0.5958 |
| WM-137 | defenders' DNA free at the season-1 draft and the youth draws, lowest | 0.05 to 1 | 0.3708 | 0.5268 | 0.6835 |
| WM-137 | midfielders' DNA free at the season-1 draft and the youth draws, lowest | 0.05 to 1 | 0.3204 | 0.4875 | 0.6571 |
| WM-137 | forwards' DNA free at the season-1 draft and the youth draws, lowest | 0.05 to 1 | 0.5328 | 0.6472 | 0.7632 |
| WM-225 | coach retirements less the table's expectation, in standard deviations | −3 to 3 | −0.5752 | −1.047 | −0.0529 |
