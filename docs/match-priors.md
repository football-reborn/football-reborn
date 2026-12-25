# Match priors

The tables below are the zone priors of the match chain (WM-151…WM-156): how a ball moves between zones, how often a side keeps it, where shots and goals fall. They are derived figures; the raw events are not in this repository.

## Source and attribution

Pappalardo, L., Cintia, P., Rossi, A., Massucco, E., Ferragina, P., Pedreschi, D., Giannotti, F. "A public data set of spatio-temporal match events in soccer competitions", *Scientific Data* 6, 236 (2019). Data on figshare, collection 4415000, article 7770599, file `events.zip`, licence CC BY 4.0. The derived figures here are shared under the same licence.

The file holds 3,251,294 events of 1,941 matches: the 2017–18 seasons of the Premier League, La Liga, Serie A, the Bundesliga and Ligue 1, the 2018 World Cup and Euro 2016.

## How the figures were derived

- The events were read as a stream, match by match, and sampled every 20 seconds of match time, 285 samples per match. A sample holds the side on the ball and the position of the last on-ball event.
- On-ball events are passes, shots, free kicks and the on-the-ball class. Save attempts and a goalkeeper leaving the line are excluded, because Wyscout places them at the corners of the pitch. Goal kicks are placed in the goalkeeper zone.
- Zones, in the frame of the side on the ball, with `x` from 0 at its own goal to 100: goalkeeper below 6; DF 6–25; DM 25–42; MF 42–58; AM 58–75; FW from 75. Lanes are thirds of `y`, with left below 33.3.
- A step is one 20-second sample to the next, which is why the chain plays three actions a minute.

## Where the ball is

Share of the once-a-minute samples, in percent. The goalkeeper zone holds 4.77%.

| Line | Left | Centre | Right |
| --- | ---: | ---: | ---: |
| FW | 5.83 | 7.84 | 5.88 |
| AM | 8.07 | 4.83 | 7.87 |
| MF | 5.09 | 4.70 | 5.00 |
| DM | 8.08 | 6.56 | 8.10 |
| DF | 4.57 | 8.39 | 4.42 |

## Keeping the ball

Share of steps on which the side on the ball still has it 20 seconds later (WM-152).

| GK | DF | DM | MF | AM | FW |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 0.554 | 0.574 | 0.610 | 0.624 | 0.623 | 0.625 |

## Moving the ball

Next line when the side keeps the ball (WM-153), rows the line it comes from.

| From | GK | DF | DM | MF | AM | FW |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| GK | 0.387 | 0.167 | 0.168 | 0.100 | 0.121 | 0.057 |
| DF | 0.034 | 0.473 | 0.197 | 0.113 | 0.120 | 0.063 |
| DM | 0.011 | 0.097 | 0.396 | 0.165 | 0.211 | 0.120 |
| MF | 0.005 | 0.060 | 0.148 | 0.354 | 0.256 | 0.177 |
| AM | 0.004 | 0.047 | 0.113 | 0.110 | 0.505 | 0.221 |
| FW | 0.004 | 0.046 | 0.100 | 0.073 | 0.111 | 0.667 |

The FW row by the lane the ball comes from (WM-153), from the same samples: 28,393 steps from the centre and 39,481 from the two wide zones (`scripts/g249-measure.ts wyscout`, which gives the table above within 0.004).

| From the FW line | GK | DF | DM | MF | AM | FW |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Centre | 0.004 | 0.043 | 0.094 | 0.054 | 0.057 | 0.747 |
| Wide | 0.004 | 0.046 | 0.108 | 0.082 | 0.148 | 0.613 |

A step counts as kept when the side has the ball at both samples, so a ball lost and won back within the 20 seconds is in these rows: the MF line or deeper is 19.6% of the steps from the centre and 24.0% from the wide zones, and 2.8% and 4.6% of the steps in which the other side has no event in between (the five leagues).

Next lane (WM-153).

| From | Left | Centre | Right |
| --- | ---: | ---: | ---: |
| Left | 0.560 | 0.229 | 0.211 |
| Centre | 0.214 | 0.572 | 0.214 |
| Right | 0.211 | 0.229 | 0.560 |

Line where the side that takes the ball has it, in its own frame (WM-153), rows the line of the side losing it.

| Losing line | GK | DF | DM | MF | AM | FW |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| GK | 0.014 | 0.107 | 0.205 | 0.143 | 0.200 | 0.330 |
| DF | 0.015 | 0.115 | 0.203 | 0.153 | 0.229 | 0.284 |
| DM | 0.037 | 0.220 | 0.288 | 0.167 | 0.190 | 0.098 |
| MF | 0.064 | 0.291 | 0.306 | 0.147 | 0.134 | 0.058 |
| AM | 0.107 | 0.333 | 0.286 | 0.118 | 0.107 | 0.048 |
| FW | 0.200 | 0.278 | 0.238 | 0.127 | 0.114 | 0.043 |

## Shots and goals

Per match, both sides: 23.59 shots, 2.69 goals, conversion 11.0%, 35.9% of shots on target.

| Where the shot is struck | Shots | Share | Conversion | On target |
| --- | ---: | ---: | ---: | ---: |
| FW centre | 14.86 | 63.0% | 15.3% | 39.2% |
| FW wide | 5.46 | 23.1% | 4.7% | 33.5% |
| AM centre | 2.22 | 9.4% | 2.6% | 24.6% |
| AM wide | 0.96 | 4.1% | 1.7% | 24.7% |

Where the ball was 20 seconds before a shot, for the 16 of 23.6 shots a sample finds: FW wide 20.7%, FW centre 5.3%, AM wide 25.0%, AM centre 9.7%, MF wide 10.4%, MF centre 6.4%, DM wide 10.5%, DM centre 4.8%, DF 6.0%, goalkeeper 1.4%. A chance in the chain starts in the AM and FW lines, so its zone is the one where the move opens, and the shot is struck from the box.

| Minutes | 1–15 | 16–30 | 31–45 | 45+ | 46–60 | 61–75 | 76–90 | 90+ |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Share of goals | 12.3% | 15.3% | 14.1% | 1.7% | 16.7% | 17.3% | 17.2% | 5.4% |
| Shots per match | 3.16 | 3.62 | 3.74 | 0.38 | 3.79 | 3.86 | 3.95 | 1.08 |

Shots per sample by the score of the side shooting: two or more behind 0.299, one behind 0.305, level 0.267, one ahead 0.270, two or more ahead 0.297.

Possession over matches has a standard deviation of 7.66 points, with 39.8–65.2% between the 5th and 95th percentile. A share of 7.1% of the matches, 138 of 1,941, ended 0-0.

## Fouls, set pieces and the ball out of play

These figures serve the chain (DEC-41, DEC-45, DEC-46, DEC-47, WM-168…WM-183). They come from a second pass over the same 1,941 matches, with the shootouts left out.

- A foul, an offside, a throw-in, a corner or a goal kick belongs to the side that had the ball at the last pass, shot, free kick or touch before it, at that event's zone line, in that side's frame. A rate per action divides these counts by the 20-second steps the ball spends on that line (the table "Where the ball is"), so it reads on the same steps as WM-152 and WM-153.
- An offside belongs to the zone of the pass that led to it.
- A shot comes from a set piece when the shooting side took a corner, a free kick or a throw-in within the 10 seconds before it, and the other side made no pass, shot or free kick in between.
- Distances are measured on a pitch of 105 × 68 metres; the penalty area is `x` 84 or more and `y` 19–81.

### Per match

| Event | Per match |
| --- | ---: |
| Fouls | 26.30 |
| … against the side with the ball | 16.26 |
| … by the side with the ball | 10.04 |
| Yellow cards (first of a match) | 3.83 |
| Second yellows | 0.085 |
| Direct red cards | 0.090 |
| Free kicks | 29.07 |
| … passed | 23.48 |
| … crossed | 4.45 |
| … shot | 1.14 |
| Penalties | 0.30 |
| Corners | 9.95 |
| Throw-ins | 43.83 |
| Goal kicks | 16.38 |
| Offsides | 4.22 |

A yellow card comes on 15.3% of the fouls of a clone not yet booked and on 6.7% of the fouls of a booked one; a direct red on 0.34% of fouls.

### Rates per action, by line of the side with the ball

| Outcome of the action | DF | DM | MF | AM | FW | Per match |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Foul against the side with the ball | 0.0192 | 0.0627 | 0.0874 | 0.0880 | 0.0414 | 16.26 |
| Foul by the side with the ball | 0.0096 | 0.0232 | 0.0378 | 0.0513 | 0.0604 | 10.04 |
| Offside against the side with the ball | 0.0057 | 0.0109 | 0.0163 | 0.0233 | 0.0171 | 4.03 |
| Throw-in to the side with the ball | 0.0352 | 0.0378 | 0.0331 | 0.0364 | 0.0259 | 9.55 |
| Throw-in to the other side | 0.2071 | 0.1337 | 0.1019 | 0.0934 | 0.0575 | 33.93 |
| Corner to the side with the ball, no shot | 0.0003 | 0.0015 | 0.0036 | 0.0094 | 0.0173 | 1.80 |
| Corner to the other side | 0.0916 | 0.0021 | 0.0001 | 0.0000 | 0.0002 | 6.99 |
| Goal kick to the other side, no shot | 0.0010 | 0.0070 | 0.0180 | 0.0369 | 0.0729 | 7.57 |

The per-match column also counts the goalkeeper zone, where the chain has no contest: 2.3 corners and 2.1 throw-ins to the other side a match start there.

A free kick is taken where the foul was. Penalties per foul against the side with the ball: CFW 34.1%, LFW 7.5%, RFW 6.1%; 95% of penalties follow a foul inside the area. The free kick after an offside is taken by the defending side in its goalkeeper zone 2.4% of the time, DF 57.4%, DM 35.8%, MF 4.0%, AM 0.2%.

A throw-in is taken on the touchline beside the ball: from a wide lane on that side 91–94% of the time, from the centre lane on either side about equally. Line of the throw-in in the thrower's frame, rows the line where the ball went out in the frame of the side that had it; the goalkeeper zone, under 2.5% of each row, is left out:

| Out from | To the other side: DF | DM | MF | AM | FW | To the side with the ball: DF | DM | MF | AM | FW |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| DF | 0.013 | 0.080 | 0.080 | 0.308 | 0.519 | 0.189 | 0.392 | 0.175 | 0.193 | 0.049 |
| DM | 0.053 | 0.205 | 0.192 | 0.456 | 0.093 | 0.035 | 0.339 | 0.232 | 0.288 | 0.105 |
| MF | 0.122 | 0.433 | 0.288 | 0.148 | 0.006 | 0.004 | 0.088 | 0.213 | 0.433 | 0.261 |
| AM | 0.241 | 0.624 | 0.105 | 0.023 | 0.001 | 0.002 | 0.019 | 0.057 | 0.451 | 0.471 |
| FW | 0.601 | 0.291 | 0.042 | 0.030 | 0.013 | 0.016 | 0.083 | 0.075 | 0.183 | 0.641 |

### Free kicks and corners

| Free kicks by line of the kick | Passed | Crossed | Shot | Penalty |
| --- | ---: | ---: | ---: | ---: |
| DF, DM | 99.9% | 0.1% | 0.0% | 0.0% |
| MF | 97.1% | 2.7% | 0.1% | 0.0% |
| AM | 49.3% | 43.6% | 7.1% | 0.0% |
| FW | 6.6% | 56.6% | 25.5% | 11.4% |

| Delivery | Per match | Shot within 10 s | Headed share of those shots | Conversion of those shots | Goals per delivery |
| --- | ---: | ---: | ---: | ---: | ---: |
| Corner | 9.95 | 26.7% | 49.5% | 9.2% | 2.46% |
| Crossed free kick | 4.45 | 21.6% | 52.6% | 10.8% | 2.35% |

When a delivery brings no shot, the attacking side still has the ball 20 seconds later after 53.4% of corners and 45.4% of crossed free kicks, mostly in its AM and FW lines; otherwise the defending side has it, mostly in its DF line.

A direct free kick is scored 6.2% of the time, saved 25.6%, blocked by the wall 33.3% and missed 34.9%; 97% are struck from 20 metres or more. A penalty is scored 72.7% of the time.

### What follows a shot that is not a goal

| Shot | Per match | Goal kick | Corner | Play goes on |
| --- | ---: | ---: | ---: | ---: |
| Saved | 5.87 | 0.6% | 21.0% | 78.4% |
| Missed, off target | 9.51 | 87.4% | 1.2% | 11.4% |
| Missed, blocked | 5.65 | 1.5% | 24.4% | 74.1% |
| Missed, both | 15.16 | 55.4% | 9.8% | 34.8% |

"Play goes on" includes the throw-ins and free kicks that follow, 2–12% of each row.

### Shots off the post or the bar

These figures serve WM-186 and WM-197. A shot hits the post or the bar when Wyscout tags its end with one of the Post tags, 1217–1223. In the 1,941 matches 964 such shots stay out of the goal, 0.497 a match: 2.1% of all shots and 5.2% of the shots off target that are not blocked. Three more go in and count as goals.

What follows is read from the first event that settles it, passing over duels and the keeper's save attempts: the ball goes out (and the restart), play stops, or a side plays the ball first. The positions are in the frame of the side that plays the ball.

| After the shot | Woodwork | Other shots off target |
| --- | ---: | ---: |
| Goal kick | 26.9% | 91.3% |
| Corner | 1.0% | 0.4% |
| Throw-in (19 to the defending side, 3 to the shooting side) | 2.3% | 1.1% |
| Out, with no restart recorded | 0.3% | 0.1% |
| Play stopped: offside of the shooting side 2.0%, foul by it 1.8%, foul by the defending side 0.3%, a whistle 0.2% | 4.3% | 0.2% |
| In play: the shooting side first | 26.3% | 1.9% |
| … with a shot at once | 13.1% | |
| In play: the defending side's outfield players first | 33.7% | 3.0% |
| In play: the defending goalkeeper first | 5.2% | 2.1% |

A ball off the woodwork stays in play 65.2% of the time (629 of 964, standard error 1.5 points): 62.6% after an ordinary shot, 68.8% after a header, 77.0% after a direct free kick and 78.9% after a penalty, these last two on 61 and 19 shots. The first touch comes 3.0 seconds after the shot (median).

- **The shooting side first** (40.4% of the balls in play): a shot 49.6%, a pass 37.4%, a touch 12.2%. It is in its FW line 94.1% of the time and its AM line 3.9%, in the lanes left 21.7%, centre 55.9% and right 22.4%, whatever lane the shot came from.
- **The defending side first** (59.6%): a clearance 42.1%, a pass 31.7%, a touch 10.7%, its goalkeeper 13.3%. Its outfield players play the ball in their DF line 72.3% of the time and inside their six-yard box 22.5%; its goalkeeper inside the box 64% of the time. Lanes left 15.2%, centre 68.8%, right 16.0%.

The rebound struck at once (the shooting side's first touch is a shot) follows 13.1% of the woodwork: 126 shots, 2.5 seconds after it (median). It is scored 25.4% of the time (standard error 3.9), on target 28.7% of the times it is not scored, blocked 19.0% and off the woodwork again 4.0%; 15.9% are headers, and 12.7% come from the player who hit the woodwork. Counting every shot of the shooting side within 10 seconds, 18.3% of the woodwork is followed by one and 23.9% of those are scored. The shooting side scores within 20 seconds after 4.6% of the woodwork (7.0% when the ball stays in play), against 0.2% after the other shots off target.

Twenty seconds after a ball that stays in play, the shooting side has it 53.5% of the time, in its FW line 56.3% and its AM line 20.5% of those; the defending side has it 46.5%, inside its goalkeeper zone 22.6% and its DF line 41.7% of those.

The 66 balls that stop play or go out other than for a goal kick or a corner: 22 throw-ins, 19 of them to the defending side; 19 offsides of the shooting side, all in its FW line; 20 fouls, 17 by the shooting side (14 in its FW line), each followed by the defending side's free kick, and 3 by the defending side, followed by two crossed free kicks and a goal kick, none a penalty; 2 whistles, after which the defending side plays the ball; 3 balls out at the end of a half with no restart. Of the 63 with a side, 57 (90.5%) go to the defending side.

**Who wins the rebound against the sides' strengths.** Each league-season's clubs are fitted with a Poisson model of their goals, a home term and an attack and a defence term per club: attack sd 0.305 and defence sd 0.220 net of sampling noise, correlated 0.65. For a shot in the 1,826 league matches, x is the shooting side's goal rate in that match on the log scale: its attack less the defending side's defence, plus the home term when it plays at home; over the woodwork its sd is 0.437 net of noise. The slopes are on the logit for each unit of x, divided by the reliability of the fitted x (0.80–0.83) to correct for its noise:

| Balls in play | Shots | Shooting side first | Slope | Share at −1 / +1 sd of x |
| --- | ---: | ---: | ---: | ---: |
| Off the woodwork | 589 | 40.6% | 0.21 ± 0.21 | 38.4% / 42.8% |
| Off the woodwork, the keeper's first touches left out | 542 | 44.1% | 0.26 ± 0.22 | 41.3% / 46.9% |
| After a save, the keeper's first touches left out | 5,122 | 35.1% | 0.48 ± 0.08 | 30.6% / 39.6% |

By thirds of x, the shooting side plays the ball off the woodwork first 36.7%, 43.1% and 41.8% of the time. On the difference of overall strength (attack plus defence of each side) the woodwork's slope is −0.03 ± 0.12. The share of the woodwork that stays in play moves with x by 0.31 ± 0.18. After a save the keeper plays the ball first 35.6% of the time, less often against a stronger shooting side (slope −0.25 ± 0.06). A blocked shot gives no comparison: Wyscout records the block as the defending side's first touch.

### Goal kicks

These figures serve WM-187. Of the 31,797 goal kicks, 31,402 carry an end position; for the other 395 Wyscout repeats the placeholder start at a corner of the pitch. A goal kick lands on the line of its end position, in the kicker's frame, and is long when it reaches the MF line or beyond (`x` 42 or more). A team-mate receives it when the kicker's side has the next pass, shot, free kick or on-the-ball event; duels, fouls and interruptions in between are passed over, so a throw-in or a free kick counts for the side that takes it.

| Line where the goal kick lands | GK | DF | DM | MF | AM | FW |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Share of goal kicks | 1.3% | 16.6% | 14.8% | 21.6% | 43.2% | 2.4% |
| A team-mate receives it | 95.6% | 97.6% | 83.3% | 51.0% | 41.2% | 29.8% |

Long goal kicks are 67.3% of the total, and a team-mate receives 43.9% of them and 91.0% of the short ones. When the other side touches a long kick first, it is mostly in the line facing the landing: its MF line for 56% of the kicks that land on the MF line, its DM line for 73% of those on the AM line, its DF line for 70% of those on the FW line.

Between goalkeepers, on each goalkeeper's goal kicks for one club; the 0.3% taken by outfield players are left out:

| Per goalkeeper | Goalkeepers | Mean | Standard deviation | Net of sampling noise | 10th–90th percentile |
| --- | ---: | ---: | ---: | ---: | ---: |
| Long share, 30 goal kicks or more | 170 | 66.9% | 0.189 | 0.18 | 41%–91% |
| Share of the long kicks a team-mate receives, 30 long kicks or more | 147 | 44.2% | 0.068 | 0.044 | 38%–52% |

The net figure takes each goalkeeper's binomial noise out of the variance; splitting each goalkeeper's matches into two halves gives the same values, 0.180 and 0.044. Over the 89 goalkeepers with 100 long kicks or more, the net spread of the share received is 0.029. Across goalkeepers the long share and the share received correlate at −0.28: the goalkeepers who kick long most often see fewer of those kicks reach a team-mate.

### Shots by distance

Non-penalty shots other than direct free kicks, 22.19 a match:

| Distance | Per match | Share | Conversion | On target |
| --- | ---: | ---: | ---: | ---: |
| under 6 m | 0.69 | 3.1% | 51.5% | 66.1% |
| 6–11 m | 3.49 | 15.7% | 21.7% | 46.1% |
| 11–16.5 m | 6.26 | 28.2% | 12.0% | 40.0% |
| 16.5–20 m | 3.00 | 13.5% | 7.0% | 33.6% |
| 20–25 m | 3.26 | 14.7% | 4.0% | 29.2% |
| 25–30 m | 3.41 | 15.4% | 2.2% | 25.9% |
| 30 m or more | 2.08 | 9.4% | 1.7% | 23.1% |
| inside the area | 13.43 | 60.5% | 15.2% | 41.6% |
| outside the area | 8.76 | 39.5% | 3.2% | 26.4% |
| struck from the MF or AM line | 2.79 | 12.5% | 2.0% | — |

Outside the area midfielders strike 55.7% of the shots and score 53.4% of the goals, forwards 30.2% and 39.9%, defenders 14.1% and 6.7% (Wyscout roles).

### Who scores, and from what

Goals by the scorer's Wyscout role: forwards 54.3%, midfielders 31.2%, defenders 11.2%, goalkeepers 0.0%, own goals 3.2%. Wyscout files many wide players as midfielders where the pack makes wingers forwards, so only the defenders' and the own goals' shares compare with the pack's roles.

| Origin of the goal | Share of goals | Defenders' share of these goals |
| --- | ---: | ---: |
| Open play | 67.5% | 5.4% |
| Corners | 10.2% | 46.4% |
| Crossed free kicks | 4.3% | 42.9% |
| Passed free kicks | 1.4% | 11.3% |
| Direct free kicks | 2.6% | 12.4% |
| Penalties | 8.1% | 3.5% |
| Throw-ins | 2.4% | — |
| Goal kicks | 0.3% | — |
| Own goals | 3.2% | — |

Headed shots are 3.60 a match, 15.2% of shots, and 52.6% of them come from corners and free kicks; headed goals are 0.45 a match, 16.7% of goals, 47.6% of them from set pieces. Defenders take 55.2% of the headed shots after a corner, forwards 25.9%, midfielders 19.0%; after a crossed free kick 52.8%, 29.4% and 17.6%.

### Added time

The added time of a half is the time of its last event after the 45th minute. Over the 3,882 regular halves, a least-squares fit gives 1.02 minutes + 0.41 per substitution + 0.19 per card − 0.02 per goal, which returns the means of 1.34 minutes for the first half (1.17 goals, 0.24 substitutions, 1.39 cards) and 3.72 for the second (1.52 goals, 5.47 substitutions, 2.61 cards). Fitted on the first halves alone, where most substitutions follow an injury, a substitution adds 1.08 minutes. The data has no injury event.
