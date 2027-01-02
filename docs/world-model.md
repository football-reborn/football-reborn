# World model — DNA, clones and the league

The numbered rules `WM-n` that `packages/engine` implements and that the balance harness checks. Each rule carries a value, a
unit, the mechanic keys it fixes, the modules that read it and a rationale. The engine keeps every constant below in one module,
`packages/engine/src/constants.ts`, with the rule's id beside it. Changing a value is a calibration, and changing a band is a
recorded `DEC` (P4).

- `node scripts/check-world-model.ts` checks that every rule has a value with a number, a unit and a mechanic, and that the ids are
  unique and ascending. "Used by" names the modules of `packages/engine/src` that cite the rule, or the harness and the game's files.
- "Reference simulation" means a standalone simulation of these rules used to calibrate them. Its figures are those measured when
  the rule was set; the figures in force are the bands and what `make balance` prints.
- Terms: **DNA** is a pack player; the **DNA bank** is the set of all pack players;
  a **clone** is an in-game player derived from one DNA (DEC-3); the **academy** holds clones aged
  14–15; a **window** is a transfer window, made of window days (WM-91); a **matchday** is one round
  of 10 matches in each division; **Cr** is the currency (WM-43).
- Notation: `clamp(x, lo, hi)`; `N(0,1)` a standard normal draw; `U(a, b)` a uniform draw; every
  draw comes from the seeded RNG passed into the engine (P1). `z(x) = (x − mean) / sd` with the
  pack statistics of §1. WM-6, WM-7, WM-8, WM-31, WM-73, WM-79, WM-158, WM-168, WM-178, WM-192, WM-193 and WM-195 read a clone's own
  intangibles on the clones' scale:
  `z(x) = (x − 0.907 × mean) / (0.907 × sd)`, with 0.907 the mean fidelity of WM-2, so the average clone reads 0.
- Match model: goals, ratings, condition and substitutions come from the chain of §24 (DEC-24, DEC-26). WM-25…WM-27 stay as
  the reference the chain must reproduce on the same clubs (WM-163).

## 1. Measured inputs

The statistics the rules were calibrated on: 10,170 DNA and 1,913 clubs. Every rating is an integer 0–255.

| statureScore | GK (P) | DEF (D) | MID (M) | FW (F) | all |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 4.0 | 300 | 891 | 842 | 798 | 2,831 |
| 4.5 | 125 | 458 | 493 | 399 | 1,475 |
| 5.0 | 100 | 368 | 402 | 357 | 1,227 |
| 5.5 | 149 | 558 | 592 | 568 | 1,867 |
| 6.0 | 128 | 356 | 419 | 407 | 1,310 |
| 6.5 | 136 | 361 | 409 | 504 | 1,410 |
| 7.0 | 7 | 14 | 14 | 15 | 50 |
| all | 945 | 3,006 | 3,171 | 3,048 | 10,170 |

Prime decade (count, mean statureScore): 1900s–1940s 558 (4.82–5.29 by decade), 1950s 354 (5.08), 1960s 562 (4.87),
1970s 645 (4.95), 1980s 851 (4.95), 1990s 1,364 (5.10), 2000s 1,747 (5.13), 2010s 2,280 (5.23),
2020s 1,809 (5.10). Age at prime (`primeYear − birthYear`): mean 26.8 GK, 26.2 DEF, 26.1 MID,
25.9 FW; median 26 for every role.

Category means (0–255), outfield DNA:

| statureScore | n | technical | physical | mental | tactical | goalkeeping | intangibles |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 4.0 | 2,531 | 138 | 154 | 154 | 154 | 31 | 148 |
| 5.0 | 1,127 | 165 | 181 | 179 | 178 | 32 | 174 |
| 6.0 | 1,182 | 189 | 204 | 203 | 198 | 34 | 196 |
| 6.5 | 1,274 | 201 | 214 | 216 | 211 | 30 | 209 |
| 7.0 | 43 | 206 | 220 | 228 | 225 | 26 | 225 |

Goalkeepers: goalkeeping 169 at statureScore 4.0 rising to 227 at 6.5.

An outfielder's ten goalkeeping sub-attributes are 7 on 0–255 unless he lists the GK slot at 2 or more, which none does.

Intangible scores used by the rules: growth `G = (professionalism + ambition) / 2` mean 178.2,
sd 34.3; `naturalFitness` mean 184.6, sd 31.3; `professionalism` mean 180.5, sd 34.9; `injuryResistance` mean 170.9,
sd 31.3; `ambition` mean 176.0, sd 35.6 (WM-96).

Positions: 7,950 of the 9,223 outfield DNA have a central `mainPosition` and 1,273 a wide one (LDF 314, RDF 432, LDM 2, LMF 34, RMF 33,
LAM 8, RAM 2, LFW 157, RFW 291); 3,081 DNA (30.3%) list
`otherPositions`. Mean proficiency of listed slots: same line 2.62, adjacent line same side
2.53, adjacent line other side 2.23, two or more lines 1.96, GK ↔ outfield 1.03. DNA with
proficiency ≥ 3 in a wide slot: LDF 163, RDF 293, LMF 62, RMF 57, LAM 268, RAM 256, LFW 490,
RFW 542. Footedness: right 9,428, left 533, both 209.

## 2. Clone creation

### WM-1: Star display
- **Value:** `stars(x) = clamp(ceil(x / 19 + 0.3) / 2, 0.5, 7.0)` for a value `x` of 0–255
- **Unit:** ★ in half-steps
- **Mechanic:** `visible-categories`
- **Used by:** `people.ts`, `views.ts`, `visible.ts`
- **Rationale:** every graded value of a clone reads on this one scale.

### WM-2: Clone fidelity
- **Value:** `F ~ triangular(min 0.80, mode 0.92, max 1.00)`, one draw per clone
- **Unit:** multiplier on every DNA value
- **Mechanic:** `inheritance`
- **Used by:** `clone.ts`, `validate-world.ts`
- **Rationale:** clones are imperfect copies; the mean of 0.907 puts a clone's potential about one half-star (19 points) below its DNA on a 200-point attribute and the worst copies (0.80) a full star below, so clones of DNA with the same statureScore separate.

### WM-3: Per-attribute noise and potential
- **Value:** `potential[a] = clamp(round(DNA[a] × F × (1 + ε_a)), 1, 255)`, `ε_a ~ U(−0.06, +0.06)` per sub-attribute, all 60 sub-attributes
- **Unit:** attribute points (0–255)
- **Mechanic:** `inheritance`, `potential`
- **Used by:** `clone.ts`
- **Rationale:** ±6% is about ±0.6 half-star on a 5★ attribute, enough that two clones of one DNA differ in shape while staying recognisable; a single attribute can exceed its DNA value by up to 6%.

### WM-4: Intangibles stay fixed
- **Value:** `current[a] = potential[a]` for the 10 Intangibles sub-attributes at every age (age factor 1.00)
- **Unit:** attribute points
- **Mechanic:** `inheritance`, `growth`
- **Used by:** `ageing.ts`
- **Rationale:** Intangibles describe temperament and durability; they drive growth, decline and injuries (WM-6…WM-8, WM-31) instead of ageing themselves.

## 3. Age and development

### WM-5: Age curves per category
- **Value:** factor by age per category, linear between the points:

  | category | factor at 16 | plateau (factor 1.00) | decline per year after the plateau |
  | --- | ---: | ---: | ---: |
  | physical | 0.70 | 23–27 | 0.030 |
  | technical | 0.65 | 25–29 | 0.020 |
  | mental | 0.60 | 27–32 | 0.012 |
  | tactical | 0.55 | 27–32 | 0.012 |
  | goalkeeping | 0.60 | 27–32 | 0.020 |

  `factor = min(rising, declining)`: `rising = min(1.00, f16 + (1 − f16) × (age + devShift + growthYears − primeShift − 16) / (plateauStart − 16))`, floor 0.40 (ages 14–15 extrapolate the same line); `declining = 1 − decline × declineMult × max(0, age − declineDelay − longevityShift − plateauEnd)`, floor 0.30; for seven sub-attributes the declining line also starts the WM-190 years spared later. `primeShift` (WM-188) and `longevityShift` (WM-189) are fixed at creation; `growthYears` (WM-71) and `declineDelay` (WM-72) start at 0 and change after every matchday (WM-74). `age` is the curve age of WM-123, which advances by 1/38 of a year after each matchday and reaches the next whole age at the last one; `current` is recomputed after every matchday.
- **Unit:** multiplier on `potential × R` per sub-attribute; age in years, fractional within a season (WM-123)
- **Mechanic:** `age-curve`
- **Used by:** `ageing.ts`, `clone.ts`, `types.ts`, `visible.ts`
- **Rationale:** outfield players peak at 25–27 (Dendir 2016, [S8]). The earlier peak of forwards (about 25, against 27 for defenders [S8]) is not modelled. The goalkeeping plateau sits later because the GK prime age in the pack is the oldest (26.8 vs 25.9–26.2). The development offsets move a clone along its own curve: a young regular reaches the plateau sooner, an unused one later, a veteran who keeps playing declines later; neither lifts the factor above 1.00, so the ceiling stays `potential × R`.

### WM-6: Realisation driven by growth intangibles
- **Value:** `R = clamp(0.93 + 0.03 × z(G) + 0.025 × N(0,1), 0.82, 1.00)`, drawn once at creation; `G` from the clone's own `potential`, `z(G)` on the clones' scale (Notation) with mean 178.2 and sd 34.3; `current[a] = clamp(round(potential[a] × R × factor), 1, 255)`
- **Unit:** share of potential reached at the plateau
- **Mechanic:** `growth`, `potential`
- **Used by:** `ageing.ts`, `clone.ts`, `validate-world.ts`
- **Rationale:** Mean peak = DNA × 0.907 × 0.93 ≈ 0.84 × DNA.

### WM-7: Development shift
- **Value:** `devShift = clamp(0.5 × z(G), −1, +1)` years, `z(G)` as in WM-6, added to the age on the rising part of every curve
- **Unit:** years
- **Mechanic:** `growth`
- **Used by:** `clone.ts`, `validate-world.ts`
- **Rationale:** high growth intangibles bring a clone to its plateau up to a season earlier, so the youth draft rewards reading the hidden temperament in how fast a young clone's stars rise (WM-11).

### WM-8: Decline multiplier
- **Value:** `declineMult = clamp(1 − 0.3 × z(naturalFitness) − 0.15 × z(professionalism), 0.5, 1.5)`, `z` on the clones' scale (Notation), `naturalFitness` with mean 184.6 and sd 31.3, `professionalism` with mean 180.5 and sd 34.9
- **Unit:** multiplier on every decline rate of WM-5
- **Mechanic:** `decline`
- **Used by:** `clone.ts`, `fatigue.ts`, `validate-world.ts`
- **Rationale:** natural fitness governs how a body holds up over the years; ±1 sd changes the decline rate by ±30%. Professionalism adds a smaller share.

## 4. What the player sees (P3)

### WM-9: Visible and hidden values
- **Value:** 5 visible categories (Technical, Physical, Mental, Tactical, Goalkeeping), each shown as `stars(mean of its 10 current sub-attributes)`, plus the 50 visible sub-attributes as stars on the player card and proficiency per slot as one of four words, the band of its 0–255 value (WM-20); also visible: the condition 0–100 (WM-79), the rating of each match (WM-68), the season's starts, goals and average rating, career starts and goals, the contract (WM-83), the market value (WM-107), the transfer-list flag (WM-95), every club's popularity in stars, capacity, budget and ledger (WM-87, WM-104, WM-105), each clone's popularity in stars on its card (WM-242) and the other party's offers in a negotiation; hidden: the 10 Intangibles, `statureScore`, `F`, `R`, `devShift`, `declineMult`, `growthYears`, `declineDelay`, `primeShift`, `longevityShift` (WM-188, WM-189), match experience and E30 (WM-69, WM-71, WM-72, WM-190), every `potential` value, the fundamental value `V*` (WM-106), reservation prices and wages (WM-94, WM-97) and AI limits (WM-108, WM-110); the one exception is the user's own club's WM-108 wage room, shown on Finances as a guide
- **Unit:** count of categories (5 visible, 1 hidden)
- **Mechanic:** `visible-categories`
- **Used by:** `positions.ts`, `views.ts`, `visible.ts`
- **Rationale:** P3 forbids a single overall and hides the Intangibles; the user reads clones across several dimensions and infers temperament from how they develop: stars that rise faster or slower than playing time and age explain (WM-11). Condition is a state and ratings are performance records, not ability aggregates, so they are shown; no list sorts clones by either. Money figures are economic facts that P3 allows; `V*` is a function of `draftScore`, an ability aggregate, so the user reads the market value that follows it.

### WM-10: AI reads no hidden value
- **Value:** AI clubs (draft, transfers, lineups, sliders) decide on current sub-attributes, proficiency, age, condition, ratings, contracts, market values, budgets, the popularity of clubs and clones (WM-104, WM-242); never on Intangibles, `statureScore`, `F`, `R`, `devShift`, `declineMult`, `growthYears`, `declineDelay`, `primeShift`, `longevityShift`, match experience, E30 or `potential`. Every AI choice between equal scores goes to the lower clone id: season-1 draft, youth draft, signings, negotiation targets, renewals, upkeep, releases. A clone's own answers in personal terms (WM-97), and its refusal of a club as the club approaches it, read its ambition: they are the clone's choices, not a club's. An AI club's transfer list, bids, loan list and asking price read whether a clone is unsettled (WM-97), a state the user sees too, which depends on its ambition. `draftScore = slotValue(clone, mainPosition)` at age ≥ 22 and `0.5 × (slotValue now + slotValue projected)` at age ≤ 21, the projected values those of WM-11
- **Unit:** slot value in attribute points (WM-21)
- **Mechanic:** `draft-by-role`, `youth-draft`, `ai-transfers`
- **Used by:** `ai/draft.ts`, `ai/market.ts`, `ai/transfers.ts`, `contracts.ts` and 1 more
- **Rationale:** the AI reads what the player card shows, at full 0–255 precision instead of half-stars, so the hidden values decide how a clone turns out for AI and user alike.

### WM-11: Youth uncertainty
- **Value:** no projected peak: the engine holds no range or centre of a young clone's peak and draws no projection. For a clone aged ≤ 21 the AI expects each visible category to grow by `1 / f`, `f` the WM-5 factor at the clone's age with no shift (`devShift`, `growthYears`, `primeShift` all 0); a projected sub-attribute is `current[a] / f` of its category, at most 255, and an Intangible is unchanged; from 22 the projected values are the current values
- **Unit:** multiplier on the current values; attribute points
- **Mechanic:** `youth-uncertainty`
- **Used by:** `ai/draft.ts`, `visible.ts`
- **Rationale:** the terminal shows what a clone can do today and nothing of what it will become, so a young clone is a bet for the user and the AI alike (setting §13). The AI reads the WM-5 curve of an average clone, which anyone can know, against the current values the card shows; a clone that develops early or late, or has played more than its age suggests, is misjudged as the user may misjudge it.

## 5. Season-1 world

### WM-12: Pool size
- **Value:** 600 clones = quota × 20 clubs × 1.2 per role: 72 GK, 192 DEF, 192 MID, 144 FW; 500 are drafted and 100 start as free agents; in the four-league world the pool is quota × 160 clubs × 1.2 = 4,800 clones (576 GK, 1,536 DEF, 1,536 MID, 1,152 FW), of which 4,000 are drafted; in a world of WM-248 the pool is quota × its clubs × 1.2: 1,200 clones for 40 clubs, 1,800 for 60, 2,400 for 80, 3,600 for 120
- **Unit:** clones
- **Mechanic:** `pool-size`, `free-agency`
- **Used by:** `career.ts`, `draft.ts`, `world.ts`
- **Rationale:** a 20% surplus lets the last picks of the draft still choose, and gives the first summer window a free-agent market.

### WM-13: Pool age mix
- **Value:** youth 18–23 40%, prime 24–29 40%, veterans 30–34 20%; whole-year ages uniform within each band; mean 25.2
- **Unit:** share of the pool
- **Mechanic:** `pool-age-mix`
- **Used by:** `career.ts`, `world.ts`
- **Rationale:** The veterans retire within about five seasons (WM-36), so the youth share has to be large enough to replace them; with this mix and the seeded academy (WM-15) the reference simulation keeps league strength between −0.043 and +0.043 log units of season 1 over 30 seasons (WM-67).

### WM-14: Stature weights and uniqueness
- **Value:** weight 1.0 for every statureScore 4.0–7.0; DNA drawn without replacement per role; at most one living clone per DNA at any time; a DNA is a person (DEC-58), whose player profile holds the role, the stature and the ratings, so a person has at most one living clone; in the four-league world a person with a coach profile can live as a coach clone (WM-222, DEC-71), and a player clone and a coach clone count together: no draw of either takes a person who lives as one
- **Unit:** relative sampling weight
- **Mechanic:** `pool-stature-weights`
- **Used by:** `career.ts`, `generate.ts`, `harness-policy.ts`, `types.ts` and 4 more
- **Rationale:** the bank's own distribution (§1) already forms a pyramid, 28% at 4.0 against 14% at 6.5 and 0.5% at 7.0, so a uniform draw yields about 3 Olympus-level DNA per 600-clone pool; spread comes from WM-2…WM-8 and the draft.

### WM-15: Squad quota and academy seed
- **Value:** each club drafts exactly 3 GK, 8 DEF, 8 MID and 6 FW (25); the world also seeds two academy cohorts of 40 clones aged 14 and 15, drafted in one random club order with the WM-38 AI choice for every club, the user's included; in the four-league world each league seeds two cohorts of 80 (WM-37) in one random order of its 40 clubs
- **Unit:** clones per club
- **Mechanic:** `squad-quota`, `youth-intake`
- **Used by:** `ai/loans.ts`, `ai/market.ts`, `career.ts`, `draft.ts` and 3 more
- **Rationale:** architecture §5 quotas; the first youth intake turns 16 in season 4, so without the seeded academy no clone would join the eligible squads in seasons 2 and 3.

### WM-16: Draft by role
- **Value:** before the draft every club holds 18 clones, 2 GK, 6 DEF, 6 MID and 4 FW: in the four-league world its ex-players first (WM-144), then every place still open takes a clone of its role drawn at random among the pool's free clones aged 16 or more, one uniform per place from the `'fill'` stream, clubs in ascending id and roles in the order GK, DEF, MID, FW; the fixture's 20 clubs take all 18 from the pool; the draft then runs 7 rounds by role, GK, DEF, DEF, MID, MID, FW, FW, and in each round every club picks one clone of the round's role among the free clones of that role aged 16 or more; the `'draft'` stream shuffles the club order once, and every round is a snake over it (1→20 in the 1st round, 20→1 in the 2nd, …), in the four-league world over WM-126's tiers; on its turn an AI club takes the clone with the highest `draftScore` (WM-10), ties to the lower clone id; on the user's turns the user picks any of them, or takes the AI choice for that pick (auto-pick) or for every remaining pick (auto-complete); after the 7th round every club holds its 25 (WM-15) and the rest become free agents
- **Unit:** clones per club
- **Mechanic:** `draft-by-role`, `free-agency`
- **Used by:** `ai/draft.ts`, `career.ts`, `commands.ts`, `draft.ts` and 4 more
- **Rationale:** DEC-64. The user sees the 18 he already has before he picks, and each pick is one choice among the clones of one role. The 18 drawn at random give each club a random share of the pool's talent, and the 7 picks add the rest of the spread between clubs; the snake gives the club that picks last in one round the first pick of the next. The user builds part of his first squad by choice, as in every later youth draft (WM-38); auto-complete gives the same squad the AI would draft, which is what the balance harness plays.

### WM-17: Club strength spread band
- **Value:** standard deviation of club strength `s` across the 20 clubs at matchday 1 of season 1 between 0.050 and 0.100; `s = ln(O / Ō) + ln(Rs / R̄s)` with O and Rs from WM-23, and Ō and R̄s the means over the 20 clubs' auto-lineups at matchday 1 of the season, every condition at 100, fixed for that season; the formation choice behind those lineups (WM-24) measures `s` against the means of every club's 4-4-2 auto-lineup
- **Unit:** log-strength units
- **Mechanic:** `band-club-strength-spread`
- **Used by:** `ai/market.ts`, `career.ts`, `commands.ts`, `cups.ts` and 6 more
- **Rationale:** WM-116 applies the same band to every season of a 30-season run.

## 6. Positions and lineups

### WM-18: Formations
- **Value:** 25 formations, slots left to right per line, each a goalkeeper and 10 outfield slots of the 16 slot types (DF, DM, MF, AM, FW × L, C, R, and the libero LIB behind the defence), a central slot holding two or three clones where the shape asks; the order of the table is the order of `FORMATION_IDS`, of WM-24's ties and of WM-227's draw, and a formation added later goes at its end:

  | formation | also called | slots after GK |
  | --- | --- | --- |
  | 4-4-2 | — | LDF CDF CDF RDF · LMF CMF CMF RMF · CFW CFW |
  | 4-3-3 | — | LDF CDF CDF RDF · CDM CMF CMF · LFW CFW RFW |
  | 4-2-3-1 | — | LDF CDF CDF RDF · CDM CDM · LAM CAM RAM · CFW |
  | 4-1-2-1-2 | diamond | LDF CDF CDF RDF · CDM · CMF CMF · CAM · CFW CFW |
  | 3-5-2 | — | CDF CDF CDF · LMF CDM CMF CMF RMF · CFW CFW |
  | 5-3-2 | — | LDF CDF CDF CDF RDF · CMF CMF CMF · CFW CFW |
  | 4-4-1-1 | — | LDF CDF CDF RDF · LMF CMF CMF RMF · CAM · CFW |
  | 4-1-4-1 | — | LDF CDF CDF RDF · CDM · LMF CMF CMF RMF · CFW |
  | 4-5-1 | — | LDF CDF CDF RDF · LMF CMF CMF CMF RMF · CFW |
  | 4-3-1-2 | — | LDF CDF CDF RDF · CMF CMF CMF · CAM · CFW CFW |
  | 4-3-2-1 | Christmas tree | LDF CDF CDF RDF · CDM CMF CMF · CAM CAM · CFW |
  | 4-2-2-2 | box | LDF CDF CDF RDF · CDM CDM · CAM CAM · CFW CFW |
  | 4-6-0 | false nine | LDF CDF CDF RDF · CDM CMF CMF · LAM CAM RAM |
  | 3-4-3 | — | CDF CDF CDF · LMF CMF CMF RMF · LFW CFW RFW |
  | 3-4-2-1 | — | CDF CDF CDF · LMF CMF CMF RMF · CAM CAM · CFW |
  | 3-4-1-2 | — | CDF CDF CDF · LMF CMF CMF RMF · CAM · CFW CFW |
  | 3-3-1-3 | — | CDF CDF CDF · LMF CDM RMF · CAM · LFW CFW RFW |
  | 5-4-1 | — | LDF CDF CDF CDF RDF · LMF CMF CMF RMF · CFW |
  | 2-3-5 | pyramid | CDF CDF · LMF CMF RMF · LFW CFW CFW CFW RFW |
  | 3-2-2-3 | WM | CDF CDF CDF · CDM CDM · CAM CAM · LFW CFW RFW |
  | 2-3-2-3 | Metodo | CDF CDF · LMF CDM RMF · CMF CMF · LFW CFW RFW |
  | 4-2-4 | — | LDF CDF CDF RDF · CMF CMF · LFW CFW CFW RFW |
  | 1-3-3-3 | Catenaccio | LIB · LDF CDF RDF · CDM CMF CMF · LFW CFW RFW |
  | 1-3-3-1-2 | Zona mista | LIB · LDF CDF RDF · CMF CMF CMF · CAM · CFW CFW |
  | 1-2-5-2 | 3-5-2 with libero | LIB · CDF CDF · LMF CDM CMF CMF RMF · CFW CFW |

  The libero, LIB, plays on the DF line in the centre lane: the chain places him in the DF line's centre zone with the CDF slots (WM-151), and he differs from a centre-back by his weights (WM-22) and his proficiency (WM-19).
- **Unit:** formations of 11 slots
- **Mechanic:** `formations`
- **Used by:** `ai/loans.ts`, `ai/market.ts`, `chain.ts`, `coach.ts` and 13 more
- **Rationale:** the six first rows are the shapes a central-heavy bank can fill; in the reference simulation no formation of the six is the best choice for more than 38.9% of clubs (WM-66). A slot sits in a zone by its line and lane (WM-151), never by its place in the row: the Metodo's two mezzali share the MF line with the wing-halves, and the 4-6-0's FW zones are covered by its AM slots at one step, as every empty line is.

### WM-19: Proficiency per slot (DEC-6 fallback)
- **Value:** 4 for `mainPosition`; the listed value for an `otherPositions` slot; otherwise 1 between GK and any outfield slot, 2 on the same line, 2 on the adjacent line on the same side, 1 elsewhere; a fallback of 2 into a side slot (L or R) becomes 3 when the clone's foot matches that side (`both` matches both). The libero slot LIB, when not listed, is 1 step below the clone's level at CDF and never below 1: 3 for a centre-back, 1 for a holding midfielder. The runtime pack lists LIB at 4 for an outfield legend whose `playingStyle` or `career` calls him a sweeper or a libero, a sweeper-keeper excluded (`LIBERO_PROSE` in `packages/contract`), or whose `otherPositions` say so. `WM19 = { …, libero: { from: CDF, step: 1 } }`
- **Unit:** proficiency level 1–4, read on 0–255 as WM-20's value
- **Mechanic:** `proficiency`
- **Used by:** `positions.ts`, `queries.ts`, `views.ts`
- **Rationale:** an unlisted slot sits at or below 2; the footedness step makes left-footed clones valuable on the left, where the bank is short.

### WM-20: Proficiency factor
- **Value:** level 4 → 1.00, 3 → 0.96, 2 → 0.90, 1 → 0.75; a slot's proficiency is a value 0–255, a level L giving 85 × (L − 1): Awkward 0, Competent 85, Accomplished 170, Natural 255; the factor of a value lies on the straight line between the factors of the levels around it; a slot below level 4 can move from its level's value by what the clone learns there (WM-193) and from its factor by its versatility on a slot its legend does not list (WM-192). The value is shown as the word of its band: Awkward below 85, Competent from 85, Accomplished from 170, Natural at 255
- **Unit:** multiplier on a clone's phase ratings in that slot; proficiency value 0–255
- **Mechanic:** `proficiency`, `phase-strength`
- **Used by:** `derived.ts`, `lineup.ts`, `positions.ts`, `strength.ts` and 1 more
- **Rationale:** a Competent fill costs 10%, about a half-star; an Awkward one costs a quarter, and auto-lineup avoids it whenever its candidates can fill the formation without it (WM-24). Every rule that reads the factor (WM-21, WM-22, WM-152, WM-155) reads it with WM-192 and WM-193 applied. The value is not shown, because its speed reads roleLearning, an Intangible (WM-9); P7's stars give way to the four words, a recorded exception.

### WM-21: Phase ratings and slot value
- **Value:** each phase rating is a weighted mean of current sub-attributes:

  | phase | sub-attribute weights |
  | --- | --- |
  | attack | finishing 3, offTheBall 2, composure 2, dribbling 1, ballControl 1, acceleration 1, pace 1, heading 1, longShots 1, decisions 1, agility 1, balance 1 |
  | midfield | shortPassing 3, vision 2, ballControl 2, decisions 2, thinkingSpeed 1, longPassing 1, workRate 1, stamina 1, positioning 1, dribbling 1 |
  | defence | marking 2, tackling 2, positioning 2, anticipation 2, concentration 1, strength 1, heading 1, sliding 1, pace 1, elevation 1, communication 1, gameReading 1 |
  | goalkeeping | reflexes 2, shotStopping 2, gkPositioning 2, handling 1, parrying 1, oneOnOnes 1, aerialCommand 1, concentration 1, composure 1, reactions 1, sweeping 1 |

  `slotValue(clone, slot) = Σ_phase w[slot][phase] × phaseRating / Σ_phase w[slot][phase] × proficiencyFactor`
- **Unit:** attribute points (0–255)
- **Mechanic:** `phase-strength`, `auto-lineup`
- **Used by:** `queries.ts`, `strength.ts`
- **Rationale:** the engine reads sub-attributes, not the derived categories, and each phase uses the skills that decide it on the pitch.

### WM-22: Slot weights and line count
- **Value:** weights per slot [attack, midfield, defence, goalkeeping]: GK [0, 0, 0, 1]; LIB [0.1, 0.5, 1, 0]; CDF [0.05, 0.2, 1, 0]; LDF/RDF [0.4, 0.35, 0.8, 0]; CDM [0.1, 0.8, 0.6, 0]; LDM/RDM [0.15, 0.8, 0.5, 0]; CMF [0.3, 1, 0.3, 0]; LMF/RMF [0.7, 0.8, 0.2, 0]; CAM [0.8, 0.6, 0.05, 0]; LAM/RAM [1.1, 0.4, 0.05, 0]; CFW [1, 0.15, 0, 0]; LFW/RFW [1.1, 0.3, 0.05, 0]. Team phase `P = (Σ w × phaseRating × proficiencyFactor / Σ w) × (Σ w / Σ w of 4-4-2)^0.6`, the goalkeeping phase from the GK alone
- **Unit:** dimensionless weights; exponent 0.6
- **Mechanic:** `phase-strength`, `formations`
- **Used by:** `chain.ts`, `season.ts`, `strength.ts`
- **Rationale:** the line-count term makes a back five defend more and attack less than a back four; the extra attack weight of wide slots offsets the proficiency they usually cost, which keeps formation choice open (WM-66).

### WM-23: Offence and resistance
- **Value:** `O = 0.6 × attack + 0.4 × midfield`; `Rs = 0.5 × defence + 0.3 × goalkeeping + 0.2 × midfield`
- **Unit:** attribute points
- **Mechanic:** `phase-strength`, `goal-rate`
- **Used by:** `ai/market.ts`, `chain.ts`, `strength.ts`
- **Rationale:** midfield feeds both ends; the goalkeeper carries 30% of the resistance, so a weak GK is felt without dominating.

### WM-24: Auto-lineup
- **Value:** an automatic lineup (the user's auto-pick, simulate-to, AI clubs, and the user's club under the harness, WM-114) is legal when it holds 11 distinct eligible clones of the club (age ≥ 16, not injured, not in the academy); when fewer than 11 eligible clones are uninjured, uninjured academy clones complete it, as many as the open places (11 minus the uninjured eligible clones) and never more, highest `draftScore` first (ties to the lower clone id). A lineup the user sets may hold any uninjured clone of his club, academy clones included, in the eleven and on the bench (WM-180), at any time and in every competition; a suspended clone stays out (WM-179). Any clone may fill any slot, the goalkeeper slot included, where an outfield clone plays with proficiency 1 (WM-19) and its own goalkeeping sub-attributes. Auto-lineup: for each formation the 11 slots get, of the assignments with the fewest slots filled Awkward (a proficiency value below 85, the band the Squad shows in red, WM-20), the one maximising `Σ slotValue × matchFactor` (WM-80; optimal assignment, Hungarian method, each Awkward cell of its matrix lowered by more than any lineup's total), so an automatic lineup fields a clone Awkward only when its candidates cannot fill the formation without one; the club plays the formation with the highest `s` (WM-17), each formation's `s` raised by `2 × 0.006 × fam / 255` for the club's familiarity with it (WM-254); ties between formations go to the one listed first in WM-18; the assignment takes candidates in ascending clone id. AI clubs apply the WM-75 policy on top; the user's auto-pick applies it when its rotation option is on. The user's formation is his choice on Tactics: his auto-pick fills the formation he holds and never changes it (with no eleven set yet it fills the formation WM-228 picks), and names the WM-180 bench, the 3 starters highest on current leadership as captains (WM-194) and the takers' lists (WM-173). A formation he sets carries his eleven onto its slots, nobody dropped and no slot left empty, even out of role: each starter whose slot type the new formation has keeps it, the earlier slot first, and each other starter, in his old slot's order, takes the free slot nearest his old one, 2 per line apart plus 1 per side apart, ties to the slot listed first; his captains and bench stay. The same rule carries a followed match's places onto a formation picked at a stop (WM-160). His eleven, bench of 7, 3 captains and takers' lists are always full: a new career starts from the auto-pick's lineup at the end of the draft, and after every command and at each matchday after WM-185's signings, a starter who left the club, is injured or suspended gives his slot to the clone of the club, the bench included, highest there on `slotValue × match factor` among those who fill it Competent or better, an Awkward one only when none is left, ties to the lower id; the bench, the captains and the takers' lists keep their clones who can stay and are completed in the auto-pick's order. Only a club with fewer than 11 fit has a hole, which WM-185 fills. On the day of his cup match (WM-262) his lineup is made full the same way for the cup, so a clone the cup refuses (a cup suspension, an injury from Sunday's league match) gives his place and the formation stays, and the lineup he leaves after the match is the one he finds for the league (WM-263); only a lineup still illegal for the cup gives way to the auto-lineup. Each place this fill gives in the user's eleven is recorded: the next league matchday (1 in the summer window, 20 in the winter window, the date's matchday + 1 on a cup day, 39 after the last), the clone who left the eleven, why (left the club, injured, suspended in the competition the fill reads) and the clone who took the place; recording a place drops the records of another matchday and those whose taker is out of the eleven, and nothing is recorded under the harness or with the lineup left to his manager (WM-257), who chooses the eleven. Home lists the records of the next matchday whose taker is still in the eleven, and the record changes no choice. An AI club with a manager plays his formation within WM-228's margin of the highest `s`. The lineup opens the match; a substitution changes who plays a slot (WM-161, WM-162) and never the formation
- **Unit:** 11 clones, one formation
- **Mechanic:** `auto-lineup`, `formations`
- **Used by:** `ai/market.ts`, `api.ts`, `career.ts`, `chain.ts` and 17 more
- **Rationale:** an exact assignment gives one lineup per squad state, which keeps results reproducible (P1) and makes the user's "auto-pick" match the AI's. Academy clones fill a lineup only when injuries leave fewer than 11 eligible clones, which in a squad of 22 (WM-41) takes 12 injured at once; a club always fields 11. Automatic lineups take them by `draftScore` so that one squad state gives one lineup.

## 7. Match

### WM-25: Goal rates
- **Value:** the reference of the chain (WM-163), measured beside every match and never drawn from: `λ_home = 1.40 × ((O_home / Ō) / (Rs_away / R̄s))^6`, `λ_away = 1.12 × ((O_away / Ō) / (Rs_home / R̄s))^6`; O and Rs come from the phase ratings of the lineup that plays, each starter's multiplied by its match factor (WM-80), with WM-22's line-count term at the reference's own exponent 0.2 instead of 0.6; `Ō` and `R̄s` are the means of O and Rs over the 20 clubs' auto-lineups of the same matchday (WM-24 with the WM-75 policy, at the matchday's injuries and condition, each starter at its match factor, the line-count term at 0.2); the user's club counts through its auto-lineup, not the lineup it fields; slider multipliers (WM-56) apply after. The club strength `s` (WM-17), the formation choice (WM-24), the chain's team term (WM-152) and WM-64 keep WM-22's 0.6 and the matchday-1 means. `WM25 = { home: 1.40, away: 1.12, exponent: 6, lineExp: 0.2 }`
- **Unit:** expected goals per side per match
- **Mechanic:** `goal-rate`
- **Used by:** `chain.ts`, `lineup.ts`, `odds.ts`, `season.ts` and 1 more
- **Rationale:** an average-vs-average match gives 2.52 goals; the league mean is higher (2.96 on the clubs of the reference simulation) because the rate is convex in strength. Exponent 6 converts the club spread of WM-17 into the real points spread: champion 84.8 and 20th 22.7 points in the reference simulation, where the chain of §24 plays the matches (§13). Rotation and fatigue (WM-75, WM-78…WM-80) make a club's strength vary from match to match, and a steeper exponent would turn that variation into more goals.

### WM-26: Home advantage
- **Value:** 1.25 (`1.40 / 1.12`)
- **Unit:** ratio of home to away expected goals at equal strength
- **Mechanic:** `home-advantage`
- **Used by:** `harness/bands.ts`, `harness/metrics.ts`
- **Rationale:** gives 44.0% home wins, 23.6% draws and 32.5% away wins on the clubs of the reference simulation, inside the real 39–48 / 21–30 / 26–36% bands (WM-60).

### WM-27: Goals drawn
- **Value:** the reference of the chain (WM-163), which gives the odds of a home win, a draw and an away win from `λ_home` and `λ_away`: a shared count `Z` is drawn from Poisson(`κ`) with `κ = 0.12 × min(λ_home, λ_away)`; home goals are Poisson(`λ_home − κ`) + `Z` and away goals Poisson(`λ_away − κ`) + `Z` (a bivariate Poisson), so expected goals stay `λ_home` and `λ_away`; 3 draws per match, shared count first
- **Unit:** goals
- **Mechanic:** `goal-rate`
- **Used by:** `board.ts`, `club-popularity.ts`, `odds.ts`
- **Rationale:** independent Poisson draws give too few draws for football; a shared count, the bivariate Poisson model of [S23], correlates the two scores and leaves the expected goals unchanged. With rates 1.40 and 1.12 it gives 28.4% draws and 9.2% 0-0 at equal strength, against 26.6% and 8.0% for independent draws, and the strength spread moves the league totals to the §13 reference values (23.3% draws, 8.7% 0-0). The share 0.12 keeps the season-1 0-0 share inside WM-61.

### WM-28: Scorers
- **Value:** each chance goes to a clone on the pitch with probability ∝ `slotW × ((2 × finishing + offTheBall + heading) / 4 / 255)^1` × its freshness to the power of WM-203's `choice`, × 1 for the clones of the lane of the chance (WM-155), so the lane weighs nothing; `slotW`: CFW 0.85, LFW/RFW 0.8, CAM 0.75, LAM/RAM 0.75, LMF/RMF 0.3, CMF 0.25, CDM 0.12, LDM/RDM 0.12, LIB 0.1, CDF 0.08, LDF/RDF 0.06, GK 0; 3% of goals are own goals, never counted in a clone's goals: the chance ends with a cross or a pass that a clone of the side that concedes turns into his own net. An own goal stores no shooter; its maker is the clone of the scoring side who played the cross or the pass, and its author, named with the own-goal mark "(o.g.)" wherever the match's scorers are listed, is the clone of the conceding side who covers the zone facing the FW zone of the chance's lane (the centre for a header, a cross or a corner): the clone contested for the chance when he covers it, else the one of WM-151's clones covering that zone whose turn it is at that minute, never the keeper. The author is chosen with no draw. A penalty and a direct free kick go to their taker (WM-173), and a set-piece header and a long shot to the shooter drawn by WM-172 and WM-177. The season's top-scorer award goes to every clone tied on the highest goal count
- **Unit:** relative weight; own-goal share 0.03
- **Mechanic:** `scorer-weights`
- **Used by:** `chain.ts`, `cups.ts`, `history.ts`, `standings.ts` and 2 more
- **Rationale:** forwards score most goals and defenders mostly from headers. Over 100 harness seasons with WM-198 and WM-199 a club's top scorer has 27.2%, its top two 45.3% and the league's top scorer 29.8 goals (WM-202); the lower defenders' weights keep their share of goals within WM-182 once the forwards' weights are flatter. Serie A shares the capocannoniere title between tied players. An own goal comes from a cross or a pass, turned in by a clone of the side that concedes.

## 8. Injuries

### WM-29: Match injury draw
- **Value:** each clone, once, on entering the match, at its condition at that moment: `p = 0.025 × ageMult × resistMult × conditionMult × sliderMult × (90 − minute) / 90` (WM-31, WM-80, WM-56), with `minute` 0 for a starter; the injury falls on a minute drawn uniformly from the minutes left, and the clone leaves at once (WM-161, WM-162). In the chain WM-178 replaces this draw and keeps its count per match
- **Unit:** probability per clone per match
- **Mechanic:** `injury-model`
- **Used by:** `fatigue.ts`, `match.ts`, `tactics.ts`
- **Rationale:** UEFA's elite study measures 27.5 match injuries per 1000 match hours, about 0.04 per player-match [S6]; only injuries that cost at least one matchday are drawn. One draw per clone keeps WM-65 as it was, and the minutes left scale it for a substitute.

### WM-30: Training injury draw
- **Value:** each eligible, uninjured squad clone, once per matchday, after the matchday's matches: `p = 0.0205 × ageMult × resistMult × conditionMult` (WM-31, WM-80)
- **Unit:** probability per clone per matchday
- **Mechanic:** `injury-model`
- **Used by:** `match.ts`, `season.ts`, `types.ts`
- **Rationale:** training incidence is 4.1 per 1000 h against 27.5 in matches [S6], but a week holds several sessions; with WM-29 and the condition multiplier (WM-80) this gave 31.6 injuries and 132.1 player-matchdays lost per club-season in the reference simulation (WM-65).

### WM-31: Age and resistance multipliers
- **Value:** `ageMult = 1 + 0.03 × max(0, age − 28)`; `resistMult = clamp(1 − 0.25 × z(s), 0.6, 1.4)` with the resistance score `s = (2 × injuryResistance + 1 × robustness) / 3`, `z` on the clones' scale (Notation) with mean 174.3 and sd 30.6
- **Unit:** multipliers on injury probability
- **Mechanic:** `injury-model`
- **Used by:** `chain.ts`, `clone.ts`, `match.ts`
- **Rationale:** On the clones' scale the average clone's `resistMult` is 1.00, against about 1.13 when z read the DNA statistics; with the rates unchanged the engine's 100 seasons gave 28.3 injuries and 118 matchdays lost a club and season, against 31.2 and 130 before (WM-65). WM-30's base and WM-178's `q` and `r` rise by 13–14% together, and the engine's 100 seasons give 31.0 injuries and 130 matchdays lost.

### WM-32: Injury duration
- **Value:** matchdays out, drawn per injury:

  | matchdays | 1 | 2 | 3–4 | 5–8 | 9–20 | 21–38 |
  | --- | ---: | ---: | ---: | ---: | ---: | ---: |
  | probability | 0.35 | 0.20 | 0.20 | 0.15 | 0.08 | 0.02 |

  uniform within each range; mean 4.2 matchdays
- **Unit:** matchdays
- **Mechanic:** `injury-model`, `injury-recovery`
- **Used by:** `match.ts`
- **Rationale:** 25% of modelled injuries last 5 or more matchdays (over four weeks); the cited 15% of all injuries over four weeks [S7] includes the short knocks this model does not draw. 2% end a season.

### WM-33: Recovery
- **Value:** an injured clone's counter drops by 1 after each matchday it misses and after each friendly day of the summer window (WM-214), that day's own injuries included, and the clone is available at 0; an injured clone draws no further injury; at season rollover the counter drops by 8 (the summer break), floor 0
- **Unit:** matchdays
- **Mechanic:** `injury-recovery`
- **Used by:** `friendlies.ts`, `lifecycle.ts`, `match.ts`, `season.ts`
- **Rationale:** weekly matchdays make one matchday about seven days; the summer break covers the off-season weeks, and only the longest injuries carry into the next season. A friendly day stands for the four window days after it, so it counts for recovery as a matchday does, and the clone injured that day drops too, while a matchday's own injuries wait for the next matchday; an injury of 2 taken on day 5 is healed for the friendly of day 13.

## 9. Season

### WM-34: Fixtures
- **Value:** double round robin of 20 clubs: 38 matchdays, 380 matches. Clubs take positions 0–19 by a seeded shuffle at each season start. In round `r = 0…18` the club at position `i` meets the club at position `19 − i` for `i = 0…9`; the club at position `i` is at home when `r` is even, the club at position `19 − i` when `r` is odd; after each round the club at position 19 moves to position 1 and positions 1–18 shift up by one, position 0 stays. Rounds 0–18 are matchdays 1–19; matchdays 20–38 repeat them in order with venues swapped
- **Unit:** matchdays
- **Mechanic:** `fixtures`
- **Used by:** `ageing.ts`, `ai/loans.ts`, `ai/market.ts`, `ai/transfers.ts` and 18 more
- **Rationale:** each pair meets twice with swapped venues and every club plays once per matchday; every club hosts 19 matches, 8 or 10 of them in the first half and the other 11 or 9 in the second, and never plays more than 2 consecutive matchdays at the same venue.

### WM-35: Points and tie-breakers
- **Value:** win 3, draw 1, loss 0; order by points; clubs level on points are ordered by the head-to-head mini-league among them (points, then goal difference in the matches between the tied clubs), then overall goal difference, then goals scored, then a seeded draw; no play-off
- **Unit:** league points
- **Mechanic:** `tie-breakers`
- **Used by:** `career.ts`, `cups.ts`, `finance.ts`, `lifecycle.ts` and 5 more
- **Rationale:** the Serie A order (head-to-head first, the play-off for the title left out); the seeded draw keeps the final table deterministic (P1).

## 10. Lifecycle

### WM-36: Retirement
- **Value:** at season rollover, after ageing, a clone aged 30 or more retires with the percentage its role's table gives at `age − longevityShift` (WM-189), linear between whole ages. Below the table's first age the percentage follows a line from 0 at 29 to the value at 30, and is 0 at 29 or less: a clone of 30 with shift +0.65 reads 29.35, 0.35% outfield and 0.175% for a goalkeeper. Past the table's last age it stays at 95%, so no age makes retirement certain. Nobody retires before 30. A free agent unsigned for 3 full seasons retires regardless of age; in a league of two divisions (the four-league world), after 2; in any world of several leagues, with or without Liga Secunda, after 2. A free agent with a pending signing (WM-245) does not retire at the rollover, by age or by unsigned seasons.
  Outfield, % by age: 30: 1, 31: 3.5, 32: 6, 33: 8.5, 34: 11, 35: 17, 36: 23, 37: 29, 38: 35, 39: 41, 40: 47, 41: 53, 42: 59, 43: 65, 44: 71, 45: 77, 46: 83, 47: 89, 48: 95.
  Goalkeepers, % by age: 30: 0.5, 31: 2, 32: 3.5, 33: 5, 34: 6.5, 35: 8, 36: 9.5, 37: 11, 38: 17, 39: 23, 40: 29, 41: 35, 42: 41, 43: 47, 44: 53, 45: 59, 46: 65, 47: 71, 48: 77, 49: 83, 50: 89, 51: 95.
- **Unit:** probability per clone per season
- **Mechanic:** `retirement`
- **Used by:** `lifecycle.ts`
- **Rationale:** measured on the legends of the pack, from the end of their last club season: the outfield table rises by 2.5 a year to 11 at 34 and then by 6 a year to 95 at 48, and the goalkeepers' makes the same climb three years later.

### WM-37: Youth intake
- **Value:** 40 clones aged 14 per season rollover, role split 5 GK / 13 DEF / 13 MID / 9 FW (the 3/8/8/6 shares); each prospect's stature is that of a DNA drawn uniformly from all the bank's DNA of his role, then his DNA is drawn uniformly from those of that stature that have no living clone and are not cooling down (WM-40), or, when none is left, from the nearest stature that has one, the lower on a tie; in the four-league world each league takes 80 clones per rollover (10 GK, 26 DEF, 26 MID, 18 FW), 320 in all; in a world of WM-248 each league with Liga Secunda takes 80 and each without takes 40
- **Unit:** clones per season
- **Mechanic:** `youth-intake`
- **Used by:** `ai/transfers.ts`, `lifecycle.ts`, `world.ts`
- **Rationale:** 40 a season keeps every squad within its limits for 30 seasons. Drawing the stature from the whole bank gives every intake the spread of season 1.

### WM-38: Youth draft
- **Value:** reverse order of the final table (20th picks first), 2 rounds in the same order, 1 pick per club per round; the user picks on the user's turns, AI clubs take the highest `draftScore` (ties to the lower clone id); a club with a full academy (WM-39) passes; prospects left undrafted are discarded and their DNA cools down per WM-40; in the four-league world each league drafts its own 80 prospects in the reverse order of its league ranking (WM-127), the 40th club first, in 2 rounds; in a world of WM-248 a league without Liga Secunda drafts its 40 in the reverse order of its final table
- **Unit:** picks per club per season (2)
- **Mechanic:** `youth-draft`
- **Used by:** `ai/draft.ts`, `lifecycle.ts`, `types.ts`, `validate-world.ts` and 1 more
- **Rationale:** Discarding undrafted prospects keeps the free-agent pool for clones that have played.

### WM-39: Academy and eligibility
- **Value:** clones aged 14–15 sit in their club's academy: in an automatic lineup only under the WM-24 shortage rule, in a lineup or on a bench the user sets at any time; never transferable; outside WM-41's squad size; at most 6 academy clones per club; a clone becomes eligible at 16
- **Unit:** age in years; academy capacity in clones
- **Mechanic:** `academy-eligibility`
- **Used by:** `accord.ts`, `ai/loans.ts`, `ai/market.ts`, `ai/transfers.ts` and 14 more
- **Rationale:** two cohorts of 2 picks fill 4 places, so the cap binds only after a youth hoard. The user decides when a youngster plays (DEC-97); eligibility at 16 governs transfers, the squad size and the automatic lineups.

### WM-40: Regeneration cooldown
- **Value:** a retired clone's DNA returns to the DNA bank 3 seasons after the clone retires; the same span applies to a prospect left undrafted (WM-38), to an academy clone the user releases (WM-41) and to a retired coach clone (WM-223), counted from that season
- **Unit:** seasons
- **Mechanic:** `regeneration-cooldown`
- **Used by:** `contracts.ts`, `lifecycle.ts`, `types.ts`, `user-manager.ts` and 1 more
- **Rationale:** a DNA never has two living clones, and a retired star's DNA reappears in a youth intake while the league still remembers the clone.

### WM-41: Squad size
- **Value:** eligible squad 22–32 clones (22–30 before it) with at least 2 GK, 6 DEF, 6 MID, 4 FW; season 1 starts at exactly 25 (WM-15); academy clones do not count. At 32 eligible clones, this season's pending arrivals and loans out counted, a club still opens, offers, counters and accepts; a purchase, a signing or a loan agreed then for this season waits for a free place in the buyer's squad, its terms kept and its fee committed. The waiting deals of a club complete in the order they were agreed, one a free place: at once after the user's release, else at the end of the window day or of the matchday's talks. The buyer may walk away from a deal that waits so, and one still waiting at the close of the window or of its talks' period ends `squad-full`; no club ever holds more than 32. A deal that joins in the next season's summer (a pre-contract, a purchase or a signing agreed on matchdays 20–38, a purchase of a clone who joined this season) needs no place now and its arrival takes none of this season's 32: it is agreed at once. As that summer comes it joins when its buyer has a place, else it waits for one as the other deals do, ahead of those opened later, until the summer window closes; the AI clubs count next season's arrivals too when they choose whether to open talks. The user may release an eligible clone to free agency only when the squad keeps 22 clones and every role minimum; the user may release an academy clone at any time, and it is discarded (WM-40); a club's pending arrivals of this season count against its 32, and its pending departures leave the 22 and the role minimums that a sale or a release must keep (WM-245). A purchase whose sale would leave the seller below them, its pending arrivals counted, is agreed and waits until the seller's replacement has joined (WM-99); the seller buys that replacement first (WM-109's need (0)); a clone on loan counts in his borrower's eligible squad and role minimums, and against his owner's 32 as a pending arrival does; a loan must leave its owner at 22 eligible clones and every role minimum, its pending departures and loans out counted, and a loan in counts against the borrower's 32 (WM-271); ending a loan early leaves the borrower's eligible squad and role minimums as a release does, its pending departures counted
- **Unit:** clones per club
- **Mechanic:** `squad-size`
- **Used by:** `accord.ts`, `ai/loans.ts`, `ai/market.ts`, `ai/transfers.ts` and 11 more
- **Rationale:** 22 leaves cover for the 3 clones injured on an average matchday (WM-65) in every line; a maximum stops hoarding. A release that broke the minimum would only move the problem to the summer check of WM-91. Real loanees were 9.5% of the players of 75 leagues on 1 March 2023 [S46], about 2.5 of a squad of 26.7.

### WM-42: Squad upkeep at rollover
- **Value:** after the youth draft each AI club signs free agents until every role minimum and the 22 minimum hold: the highest-`draftScore` free agent of the needed role whose demand × 38 fits the WM-108 wage room, else the one with the lowest demand, ties to the lower clone id, each at its demand (WM-96) for its preferred length and with no fee; then it releases its lowest-`draftScore` eligible clones above WM-41's 32 to free agency without breaking a role minimum, paying the WM-88 release cost; the pending transfers that move as the summer window opens count as moved, so a club's departures among them leave the minimums it fills and its arrivals count against the 32 it releases down to (WM-245). The user's club has no upkeep step: its squad must meet WM-41 before the summer window ends (WM-91); a free agent with a pending signing (WM-245) is none of them, and his signing counts as an arrival of its buyer
- **Unit:** clones
- **Mechanic:** `squad-size`, `free-agency`
- **Used by:** `ai/transfers.ts`, `commands.ts`, `contracts.ts`, `lifecycle.ts` and 2 more
- **Rationale:** keeps every AI club legal between seasons without a window step, and an AI club short of money is never left below the minimum (WM-90); the user fixes the squad in the summer window with the market open. In the reference simulation every squad stays within 22–30 for 30 seasons.

## 11. Market

WM-43, WM-46 and WM-50 are in force; the other rules of this section are retired, and the economy continues in §15–§20 (DEC-18).

### WM-43: Currency
- **Value:** Credits, symbol `Cr`; stored as integer thousands (`k`), shown with one decimal in millions (`Cr 4.2M`) or in thousands below Cr 1.0M (`Cr 850k`); wages are stored per matchday in k and every screen shows them a season (38 matchdays); one Cr reads as a euro of the early 2000s; every revenue, budget, cup prize and value carries the economy factor 0.8 (DEC-90), and a division's league revenue a further factor, 0.76 in the 20-club fixture, 0.75 in a Liga Prima and 0.73 in a Liga Secunda (the league revenue factor): its media pot (WM-100, WM-130), and with it the shirt sponsors' fees (WM-239) and the commercial income (WM-309), and its ticket price (WM-101, WM-130); cup prizes, season-1 budgets, values and wages keep the factor 0.8 alone
- **Unit:** Cr (1 unit of storage = Cr 1,000)
- **Mechanic:** `currency`
- **Used by:** `finance.ts`, `types.ts`
- **Rationale:** integer storage keeps budgets exact and serializable. The labour costs of Serie A were 99% of its revenue in 2001/02 [S43], so a wage bill near two thirds of revenue is not high for the period. Wages fell to 46.9–57.0% of revenue by season mean, below WM-117's 54% (6 seeds × 25 seasons). One factor on every league line keeps the split of WM-309's calibration: a Liga Prima's revenue is 48.5% media rights, 17.1% tickets, 32.4% commercial income and sponsors and 2.0% cups (6 seeds × 25 seasons).

### WM-44: Transfer windows (retired)
- **Value:** retired; replaced by WM-91
- **Unit:** none
- **Mechanic:** `retired`
- **Used by:** none
- **Rationale:** window steps became window days, one negotiation round per day, with a deadline day (WM-91).

### WM-45: Valuation (retired)
- **Value:** retired; replaced by WM-106 and WM-107
- **Unit:** none
- **Mechanic:** `retired`
- **Used by:** none
- **Rationale:** the market value follows a hidden fundamental value (WM-106, WM-107).

### WM-46: Budgets
- **Value:** every club starts season 1 with a budget of `max(1, ceil(stars² / 3 + heritage / 2 + 2) + e)` million Cr in a Liga Prima and `max(1, ceil(stars² / 3 + heritage / 3 + 2) + e)` in a Liga Secunda, `heritage` weighted by WM-315, `stars` its WM-104 popularity in stars and `e` one of −2, −1, 0, 1, 2 at equal chance from `stream(seed, 'start-budget', club)`; the same for the user's club; a redraw of a league changes a club's budget only when it changes its division; an entering club starts with Cr 9.6M (WM-129); income is media rights (WM-100) and tickets (WM-101); costs are wages (WM-87), running costs (WM-102) and release costs (WM-88); transfer fees move between clubs; free agents cost no fee; the budget carries over with no cap and may fall below 0 (WM-90)
- **Unit:** Cr (k)
- **Mechanic:** `budgets`
- **Used by:** `finance.ts`, `types.ts`, `world.ts`
- **Rationale:** a club's starting budget follows its popularity and, more, its heritage, which counts half in a Liga Prima and a third in a Liga Secunda, with a seeded spread, so the bigger clubs can buy from the start while every club begins with at least Cr 1.0M, and wages drain money every matchday (DEC-18); WM-119 bounds the revenue gap.

### WM-47: Prize money (retired)
- **Value:** retired; replaced by WM-100
- **Unit:** none
- **Mechanic:** `retired`
- **Used by:** none
- **Rationale:** the merit share of media rights replaced prize money (WM-100).

### WM-48: Asking price and offer acceptance (retired)
- **Value:** retired; replaced by WM-93, WM-94 and WM-99
- **Unit:** none
- **Mechanic:** `retired`
- **Used by:** none
- **Rationale:** a fixed asking price became a negotiation against a hidden reservation price (WM-93, WM-94).

### WM-49: AI transfers (retired)
- **Value:** retired; replaced by WM-92 and WM-108…WM-112
- **Unit:** none
- **Mechanic:** `retired`
- **Used by:** none
- **Rationale:** the AI market became negotiations, limited by the open talks a club may hold, its money and its squad maximum (WM-92, WM-109).

### WM-50: Talent concentration band
- **Value:** at matchday 1 of every season of a 30-season run, the 3 clubs holding the most of the league's 50 highest-`draftScore` clones hold between 15% and 40% of them
- **Unit:** share of the top 50 clones
- **Mechanic:** `band-talent-concentration`
- **Used by:** `harness/bands.ts`, `harness/long.ts`
- **Rationale:** 15% is an even share (3 of 20 clubs); above 40% a dynasty would hold two in five of the elite. Success compounds through popularity and revenue (WM-100, WM-104); ambitious clones refusing to sit on a bench (WM-97), bench clones listed and bought by weaker clubs (WM-95, WM-109) and the equal media share hold it down. Reference simulation: 22–36% in every season of every run over 10 × 30 seasons, 25.4–30.0% as season means. Game-design band.

### WM-51: Budget band (retired)
- **Value:** retired; replaced by WM-119
- **Unit:** none
- **Mechanic:** `retired`
- **Used by:** none
- **Rationale:** budgets may go below 0 (WM-90) and have no cap; WM-119 bounds the time below 0 and the revenue gap.

### WM-52: Prize-money ratio bound (retired)
- **Value:** retired; replaced by WM-100 and WM-119
- **Unit:** none
- **Mechanic:** `retired`
- **Used by:** none
- **Rationale:** prize money is gone; the revenue ratio of WM-119 replaces the prize ratio.

## 12. Tactics sliders

### WM-53: Slider scale
- **Value:** 6 sliders (tempo, width, pressing, line height, passing style and mentality), each 1–5 with 3 neutral; `d = value − 3` ranges −2…+2; at `d = 0` every multiplier below is 1.00 and the match equals the WM-25 baseline. Passing style runs from 1 short to 5 direct and acts through WM-207; pressing also acts in the chain through WM-206 and WM-208. Mentality runs from 1 very defensive to 5 very attacking and acts through WM-300 and WM-301
- **Unit:** slider level
- **Mechanic:** `sliders`
- **Used by:** `ai/sliders.ts`, `chain.ts`, `coach.ts`, `commands.ts` and 8 more
- **Rationale:** a neutral setting that changes nothing lets each effect be tested alone. The passing style's steps are quintiles of the five leagues' 98 club-seasons, so step 3 plays at the league's shares.

### WM-54: Squad fit per slider
- **Value:** `fit = clamp((squad mean − league mean) / 25, −1, 1)` over these starters and sub-attributes: tempo — outfield starters, stamina, thinkingSpeed, shortPassing; width — starters in L/R slots, crossing, pace, acceleration (fit −1 with no wide starter); pressing — outfield starters, stamina, workRate, aggression; line height — DF-line starters, pace, acceleration, anticipation. League means come from every club's auto-lineup at matchday 1, per division, and stay for the season; a match before them, a summer friendly, reads fit 0 on every slider with starters to read
- **Unit:** fit −1…+1 (25 points ≈ 1.3 half-stars)
- **Mechanic:** `sliders`, `ai-sliders`
- **Used by:** `ai/sliders.ts`, `chain.ts`, `cups.ts`, `friendlies.ts` and 3 more
- **Rationale:** a setting helps only the squads built for it; measuring against the league keeps fit 0 for an average squad. Mentality has no fit set either: its effects (WM-300) carry no squad term.

### WM-55: Slider effects and costs
- **Value:** per step `d`, own expected goals × `(1 + a·d + b·d·fit)` and the opponent's × `(1 + a·d − c·d·fit)`, multiplied across sliders; injury probability of the own clones × `(1 + k·d)`:

  | slider | a | b | c | k |
  | --- | ---: | ---: | ---: | --- |
  | tempo | 0.05 | 0.03 | 0 | 0.03 for d > 0, 0 for d < 0 |
  | width | 0.02 | 0.05 | 0 | 0 |
  | pressing | 0 | 0 | 0 | 0 |
  | line height | 0.03 | 0 | 0.05 | 0 |

  Pressing moves no expected goals. By step 1…5 it multiplies the probability that the side it presses loses a contest, 1 − WM-152's, by 0.956, 0.982, 1, 1.015, 1.042, beside that side's passing-style multiplier (WM-207); its cost is the match load (WM-78), and it acts in the chain through WM-206 and WM-208 as well. `WM55 = { tempo, width, pressing: { a, b, c, k, lost }, lineHeight }`
- **Unit:** multipliers per slider step
- **Mechanic:** `sliders`, `slider-costs`
- **Used by:** `chain.ts`, `match.ts`, `tactics.ts`
- **Rationale:** the `a` term opens or closes the game for both sides, which favours the stronger team when raised and the underdog when lowered; `b` and `c` reward a fitting squad and punish an unfitting one, so a high line with slow defenders concedes more; fast tempo costs injuries directly. The contest is the chain's time step (WM-207), so the first enters as the multiplier on the opponents' contest loss, steps 1 and 5 the data's and steps 2 and 4 at WM-208's mean z of those steps (−0.609, +0.494) × 0.030.

### WM-56: Slider multipliers in the match
- **Value:** in the chain the expected goals of a side are its chance rate: the chance probability of WM-155 and WM-177 × `own(side) × oppEffect(opponent)` × WM-300's mentality term, `1 + 0.07·d` at the level the side plays at that action; WM-25's `λ` takes the same multipliers for the reference of WM-163; `sliderMult` of WM-29 and WM-178 is the product of the `k` terms, on both the non-contact and the contact injuries; pressing moves the load of WM-78 and the opponents' lost balls (WM-55). A side's sliders are fixed at kick-off for the match, but for the mentality its manager moves with the score and the minute (WM-301) and the sliders the user sets at a stop (WM-160)
- **Unit:** multiplier on the chance rate
- **Mechanic:** `sliders`, `goal-rate`
- **Used by:** `chain.ts`, `match.ts`, `tactics.ts`
- **Rationale:** sliders act on chances after strength, so a slider never changes the strength ranking used by WM-17, and the contests stay as they are. Goals are linear in the chance rate, so WM-55's numbers keep their meaning.

### WM-57: AI slider choice
- **Value:** each AI club sets `d = clamp(round(1.5 × fit), −2, 2)` per slider, rounding halves away from zero, recomputed whenever its lineup changes: at every kick-off, from the fit of the lineup it fields against its division's slider means (WM-54), kept for the match; passing style at 3. At an AI club with a manager the choice adds his style's `level − 3` to each slider before the rounding, and passing style is his level (WM-234). Mentality starts at his level on the coach's mentality, 3 with no manager or no level, and WM-301 moves it during the match.
- **Unit:** slider level
- **Mechanic:** `ai-sliders`
- **Used by:** `ai/sliders.ts`, `chain.ts`, `cups.ts`, `delegation.ts` and 4 more
- **Rationale:** AI clubs play to their squad profile; a squad at least a third of a fit unit (about 8 points) from the league mean moves off neutral, and one at 1.0 or more (25 points) takes the extreme setting. Passing style has no fit set in WM-54, so this rule cannot set it: AI clubs play it at 3. The lineup changes at kick-off, when the AI picks its eleven; a substitution changes no slider, since the match keeps its sliders from kick-off and the AI has no stop to move them.

### WM-58: Slider dominance band
- **Value:** for each slider, mentality included (its level held for the match by the harness's fixed tactics, WM-301), and each value 1, 2, 4, 5 against neutral, the mean points-per-game change across all harness clubs and opponents lies between −0.15 and +0.15, and no value is the best choice for more than 60% of clubs
- **Unit:** points per game; share of clubs
- **Mechanic:** `band-slider-dominance`
- **Used by:** `tactics.ts`, `types.ts`
- **Rationale:** 0.15 points per game is 5.7 points a season, about two places in the middle of the table; a larger average edge would make one setting the answer for everyone. Reference simulation, `tactics 36 3`: no slider value moves a club by more than 0.033 points per game, and the largest share for one value is 43.1% (pressing 1). Game-design band.

## 13. Balance target bands

Unless the rule says otherwise, each band is evaluated on the mean over the harness's seasons
(`make balance SEASONS=N`, N ≥ 20) and passes when that mean lies inside the closed interval. Real-league bands cite the Premier League,
Serie A and La Liga, the 20-club top divisions, seasons 2015–16 to 2024–25 unless stated. The
reference numbers below are season 1 of `… season 100`, after the season-1 summer window; the
thirty-season and economy bands are in §20.

### WM-59: Goals per match
- **Value:** 2.45–3.30
- **Unit:** goals per match
- **Mechanic:** `band-goals`
- **Used by:** `harness/bands.ts`, `harness/metrics.ts`
- **Rationale:** the 30 league-seasons range from 2.48 (La Liga 2019–20) to 3.28 (Premier League 2023–24) [S1]. Reference simulation: 2.90.

### WM-60: Home, draw and away shares
- **Value:** home wins 39–48%, draws 21–30%, away wins 26–36%
- **Unit:** share of matches
- **Mechanic:** `band-results-split`
- **Used by:** `harness/bands.ts`, `harness/metrics.ts`
- **Rationale:** 2021–22 to 2024–25 seasons give home 39–48%, draws 22–29%, away 27–35% [S2]; Premier League home wins were 45.3–47.6% in 2018–20 [S3]. Reference simulation: 45.3 / 22.6 / 32.1%.

### WM-61: 0-0 share
- **Value:** 4.0–10.0%
- **Unit:** share of matches
- **Mechanic:** `band-nil-nil`
- **Used by:** `harness/bands.ts`, `harness/metrics.ts`
- **Rationale:** 2023–24 shares were 4.07% (Bundesliga) to 9.63% (Ligue 1), with 7.93% in Serie A and 8.75% in La Liga; the Premier League's long-run average is 8.0% [S4]. Reference simulation: 9.5%.

### WM-62: Champion points
- **Value:** 81–100
- **Unit:** league points
- **Mechanic:** `band-champion-points`
- **Used by:** `harness/bands.ts`, `harness/metrics.ts`
- **Rationale:** champions scored 81–100 points (Premier League 81–100, Serie A 82–95, La Liga 86–95) [S1]. Reference simulation: 84.8.

### WM-63: 20th-place points
- **Value:** 12–32
- **Unit:** league points
- **Mechanic:** `band-last-points`
- **Used by:** `harness/bands.ts`, `harness/metrics.ts`
- **Rationale:** last-placed clubs scored 12–31 (Premier League), 17–28 (Serie A) and 16–32 (La Liga) points [S1]. Reference simulation: 22.7.

### WM-64: Strength–rank correlation
- **Value:** Spearman correlation between club strength `s` at matchday 1 and final points between 0.50 and 0.90
- **Unit:** rank correlation coefficient
- **Mechanic:** `band-spearman`
- **Used by:** `harness/bands.ts`, `harness/metrics.ts`
- **Rationale:** wage bill and league position correlate at r = 0.73 in a single Premier League season, and relative wages explain about 90% of position over the long run [S5]; a season-1 strength measured at matchday 1 sits at or below the single-season value, since the clubs go on buying starters after matchday 1, in the winter window and in the deals of the matchdays (WM-109). Measured over 20 seasons on four seeds: 0.52 to 0.56. The lower limit is WM-138's for a Liga Secunda.

### WM-65: Injury burden
- **Value:** player-matchdays lost per club-season 100–170; injuries per club-season 20–35; share of injuries lasting 5 or more matchdays 15–30%
- **Unit:** player-matchdays; injuries; share
- **Mechanic:** `band-injuries`
- **Used by:** `harness/bands.ts`, `harness/metrics.ts`
- **Rationale:** a 25-player elite squad suffers about 50 injuries a season with a mean absence of about 19 days (18 days, 24 for the 12% re-injuries), about 134 player-weeks [S6]. Injuries of a few days fall between two matchdays and miss none, so the modelled count sits below the 50 recorded while the time lost stays close. 15% of all injuries exceed four weeks [S7], a higher share among the injuries that miss a matchday. Reference simulation: 132.1 player-matchdays, 31.6 injuries, 25.3%.

### WM-66: Formation choice band
- **Value:** no formation is the best choice for more than 45% of clubs at matchday 1
- **Unit:** share of clubs
- **Mechanic:** `formations`
- **Used by:** `harness/bands.ts`, `harness/metrics.ts`
- **Rationale:** formation choice must stay a decision; the reference simulation gives 4-3-3 38.9%, 4-4-2 37.3%, 3-5-2 18.8%, 4-1-2-1-2 4.3%, 4-2-3-1 0.4%, 5-3-2 0.4%. Game-design band. DEC-76 brings it under the band with the coaches' formations (WM-228): 36.0% in the fixture, 35.1% in the Liga Prima and 38.7% in the Liga Secunda.

### WM-67: Thirty-season drift bands
- **Value:** over `make balance-long RUNS=10 YEARS=30`, at matchday 1 of every season: league strength (mean over clubs of `ln(O / Ō₁) + ln(Rs / R̄s₁)`, season-1 means as reference) within −0.10 and +0.10 of season 1; mean age of eligible clones 23.0–27.0; every club's eligible squad 22–32 (WM-41's range)
- **Unit:** log-strength units; years; clones
- **Mechanic:** `band-drift`
- **Used by:** `harness/bands.ts`, `harness/long.ts`
- **Rationale:** Goal rates are normalised by the league level each matchday (WM-25), not by the spread between clubs; WM-115 and WM-116 apply the match and spread bands to the same 30 seasons.

## 14. Performance, development and fatigue

A rating per starter, growth that depends on playing
time, and fatigue at two time scales, the match and the season. Values marked as design targets are
set by the game's intent and calibrated in the reference simulation; no real-league statistic
measures them.

### WM-68: Performance rating
- **Value:** a clone's rating starts at 6.0 when it takes the pitch and moves live: for a contest (WM-152) the clone in control gains `0.07 × (1 − keep)` on a win and loses `0.07 × keep` on a loss, and the facing clone the opposite, with `keep` the line's value of WM-152; a chance made for another clone +0.10; a shot +0.03; a shot on target +0.10; a goal +0.80; an assist +0.35; a save +0.20 to the goalkeeper; an error −0.30, on a ball lost in the DF or DM line and followed by a chance within one action; a penalty, a direct free kick, a header and a long shot count as shots with these terms; a foul that gives a penalty counts as an error (−0.30) for the clone who commits it; a sending-off at minute `t` −(1.0 + 1.08 × (90 − t) / 90), and −1.0 in the second half's added minutes and in extra time (DEC-65); fouls, yellow cards and offsides move nothing (DEC-48); each team goal ±0.05 for everyone on the pitch; each goal conceded −0.20 more for the GK and DF slots. The match rating shown, live during a followed match and after it, is rounded to the nearest half and clamped to 3.0–9.5. A substitute's rating counts in its form (DEC-24) and stays out of the starts statistics. Each clone keeps current-season stats (starts, goals, sum of ratings, wins, draws and losses of its starts), reset at rollover, and career totals (starts, goals)
- **Unit:** rating points 3.0–9.5 in half-steps
- **Mechanic:** `performance-rating`
- **Used by:** `chain.ts`, `match-view.ts`, `match.ts`, `queries.ts` and 3 more
- **Rationale:** the scale of Italian newspaper ratings (pagelle), where 6 is a sufficient match and 8 an outstanding one. DEC-24: a rating reads the events of the match, so a clone on a bad day loses contests and it shows. The contest term has zero mean at the line's prior, so the mean stays near 6 and ability moves it only through what the clone does. The rating reads no attribute, so showing it reveals no hidden ability (P3), and no screen sorts by it. It draws nothing, so it changes no score. Design target, measured by WM-76.

### WM-69: Match experience
- **Value:** each match adds `xp × minutes / 90` to the clone's experience of that matchday, where `minutes` counts every minute the clone spent on the pitch, added minutes (WM-181) and extra time included, plus 15 for each clone on the pitch at the end of a tie settled on penalties, with `xp = clamp(1 + 0.25 × (rating − 6) + 1.5 × s_opp + 1.5 × s_own + 0.1 × result, 0, 2)`, where `s_own` and `s_opp` are the strengths `ln(O / Ō) + ln(Rs / R̄s)` (WM-17, WM-25) of the two lineups that opened the match; a clone that does not play adds nothing
- **Unit:** experience points per match
- **Mechanic:** `match-experience`
- **Used by:** `chain.ts`, `cups.ts`, `development.ts`, `match.ts` and 2 more
- **Rationale:** an average start earns 1.0. A rating of 7.5 adds 0.375; an opponent or a set of teammates 0.10 log units above the league mean (about one standard deviation of club strength, WM-17) adds 0.15 each; a win adds 0.1. With equal weights both sides of a match gain the same team terms, so a strong club's clones earn more only through their results and ratings. The clamp keeps one match's rate from exceeding two.

### WM-70: Experience baseline by age
- **Value:** after each matchday every eligible clone, and every academy clone who played on that matchday, gets the matchday score `u = (xp − share) / 19`, where `xp` is the WM-69 experience of its start or of its minutes as a substitute on that matchday (0 when it does not play) and `share` is 0.10 up to age 17, 0.25 at 18–19, 0.40 at 20–21 and 0.50 from 22; `share` is the matchday's part of the baseline `share × 19` of 19 matchdays, and 19 matchdays, half a season, are the unit of the WM-71 and WM-72 rates
- **Unit:** share of the matchdays started; matchday score in units of 19 matchdays
- **Mechanic:** `development`
- **Used by:** `development.ts`
- **Rationale:** the baseline is the playing time at which a clone follows the WM-5 base curve exactly. An academy clone who does not play stays on the WM-5 curve; one who plays (the user's choice, or WM-24's shortage rule) gains from his matches as any clone does (DEC-97). A 17-year-old who starts 2 of 19 matchdays stays on the curve, a 21-year-old needs about 8 starts, a prime clone about 10, half the matchdays. Playing more moves the clone ahead of the curve, playing less behind it.

### WM-71: Growth offset
- **Value:** after each matchday (WM-74), for eligible clones (age ≥ 16): `growthYears += rate(age) × conversion × u` with the matchday score `u` of WM-70, clamped to −3…+2 years, with `rate` 0.30 up to age 19, 0.24 at 20–22, 0.15 at 23–26 and 0 from 27, per 19 matchdays; `growthYears` adds to the age on the rising part of every WM-5 curve
- **Unit:** years on the rising part of WM-5
- **Mechanic:** `development`
- **Used by:** `ageing.ts`, `development.ts`, `types.ts`
- **Rationale:** playing time matters most when young and least in the prime, and growth stops at 27, where the four plateaus overlap (WM-5). A clone that starts at least 60% of the matchdays from 18 to 22 gains about one and a quarter years (+1.26) and reaches its plateau more than a year early; one that starts at most 15% loses about one and a quarter years (−1.30) and spends its early twenties below the base curve (reference simulation, WM-77). The factor stays capped at 1.00, so the offset changes when a clone reaches its peak, never the peak.

### WM-72: Decline delay
- **Value:** after each matchday, for clones aged 30 or more whose matchday score `u` (WM-70) is above 0: `declineDelay += 0.25 × conversion × u`, at most 2 years; it never decreases; `declineDelay` subtracts from the age on the decline part of every WM-5 curve
- **Unit:** years on the decline part of WM-5
- **Mechanic:** `development`
- **Used by:** `ageing.ts`, `development.ts`, `types.ts`
- **Rationale:** a veteran who keeps starting holds its level longer: starting every matchday (`u` about 0.5 per 19 matchdays) delays the decline by about a quarter of a year per season, a year between 30 and 34. Playing less never speeds the decline, so resting a veteran (WM-75) has no development cost. Design target.

### WM-73: Conversion by growth intangibles
- **Value:** `conversion = clamp(1 + sign(u) × 0.3 × z(G), 0.5, 1.5)`, with `u` the matchday score of WM-70 and `z(G)` as in WM-6, on the clones' scale
- **Unit:** multiplier on the matchday score
- **Mechanic:** `development`
- **Used by:** `development.ts`
- **Rationale:** a professional, ambitious clone (+1 sd) turns 30% more of each start above its baseline into growth and loses 30% less from each matchday it does not play; a careless one (−1 sd) the reverse. The hidden temperament (WM-9) shows through how a clone responds to minutes, which the user reads from its stars over the seasons.

### WM-74: Development after every matchday
- **Value:** after each of the 38 matchdays, once its matches are played: the matchday's experience converts into development (WM-70…WM-73), the curve age advances by 1/38 of a year (WM-123) and `current` is recomputed for every clone; window days and the rollover convert nothing and change no current value
- **Unit:** development steps per season (38)
- **Mechanic:** `development`
- **Used by:** `ageing.ts`, `derived.ts`, `development.ts`, `season.ts`
- **Rationale:** The 38 steps add up to the growth of the two former development points (WM-70), so the growth of a season is the same in aggregate (WM-77). Each step is small: a regular aged 18–19 gains about 0.012 years of growth offset per matchday on top of 1/38 of a year of age, so lineups, slot values and the league means of WM-25 drift slowly through the season. Each step is credited to the whole age of the season in which it was played.

### WM-75: AI lineup policy
- **Value:** AI clubs, and the user's auto-pick when its rotation option is on: (1) clones with condition below 70 (WM-79) leave the candidate set while at least 11 other eligible, uninjured clones remain; when fewer remain, the most rested of them return; (2) the assignment of WM-24 maximises `Σ (slotValue × matchFactor + 6 × [age ≤ 21])` (WM-80) among those with the fewest Awkward fills, the 6 being WM-230's bonus at a club with a manager; ties to the lower clone id. The user's club may pick by another policy (WM-313)
- **Unit:** condition points; slot-value points
- **Mechanic:** `ai-rotation`, `auto-lineup`
- **Used by:** `ai/market.ts`, `coach.ts`, `cups.ts`, `delegation.ts` and 4 more
- **Rationale:** a bonus of 6 points lets a clone aged 21 or younger start over an older one up to 6 slot-value points better, about a quarter of the standard deviation of starters' slot values (26.1 at matchday 1 in the reference simulation, mean 166.8), so youngsters get minutes without a club fielding a clearly weaker side. The rest threshold sits below the steady condition of a prime clone that starts every matchday (WM-79), so it benches mainly veterans and low-stamina clones.

### WM-76: Rating band
- **Value:** over the harness seasons: mean rating of all starters 5.9–6.3; standard deviation 0.7–1.2; share of ratings ≥ 8.0 between 2% and 10%
- **Unit:** rating points; share
- **Mechanic:** `band-ratings`
- **Used by:** `harness/bands.ts`, `harness/metrics.ts`
- **Rationale:** a pagella scale centred on 6 with 8 and above rare. Reference simulation: mean 6.16, sd 0.95, 5.9% of ratings at 8.0 or above. Game-design band.

### WM-77: Development spread band
- **Value:** over `make balance-long RUNS=10 YEARS=30`, outfield clones at age 23 that started at least 60% of the matchdays at ages 18–22 sit 6–14 percentage points further above their WM-5 base curve (mean over the four outfield categories of `current / (potential × R × base factor) − 1`) than clones that started at most 15%
- **Unit:** percentage points of attribute level
- **Mechanic:** `band-development`
- **Used by:** `harness/bands.ts`, `harness/long.ts`, `harness/report.ts`
- **Rationale:** the gap must be visible on the card, about half a star to one star, without letting playing time outweigh the DNA, whose spread between clones is several stars. Reference simulation: 9.8 points, 0.69 half-stars (regular clones 3.9% above the base curve with a growth offset of +1.26 years, rare ones 5.9% below with −1.30 years). Game-design band.

### WM-78: In-match load and fatigue
- **Value:** each clone has a body load `L = r × clamp(1 + (s₀ − stamina) / 100, 0.5, 1.5) × clamp(1 + (165 − gm) / 200, 0.75, 1.25) × (1 + 0.10 × max(0, age − 29))`, with `stamina` and `gm` (the mean of `gameManagement`, `decisions`, `positioning`, `anticipation`) current values; the role term `r` and the stamina reference `s₀` are 0.45 and 137 for a keeper (a clone of role P, wherever he plays) and 1 and 165 for an outfield clone; in a match a clone's in-match factor falls in a straight line from 1 when it takes the pitch to `1 − min(0.06, 0.02 × L × kP)` after 90 minutes on it (WM-159), where `kP = 1 + 0.15 × d` with `d` the pressing step −2…+2 (WM-53) is the pressing term; the match load `L × kP` also drives the condition loss of WM-79
- **Unit:** load multiplier; share of phase ratings lost over a match
- **Mechanic:** `in-match-fatigue`
- **Used by:** `chain.ts`, `derived.ts`, `fatigue.ts`, `match.ts` and 2 more
- **Rationale:** stamina sets how much a match tires the body; the four game-management attributes measure how well a clone saves energy by reading play and choosing its runs; age raises the load by 10% for each year past 29: a veteran keeps his skill and his reading of play but needs more rest, and rotating him stays the manager's choice. A neutral clone loses 2% over a match, a 34-year-old with average stamina 3%, a low-stamina veteran at most 6%.

### WM-79: Condition
- **Value:** each clone has a condition 0–100, 100 at creation and after every rollover; a clone loses `15 × L × kP / 90` for each minute on the pitch (WM-159), so a whole match costs `15 × L × kP`; after each matchday, and on each summer window day with no friendly (WM-214), every clone recovers `rate × (100 − condition)` with `rate = 0.54 × max(0.4, 1 − 0.09 × max(0, age − 29)) × clamp(1 + 0.2 × z(naturalFitness), 0.7, 1.3)`, `z` on the clones' scale (Notation) with mean 184.6 and sd 31.3; at the winter window every clone recovers `0.5 × (100 − condition)`, half its deficit; condition is visible (WM-9)
- **Unit:** condition points
- **Mechanic:** `condition`
- **Used by:** `chain.ts`, `commands.ts`, `fatigue.ts`, `friendlies.ts` and 3 more
- **Rationale:** A prime clone with average stamina that starts every matchday settles at about 87 before kick-off, above the effect threshold of WM-80, so a fit prime player can play every week; he falls under that threshold of 75 from about minute 73 and ends the match at about 72 (at 14 points: 88, minute 84 and 74). The winter break and the summer reset are the rests of a real calendar.

### WM-80: Condition effects
- **Value:** below 75, condition multiplies every phase rating by `1 − 0.20 × (75 − condition) / 75`; the match factor of a clone is that multiplier, at its condition of the minute, times the in-match factor of WM-78 and `1 + day` (WM-158); the reference of WM-25 and the auto-lineup read it at kick-off, without `day`; condition multiplies injury probability by `conditionMult = 1 + 1.0 × (1 − condition / 100)` (WM-29, WM-30)
- **Unit:** multipliers
- **Mechanic:** `condition`, `phase-strength`, `injury-model`
- **Used by:** `chain.ts`, `fatigue.ts`, `match.ts`, `strength.ts`
- **Rationale:** a tired clone plays worse and gets hurt more: at condition 50 a clone loses 6.7% of its phase ratings and is 50% more injury-prone. No phase effect above 75 keeps rotated squads from adding noise to match strength, which the goal rate amplifies (WM-25). Design target.

### WM-81: Veteran workload band
- **Value:** over `make balance-long RUNS=10 YEARS=30`, matchday-1 starters aged 33 or more start 55–85% as many of the season's matchdays as matchday-1 starters aged 24–29
- **Unit:** ratio of start shares
- **Mechanic:** `band-veteran-workload`
- **Used by:** `harness/bands.ts`, `harness/long.ts`, `harness/report.ts`
- **Rationale:** rotation must rest veterans clearly more than prime players without retiring them from the lineup. Reference simulation: 0.671 (56.3% against 83.9%). Game-design band.

### WM-82: Fatigue cost band
- **Value:** over `make balance-long RUNS=10 YEARS=30`, for matchday-1 starters aged 34, the mean condition multiplier per start of a season of starting every matchday is 2–8% below the one they reach under the WM-75 policy
- **Unit:** share of phase ratings
- **Mechanic:** `band-fatigue-cost`
- **Used by:** `harness/bands.ts`, `harness/long.ts`, `harness/report.ts`
- **Rationale:** playing a veteran every week must cost a measurable share of its performance, not a collapse. Reference simulation: a start at 0.963 against 0.998. Game-design band.

## 15. Contracts and wages

The economy's rules (DEC-18). Money is stored in integer thousands of
Credits (`k`, WM-43); a wage is paid per matchday, so its season cost is 38 times the figure.

### WM-83: Contracts
- **Value:** every eligible clone at a club holds one contract: a wage in integer k per matchday and a last season `until`; a new contract runs 1–5 seasons; free agents hold none; academy clones hold the WM-86 youth agreement; the contract is shown on the clone's card (WM-9)
- **Unit:** k per matchday; seasons
- **Mechanic:** `contracts`
- **Used by:** `contracts.ts`, `types.ts`, `views.ts`
- **Rationale:** FIFA's transfer regulations cap a professional contract at five years [S22]. One season is the shortest deal that runs from one summer window to the next. A wage per matchday makes the wage bill a running cost that the budget shows week by week (WM-87).

### WM-84: Fair wage
- **Value:** `fairWage = max(100, 625 × role × (slotValue / 150)^7) / 38` k per matchday, `max(100, 625 × role × (slotValue / 150)^7)` k a season, with `slotValue` the clone's current slot value in its main position (WM-21) and `role` WM-106's factor of that position's line, goalkeeper 0.70, defender 0.80, midfielder 0.90, forward 1; for a forward, slot value 130 → Cr 230k a season, 150 → Cr 625k, 170 → Cr 1.50M, 190 → Cr 3.27M, 210 → Cr 6.59M, 230 → Cr 12.46M; the floor of Cr 100k a season applies below about 116 for a forward, 117 for a midfielder, 119 for a defender and 122 for a goalkeeper
- **Unit:** k per matchday (shown a season)
- **Mechanic:** `wages`
- **Used by:** `contracts.ts`, `positions.ts`
- **Rationale:** the wage grows steeply with the slot value, as gross wages do in the top leagues; the factor by line follows the market values (WM-106).

### WM-85: Season-1 contracts
- **Value:** at world creation, after the draft (WM-16), every eligible clone signs with its club at its demand (WM-96); the length is drawn uniformly from the `'contract'` stream: 3–5 seasons up to age 23, 2–4 at 24–29, 1–2 from 30; then each club whose wage bill leaves it a negative WM-108 wage room scales its senior wages by 1 factor, `f = (R + 38 × S) / (38 × S)` with `R` that negative room and `S` its senior wage bill per matchday, each wage `max(3, floor(wage × f))` k, so it starts with a room of about 0 (DEC-93); the scaling is season 1's alone: the clubs that enter the world later draft within their wage room (WM-128)
- **Unit:** seasons
- **Mechanic:** `season-1-contracts`
- **Used by:** `contracts.ts`, `world.ts`
- **Rationale:** staggered lengths spread the expiries over the first five seasons, so season 2 does not open with a wave of free agents. A clone signed below his demand asks for it again at his renewal. Younger clones sign longer, as clubs lock in growth: a 23-year-old averages 4 seasons, a 27-year-old 3, a 31-year-old 1.5. CIES measured an average remaining contract of 2.95–3.23 years in the first-team squads of three large clubs [S19].

### WM-86: Academy contracts
- **Value:** a clone drafted into the academy (WM-38, and the WM-15 seed) holds a youth agreement of 1k per matchday (Cr 38k a season) until the end of the season in which it turns 18; the agreement then expires (WM-89) unless the club renews it (WM-98, WM-111)
- **Unit:** k per matchday
- **Mechanic:** `academy-contracts`
- **Used by:** `ai/transfers.ts`, `contracts.ts`, `lifecycle.ts`, `types.ts` and 1 more
- **Rationale:** FIFA limits the contracts of minors to three years [S22]; the youth agreement ends with the season after which that limit no longer binds, and the clone's first professional contract is a renewal at its demand.

### WM-87: Matchday money
- **Value:** after each matchday every club's budget changes by `(media instalment + home ticket revenue) × (1 − 0.30) − wage bill`; the instalment is 1/38 of the club's equal and popularity media shares (WM-100), the ticket revenue that of its home match (WM-101), and the wage bill the sum of the per-matchday wages of its contracts and youth agreements; every flow is a ledger line; the wage of a clone on loan is split, his borrower paying `round(wage × share / 100)` a matchday, with the share of 0, 25, 50, 75 or 100% agreed in the loan, and his owner the rest, each part in its club's wage bill, its wages ledger line and its WM-108 wage room; a loan ends with its season, so the next season's bill counts his whole wage at his owner; when the borrower, the user's club or an AI club, ends a loan early, it pays the owner its share of the wage for every league matchday left to be paid at once, on the fees ledger lines (`feesOutK` and `feesInK`), and from then the owner pays the whole wage each matchday
- **Unit:** k per matchday
- **Mechanic:** `wages`, `budgets`
- **Used by:** `ai/market.ts`, `commands.ts`, `finance.ts`, `index.ts` and 4 more
- **Rationale:** one money step per matchday keeps every budget current between windows, so a club that overspends sees the cost during the season; the ledger lets any budget be audited line by line (WM-113). No source gives the shares clubs agree, so the borrower names one and the owner answers it by chance (WM-271, WM-272).

### WM-88: Release cost
- **Value:** a club that releases a clone pays at once 50% of the wages left on its contract, `0.5 × wage × matchdays left`, with 38 matchdays for each season left when the release happens at rollover; the clone becomes a free agent
- **Unit:** share of remaining wages (0.5)
- **Mechanic:** `release-cost`
- **Used by:** `ai/transfers.ts`, `contracts.ts`, `finance.ts`, `lifecycle.ts` and 2 more
- **Rationale:** a terminated contract is settled below its full value because the player signs elsewhere and earns again; half the remaining wages makes a long, expensive contract a commitment and keeps a release cheaper than carrying the clone to expiry. Design target.

### WM-89: Contract expiry
- **Value:** at rollover, after retirements and the cooldown release and before the youth intake, every contract whose last season is the season just played ends; the clone becomes a free agent with 0 unsigned seasons (WM-36), and any club may sign it without a fee; a clone with a pre-contract does not become a free agent: at this expiry he leaves his club and signs for the club he agreed with, on the agreed wage for the agreed length from the new season, with no fee
- **Unit:** contracts
- **Mechanic:** `contract-expiry`, `free-agency`
- **Used by:** `contracts.ts`, `lifecycle.ts`, `negotiation.ts`, `types.ts`
- **Rationale:** an out-of-contract player moves without a transfer fee, as in European football since 1995; a club that wants to keep a clone renews it in a window before the last season ends (WM-98).

### WM-90: Budget below zero
- **Value:** a budget may fall below Cr 0; while it is below 0 the club cannot open a purchase or a free-agent negotiation, agree a fee, or offer a renewal above the clone's current wage; a free-agent signing that restores a WM-41 role or squad minimum stays allowed at the clone's demand; a club below 0 may sell a clone whose departure would break a role or squad minimum when a free agent of that role is not in talks: on completion it signs the free agent of that role with the lowest demand (ties to the lower clone id) at its demand for its preferred length, without a fee (sell-and-replace); an AI club at 0 or above whose sale would break a role or squad minimum does the same with the free agent of that role with the highest draft score (ties to the lower clone id), and the user's club at 0 or above signs its own replacement; no club goes bankrupt; the rule reads the budget itself, not the budget less the fees committed to pending arrivals, and a pending transfer's fee is paid at the move even when it takes the buyer below 0, with sell-and-replace applied then (WM-245); a sale at the seller's minimum that sell-and-replace does not cover is agreed and waits for the seller's replacement (WM-99)
- **Unit:** Cr (k)
- **Mechanic:** `negative-budget`
- **Used by:** `accord.ts`, `ai/market.ts`, `ai/transfers.ts`, `contracts.ts` and 5 more
- **Rationale:** wages are owed whether or not the money is there, so a budget can go negative; the restrictions stop the hole from growing through the market while revenue continues and expiring contracts lower the wage bill. Sell-and-replace lets it exchange a paid clone for a cheaper free agent of the same role and keeps the squad legal. AI clubs follow WM-112, and WM-119 bounds how long any club stays below 0.

## 16. Windows and negotiations

### WM-91: Window days
- **Value:** the summer window has 21 days and opens after the rollover (in season 1, after the draft and the WM-85 contracts); the winter window has 10 days and opens after matchday 19; the last day of each window is the deadline day. On each window day: (0) before the deadline day, the AI clubs withdraw the talks WM-258 names; (1) every open negotiation takes one step, oldest first; (2) except on the deadline day, AI clubs open renewals on day 1 (WM-111) and then each AI club may open one negotiation, in an order drawn from the `'window'` stream (WM-109); (3) every market value takes one WM-107 step. An offer the user makes on day d is answered when day d + 1 begins. The deadline day opens negotiations too: as it begins, after step (1), each AI club opens up to 2 more negotiations by WM-109, in an order drawn from the `'window'` stream keyed by the deadline day, and then every open negotiation not waiting for the user steps again, round after round, until a round moves none. Those openings and rounds make a wave, and the deadline day runs up to 3 waves in the same club order, a wave after the first that opens nothing ending the day, so a club whose talks ended in one wave opens again in the next. On the deadline day each side of a negotiation answers at most 3 times: the buyer, and the selling side (the selling club, then the clone, whose count starts again when personal terms open); an opening is no answer; the AI party answers the user's opening or answer in the same command while it has answers left; a seller reads an offer against 90% of its reservation price (WM-93, its answer still a draw), a clone counters at its reservation wage, and leaving the deadline day closes every negotiation still open (`deadline`; a deal waiting for its seller's replacement closes `no-replacement`, WM-99). The last summer day advances to matchday 1 only when the user's eligible squad meets WM-41
- **Unit:** window days (21 summer, 10 winter); answers per side and negotiation on the deadline day (≤ 3)
- **Mechanic:** `transfer-windows`
- **Used by:** `ai/market.ts`, `career.ts`, `commands.ts`, `contracts.ts` and 13 more
- **Rationale:** the Premier League's summer window ran about eleven weeks in 2024 and the winter one about five [S10]; 21 and 10 days keep that ratio. With one answer per party per day, a purchase takes two to seven days from first offer to signature. The deadline day forces every open negotiation to a final answer. On the deadline day talks open and run in fast rounds, so a deal can start and close that day; three answers a side keep the day finite and make each one count.

### WM-92: Negotiations
- **Value:** three kinds: purchase (a fee stage with the selling club, then personal terms with the clone), free-agent signing and renewal (personal terms only); each party answers once per window day (on the deadline day up to 3 times, WM-91), and outside the windows a purchase, a renewal or a free-agent signing answers once per matchday as it is played; a clone is in at most one open negotiation with one club, except that several clubs may each hold an open purchase, loan or pre-contract of one club clone: a purchase opens while every other open negotiation for the clone is another club's purchase, in its fee stage or, in personal terms after its fee was agreed, loan or pre-contract, and none is a deal agreed and waiting for the seller's replacement or a place (WM-99); an AI club opens none while 3 AI clubs' bids for the clone are open, and the user's club is held back by no other club's bid; several clubs may each hold an open pre-contract with one expiring clone (WM-253): a pre-contract opens while every other open negotiation for the clone is his owner's renewal or another club's pre-contract, purchase or loan, none waiting for a place; an AI club opens none while 3 AI clubs' pre-contract talks for him are open, and the user's club is held back by no other club; a club holds one pre-contract with him; a renewal opens beside pre-contract talks none waiting; an AI club joins another club's talks only for a clone on its transfer list that beats its best target in no talks by 8 points (WM-109); a club holds one purchase of a clone at a time, no purchase opens while the clone is in a renewal; several clubs may each hold an open signing of one free agent: a signing opens while none of the others is agreed and waiting for a place (WM-41), an AI club opens none while 3 AI clubs' signing talks with him are open, and the user's club is held back by no other club; an AI club holds at most 3 open purchase, free-agent and pre-contract negotiations and the user's club at most 12, renewals not counted; completed purchases have no limit; a clone that joined a club in the current season, by purchase, free-agent signing or the upkeep signing of the rollover that opened the season (WM-42), moves again only in the next season, for which any club may buy him: his purchase opens and runs as any other, in a window or on a matchday, and once agreed it is a pending transfer that moves him in the next season's summer window (WM-245); a clone with a pending transfer (WM-245) is in no other negotiation; between the windows the market keeps the purchases that ended until the next window opens, so a failed pair holds (WM-109); an AI offer or counter waiting for the user must be answered before the window day advances or the matchday is played; a fourth kind, the loan (WM-270, WM-271): a clone is lent once a season (his `lentSeason` is the season of his last loan, one ended early included), whether or not he joined a club this season, and a clone who joined a club this season, by a loan too, is bought only for the next one; a clone on loan may be bought from his owner by any club, his borrower included, the purchase opening and running as any other with the owner as its seller and, since the loan is his move of the season, agreed for the next season's summer window (WM-245, WM-270); his owner may renew him, and if his contract ends this season any club but his owner may open a pre-contract with him (WM-253); no club may lend him again; a loan negotiation counts among its club's open purchase and free-agent negotiations; several clubs may each hold an open loan negotiation for one clone, beside other clubs' open purchases and pre-contracts of him, while none is a deal agreed and waiting (WM-99, WM-41) and he is in no renewal; a purchase opens beside other clubs' loan and pre-contract negotiations by the same test; a club holds one negotiation for a clone, of either kind; an AI club opens no loan while 3 AI clubs' loan negotiations for him are open, the bids not counted, and the loan negotiations do not count among the 3 bids; as the seller, the user's club, unless the autopilot plays it, may agree the fee with several of the clone's bidders, and the clone holds personal terms with each of them at the same time (WM-93, WM-97); an AI seller agrees one; a free-agent signing opens and runs on a matchday as a purchase does, by WM-97's offers, counters and walk-away, and once agreed there it is a pending signing (WM-245) that moves the clone as the next window opens; on the matchdays after the winter window (20–38) no club buys a clone in the last season of a professional contract with no renewal agreed: `open-negotiation` refuses `free-in-summer`, the AI clubs do not consider him, and he is signed on a pre-contract (WM-253); talks already open go on.
- **Unit:** open negotiations per club (≤ 3 for an AI club, ≤ 12 for the user's club); open purchase bids per clone by AI clubs (≤ 3), the user's not counted; club moves per clone per season (≤ 1, a loan included)
- **Mechanic:** `negotiation`
- **Used by:** `ai/loans.ts`, `ai/market.ts`, `career.ts`, `commands.ts` and 9 more
- **Rationale:** one place per clone stops a clone from being sold twice and lets each answer stand. Several clubs may bid for one clone, so the market has contested deals. The limit of open talks keeps a club from holding talks for many clones at once.

### WM-93: Fee negotiation
- **Value:** the buyer offers a fee `F`; an AI seller answers with one uniform draw `u` from stream(seed, 'fee-answer', season, period, buyer, clone, round), with `x = F / R` (WM-94), read against 90% of `R` on the deadline day: it agrees when `u < p_yes`, `p_yes = 1 / (1 + exp(−ln(x / 1.0) / 0.3))`; it rejects, closing the negotiation, when `u < p_yes + (1 − p_yes) × p_end`, `p_end = 0.4 / (1 + exp(ln(x / 0.6) / 0.2))`; otherwise it counters at the larger of `R` and `F` plus 10%, rounded up to the k. No offer is refused on its size alone and none is sure of a yes: `p_yes` is 0.09 at half of `R`, 0.5 at `R` and 0.71 at 1.3 `R`, and `p_end` falls from at most 0.4 for an offer far under `R` to 0.03 at `R`. An agreed fee is final and the negotiation moves to personal terms (WM-97). For a clone on his club's transfer list with announced asking price `Q` (WM-310's `A`, his club's estimate raised by its margin), when no other club's agreed fee is above `Q`, an offer at `Q` or above is agreed with no draw, the reservation price counts at most `Q` and at least the share of `Q` the seller holds to, 0.95 at the buyer's 1st offer, 0.88 at the 2nd and 0.80 from the 3rd (`WM310.hold`), `p_yes` falls with slope 0.15 (`WM310.holdSlope`) in place of 0.3, and every counter is at most `Q`; a clone with no asking price is unchanged, and another club's agreed fee above `Q` counts (below). After a day's value step (WM-107), a seller's counter waiting for the buyer (the fee stage, the buyer's turn, with a counter) is lowered to the clone's announced asking price today when it stands above it, unless another club's agreed fee is above that price; the AI clubs' own estimate and reading of the clone stay on WM-310's estimate without the margin. With several bids for one clone (WM-92) an AI seller answers every bid waiting for it together, each with its own draw: those it rejects close; it agrees every one it would agree, and on the deadline day, when the clone answers in the same move, the highest offer alone, ties to the earlier bid; it counters each of the rest, and each counter tells the buyer `rivalK`, the highest offer among the clone's other open fee-stage bids when it is above this bid's, else none; a user seller's counter tells it too. A fee a club agrees, the user's or an AI club, closes no other bid: each stays open and may be agreed as well, and one the user declines closes `rejected` as before; on the deadline day a fee agreed by an AI seller, or by the user's club under the autopilot, closes every other open bid for the clone in its fee stage with end `outbid`. A bid opened while another club's bid for the clone is in personal terms, its fee `A` agreed, is answered against `P = max(R, A)`: `x = F / P` (against 90% of `P` on the deadline day), and the counter is the larger of `R` and 10% above the larger of `F` and `A`, rounded up to the k; its counters' `rivalK` counts `A`; a yes agrees the fee and opens the new buyer's personal terms, unless the clone refuses him (WM-97), and the first club's talks go on beside them, whoever sells: the clone talks with both (WM-97; an old save may hold talks that ended `taken-over`); when a purchase completes or waits for the seller's replacement (WM-99), every other open bid for the clone in its fee stage closes `outbid`, and every other club's personal terms with him close `chose-other` with a transfer-news item `chose-other` (WM-113); a purchase that completes or waits also closes every other club's loan negotiation for the clone, `sold`, and every other pre-contract `chose-other` with one item from the pre-contract's club to the buyer at its agreed fee, and a loan that completes or waits for a place (WM-271) closes every other open loan, purchase and pre-contract for him, `lent`; a fee agreed closes no loan negotiation, since the clone has not signed; in talks opened on a clone his AI club marks Not for sale, and while it still does, a bid under his floor of the day the talks opened closes them with end `not-for-sale`, with no counter; from the floor up the answer is the one above
- **Unit:** probabilities of a draw; multipliers; the deadline day's reading against 90% of `R`
- **Mechanic:** `fee-negotiation`
- **Used by:** `ai/market.ts`, `commands.ts`, `negotiation.ts`, `season.ts` and 2 more
- **Rationale:** The seller's price follows its situation (WM-94) and its answer is a chance, so a buyer never knows the answer before it offers, a low offer for a clone the seller wants to move can succeed, and a high one can still be turned down. A counter at least 10% above the offer keeps a seller from countering below a bid it was offered.

### WM-94: Reservation price
- **Value:** `R = M × place × money × age × buyer × window × unsettled × exp(0.38 × N(0,1))`, with `M` the market value (WM-107). `place`: for a clone on the transfer list (WM-95) 0.95 when it starts in its club's current auto-lineup, 0.85 when it is a lineup slot's bench cover (the best eligible non-starter there), 0.75 otherwise; for any other clone `1.3 × (1 + 0.02 × loss)` when it starts, with `loss` the slot-value points the lineup loses when the club's best eligible non-starter takes its slot (0 when that clone is at least as good), 1.0 for a bench cover and 0.95 otherwise, and at least 1.3 for one of the club's 3 most valuable clones. `money`, the first that applies: 0.6 under an Accord sale order (WM-241), 0.75 with the budget below 0, 0.9 when 38 × the wage bill exceeds WM-108's wage share of the expected revenue, else 1. `age`: 1.9 under 21, 1.33 from 21 to 24, 1.0 from 25 to 28, 0.75 from 29. `buyer`: 0.79 for a buyer in the poorest quarter of the clubs by expected revenue, 1.33 in the richest, else 1. `window`: 1.13 in a window's last 7 days, × 0.95 in the winter window, 1 on a matchday. `unsettled`: 0.85 when the clone is unsettled (WM-97). For a clone on loan the club is his owner, whose lineup lacks him, so his place is the one he would take in it: a starter where his slot value beats the starter's, with `loss` the points he adds there, else a bench cover where he beats the bench cover, else neither. The normal draw comes from the `'negotiation'` stream once per negotiation; `R` is hidden. A club estimates `R` as the same product without the noise and the unsettled factor (WM-109, WM-110); the estimate is the AI buyers' alone and no screen shows it; a clone with an asking price is estimated at it: the user's price as he set it, and an AI club's as the estimate above × (1 − cut)^t, so an AI seller's `R` for a clone on its list falls by the same (1 − cut)^t. WM-310: for a clone on his club's transfer list with asking price `A`, when no other club's agreed fee is above `A`, the reservation price `R` counts at most `A`, and at least the share of `A` the seller holds to, in the seller's answer (WM-93), so an offer at `A` or above is agreed and every counter is at most `A`
- **Unit:** Cr (k); multipliers
- **Mechanic:** `reservation-price`
- **Used by:** `ai/market.ts`, `negotiation.ts`, `types.ts`
- **Rationale:** A starter costs more because the seller must replace it, a clone the club lists or does not use costs less, a seller short of money sells cheaper, a rich buyer pays more, and the window's last week raises prices.

### WM-95: Transfer list
- **Value:** an AI club lists, shown as a flag, every starter whose wage is above the median wage of its 11 starters while its wage bill × 38 exceeds 68% of its revenue of the season before (WM-108) plus its free budget, the budget less the fees committed to its pending arrivals (WM-245) and a reserve of 10% of that revenue, 0 at least; while its budget is below 0 it also lists every non-starter and every starter aged 30 or more; otherwise it lists a non-starter (outside its current auto-lineup) when the clone is aged 30 or more with a wage above 1.2 × its fair wage (WM-84), when it is unsettled (WM-97), when its wage is above the median wage of the club's 11 starters, or when its role holds more eligible clones than the WM-15 quota, lowest `draftScore` first. The AI rule lists no clone who joined his club this season (his `joinedSeason` is the current season: a purchase, a free-agent signing or any other arrival, WM-195), whatever these conditions; the user may list him, and a sale moves him in the next summer's window (WM-245), because WM-99 forbids anyone to buy him; from the rollover he is judged by them as every other clone. The user's club lists the clones the user lists: `set-listed` lists or unlists one of the user's clones aged 16 or more outside a youth agreement who did not join his club this season, in any phase while the user has a club and whether or not the clone is in talks; it is rejected, in this order, `invalid-command` (an id that is not an integer or a flag that is not a boolean), `unknown-clone`, `not-your-clone` (another club's clone or a free agent), `academy` (a clone aged 15 or less or on a youth agreement, WM-86) and `on-loan` (a clone on loan, WM-271); the card of a clone who joined the user's club this season says that a sale moves him next summer and that clubs bid for him after the winter window (WM-109). A clone arrives at a club unlisted; a listing lasts until it is removed, the clone leaves the club or the user leaves the club, and it is part of the world; `set-listed` takes an optional `askingK`, the user's asking price, an integer from WM-99's fee minimum to its maximum, which lists the clone at that price or changes it while he is listed; a command without it keeps the price he has, or when he has none gives him his market value clamped to WM-99's fee minimum and maximum; `null` and any other value are rejected `invalid-command`; unlisting removes the price; a save's listed clone with no price takes that same default when it is loaded; an AI club's listed clone carries WM-310's asking price, and every listing counts the windows the clone stays on it unsold; `set-not-for-sale` marks or unmarks one of the user's clones Not for sale, rejected in the order and for the reasons of `set-listed`; marking him takes him off the transfer list with his asking price and unsold windows, and listing him takes the mark off, so no clone holds both; the loan list (WM-274) is independent of it; the mark ends as a listing does, when the clone leaves the club (a loan included) or the user leaves it. An AI club opens a purchase of a marked clone only with a fee at or above his floor, `ceil(max(2 × M, M + 12,000k))` with `M` his market value on the day (`WM95.floorTimes`, `WM95.floorPlusK`), and a club whose bid limit (WM-110) is under it does not take him as a candidate (WM-109); talks open when he is marked go on by their own rule. An AI club marks clones too: of its 2 best eligible clones aged 31 or less, by slot value in their main position (ties to the lower id), those with a professional contract beyond the season or a renewal agreed, not on loan, not joined this season, not on its transfer or loan list, not unsettled and with no transfer agreed; the next best takes no place left; a club whose WM-94 money factor is below 1 marks none. Its marks are read from the world on each reading: nothing is stored and nothing is drawn. The user's bid and an AI club's for such a clone meet the same floor (WM-93); the user sees the mark on the Market row, the card and the offer sheet. No screen states the floor
- **Unit:** listing conditions; multiplier 1.2; share of revenue 68%; reserve 10% of revenue; set-listed rejection reasons (5); asking price Cr (k); Not for sale floor 2 × market value and + Cr 12,000k; clones an AI club marks ≤ 2, aged ≤ 31
- **Mechanic:** `transfer-list`
- **Used by:** `ai/market.ts`, `commands.ts`, `negotiation.ts`, `offers.ts` and 3 more
- **Rationale:** clubs sell what they do not use: surplus in a role, overpaid veterans, clones that want to play elsewhere and bench players on starters' wages. A listed clone's reservation price falls by 20% (WM-94), which moves those clones toward clubs that would start them. A club whose wage bill runs above the AI target of 68% of revenue (WM-108) sells its most expensive starters before its budget falls below 0; season-1 contracts are signed at demand whatever the revenue (WM-85), and the highest club wage bill in season 1 averages 91% of revenue.

### WM-96: Wage demand and length
- **Value:** `demand = max(3, fairWage × clamp(1 + 0.15 × z(ambition), 0.8, 1.25) × free × old × pop)` k per matchday, `old = max(0.3, 1 − 0.05 × max(0, age − 31))` what the years take off a veteran's demand (0.95 at 32, 0.80 at 35, 0.65 at 38, 0.55 at 40, 0.30 from 45), `pop = 0.9 + 0.3 × popularity / 255` the clone's popularity factor (WM-244), the same at every club, with `z(ambition)` from the clone's own potential on the clones' scale (the DNA mean 176.0 and sd 35.6 × the mean fidelity of WM-2); `free = max(0.7, 1 − 0.15 × unsigned seasons)` for a free agent, 1 otherwise; preferred length 4 seasons up to age 25, 3 at 26–30, 2 at 31–32, 1 from 33
- **Unit:** k per matchday; seasons
- **Mechanic:** `personal-terms`
- **Used by:** `accord.ts`, `ai/market.ts`, `ai/transfers.ts`, `contracts.ts` and 4 more
- **Rationale:** an ambitious clone asks more (+15% per standard deviation, within −20% and +25%); a free agent's demand falls with each unsigned season, down to 70%. The demand is the same at every club: a wage discount at popular clubs added to the loop from success to popularity to revenue and widened the strength spread in the reference simulation, so popularity acts through revenue only (WM-100, WM-101). Young clones want security over several seasons, veterans short deals. The years lower a demand beside what a weaker clone already loses through fairWage: the reported pay of well-known players in Europe who renewed or moved at 37 to 41 fell by half or more, stars included, so the same factor holds for every clone. The demand is shown in the negotiation; the ambition behind it is not (WM-9).

### WM-97: Personal terms
- **Value:** the clone's reservation wage is `rw = demand × U(0.85, 0.95) × floorFactor × length`, drawn once per negotiation from the `'negotiation'` stream and hidden. `floorFactor = 1 − cut / 100`, `cut = min(10, 2 × max(0, age − 29))%`, plus 5% for a starter of the club's current auto-lineup in a renewal, or 5% for a reserve there aged 30 or more, and halved when `z(ambition) > 0.5`; a purchase, free agent's signing or pre-contract has no place part; a youth agreement's first contract multiplies `rw` by 0.9 (`WM97.firstContract = 0.9`). In a renewal asking more than the present wage `W` when the demand is above `W` and `rw` above `W`, `rw` falls by `share × (rw − W)`, `share` 0.25 when the contract ends this season or 0.5 when it runs later, halved when `z(ambition) > 0.5`, and the floor's limit becomes 60% of the demand (`hidden.leastPct`) in place of 70%. `length` is `1 + 5%` for each season by which the offered length is shorter than the preferred one; each season beyond it takes off 6% when the preferred length is 1 or 2, 3% when it is 3 and nothing when it is 4, at most 12% (`WM97.floor = { ageFrom: 30, agePct: 2, ageMax: 10, starterPct: 5, reservePct: 5, ambitious: 0.5 }`, `WM97.long = { pct: { 1: 6, 2: 6, 3: 3, 4: 0 }, max: 12 }`, `WM97.raise = { lastSeason: 0.25, later: 0.5 }`, `WM97.leastPct = 70`); the floor is whole k, `max(⌊rw × length⌋, ⌈leastPct% × demand⌉, WM-96's minimum)`; the clone opens by asking its demand, accepts an offer at or above the floor, walks away from an offer below 60% of the demand or after the buyer's 3rd offer, and otherwise counters by halving the gap between its last ask and the offer, not below the floor and at most `lengthAsk = max(WM-96's minimum, round(demand × length))`; on the deadline day it counters at the floor. As personal terms open for a purchase or a signing, the clone scores the move, `S = place + level + wage + past + taste`: `place = 0.5 × clamp(1 + z(ambition), 0, 2) × a_p × (his place at the buyer − his place now)`, a place 2 for a starter of the club's current auto-lineup, 1 for a lineup slot's bench cover (at the buyer: above its bench cover in one slot), 0 otherwise, `a_p` 1.3 up to age 23, 0.8 from 31, 1 between; `level = 0.5 × clamp(1 + z, 0, 2) × a_l × Δ`, `Δ = (the buyer's popularity − his club's) / 51 + (λ at the buyer − λ at his club) / 0.1 + (his club's tier − the buyer's tier)`, λ a club's level, `ln O + ln Rs` (WM-23) of its current lineup, the one `place` reads (the λ part is 0 when either club fields none), the tier 0 for a Liga Prima and 1 for a Liga Secunda (WM-248), so a move down a division costs 1 more than the same move within it, his club and his place now, for a clone on loan, being his owner and the place he would take there; `a_l` 2.5 up to age 21, 1.25 at 26 and 0 from 35, linear between; an idle clone, `idle = clamp(1 − his starts share / 0.3, 0, 1)`, where the share is his starts over the matchdays played this season once at least 10 were played (19 in the winter window; on a matchday the matchday about to be played, as `unsettled` counts them), else over the last season's 38 when the season is later than 1, and 0 with nothing to read (season 1 before matchday 10), for a free agent, for a clone on loan and for one who joined his club this season (`WM97.idle = { share: 0.3, level: 0.75, fromMatchday: 10 }`), has his place now count × (1 − idle) and a negative level part multiplied by 1 − 0.75 × idle, a positive level unchanged; `wage = a_w × clamp(ln(demand / present wage), −1, 1) − 0.25`, `a_w` 0.7 up to 23, 1.3 from 30, 1 between; a free agent counts only his place at the buyer and a wage term of + 0.5; `past = 0.3` when the clone's legend played for the buyer, by WM-144's link between a career's clubs and a club of the world, for a purchase, a free agent's signing and a pre-contract (WM-253) and for every buyer, the user's club included, otherwise 0 (0 also in a world without WM-144's link, the 20-club fixture); `taste = 0.5 × N_season + 0.3 × N_talks`, `N_season` from stream(seed, 'taste', season, clone), the same for every club, `N_talks` from the `'negotiation'` stream. He refuses the buyer when `S < −1`, naming as his main reason the most negative of place, level, wage and taste (`stay` for the taste, and when none is negative; `past` is never one); otherwise `rw` is multiplied by `clamp(1 − 0.1 × S, 0.85, 1.2)`. No club sees his ambition or his taste: a club's chance that he joins is `Φ((place + level + wage + past + 1) / σ)` at `z = 0` with no taste, the level with its λ and tier parts, `σ = √(0.5² + 0.3² + (0.7 × (place + level))²)`, 0.7 the spread of `clamp(1 + z, 0, 2)` (WM-109); no screen, message or rejection names `past`. An unsettled clone refuses each renewal talks for his place with a chance of `0.9 − 0.4 × share / 0.3`, `share` his starts over the matchdays below, so 90% with no start and near 50% at the bar (`WM97.placeRefusal = { most: 0.9, least: 0.5 }`), drawn once for each talks from stream(seed, 'renewal-place', negotiation) before he weighs the wage, and new talks draw again (WM-98); a clone aged 20 or more (`WM97.unsettledFrom = 20`) is unsettled when `z(ambition) > 0.5` and it started fewer than 30% of the matchdays of the current and the previous season, and one under that age is never unsettled; a loan's score has no wage term, its level is the popularity gap alone at an age weight of 0.8 with no λ or tier part, and he refuses it below −0.5 (WM-273); the clone holds personal terms with every club whose fee his club agreed (WM-93; an AI club too), or, for a pre-contract, with every club that opened one with him (WM-253), at the same time, each talk under this rule with its own `rw` and its own `S`, and a refusal ends that club's talks only; on his turn he answers all of them together, once a window day or matchday and on the deadline day once a round (WM-91): of the talks that this answer agrees, by his yes to the offer or by an AI buyer's yes to his counter in the same move (WM-110), he takes the move he scores highest with the wage agreed, `S + a_w × (clamp(ln(agreed wage / present wage), −1, 1) − clamp(ln(demand / present wage), −1, 1))`, ties to the earlier talks, and the next when its deal fails a completion check (WM-99); the deal done, or waiting for the seller's replacement (WM-99) or a place (WM-41), closes every other club's personal terms with him with end `chose-other`, each with a transfer-news item (WM-113); a free agent hears every club that opened a signing with him in the same way: he agrees no sooner than `WM97.hearsDays` = 2 window days after the first still-open signing opened, one matchday after it outside the windows, and at once on a deadline day, on the season's last matchday and in a window for a signing opened on a matchday, while a refusal ends a club's talks at once; then he answers them together, and the signing done, agreed for the next window or waiting for a place ends the others `chose-other`, each with a news item and no fee; a pre-contract done or waiting for a place also closes his club's open renewal `signed-elsewhere` (WM-253)
- **Unit:** score points (refusal below −1; a loan's below −0.5); multipliers; buyer offers (≤ 3)
- **Mechanic:** `personal-terms`
- **Used by:** `ai/loans.ts`, `ai/market.ts`, `contracts.ts`, `negotiation.ts` and 2 more
- **Rationale:** A clone weighs playing time, the club's level and the wage against his ambition and his present place, with a part no club sees, so a young starter at a big club who would sit on a smaller club's bench refuses almost always, a 32-year-old in the stands offered a starting place and a raise joins almost always, and a club can only estimate his answer. A longer contract is security, so it never raises what a clone asks: a young one, who expects to earn more soon, gives nothing for it, and the discount grows with age. An ageing player trades wage for security, so his floor falls with age and a long contract from a short preferred length, while a settled starter or reserve accepts a little less to stay; an ambitious clone (z above 0.5) holds his floor higher, and a club can still only estimate his answer. A clone who has hardly started this season reads his present place less and accepts a step down more readily (idle, WM-97).

### WM-98: Renewals
- **Value:** in a window a club may open a renewal with one of its clones in the last season of its contract or youth agreement, and the user's club may also open one on any matchday; the user's club may open one with any clone it holds under contract or youth agreement whose renewal is not agreed, in any season of it, on any window day or matchday, for a length whose last season (the current season plus the agreed 1–5) is later than the contract's; or is the contract's last season, so a renewal may change the wage alone and a clone with five seasons to run renews for 5 seasons; AI clubs still open theirs only in the last season (WM-111); it runs personal terms only (WM-96, WM-97); the clone answers on the next day the engine plays: the next window day, or the matchday as it is played; a renewal agreed in the last season starts with the next season and runs the agreed 1–5 seasons; one agreed before the last season replaces the contract or youth agreement at once with a contract whose wage is paid from the next matchday played and whose last season is the current season plus the agreed 1–5; a failed renewal leaves the old contract to expire at rollover (WM-89), and the clone leaves on a free; a renewal that ended without agreement (the clone walked away or refused, the club walked away, or the deadline closed it) cannot be opened again in the same window, nor before the next matchday is played when it ended outside a window; in a window it is barred for 3 days after the day it ended (`WM98.retryDays = 3`: on window day d barred while the day is under d + 3), a renewal refused as unsettled as any other, and a renewal closed in a window by an older save with no ending day is barred for the rest of that window; the last matchday closes every negotiation still open, purchases included (`deadline`); a clone with a pending transfer is not renewed (WM-245); nothing locks a renewal for the season, and a contract in its last season is never a decision the engine waits on; until the clone signs another club's pre-contract his club may renew him, also while that club's pre-contract talks with him are open, none waiting for a place, and a renewal agreed first ends every open pre-contract talk (`renewed`); a pre-contract he signs or that waits for a place ends his club's open renewal (`signed-elsewhere`), and once signed or waiting he is not renewed (his pre-contract is a pending transfer); the newspaper's renewal notice (the `contracts-ending` item) is published in the summer day 1 issue and the issue that opens the winter window (matchday 19's), each listing only the user's clones whose contracts end this season, with no renewal agreed and no pending transfer (WM-245), youth agreements included; the Home's notice reads the same list from the world on every day of the season (the summer window, matchdays, cup days and the winter window), empty in the draft and at the season's end and without a user's club, so a renewal, release, sale or agreed move leaves it at once; a clone on loan is renewed by his owner alone, by these rules, and his borrower's renewal fails `on-loan`
- **Unit:** seasons
- **Mechanic:** `renewals`
- **Used by:** `career.ts`, `contracts.ts`, `negotiation.ts`, `news.ts` and 3 more
- **Rationale:** a club extends a player entering the final year of a contract or lets the contract run down; the summer and winter windows give two chances, and the user every matchday besides. Reference simulation (before WM-97's age, length and present-wage floor): 88% (6% refused, 6% failed on terms) of renewals opened are agreed; the floor moves that figure, and no new reference run has been recorded. AI clubs open renewals only on day 1 (WM-111), so the rule changes nothing for them. The new contract replaces the old one at once because a contract carries one wage, and a deferred one before the last season would hold two for more than a season.

### WM-99: Negotiation command checks
- **Value:** a negotiation command fails with the first reason that applies, in this order: `window-closed`, `unknown-negotiation`, `not-your-turn` (an accept or a counter on the other side's turn; a walk-away is accepted on either side's turn and closes the talks as on its own, except a seller's once the fee is agreed, which is final (WM-93), and on a deal agreed and waiting for the seller's replacement; the buyer may walk away from a deal waiting for a place in his own squad), `negotiation-closed`, `deadline` (an accept or a counter on the deadline day after the user's 3 answers of that day in that negotiation, WM-91; a walk-away is always accepted), `unknown-clone`, `own-clone` (a renewal of a clone whose new contract is already agreed; , `academy` (a purchase or signing of a clone aged 15 or less), `clone-in-talks` (the clone is in a negotiation that bars this one, WM-92: any for a signing or a renewal; for a purchase a renewal or signing, a deal agreed and waiting for the seller's replacement, or a bid by the same club, and for an AI club 3 AI clubs' bids already (a bid in personal terms and the bids of other clubs do not bar the user's); for either a pending transfer, WM-245), `renewal-ended` (a renewal that ended without agreement and still bars (WM-98)), `free-in-summer` (a purchase, after the winter window, of a clone who leaves for nothing in the summer, WM-92; checked before `clone-in-talks`), `lent-this-season` (the reason of a loan, WM-271, and of the user's loan listing, WM-274), `negotiation-limit` (a 7th open purchase or free-agent negotiation of the user's club, an AI club opens no 4th, WM-92), `invalid-amount` (a fee that is not an integer from 1k to 1,000,000k, or a wage that is not an integer from 3k to 1,000,000k a matchday), `invalid-length` (not 1–5 seasons, or a renewal whose last season, the current season plus the length, is earlier than the contract's), `budget-negative` (WM-90), `insufficient-budget` (a fee above the buyer's budget less the fees committed to its pending arrivals, WM-245, and to its deals waiting for a place); completion re-checks the last two and moves nothing when one fails; a full squad refuses no command, and the deal waits for a place (WM-41); a purchase whose sale would leave the seller below 22 eligible clones or a WM-41 role minimum (its pending departures not counted, its pending arrivals counted) and that WM-90 sell-and-replace does not cover opens and runs as any other, and at completion is agreed and waits: the negotiation stays open on the clone's turn, so no command of either club applies to it and the clone is in no other talks, it re-checks its completion at each later step, oldest first, so one replacement completes one sale, and it closes `no-replacement` as the window's deadline day ends, or after the season's last matchday for a deal agreed outside a window; outside a window a renewal of the user's own clone, a purchase of a club's clone and a free agent's signing open and run on a matchday, the agreement of a purchase or a signing a pending transfer (WM-245), and every other negotiation command fails `window-closed`; a loan negotiation's reasons and their order are WM-271's, and `on-loan` rejects any negotiation for a clone on loan but his owner's renewal
- **Unit:** 17 rejection reasons (2 more, WM-271)
- **Mechanic:** `offer-acceptance`
- **Used by:** `ai/market.ts`, `commands.ts`, `contracts.ts`, `negotiation.ts` and 4 more
- **Rationale:** one ordered list answers the user and the AI alike, every reason maps to plain-language copy, and an invalid command leaves the world unchanged (T3). A walk-away on the other side's turn withdraws the offer waiting for its answer; that side's answer is never drawn, so the party that withdraws learns nothing of it.

## 17. Revenue and popularity

### WM-100: Media rights
- **Value:** a league pot of Cr 361.76M per season (WM-43's league revenue factor 0.76 times Cr 476.0M): 53% in equal shares (Cr 9.59M per club) and 17% in proportion to each club's share of its division's popularity when each instalment is paid (WM-104), both paid in 38 matchday instalments; 30% by final position on entering the season summary, `(21 − position) / 210` of Cr 108.53M: 1st Cr 10.34M, 10th Cr 5.68M, 20th Cr 0.52M; in the four-league world each division shares its own pot (WM-130) in the same shares; the commercial income of WM-309 is paid on top of the pot
- **Unit:** Cr (k) per season
- **Mechanic:** `media-rights`
- **Used by:** `events.ts`, `finance.ts`, `lifecycle.ts`, `season.ts` and 2 more
- **Rationale:** in 7863 the league sells broadcast, streaming and immersive rights centrally. A share paid alike to every club is equal; a share by sporting results, of the season or of the last five seasons, is by final position, the one result the game pays on; a share by television audience, broadcasts, spectators, supporters or public interest is by popularity (WM-104); a share for young players, which the game does not pay on, is left out and the league's other shares scaled to 100%, as is central commercial income, which is not media money.

  | League | Its rule | Equal | Final position | Popularity |
  |---|---|---|---|---|
  | Premier League, 2023/24 | UK rights 50% equal, 25% merit by league position, 25% facility fees by UK broadcasts; international rights equal up to their 2019/20 level, the increase since by league position [S63]; paid in 2023/24: £1,738.0M equal, £591.7M merit, £312.0M facility fees [S64] | 65.8% | 22.4% | 11.8% |
  | Serie A, 2024/25 | 50% equal; 28% results (11.2% the season's position, 2.8% its points, 9.33% the last five seasons, 4.67% history); 22% roots (12.54% spectators, 8.36% television audience, 1.1% young players' minutes) [S65] | 50.6% | 28.3% | 21.1% |
  | La Liga, from 2015/16 | 50% equal; 25% results over the last five seasons; 25% social roots (a third season tickets and gate, two thirds the club's part in generating the rights' revenue) [S66] | 50.0% | 25.0% | 25.0% |
  | Bundesliga, from 2025/26 | 50% equal, 43% performance, 4% youth, 3% interest (TV reach and members) [S67, S68] | 52.1% | 44.8% | 3.1% |
  | Ligue 1, 2014/15 | fixed share and club licence €218.3M, ranking of the season and of the last five €131.0M, notoriety (broadcasts over five seasons) €118.7M [S69, S70] | 46.6% | 28.0% | 25.4% |
  | Mean of the five | | 53.0% | 29.7% | 17.3% |

  The rule rounds the mean to 53% / 30% / 17%. The sources set shares, not a pot or a timing for the game's leagues, so the pot, the 38 instalments, the merit's `(21 − position)` steps and each division's own pot (WM-130) are the game's own.

### WM-101: Tickets
- **Value:** each home league match earns `attendance × price`, the price Cr 12.16 per spectator (WM-43's league revenue factor 0.76 times Cr 16); `attendance = min(capacity, 196 × popularity × form × appeal)`, popularity on 0–255 (WM-104) as it stands when the matchday's money is paid at its close, before the steps of its matches; `form = 0.85 + 0.1 × points per game over the club's last 5 league matches` (1.5 before the first match); `appeal = 0.9 + 0.2 × visitor popularity / 255`; the price is fixed in v1; in the four-league world the price is that of the home club's division (WM-130)
- **Unit:** spectators; Cr per spectator
- **Mechanic:** `tickets`
- **Used by:** `events.ts`, `finance.ts`, `season.ts`, `types.ts`
- **Rationale:** demand rises with the club's following, its recent results and the visitor's draw, and capacity caps it. Serie A averaged about 31,000 spectators in 2023/24, with fill rates by club from 56% to 98.5% and an unweighted mean near 78% [S21]. Reference simulation: mean attendance 29,500, occupancy 82%, 13% of matches sold out.

### WM-102: Running costs
- **Value:** 30% of every revenue (media rights, tickets, cup prizes, the shirt sponsor's money and commercial income) goes to running costs when it is received
- **Unit:** share of revenue
- **Mechanic:** `running-costs`
- **Used by:** `finance.ts`, `season.ts`, `sponsors.ts`, `types.ts`
- **Rationale:** staff, facilities, travel and the academy cost money beside wages. UEFA reports that these costs keep clubs from profit but gives no share we could use [S14], so 30% is a design value: with the AI's wage target of 68% of revenue (WM-108) an average club keeps about 2% of its revenue before transfer fees.

### WM-103: Heritage
- **Value:** each league club has a heritage score, an input at world creation and fixed for the career: the number of legends of the pack who played for the club, from 12 to 133 in the 20-club fixture
- **Unit:** legends
- **Mechanic:** `heritage`
- **Used by:** `finance.ts`, `lifecycle.ts`, `types.ts`, `world.ts`
- **Rationale:** the clubs whose history the DNA bank carries start with the larger following and the larger stadium (WM-104, WM-105). Heritage is an input rather than a pack lookup, so fictional franchises can receive a value later.

### WM-104: Popularity
- **Value:** popularity is an integer 0–255 (P7), shown in stars (WM-1, WM-9); initial popularity `P₀ = clamp(round(51 + 15.3 × √heritage), 26, 230)`, heritage weighted by WM-315: from 104 to 227 in the fixture. After every league or cup match, a friendly excepted, each of the two clubs' popularity moves by `0.8 × (points − xp)`: points 3 for a win, 1 for a draw and 0 for a defeat, by the goals at the end of the match, extra time included, a tie settled on penalties a draw; `xp = 3 × p(win) + p(draw)` from WM-27's odds of `λ_home = 1.40 × e^{2.8 (s_home − s_away)}` and `λ_away = 1.12 × e^{2.8 (s_away − s_home)}` (Poisson to 12 goals, normalised), `s` the WM-17 strength of the lineup each club kicked off with against the means the match is settled with (WM-69: its division's, a cup's WM-131 means); at a neutral venue both base rates are 1.26. A club's steps of a matchday's matches (its league match and its cup matches of the matchday's dates) add up and are held as its due thousandths until the matchday's close, where they move it once after the matchday's money (WM-262); so the matchday's money and gates (WM-100, WM-101, WM-309) and the clones' steps of its matches (WM-243) read the popularity the club had when the matchday opened. On entering the summary, after the merit share and before the season's record: each division's champion gains 10 and its 2nd and 3rd 5; a league cup's winner gains 5 and its losing finalist 2.5; a continental cup's winner gains 10 and its losing finalist 5; a club's steps of the summary add up. Each step moves the club's rest, an integer 0–999 kept with its popularity: `t = rest + round(1000 × step)`, popularity gains `⌊t / 1000⌋` within 26–255 and the rest becomes `t − 1000 × ⌊t / 1000⌋`. Then every club of a division moves by the same whole number, `round(m₀ − m)`, within 26–255, its rest unchanged: `m₀` is the division's mean popularity when its season was drawn (at New Career, or at the rollover after promotion, relegation and the clubs that enter), `m` its mean after the summary's steps; a season drawn before this rule holds no `m₀` and skips it. Heritage sets only the start: there is no other step at the season's end and no pull back toward `P₀`
- **Unit:** popularity 0–255
- **Mechanic:** `popularity`
- **Used by:** `club-popularity.ts`, `finance.ts`, `lifecycle.ts`, `match.ts` and 8 more
- **Rationale:** the square root turns an 11-to-1 heritage range into a following about 2.2 to 1. The step reads each result against the one the two clubs' strengths expect: at home against a club 0.2 stronger a win gives +1.91 and a defeat −0.49, against a club 0.2 weaker a win gives +0.41 and a defeat −1.99, so a small club winning more than it should gains most and a club that keeps winning what it is expected to win gains little.

### WM-105: Stadium capacity
- **Value:** `capacity = 5,500 × √heritage`, heritage weighted by WM-315, rounded to the nearest 100 seats: a club of heritage 133 has 63,400 and one of heritage 12 has 19,100; fixed in v1
- **Unit:** seats
- **Mechanic:** `stadium-capacity`
- **Used by:** `finance.ts`, `lifecycle.ts`, `new-career.ts`, `types.ts` and 2 more
- **Rationale:** Serie A grounds range from about 16,000 to about 76,000 seats [S21]; the square root keeps the smallest ground about a third of the largest. Stadium expansion is out of scope for v1.

## 18. Market value

### WM-106: Fundamental value
- **Value:** `V* = min(99,900, max(80, 4,000 × (draftScore / 150)^7.25 × role × ageMult × form × contract × injury × pop))` k, `role` the factor of the line of the clone's main position: goalkeeper 0.70, defender 0.80 (the DF slots and the libero), midfielder 0.90 (the DM, MF and AM slots), forward 1 (the FW slots); `pop = 0.9 + 0.3 × popularity / 255` the clone's popularity factor (WM-244); `ageMult` 1.00 up to 27, 0.90 at 28, 0.80 at 29, 0.65 at 30, 0.50 at 31, 0.40 at 32, 0.30 at 33, 0.20 from 34; `form = clamp(1 + 0.15 × (r − 6.1), 0.85, 1.15)` with `r = (sum of ratings this and last season + 6.1 × 10) / (starts this and last season + 10)` (WM-68); `injury = max(0.70, 1 − 0.008 × matchdays still to miss)` (WM-32, WM-33), 1 for a fit clone; `contract` 0.70 when the current season is the contract's last, 0.85 with two seasons left, 1.00 with three or more and for free agents; `V*` is hidden
- **Unit:** Cr (k)
- **Mechanic:** `valuation`
- **Used by:** `positions.ts`, `valuation.ts`
- **Rationale:** `draftScore` (WM-10) carries ability and, up to 21, growth prospects; values rise steeply with quality, for a forward draftScore 120 → Cr 0.8M, 150 → Cr 4.0M, 170 → Cr 9.9M, 190 → Cr 22.2M, 210 → Cr 45.9M, 230 → Cr 88.7M. `draftScore` is on one scale for every role, so without the factor the best goalkeepers were priced as the best forwards. Against the forwards' mean, the means of the years 2005–2010 are 0.65–0.67 for the goalkeepers, 0.59–0.62 for the defenders and 0.89–0.91 for the midfielders; in 2026 they are 0.34–0.43, 0.55–0.65 and 0.88–0.96.

### WM-107: Market value walk
- **Value:** every clone's market value `M` is shown and moves after each matchday and each window day: `ln M ← ln M + 0.1 × (ln V* − ln M) + 0.04 × N(0,1)`, rounded to the nearest k, at least 8k and at most Cr 99.9M (WM-106's ceiling), with the draw from the `'value'` stream; a new clone starts at `M = V*`
- **Unit:** Cr (k)
- **Mechanic:** `market-value`
- **Used by:** `ai/transfers.ts`, `commands.ts`, `lifecycle.ts`, `negotiation.ts` and 4 more
- **Rationale:** the market reads ability with noise and delay. With 10% reversion and 4% noise per step, `ln M − ln V*` settles at a standard deviation of 0.092 (`0.04 / √(1 − 0.9²)`), and a gap halves in about 7 steps, a week of window days. Transfermarkt's crowd values predict real fees as well as a regression model, with a mean absolute error of €3.24M on fees whose standard deviation is about €9.4M [S20].

## 19. AI market

### WM-108: AI finance
- **Value:** expected revenue is the club's revenue of the season before; in season 1 it is `476,000 × (0.75 / 20 + 0.10 × popularity share + 0.15 / 20) + 19 × the WM-101 ticket revenue at form 1.0 and the mean visitor popularity`; reserve = 10% of expected revenue; annual wage room = `0.68 × expected revenue + 0.15 × max(0, budget − reserve) − 38 × wage bill`; fee limit = `0.6 × max(0, budget − reserve)`; for a free agent's signing, which costs no fee, the wage room of an upgrade and of the AI club's offers adds `savedFee` = 0.5 × the fee limit; in the four-league world the season-1 estimate uses the pot and the ticket price of the club's division (WM-130), and a club that changed division expects revenue per WM-129; the budget in the wage room and the fee limit is the budget less the fees committed to the club's pending arrivals, and their agreed wages count in its wage bill; for a purchase (`nextBill`) or a free-agent signing agreed on a matchday after the winter window (WM-91), which moves in the next summer window (WM-245), the wage bill is the next season's: a contract that ends with the season and was not renewed leaves it, a renewed one counts at its new wage (WM-98), an academy agreement at its wage, and a clone with a pending transfer out leaves it; a renewal keeps this season's bill; a signed pre-contract's agreed wage counts in the next season's bill only, and a pre-contract's room counts on that bill the wage each clone in open renewal talks with the club asks there; the season-1 estimate adds the shirt sponsor's fee (WM-239) and the club's commercial income at its popularity then (WM-309)
- **Unit:** Cr (k)
- **Mechanic:** `ai-finance`
- **Used by:** `accord.ts`, `ai/loans.ts`, `ai/market.ts`, `ai/transfers.ts` and 7 more
- **Rationale:** 68% sits at Serie A's wage-to-revenue ratio of 66–68% in 2022/23–2024/25 [S12]; spending 15% of the free budget on wages lets savings fund a stronger squad over several seasons; the reserve covers a run of bad matchdays. No purchase takes more than 60% of the free budget. With the next season's bill 121 of 289 turns stop there and the pre-agreements are 70.

### WM-109: AI targets
- **Value:** on each window day before the deadline, and up to 2 times in each of the deadline day's 3 waves (WM-91), an AI club with fewer than 3 open purchase or free-agent negotiations and fewer than 32 eligible clones plus pending signings (WM-41's maximum) opens at most one negotiation, for the first need it can serve: (0). A replacement for a sale of its own clone agreed and waiting for it (WM-99; a sale still in talks gives none): over those purchases, ascending id, the first whose sale would leave it below a WM-41 role minimum or 22 eligible clones (its pending arrivals and the clones of that role its own open talks would sign counted) and that WM-90 sell-and-replace does not cover gives the role; it takes, in a window, the free agent of that role with the lowest demand when demand × 38 fits the wage room, else, with a budget of 0 or more, another club's surplus clone of that role (as in need (4)) in no talks whose estimated fee (WM-94 for this buyer) is within the fee limit and the WM-110 bid limit at a gain of 0 and whose demand × 38 fits the wage room, a listed clone before any other, then the lowest estimated fee + 38 × demand and then the lower clone id, else, in a window, the free agent of that role with the lowest demand; (1) a role below its WM-41 minimum, counting pending signings: the free agent of that role with the highest `draftScore` whose demand fits the wage room, else the free agent with the lowest demand; with no free agent of that role and a budget of 0 or more, the clone of that role with the lowest market value within the fee limit, a listed one before any other; (2) a squad below 22: the same over every role; (3) with a budget of 0 or more, an upgrade over its two weakest starters without a pending negotiation, in ascending slot value: the candidate (another club's clone or a free agent) whose slot value in that slot exceeds the starter's by at least 8 points, whose estimated fee (WM-94 without the noise and the unsettled factor, for this buyer; 0 for a free agent) is within the fee limit and the WM-110 bid limit, and whose demand × 38 fits the wage room; it takes the listed clones before every other candidate and in each group the largest gain, ties to the lower cost (fee + 38 × demand) and then the lower clone id; (4) with a budget of 0 or more and no negotiation it opened that day, bench cover: another club's surplus clone, one outside that club's current auto-lineup (a starter only when the user listed him) that is on its transfer list (WM-95, the user's list included) or is no lineup slot's bench cover there, whose slot value beats the buyer's bench cover in one of its lineup slots (the best slot value there of its eligible non-starters and of the clones of its open bench bids, the starter's with none) by at least 8 points and exceeds the starter in none of them, or, for a clone on the user's list, beats the bench cover in one of them by more than `listedGainOver` (0 points), whether or not he exceeds the starter there, his gain the largest over a slot's cover: it takes the listed clones before the others and in each group the largest gain over the cover, ties to the lower cost (estimated fee + 38 × demand) and then the lower clone id, within the fee limit, the WM-110 bid limit at a gain of 0 and the wage room. A candidate is skipped when it is in talks that bar a bid (WM-92) or, unlisted, in any other club's talks; a listed candidate whose fee another club agreed is in talks the club joins by the same rule, its bid answered against the agreed fee, WM-93); a listed candidate in another club's talks is taken only when its gain exceeds by at least 8 points, 12 for an upgrade, that of the candidate in no talks the same need would take in that order, none counting as a gain of 0, so needs (1) and (2), which have no gain, never join talks; a candidate is also skipped when it joined a club this season (WM-92), except on a matchday after the winter window, where every purchase moves in the next summer's window (WM-245), when it leaves for nothing in the summer (WM-92), when it is on loan, unless its borrower is the club: the borrower takes its own loaned clones as candidates on a matchday after the winter window alone, for need (3) when no other candidate gave an upgrade that day and then for need (4), by those needs' own tests read on the lineup without him, since the loan ends with the season (the starter or the bench cover he must beat by 8 points is the one left when he goes; WM-94, WM-97 and the seller's minimums read his owner); when its sale would leave its club below 22 eligible clones or a role minimum and WM-90 sell-and-replace does not apply, or when a negotiation between the two ended rejected, refused or on terms earlier in the same window; a candidate is also skipped when the chance that he joins the club (WM-97, from what the club sees) is under its need's bar, 0.2 for needs (0), (1) and (2), 0.35 for an upgrade (3) and 0.5 for bench cover (4), so a club bids where it judges a deal likely without knowing his answer; between the windows, on matchday m after its answers and never on the season's last, each AI club whose id + m is a multiple of 20 (`WM109.matchdayEvery`) opens at most one negotiation, in an order shuffled by stream(seed, 'matchday-market', season, m), for needs (0), (3) and (4) only, with every limit of a window day; its candidates are the club clones and the free agents, as on a window day (need (0) takes its free agents on a matchday too), and a free agent's signing agreed there is a pending signing (WM-245), and an AI club with a sale of one of its clones waiting for its replacement takes a turn for need (0) alone on every other matchday; an AI club whose talks for an upgrade (a free agent's signing included), opened on its turn, ended with no deal takes its turn again on each matchday after until it opens one, once a turn, when stream(seed, 'matchday-again', the talks' id) draws below 0.6; need (4)'s one opening a day counts a matchday's openings apart from a window day's; a club's pending arrivals count in its 32, a seller's pending departures leave its minimums, and a clone with a pending transfer is no candidate; the user's clones are candidates on matchday m only when the first draw of stream(seed, 'user-bids', season, m) is below 1 / 4 (`WM109.userBidEvery`), for one new AI bid at most that matchday, and none while an AI bid for a user's clone opened on a matchday is still open; a club's pre-contract talks count among its open negotiations (fewer than 3), a clone in pre-contract talks is no candidate of a purchase (as a clone in another club's talks), a clone with a signed pre-contract is a clone with a pending transfer, and the AI clubs' pre-contracts follow WM-253; a clone on a transfer list (WM-95), the user's or an AI club's, comes first only when he clears the need's own test (the gain, the fee limit, the bid limit, the wage room and the join bar), which is the same for every candidate, and needs (0), (1) and (2) still sign a free agent before they buy a club's clone; (5) a bargain (WM-310): in a window, an AI club with a budget of 0 or more that took no need-(4) bid (with need (4)'s limit of one opening a day, the deadline day's own on that day) bids for the day's bargain (WM-310) of the lowest price ratio `x`, ties to the lower clone id: another club's clone in no talks, not failed with it in the window, whose sale keeps his club legal, whose join chance is at least 0.35 (`joinBar.bargain`), whose demand × 38 fits its wage room, and whose first bid (WM-310) is at least WM-99's 1k and within its fee limit and the WM-110 bid limit at a gain of 0; need (5) does not run on a matchday, and WM-258 withdraws a bargain bid only for its fee (2), since no signing fills it; for every need, a clone marked Not for sale is a candidate only when the club's WM-110 bid limit `W` at the gain the need uses, its own view included, is at or above his floor, so a club that would not pay it gives its opening to another candidate; in needs (3) and (4) a club stronger than the clone's club (a higher λ, ln O + ln Rs of its current lineup, WM-23) reads his gain with an age term `points(age) × clamp((λ buyer − λ owner) / per, 0, 1)`, where `buyAge.at` is [21, 30, 35] and `buyAge.points` is [0, 0, −45], linear between the ages and flat outside, with `buyAge.per` 0.05; a free agent, a buyer no stronger than his club, and either club without a lineup read 0. The term tests and orders the gain (the 8-point minimum, `listedGainOver` and the join leads) and lifts the cheap filters, while the gain passed to WM-110's bid limit and to `opts.reaches` stays the gain on the pitch. Needs (0), (1), (2), (5) and the borrower's own loanees do not read it.
- **Unit:** slot-value points (≥ 8, over a starter for need (3), over the bench cover for need (4); > 0 over the bench cover for a clone on the user's list); negotiations per club per day (≤ 1; ≤ 2 more as the deadline day begins); need-(4) bids per club per day (≤ 1); matchday turns again per turn (≤ 1, at a chance of 0.6); the lead a club needs to join another club's talks (≥ 8 slot-value points; ≥ 12 for an upgrade); bargain bids per club per day (≤ 1, need (4)'s limit)
- **Mechanic:** `ai-market`, `ai-transfers`
- **Used by:** `ai/loans.ts`, `ai/market.ts`, `negotiation.ts`, `types.ts`
- **Rationale:** an AI club first keeps its squad legal, then strengthens its weakest positions with the largest gain it can afford. The estimated fee and the bid limit keep it from opening talks it would lose, and the memory of failed talks stops it from asking for the same clone every day. Another club's bench clone is often a weaker club's upgrade, which moves talent down the table and holds WM-50. The clones of a club at its minimum stay available through sell-and-replace (WM-90).

### WM-110: AI bids
- **Value:** bid limit `W = min(V* × (1 + 0.02 × gain) × age × buyer × window × view, 0.6 × max(0, budget − reserve))`, with `gain` the WM-109 slot-value gain (0 for a minimum), `age`, `buyer` and `window` WM-94's factors, and `view = exp(0.45 × N(0,1))` the club's own view of the clone's value, drawn from stream(seed, 'value-view', season, period, buyer, clone) once a window or matchday; the first offer is `min(W, 0.9 × estimate × view)` rounded down, with `estimate` WM-94's estimate of `R` for this buyer, and no negotiation opens when it is below WM-99's 1k; the AI buyer walks away (`walked-away`) from a counter whose rival fee `rivalK` (WM-93) is at or above `W`; otherwise it accepts a counter at or below `W` on the deadline day, from its 3rd offer on, or when the gap is at most 10% of the counter; otherwise it raises its offer by half the gap toward `min(counter, W)`, and with a rival fee to at least `min(W, rivalK + 1)` rounded down. Personal terms: the first wage offer is 0.9 × demand at the preferred length; the maximum wage is the wage room per matchday, plus the current wage for a renewal; the buyer accepts a counter at or below that maximum and otherwise raises its offer by half the gap toward it; the first offer for a clone with an asking price is `min(W, A × b)`, with `A` the price and `b` WM-310's draw below 1; the first offer for a clone marked Not for sale is at least his floor of the day; in talks opened while he was marked, and while he still is, each raise is at least the floor of its day, and a club whose `W` is under it walks away; talks opened before the mark raise by the rule above
- **Unit:** Cr (k); multipliers
- **Mechanic:** `ai-bids`
- **Used by:** `ai/market.ts`, `negotiation.ts`, `types.ts`
- **Rationale:** an AI club pays up to the fundamental value, plus 2% for each slot-value point it gains, so a weak club with a large gain outbids a strong club that gains little. The club pays what the seller's situation asks (age, its own wealth, the window) and values the clone by its own view, so two clubs offer different fees for one clone and none knows the seller's price; it opens under its estimate and raises toward its limit.

### WM-111: AI renewals
- **Value:** on day 1 of each window an AI club opens a renewal (WM-98) with each of its eligible clones in the last season of a contract that starts in its current auto-lineup, is aged 23 or less with `draftScore` at or above the squad median, or is needed because fewer clones of its role than the WM-41 minimum hold contracts beyond this season; it offers by WM-110; with a budget below 0 its maximum wage is the current wage; a clone in another club's pre-contract talks is renewed as any other, none waiting for a place; one who signed a pre-contract, or whose pre-contract waits for a place, is not; a clone whose renewal ended and still bars (WM-98) is not
- **Unit:** renewals
- **Mechanic:** `ai-renewals`
- **Used by:** `ai/market.ts`, `negotiation.ts`, `types.ts`
- **Rationale:** clubs keep the players they use and the young ones who will be; the rest leave at expiry and feed the free-agent pool (WM-122). The winter window gives a second chance to a renewal that failed in summer.

### WM-112: AI recovery below zero
- **Value:** while its budget is below 0 an AI club opens no purchase and no upgrade, lists every non-starter and every starter aged 30 or more (WM-95), sells at a reservation price 25% lower (WM-94), renews at no more than current wages (WM-111), and fills a role or squad minimum only with free agents at their demand (WM-90); it is never made to sell a starter under 30
- **Unit:** listing conditions; multiplier 0.75
- **Mechanic:** `ai-recovery`
- **Used by:** `ai/market.ts`
- **Rationale:** revenue keeps coming, listed clones bring fees and expiring contracts shed wages, with no bankruptcy rule; young starters stay, so the club stays competitive while it recovers; at a role or squad minimum it sells through sell-and-replace (WM-90). Reference simulation: the longest run below 0 for one club is 31 consecutive matchdays over 10 × 30 seasons.

### WM-113: Transfer news
- **Value:** every completed purchase, free-agent signing, renewal, release, contract expiry, upkeep signing, academy discard and pre-agreement is a news item with season, window or rollover, day, clone, clubs, fee, wage and length; 8 kinds; a pre-agreement (WM-245) is a purchase agreed on a matchday, with window `season`, the matchday, `bidders` and `joins`, the window and season the clone moves in, and the move is a purchase item on that window's day 1; a purchase also carries `bidders`, the distinct clubs that opened a purchase of the clone in its window, 1 or more; the feed covers the current season and is shown; on a window's deadline day and the first day after it the newspaper carries that day's purchases and signings, the biggest fee first, up to 5 with their count; a sale of a clone of the user's club whose fee was agreed and that ends without the move (he refuses the buyer, WM-97; the terms fail; a completion check fails, WM-99; the window or the season's matchdays end) is a ninth kind, `fell-through`, with the day it ended, the buyer, the fee agreed and how it ended (`end`), wage and length 0; it is shown on the Home's news with its reason and is not a deal of the transfers query or of the issue's market; none is published when the harness plays the user's club (WM-114); each answer of the other side, or of the engine, that moves or ends a purchase or a free-agent signing the user's club opened as the buyer is an answer item of the season (`World.answers`): the seller agrees the fee (personal terms open), the move waits for the seller's replacement (WM-99), the deal completes (a pre-agreement with the window it moves in), or the talks end with how (the seller ends them, another club's fee agreed, the clone refuses with his main reason, WM-97, the terms fail, a check fails, the window or the season's matchdays end, the seller finds no replacement), with the clone, the seller and the fee agreed, else the last offered; the user's own accepts, counters and walk-aways are none, nor is a counter, which waits for him as a decision. An item names the page that tells it: the window day of the answer, the matchday about to be played, or, for the answers given as a window closes or a matchday is played, the phase after it (matchday 1 or the one after the winter window; the next matchday, winter-window day 1 after matchday 19, the season's end after the last). The Home's newspaper prints the items of its page under their own band before the day's other market news, and a deal they tell as done is not printed again among the deals; an item sends no event and reads no draw, an earlier season's are dropped, and none is recorded when the harness plays the user's club (WM-114); a pre-contract agreed is a `pre-contract` item (an eleventh kind) with window `winter` or `season`, the window day or the matchday, his club, the buyer, fee 0, wage, length and `joins`, the next season's summer window; his move at the rollover is a free-agent item of the rollover with `fromClubId` his old club and fee 0; the user's pre-contract talks as the buyer give the answers above as a signing's do (the clone's yes with the window he joins in, or the talks ended with how: refused with his main reason, terms, the window or the season's matchdays ended, `renewed` when his club renewed him first, `chose-other` when another club won him). At the rollover, once the new season is set and before its first item, the items of the ended season leave the feed, and its moves, the items where a clone changes club (purchase, free-agent signing, upkeep signing, release and expiry), join the career's transfers (`World.transfers`, absent until the first move it keeps), oldest first, each as [season, window, day, clone, the club he left or null, the club he joined or null, fee]: the fee is a purchase's, 0 for every other move, so a move with both clubs is a purchase; renewals, pre-agreements (the move is their purchase item), pre-contracts (the move is their rollover's free-agent item), discards (the clone leaves no record, WM-148), fell-through and taken-over items are dropped. WM-128's club changes publish no item, so a clone freed because his club leaves the world and an entry-draft pick are each recorded in the transfers when they happen, as a move of the new season's rollover, day 0, with no fee, after that rollover's items and before the season's windows' moves. The newspaper's issues of the ended season are emptied with them, and its cursor and the transfer items of the season's issues move back by the items dropped, so every reference into the feed stays on its item; the record fee reads the kept purchases before the feed's; the transfers query reads the feed, so an earlier season's has no items; the player card's Stats table shows each of a clone's moves, read from the transfers and the feed, in the row of its season, the current season's included: the club he left and the club he joined (none for a free agent's signing, a release or an expiry) and the fee, or free, a season with several moves showing each in order. An older save is converted on load the same way; a completed loan is a `loan` item and its end at the rollover a `loan-return` item, both moves the transfers keep; the answers that end or complete the user's loan talks as the borrower are answer items of kind `loan`, and a loan of the user's clone that his club agreed and the clone refused is a `fell-through` item; a club's personal terms for a clone that ended because he agreed terms with another club (WM-97) are a `chose-other` item with the day it ended, `fromClubId` the club whose talks ended, `toClubId` the club he chose, `feeK` that club's agreed fee, wage and length 0 (a pre-contract's `chose-other`, WM-253, has fee 0 too); it is a deal story on the Home's news, as a `taken-over` item is, and one of the user's own deals when his club sold the clone this season; no `fell-through` item is published for those talks, and like `fell-through` and `taken-over` it is not a deal of the transfers query or of the issue's market, and the rollover drops it; a free-agent signing agreed on a matchday is a pre-agreement item from no club, with fee 0, `bidders` 1 and `joins`, and its move a free-agent item from no club on that window's day 1, which the career's transfers keep
- **Unit:** news items
- **Mechanic:** `transfer-news`
- **Used by:** `contracts.ts`, `events.ts`, `lifecycle.ts`, `negotiation.ts` and 5 more
- **Rationale:** the user takes no part in most deals between AI clubs; the feed shows where clones went and at what price, and with the ledgers (WM-87) it accounts for every budget change. The count of bidders shows which deals were contested, and the deadline-day story shows what the last day moved. The fell-through item tells him the accepted sale ended and why.

### WM-114: Harness user policy
- **Value:** the balance harness and the reference simulation play the user's club, club 0 (heritage 133), with the AI rules: draft, lineups, upkeep, renewals and purchases; bids for its clones are answered with the WM-94 seller rule; its transfer list is WM-95's AI rule, and it lists no clone by `set-listed`; in the four-league world the user's club is the Mare Nostrum club with the most heritage, and after a sacking the harness accepts the first offer (WM-134)
- **Unit:** club index
- **Mechanic:** `harness-user-policy`
- **Used by:** `accord.ts`, `ai/market.ts`, `ai/transfers.ts`, `career.ts` and 8 more
- **Rationale:** a measured league needs a deterministic stand-in for the user. Giving it the highest heritage puts it where the runaway bands would fail first.

## 20. Thirty-season and economy bands

Each band is evaluated over `make balance-long RUNS=10 YEARS=30` on the mean over the runs of each
season (at matchday 1, or over the season for flows) and must hold in every season unless the rule
says otherwise; the §13 bands keep their season-1 evaluation.

### WM-115: Thirty-season match bands
- **Value:** in every one of the 30 seasons, goals per match, the home, draw and away shares, champion points and 20th-place points lie inside the WM-59, WM-60, WM-62 and WM-63 bands, with the floors of the draw share at 19.4% instead of WM-60's 21% and of champion points at 79.6 instead of WM-62's 81 (DEC-72, DEC-80). In the four-league world's long run, for each tier's season means (DEC-73): goals per match at most 3.42 in a Liga Prima and 3.51 in a Liga Secunda (DEC-119), draws at least 16.9% and 17.5%, away wins at most 37.2% and 37.0%; in the world's long run of every size (WM-248), champion points at least 75 in each tier; the other limits are the fixture's
- **Unit:** goals per match; share of matches; league points
- **Mechanic:** `band-thirty-season-match`
- **Used by:** `harness/bands.ts`, `harness/long.ts`
- **Rationale:** the real-league ranges of §13 describe every season of a league, not only the first, so they must still hold after thirty seasons of ageing, development and trading. Reference simulation: goals per match 2.88–3.37, above 3.30 in season 13; home wins 43.4–45.9%, draws 20.9–24.1%, below 21% in seasons 13 and 28, away wins 32.0–34.6%; 20th-place points 17.5–28.3; champion points 78.4–89.2, below 81 in season 2 (80.1), the first season of AI upgrades (WM-116), and in season 27 (78.4).

### WM-116: Thirty-season spread band
- **Value:** in every one of the 30 seasons, the standard deviation of club strength `s` at matchday 1 lies within the WM-17 band, 0.050–0.100; in the four-league world's long run, for each tier's season means, at most 0.113 in a Liga Prima and 0.122 in a Liga Secunda (DEC-73)
- **Unit:** log-strength units
- **Mechanic:** `band-thirty-season-spread`
- **Used by:** `harness/bands.ts`, `harness/long.ts`
- **Rationale:** the goal rate is convex in strength (WM-25), so a spread that widens raises goals per match and the champion's points together; development and ageing at each rollover widen the spread, and the market, which moves talent toward weaker clubs, narrows it in the windows. With the starting budgets of WM-46 and upgrades from season 1 it measured 0.081 in season 1 and 0.083 to 0.106 over the nine seasons after.

### WM-117: Wage-to-revenue band
- **Value:** league wages / league revenue between 54% and 80% in every season
- **Unit:** share of revenue
- **Mechanic:** `band-wage-revenue`
- **Used by:** `harness/bands.ts`, `harness/long.ts`, `harness/report.ts`
- **Rationale:** the big-five leagues ran from 54% (Bundesliga) to 80% (Ligue 1) in 2024/25, with Serie A at 66%, the Premier League at 65% and La Liga at 60% [S12, S13]; the UEFA top-division average moved between 60% and 71% from 2019 to 2023 [S14]. Reference simulation: 59.9–72.2%.

### WM-118: Market activity band
- **Value:** from season 2, signings per club per season (purchases, free-agent signings and upkeep signings) between 3 and 10, and the share of purchases with an AI club on both sides between 80% and 95%; measured on seed 1 over 10 seasons of the four-league world: purchases per club at least 2 in season 1 and between 4 and 7.72 a season from season 2; at least 1.5 purchases per club in season 1's summer window; between 20% and 50% of a season's completed purchases drew bids from 2 or more clubs in their window at most 25% at once, a purchase talk an AI club withdraws (WM-258) counted open up to the day before its withdrawal; the deadline day holds at least 5% of season 1's purchases and signings (DEC-148) and between 20% and 30% of those of seasons 2–10 together; a listed user clone of median value draws at least one bid in at least half of the windows in which the user's squad is above 22 (WM-41); when the user lists several clones (on each window's day 1 the user lists every non-starter below his squad's median market value and two starters, the cheapest and the median one), of the listed clones some AI club would start or cover with and could pay on the window's day 1 (WM-109's need (4) for a clone on the user's list, whom the club approaches before unlisted clones), at least 60% draw a bid in that window, over the windows in which the user's squad is above 22; an unlisted user squad above 22 draws bids from season 1's summer window (WM-109's need (4)); the same measure with WM-109's purchases on matchdays (WM-245): between 30 and 80 pre-agreements between AI clubs in season 1 and between 60 and 130 a season from season 2, and pre-agreed moves 3.95–15% of a season's purchases from season 2; the user's pre-agreements are his own choices (as seller only the bids he accepts, as buyer only his own talks), and the bids for his clones opened on matchdays average at most 0.25 a matchday over the matchdays on which his eligible squad is above 22; a pre-agreed move counts once among the purchases and signings, as the purchase of its window's first day, and the deadline day's share counts the deals agreed in the windows; the floors of 4 purchases per club a season and of 60 AI–AI pre-agreements a season count a pre-contract with a purchase, since both bring a clone in from another club: a pre-contract arrival (the rollover's free-agent item from his old club) among the purchases of the season he joins in, an AI–AI pre-contract among the pre-agreements of the season it is signed in; the ceilings and every value are unchanged; a loan is neither a signing nor a purchase of these counts, its own band is WM-277, and every value above holds with loans in the market
- **Unit:** signings per club per season; share of purchases; purchases per club per season; share of purchases with 2 or more bidding clubs; deadline-day share of deals; share of windows; share of listed clones; pre-agreements per season; bids per matchday
- **Mechanic:** `band-market-activity`
- **Used by:** `harness/bands.ts`, `harness/long.ts`, `harness/report.ts`
- **Rationale:** a 25-clone squad that loses 3–5 clones a season to retirement and expiry needs at least 3 arrivals besides the youth draft, and more than 10 a season would turn every squad over within three seasons. With one user club in 20, 90% of purchases join two AI clubs when every club trades equally often; the band catches a market that ignores the user or targets the user. Design target. Reference simulation: signings per club 5.3–8.2 from season 2; AI-to-AI share 87.6–90.7%.

### WM-119: Budget bands
- **Value:** no club stays below Cr 0 for more than 76 consecutive matchdays (two seasons); the richest club's season revenue is at most 13.8 times the league median in every season
- **Unit:** matchdays; ratio
- **Mechanic:** `band-budgets`
- **Used by:** `finance.ts`, `types.ts`
- **Rationale:** WM-112 must bring a club back above 0 within two seasons. Reference simulation: longest run below 0 for one club 31 matchdays; richest revenue / median 1.23–1.37 as season means and 1.44 at most in any season of any run. The game's highest ratio over 12 seeds × 25 seasons is 3.1 (WM-309), so the band marks a broken economy only.

### WM-120: Popularity band
- **Value:** the standard deviation of popularity across the 20 clubs at season end stays between 25.5 and 63.75 in every season
- **Unit:** popularity on 0–255 (WM-104)
- **Mechanic:** `band-popularity`
- **Used by:** `harness/bands.ts`, `harness/long.ts`, `harness/report.ts`
- **Rationale:** the season-1 spread from heritage is about 14 points; below 10 popularity would stop separating clubs, above 25 the bounds of WM-104 would pin clubs at 10 and 100. Design target. Reference simulation: 13.8–19.8.

### WM-121: Market value band
- **Value:** across eligible club clones at season end, the correlation of `ln M` and `ln V*` is at least 0.95 and the median of `|M / V* − 1|` lies between 3% and 15%, in every season
- **Unit:** correlation coefficient; share of V*
- **Mechanic:** `band-market-value`
- **Used by:** `harness/bands.ts`, `harness/long.ts`, `harness/report.ts`
- **Rationale:** the market value must be a usable signal of value for the user and a noisy one: crowd values predict real fees with errors of about a third of the fees' spread [S20]. Design target. Reference simulation: correlation 0.997–0.998; median deviation 6.5–6.9%.

### WM-122: Contract band
- **Value:** from season 2, contracts expiring into free agency between 0.5 and 4.0 per club per season (in the world's long run of every size, WM-248, at least 0.4 in each tier), and between 40 and 161 free agents at the opening of each summer window
- **Unit:** contracts per club per season; free agents
- **Mechanic:** `band-contracts`
- **Used by:** `harness/bands.ts`, `harness/long.ts`, `harness/report.ts`
- **Rationale:** expiries feed the free-agent pool that WM-42 upkeep and minimum fills draw on; with none the market would run on fees alone, and with more than 4 per club clubs would be losing starters for free every season. Design target. Reference simulation: 0.83–2.23 expiries per club per season from season 2; 66–116 free agents. The free agents the draft leaves are weaker than those of the batch draft (WM-16), so fewer are signed: 1.82 signings per club in the lowest season mean, against 2.13 (WM-118).

## 21. Continuous growth

Clones grow a little after every matchday (WM-74).

### WM-123: Continuous age
- **Value:** the WM-5 curve reads the age `season − birthSeason + k / 38`, where `k` = 0…38 is the number of the season's matchdays already played and 38 the matchdays of a season (WM-34); window days add nothing, so the summer window sits at `k` = 0 and the winter window at `k` = 19; the rollover raises the season by 1 and resets `k` to 0, which leaves the curve age unchanged; every other rule that reads an age reads the whole age `season − birthSeason`
- **Unit:** years
- **Mechanic:** `age-curve`, `continuous-age`
- **Used by:** `ageing.ts`, `derived.ts`, `development.ts`, `lifecycle.ts` and 1 more
- **Rationale:** age advances on matchdays only, for three reasons. No current value, star or market-value input moves between two window days, so a negotiation runs against fixed figures (WM-93, WM-94, WM-106) and the user reads the same stars through a window. `Derived` is rebuilt once per matchday and never on a window day, which keeps the window-day budget free of rebuilds. Thresholds (eligibility, retirement, the experience baseline, the youth bonus) stay on whole ages so that each changes at most once a season.

## 22. The four-league world

The world of DEC-21: four leagues of two divisions, four
league cups and two continental cups. The 20-club league of §1–§21 stays as the engine's test and
calibration fixture: every rule keeps its fixture values, and the world values below apply when the
world has 8 divisions. The world bands (WM-126, WM-137…WM-142, and the §13 bands for every Liga
Prima) are evaluated on the world runs, the fixture's §13 and §20 bands on the fixture runs; the §20
bands are printed for every division of the world without gating.

### WM-124: Areas
- **Value:** each pack club belongs to the area of its country: Mare Nostrum takes ITA ESP POR AND SMR GIB GRE CYP MLT TUR BUL ROU SRB CRO BIH MNE MKD ALB KVX SLO ISR LBN SYR JOR PLE EGY LBY TUN ALG MAR; Oceanus ENG SCO WAL NIR IRL FRA MON BEL NED LUX; Septentrio GER AUT SUI LIE SWE NOR DEN FIN ISL FRO POL CZE SVK HUN RUS UKR BLR MDA LTU LAT EST GEO ARM AZE KAZ; every other country belongs to Novus Orbis; each of the 4 leagues takes its 40 clubs from its own area (WM-125). In a world of fewer leagues (WM-248) each league is one of these areas, chosen at New Career, and takes its clubs from it. An almanac with 2 to 4 areas of its own (format 1.2, `areas`) replaces these: each club belongs to the area it names, whatever its country, a club that names none belongs to no area, and a league shows its area's name as the almanac writes it. A club with `playable: false` belongs to no area: it is never drawn, never enters a world and gives no ex-players (WM-144). A career begun before the game read the two fields keeps the areas by country and every club
- **Unit:** pack country codes
- **Mechanic:** `world-areas`
- **Used by:** `career.ts`, `fixtures.ts`, `generate.ts`, `new-career.ts` and 3 more
- **Rationale:** the four areas follow the Roman Empire's Mediterranean, its Atlantic provinces, its northern frontier and the lands beyond it (DEC-21). On the committed pack each area has 217–380 clubs with at least one legend and 92–108 with at least five, so every league can draw 40 clubs that carry legends.

### WM-125: World generator
- **Value:** at New Career each league draws 40 clubs among its area's pack clubs with at least one legend, weighted by heritage (WM-103) and without replacement; the 20 with the most heritage form the Liga Prima (ties to the lower pack club id), the other 20 the Liga Secunda; popularity and capacity follow heritage (WM-104, WM-105); the user then chooses a league and any of its 40 clubs. The `'world'` stream draws the four leagues in order. The user may redraw one league n times (n ≥ 1): its 40 clubs are then drawn the same way from `stream(seed, 'world', league, n)`, and the shared stream still draws every league, so the other three keep their clubs. A world of WM-248's smaller sizes draws each league from its own area the same way: 40 clubs with Liga Secunda, 20 without; a league without Liga Secunda is one division of its 20 clubs
- **Unit:** clubs per league
- **Mechanic:** `world-generator`
- **Used by:** `career.ts`, `generate.ts`, `new-career.ts`, `types.ts` and 2 more
- **Rationale:** weighting by heritage keeps the clubs the DNA bank remembers in most worlds while every career draws a different world. The world is drawn before the user chooses, so New Career shows the clubs that exist.

### WM-126: Season-1 draft over 160 clubs
- **Value:** one pool for the world (WM-12) and one draft by role for its 160 clubs (WM-16); in each of the 7 rounds every Liga Prima club picks before every Liga Secunda club, each division tier in its own snake: the `'draft'` stream shuffles the 80 Liga Prima clubs and the 80 Liga Secunda clubs once, each in ascending club id before the shuffle, and the 2nd, 4th and 6th rounds reverse each order; the league ranking of season 1 is the heritage order (Liga Prima 1st–20th, Liga Secunda 21st–40th), and cup seeding reads it (WM-131). In a world of WM-248's smaller sizes the pool and the draft take that world's clubs, every round tiered when the leagues keep their Liga Secunda; without it every club drafts in one snake, and the band of the Liga Prima's level above its Liga Secunda does not apply
- **Unit:** rounds
- **Mechanic:** `world-draft`
- **Used by:** `draft.ts`, `types.ts`, `world.ts`
- **Rationale:** DEC-64. The draft decides how far the Liga Prima starts above the Liga Secunda.

### WM-127: Promotion and relegation
- **Value:** at every rollover, in each league, the Liga Secunda's 1st–3rd swap divisions with the Liga Prima's 18th–20th (WM-35 order); the league ranking is the Liga Prima's final table followed by the Liga Secunda's; a league without Liga Secunda (WM-248) promotes and relegates no club and its ranking is its final table
- **Unit:** clubs per league per season
- **Mechanic:** `promotion-relegation`
- **Used by:** `events.ts`, `lifecycle.ts`, `moments.ts`, `news.ts` and 2 more
- **Rationale:** The league ranking drives popularity (WM-104), the youth draft order (WM-38) and cup seeding (WM-131).

### WM-128: Exits, entries and the entry draft
- **Value:** (a league without Liga Secunda, WM-248, has no exits or entries) at every rollover the Liga Secunda's 18th–20th of each league leave the world: their eligible clones become free agents with no contract, their academy clones pass, with their youth agreements, to the club that takes their club's place (they left the world before it); 3 clubs drawn by WM-125 weights from the area's clubs outside the world, the 3 leaving clubs excluded, take the leaving clubs' places in the Liga Secunda; before the youth draft the 12 entering clubs draft up to 25 clones each from the free agents in one snake over a seeded order, towards the WM-15 quota with the AI choice (highest `draftScore`, ties to the lower clone id), each signed at its demand for its preferred length (WM-96); on its turn a club with `n` picks left of its quota chooses only among the free agents of a role below its quota whose demand × 38 × `n` is at most its WM-108 wage room at the wages it has signed, and passes when none fits, so each pick costs at most the room left divided by the picks left and the club enters with a room of 0 or more; a club the snake leaves below WM-41's role minimums or 22 then signs, in the snake's order, the free agents of the lowest demand that fill them (ties to the lower clone id), each at its demand.
- **Unit:** clubs per league per season; clones per entering club
- **Mechanic:** `world-exits`, `entry-draft`
- **Used by:** `contracts.ts`, `events.ts`, `generate.ts`, `lifecycle.ts` and 6 more
- **Rationale:** The entering clubs hold the leaving clubs' places in the youth draft order, so they pick first. A club entering the world signs the wages its revenue supports, as the season-one clubs do (WM-85). The entering club keeps them, as it keeps the place in the draft order.

### WM-129: Budgets across moves
- **Value:** a club keeps its budget when it is promoted or relegated; AI finance (WM-108) then expects its last season's revenue with the media rights of the new division, its commercial income in the new division at its popularity then (WM-309), its sponsor's fee and its tickets rescaled to the new division's price; an entering club starts with Cr 9.6M and expects the season-1 estimate of WM-108 in its division; a leaving club's budget leaves with it
- **Unit:** Cr (k)
- **Mechanic:** `division-finance`
- **Used by:** `finance.ts`, `lifecycle.ts`
- **Rationale:** a relegated club enters the Liga Secunda with a squad paid for by Liga Prima revenue; expecting the lower revenue at once makes the AI cut wages through upkeep, releases and sales (WM-108, WM-112) instead of running a deficit for a season.

### WM-130: Division pots and ticket prices
- **Value:** each Liga Prima shares a media pot of Cr 578.0M per season, each Liga Secunda Cr 353.6M, with the WM-100 shares inside the division (popularity share among the division's 20 clubs, merit by division position); tickets cost Cr 16 per spectator in a Liga Prima and Cr 11.2 in a Liga Secunda; the pots and prices in force are WM-43's league revenue factor, 0.75 in a Liga Prima and 0.73 in a Liga Secunda, times these figures: Cr 433.5M and Cr 258.128M a season, Cr 12 and Cr 8.176 a spectator; clubs of both divisions start season 1 by WM-46's rule; every other figure already carries WM-43's factor 0.8 (DEC-90): Cr 20 and 14; the pots were Cr 850.0M and 520.0M × 0.8
- **Unit:** Cr (k) per season; Cr per spectator
- **Mechanic:** `division-economy`
- **Used by:** `finance.ts`, `season.ts`, `world.ts`
- **Rationale:** real second divisions earn several times less than their first divisions, but the price of a clone grows with the sixth power of its slot value (WM-106), so money buys strength more steeply in the game than in a real league. With the median Liga Prima club earning about twice the median Liga Secunda club, the AI market keeps each Liga Prima above its Liga Secunda by about the gap the draft sets (WM-126), where promoted clubs can survive (WM-139).

### WM-131: Cup formats
- **Value:** league cup: the league's 40 clubs; the Liga Secunda's 5th–20th by league ranking play a preliminary round, the 8 winners join the other 24 clubs in a 32-club draw; each tie is one match at the ground of the lower-ranked club, the final at a neutral venue. Continental cups: Calix Victorum takes each Liga Prima's 1st and 2nd at the last season end, Calix Bellatorum its 3rd and 4th (season 1: the heritage order); each cup has two groups of four with one club from each league, the two clubs of a league drawn into different groups; each group plays home and away over 6 dates and orders by WM-35; the semi-finals pair A1–B2 and B1–A2 at the group winner's ground; the final is neutral. At a neutral venue both sides use the mean of the home and away base rates (WM-26); a drawn knockout tie plays extra time, minutes 91–120 of the same chain with the clock factor at 1 (WM-157), which is a third of the match's goal rates, then a seeded penalty draw at even odds. At a neutral venue the home edge of the contest is 0 (WM-157). Cup matches use the chain with the means of the last league matchday of the divisions involved (WM-25, WM-152); they give ratings, experience, condition loss, match injuries as league matches (WM-29, WM-68, WM-69, WM-79); league tables and scorer tables count league matches only; the formation choice and the experience of a cup match read the mean of the WM-17 strength means of the divisions involved, and each club fields its stored lineup when it is valid for the cup (WM-24, WM-179), otherwise its auto-lineup with rotation (WM-75). The draws come from `stream(seed, 'cup', season, competition, round)`: a league-cup round's clubs in ascending id shuffled and paired in order; a continental cup's groups at round 0, for each league `int(0, 1)` putting its first qualifier in group A when 0 and the other in group B, each group's clubs in ascending id then shuffled into their positions, whose circle-method fixtures (WM-34) give the 6 dates. The lower-ranked club of a tie is the one later in its league's cup order, the Liga Prima by ranking, then the Liga Secunda by ranking; the final pairs the semi-finals' winners in order. The penalty draw gives the tie to the home club when `stream(seed, 'penalties', season, match key).int(0, 1)` is 0; a group's seeded draw (WM-35) is `stream(seed, 'tiebreak', season, competition, group)`, one uniform per club in ascending id. Worlds of fewer leagues or without Liga Secunda play the formats of WM-248
- **Unit:** clubs; matches
- **Mechanic:** `cups`
- **Used by:** `cups.ts`, `events.ts`, `fixtures.ts`, `history.ts` and 5 more
- **Rationale:** Single matches at the weaker club's ground give the lower division its chance, as in the DFB-Pokal, where an amateur club drawn against a professional club plays at home; one club per league in each continental group makes every group an inter-league contest. Reference simulation, `season 100 --world`: the Liga Secunda club wins 30.6% of cross-division league-cup ties (WM-140).

### WM-132: Midweek recovery
- **Value:** a club with a cup match between two league matchdays recovers in two half-weeks instead of one week: every clone's recovery per half-week is `1 − √(1 − r)` of the gap to 100, with `r` its WM-79 weekly rate, applied before the cup date and after it; a continental final, a week after matchday 38, comes after the whole recovery of that week (WM-264)
- **Unit:** share of the condition gap
- **Mechanic:** `midweek-recovery`
- **Used by:** `fatigue.ts`, `season.ts`
- **Rationale:** two half-weeks then recover what one week recovers when nothing is played in between, so the cost of a cup date is the match load itself. Reference simulation: in season 1 a continental-cup club plays 46.7 dates on average and 51 at most, and its matchday-1 starters lose 0.06% of their phase ratings to condition per start (WM-80).

### WM-133: Cup money
- **Value:** Calix Victorum pays Cr 2.4M for entering, Cr 0.4M per group win and Cr 0.16M per group draw, Cr 1.2M for reaching the semi-finals, Cr 1.6M for reaching the final and Cr 2.0M to the winner; Calix Bellatorum pays 0.5 of each; a league cup pays Cr 0.16M, 0.24M, 0.32M, 0.48M, 0.8M and 1.2M for winning the preliminary round, the last 32, the last 16, the quarter-final, the semi-final and the final; the home club keeps the WM-101 ticket revenue at its division's price; neutral finals sell no tickets for either club; every cup revenue pays the WM-102 running costs; every prize already carries WM-43's factor 0.8 (DEC-90)
- **Unit:** Cr (k)
- **Mechanic:** `cup-prize-money`
- **Used by:** `cups.ts`, `finance.ts`, `season.ts`, `types.ts`
- **Rationale:** a Calix Victorum winner earns Cr up to 12.0M in prize money, a sixth to a fifth of a Liga Prima club's season revenue (Cr 55.7M for the 20th to Cr 72.1M for the champion in season 1); larger prizes would let the same clubs qualify every season and pull away from their division (WM-119). A Liga Secunda club that wins its league cup from the preliminary round earns Cr 4.0M, against Liga Secunda season revenues of Cr 26.3M–34.4M.

### WM-134: Sacking and offers
- **Value:** the user is sacked when his club leaves the world (WM-128), at that rollover, and when his club's board sacks his manager during the season (WM-282) or at the season-end review (WM-283); he then has no club (WM-135), his league the league of the club he left; offers reach him from the clubs with an empty bench (WM-285) and, as each window opens while he holds no drawn offer, as WM-135's 3 drawn offers, beside any bench offer he holds; each is accepted or declined; the balance harness and the reference simulation accept the first offer
- **Unit:** offers
- **Mechanic:** `sacking`, `job-offers`
- **Used by:** `commands.ts`, `events.ts`, `harness-policy.ts`, `lifecycle.ts` and 2 more
- **Rationale:** Reference simulation: over 10 runs × 30 seasons the harness's club was sacked 12 times in 290 rollovers.

### WM-135: Career without a club
- **Value:** a user without a club keeps the career: every view, the newspaper and `simulate-to` work, the AI plays every club, and commands that need a club are rejected `no-club`; at the opening of every summer and winter window, when he holds no drawn offer, the candidates are the clubs in trouble: with no manager, or, once 10 or more league matchdays of the season are played, whose confidence is below its WM-282 sack threshold plus WM286.worried or whose place in its table is below its objective's place; as the summer window opens, whose last review (season − 1, WM-283) missed the league objective or whose confidence after it was below the threshold; never, unless its bench is empty, a club in the top 3 of its table (winter) nor one whose last review met or beat its objective (summer); a club that sacked him in this season or the one before is left out; among the candidates, 3 offers are drawn uniformly among the 12 whose popularity is nearest his manager's reputation (WM-284; ties to the lower club id), fewer with fewer candidates, and with none one offer goes to the club (not one that sacked him, nor a top-3 or objective-met club while another is left) whose confidence is the furthest below or the least above its threshold; a bench offer he holds (WM-285) does not stop the draw and stays open beside the drawn ones, and he answers them together; offers from empty benches (WM-285) reach him as well; accepting one makes that club the user's club at once, with its squad, contracts and budget, frees its manager (WM-224) and closes the other offers
- **Unit:** offers per window
- **Mechanic:** `career-without-club`
- **Used by:** `career.ts`, `commands.ts`, `events.ts`, `fixtures.ts` and 5 more
- **Rationale:** the world goes on and the user may wait for a better offer. The drawn offers follow the user's reputation, and only a club in trouble comes for him: an empty bench, a manager under the sack threshold or below his objective's place, or a review that missed its objective. Sackings are WM-282 and WM-283.

### WM-136: Season calendar
- **Value:** 38 league matchdays, each on a Sunday; a cup date is the Wednesday after a matchday: the league cups after matchdays 2, 6, 11, 17, 24 and 38 (preliminary round … final), the continental cups after matchdays 3, 5, 8, 10, 13 and 15 (groups) and 28 (semi-finals); the continental finals are on the Sunday after matchday 38's Wednesday, date 39 (WM-264); the winter window follows matchday 19 (WM-91); a Liga Prima club in a continental cup plays at most 51 dates, a Liga Secunda club at most 44
- **Unit:** matchdays
- **Mechanic:** `cup-calendar`
- **Used by:** `cups.ts`, `moments.ts`, `queries.ts`, `season.ts` and 3 more
- **Rationale:** no league-cup date and continental date share a week before the season's last, and no cup date falls in the winter break. The continental groups end before the winter window, as the Champions League's league phase ends in January.

### WM-137: DNA occupancy band
- **Value:** over `… long 10 30 --world`, at the season-1 draft and at every youth draw, the DNA with no living clone, player or coach (WM-222), and not cooling down (WM-14, WM-40) is at least 5% of each role's legends, and no draw finds fewer DNA than it needs
- **Unit:** share of the role's legends; DNA
- **Mechanic:** `band-dna-occupancy`
- **Used by:** `harness/bands.ts`, `harness/long.ts`, `harness/metrics.ts`, `harness/report.ts`
- **Rationale:** one living clone per DNA (WM-14) and 3 seasons of cooldown (WM-40) put a ceiling on the clubs a bank of 10,170 legends can carry; 945 goalkeepers are the tightest role. A 5% margin keeps the WM-14 stature weights choosing among real alternatives. Reference simulation (3 seasons of cooldown): over 2 runs × 30 seasons of the four-league world the goalkeepers peak at 757 of 945 DNA in use (80.1%), leaving at least 188 free (19.9%); defenders peak at 65.5%, midfielders at 62.7% and forwards at 48.0%; no draw falls short of DNA.

### WM-138: Liga Secunda bands
- **Value:** in season 1 of every Liga Secunda, as means over the seeds: goals per match 2.30–3.30; home wins 38–48%, draws 20.2–35% (DEC-74), away wins 24–36%; 0-0 4–12%; champion points 65–100; 20th-place points 12–40; Spearman correlation of matchday-1 strength and points 0.50–0.90; the WM-65 injury bands; no formation the best choice for more than 45% of the division's clubs (WM-66), judged with WM-228 (DEC-76); each Liga Prima keeps the WM-59…WM-66 bands
- **Unit:** goals per match; share of matches; league points; rank correlation coefficient
- **Mechanic:** `band-division`
- **Used by:** `harness/bands.ts`, `harness/report.ts`
- **Rationale:** second divisions score less and draw more than first divisions: in 2023–24 Serie B had 2.52 goals per match, 32.1% draws, a champion on 76 points and a 20th club on 26; Ligue 2 had 2.46, 28.7%, 74 and 29 [S27]. The match model normalises goal rates by each division's level (WM-25), so a Liga Secunda plays like a Liga Prima of the same spread; the bands take both the real second divisions and the shared model.

### WM-139: Promotion and entry bands
- **Value:** over `… long 10 30 --world`, seasons 2–30 pooled: 20–60% of promoted clubs are relegated after their first Liga Prima season, and their mean place in it lies between 12 and 17.5; at most 50% of entering clubs leave the world again after their first season. A world without Liga Secunda (WM-248) promotes no club and lets no club enter, so these bands do not apply there
- **Unit:** share of clubs; league place
- **Mechanic:** `band-promotion`
- **Used by:** `harness/bands.ts`, `harness/long.ts`, `harness/report.ts`
- **Rationale:** 56% of the clubs promoted to the Premier League since 1995 survived their first season and 44% went straight back down [S25]; promotion must be worth winning and survival possible. The mean place is a design target between mid-table and the relegation places. An entering club drafts the free agents left after the windows (WM-128); the band keeps it from being a club that only waits to leave.

### WM-140: Cup bands
- **Value:** over the world runs: Liga Secunda clubs win 15–40% of the league-cup ties against Liga Prima clubs; no league wins more than 60% of the Calix Victorum titles or more than 60% of the Calix Bellatorum titles. In a world of WM-248's smaller sizes the bound of a league's titles is a fair share plus 35 points, 1/L + 35% (68.3% with 3 leagues, 85% with 2), and its band of the Liga Secunda's ties against the Liga Prima does not apply without Liga Secunda
- **Unit:** share of ties; share of titles
- **Mechanic:** `band-cups`
- **Used by:** `harness/bands.ts`, `harness/long.ts`, `harness/metrics.ts`, `harness/report.ts`
- **Rationale:** in seven FA Cup third rounds (2015–16 to 2021–22) lower-division clubs won 18% of their 90-minute matches against Premier League clubs and drew 25% [S26], so about a quarter of the ties once replays and extra time are counted; a Liga Secunda club is the strongest lower-division opponent, so the band reaches 40%. The title bound keeps four leagues of equal standing from turning into one dominant league.

### WM-141: Congestion band
- **Value:** over the world runs, the matchday-1 starters aged 24–29 of the continental-cup clubs start 60–90% of their club's match dates in league and cups
- **Unit:** share of match dates
- **Mechanic:** `band-congestion`
- **Used by:** `harness/bands.ts`, `harness/long.ts`, `harness/metrics.ts`, `harness/report.ts`
- **Rationale:** with up to 51 dates the fatigue rules (WM-78…WM-80) and the AI rotation (WM-75) must still rest a starter on some dates without benching him for a third of the season. The fixture's first choices aged 24–29 start 83.9% of 38 matchdays (WM-81). Design target. Reference simulation: 80.8% in season 1 over 100 seeds and 82.4% over 10 runs × 30 seasons, with 47.0 match dates per continental-cup club on average and 51 at most.

### WM-142: Division economy bands
- **Value:** over `… long 10 30 --world`, in every season mean: Liga Secunda wages / revenue between 50% and 100%; the median Liga Prima club's revenue between 1.5 and 4.0 times the median Liga Secunda club's; WM-119's limit of 76 consecutive matchdays below Cr 0 holds for every club of the world. A world without Liga Secunda (WM-248) has no Liga Secunda wages or revenue ratio to judge
- **Unit:** share of revenue; ratio; matchdays
- **Mechanic:** `band-division-economy`
- **Used by:** `harness/bands.ts`, `harness/long.ts`, `harness/report.ts`
- **Rationale:** second divisions spend more of their revenue on wages than first divisions: the Championship spent 94% of its revenue on wages in 2022/23, the first season since 2016/17 below 100% [S28], against 54–80% for the big-five top flights [S12]; a ratio above 100% in every season would keep Liga Secunda clubs below 0. The revenue ratio keeps promotion worth money and a promoted club able to pay for a Liga Prima squad (WM-130).

### WM-143: World market and popularity bands
- **Value:** over `… long 10 30 --world`, in every season mean from season 2: the share of the world's purchases with an AI club on both sides between 97.1% (DEC-73) and 99.4%; the popularity standard deviation across a division's 20 clubs at season end between 16.32 and 63.75 in a Liga Prima and between 11.73 and 63.75 in a Liga Secunda, popularity on 0–255. In the world these replace WM-118's AI-to-AI share and WM-120's bounds; signings per club stay at WM-118's, wages at WM-117's in a Liga Prima and at WM-142's in a Liga Secunda. In a world of WM-248 with N clubs the share left to the user's purchases is about 2 / N, so each bound's distance from 100% scales with 160 / N: 97.1–99.4% for 160 clubs, 96.1–99.2% for 120, 94.2–98.8% for 80, 92.3–98.4% for 60 and 88.4–97.6% for 40
- **Unit:** share of purchases; popularity points
- **Mechanic:** `band-world-market`
- **Used by:** `harness/bands.ts`, `harness/long.ts`, `harness/report.ts`
- **Rationale:** DEC-28. WM-118's 80–95% leaves 5–20% of purchases touching the user, half to twice `2 / N` with N = 20; with N = 160 the same range is 0.625–2.5%. The share is taken over the world because the user plays in one league. WM-120's floor of 10 is 0.7 times the fixture's starting spread of 14; a heritage-weighted draw starts a Liga Prima at 9.1 and a Liga Secunda at 6.6, so the floors are 6.4 and 4.6. Reference simulation: AI-to-AI 97.7–99.2% in the Liga Prima means and 98.3–99.6% in the Liga Secunda means; popularity 9.1–17.0 and 6.6–14.8.

### WM-144: Season-1 squads start from each club's ex-players
- **Value:** at New Career in the four-league world, before the draft, every club takes up to 18 clones, 2 GK, 6 DEF, 6 MID and 4 FW, drawn at random from the legends who played for it; each club's candidates are shuffled once, and the 160 clubs take one clone per round in 18 snake rounds over the heritage order, ties to the lower club id; on its turn a club takes its first candidate with no living clone (WM-14) that fills an open place of these 18, and a place with no candidate stays open; these clones count inside the 4,800 of WM-12 and take their age from WM-13; every place still open then takes a clone of its role drawn at random from the pool (WM-16, DEC-64), so every club holds its 18 before the draft, and the draft by role (WM-16, WM-126) adds 1 GK, 2 DEF, 2 MID and 2 FW per club; a legend played for a club when the almanac's clubs list it there: a season with appearances or a period row at that club, or a stay outside the review list
- **Unit:** clones per club
- **Mechanic:** `world-draft`
- **Used by:** `ai/market.ts`, `career.ts`, `draft.ts`, `generate.ts` and 2 more
- **Rationale:** DEC-32, DEC-64. A club begins with its own history, so the clubs with the most legends start stronger, and each career draws differently, so the champions left out arrive later.

## 23. Clone identity

These rules fix a clone's name, its generation, its shirt number, the record kept when it retires and the article that marks the retirement. None of them changes attributes, results or money.

### WM-145: Clone name
- **Value:** a clone's name is `{firstName} {dnaCode}-{generation}`, for example Kofi DSV-1; the first name is one uniform draw over the legends of the pack, the people who have a player profile (DEC-58), from `stream(seed, 'clone-name', cloneId)`, the first word of the `firstName` field of the person drawn, split on whitespace so a hyphenated name stays whole, except that a first name whose first word is exactly "El" keeps the word after it (DEC-44), the clone's own legend included; the code is the `dnaCode` the pack gives its DNA's person at creation (DEC-38, DEC-58) and the generation comes from WM-146; the three parts are stored on the clone by value and never change; a clone has no surname and is never renamed. A coach clone (WM-222, DEC-71) is named the same way, its first name drawn from `stream(seed, 'coach-name', coachId)` and its code that of his person, a legend or a person with a coach profile alone
- **Unit:** text of three parts
- **Mechanic:** `clone-name`
- **Used by:** `clone.ts`, `pack-index.ts`, `types.ts`, `user-manager.ts` and 3 more
- **Rationale:** one word keeps a name short on a phone screen, and "El" keeps the next word because alone it is an article (DEC-42, DEC-44). Names are unique because the pack's codes are unique and a DNA's generation only rises (WM-146); WM-14 adds that a code names at most one living clone.

### WM-146: Clone generation
- **Value:** the generation of a new clone is 1 plus the number of clones created earlier from that DNA in this career; it rises at creation, so an undrafted prospect (WM-38) and an academy clone that leaves the world each use a number; the count lives in `bank.generations[dnaId]` and starts at 0; player clones and coach clones (WM-222) of one DNA share the count, so a coach clone ANC-1 and a later player clone of that DNA, ANC-2, never share a name
- **Unit:** clones of one DNA in one career
- **Mechanic:** `clone-generation`
- **Used by:** `clone.ts`, `types.ts`, `user-manager.ts`, `validate-world.ts` and 2 more
- **Rationale:** the suffix tells the first clone of a legend from the next one, and a counter that only rises cannot repeat a pair of code and generation. Counting at creation needs no decision about which clones deserve a number, at the price of a gap on a legend's page when a clone left no record. Over 30 seasons the highest generation is 2 on the fixture and 5 in the world, where 720 clones per run leave no record and 9,527–9,563 of the 10,170 DNA are used.

### WM-147: Shirt number
- **Value:** a whole number from 1 to 99, unique inside a club, academy included; a clone with no club has none; at a club's first assignment, the end of the season-1 draft or, for a club that enters the world at a rollover, the last step of that rollover (DEC-44), the eleven the AI would field at matchday 1 (WM-17) takes its numbers from the table, slots served from the top row down and a repeated slot in lineup order, each starter taking the first number of its row still free and the lowest free number once its row is used up, so every formation of WM-18 wears 1 to 11 once, and every other clone of the club then takes the lowest free number in ascending clone id, from 12 upwards; in the last step of each rollover, after AI upkeep, a clone that stayed at its club keeps its number and every clone with none takes a number of his role, in ascending clone id; a clone that joins in a window takes a number of his role on arrival, as does a free agent signed on a matchday, a clone the Accord sells on a matchday and the free agent it signs in his place (WM-241); a number of his role, after the first assignment, is the first free number of the table's row of his main position, else, when that row is used up or his position has none, the lowest free number from 12 upwards, so 1 goes only to a goalkeeper and 2 to 11 only to the positions whose row lists them; a clone gives its number up the moment it leaves the club; the number of a retired clone is free at once and the rule retires no number:

  | slot | numbers, in order |
  | --- | --- |
  | GK | 1 |
  | RDF | 2 |
  | LDF | 3 |
  | CDF | 4, 5, 6 |
  | LIB | 5, 6 |
  | CDM | 6, 8 |
  | RMF | 2, 7 |
  | LMF | 3, 11 |
  | RFW | 7 |
  | LFW | 11 |
  | RAM | 7 |
  | LAM | 11 |
  | CAM | 10 |
  | CFW | 9, 10, 11 |
  | CMF | 8, 6, 10, 7, 11 |
- **Unit:** shirt number
- **Mechanic:** `shirt-number`
- **Used by:** `accord.ts`, `ai/transfers.ts`, `career.ts`, `lifecycle.ts` and 5 more
- **Rationale:** After the first assignment a clone only ever takes a free number, so no clash can arise and nobody is displaced; the user does not choose numbers. The largest club measured holds 34 clones, academy included, and the highest number worn is 34.

### WM-148: Record of a retired clone
- **Value:** on entering the summary every living clone adds one season row, {season, club at that moment or none, starts, goals}, with, on a row with starts, the season's average match rating in tenths, round(ratingHalves / starts × 5), the average the card's current season row shows the day before; a clone who started or scored in the season for a club other than the row's keeps on it `clubs`, one entry a club {club, starts, goals, average}, the row's club first even at 0, their starts and goals summing to the row's, and the card shows a row a club, the season in play included, while a row of an older save stays one; and every clone eligible to play (WM-39) at a winner adds one trophy row, {season, competition}, over the 14 competitions of the world (8 divisions, 4 league cups, 2 continental cups); at retirement the clone id, DNA id, first name, code, generation, birth season, retirement season, season rows and trophy rows move to `history.retired`, which keeps them by clone id and never changes or drops them; clubs, totals and the best season derive from the rows and top-scorer seasons from `SeasonRecord.topScorers`; a clone that leaves the world without retiring leaves no record; a record holds no stars and no stature, and of the ratings only each season's average; a row keeps no won, drawn or lost, and a row with starts of an older save holds no average, shown as a dash
- **Unit:** rows per retired clone
- **Mechanic:** `clone-record`
- **Used by:** `almanac.ts`, `contracts.ts`, `history.ts`, `lifecycle.ts` and 6 more
- **Rationale:** the world Almanac needs a career for every retired clone, and a row per season is the smallest form that still gives clubs, totals and the best season by derivation. Stature stays out because no screen shows it (DEC-88).

### WM-149: Farewell article
- **Value:** on summer day 1 each retirement printed in the newspaper's retirements section, the user's club's items and 5 more (§12.9 of `docs/runtime-design.md`), is a farewell article of 1 paragraph built from the record: name, age, clubs, seasons, starts, goals and trophies; templates `news.retired.<case>.<n>`, cases `honours` and `plain`, at least 3 variants each, with no gendered pronoun; the other retirements count in the section's "N more" link to Retirements; the event is the existing `clone-retired`
- **Unit:** articles per issue
- **Mechanic:** `farewell-article`
- **Used by:** `news.ts`
- **Rationale:** The user's club loses about 1 clone a season to retirement, 1.17 on the fixture and 0.81 in the world, against 41 and 315 retirements in all.

### WM-150: Identity band
- **Value:** in every 30-season run on the pack, with the 20-club fixture and with the four-league world: 0 repeated names, 0 repeated pairs of code and generation, 0 DNA with two living clones, 0 clubs with a repeated shirt number, 0 numbers outside 1–99 or held with no club; the save at season 30 stays within 512 KB compressed with the fixture (§14.2 of `docs/runtime-design.md`) and within 5 MB with the world (§19.8)
- **Unit:** violations over a run; KB of compressed save
- **Mechanic:** `band-clone-identity`
- **Used by:** `harness/bands.ts`, `harness/long.ts`, `harness/report.ts`
- **Rationale:** the harness counts uniqueness and the budget over every clone a career creates.

## 24. The match chain

A match is 270 contests between the two clones facing each other in the zone of the ball. Goals come from this chain, with no anchor match by match (DEC-26). The priors come from the Wyscout open data (`docs/match-priors.md`).

Fouls, cards and set pieces, the ball out of play, offside, long shots, injuries from contests, suspensions, a bench of 7 and added time follow DEC-41, DEC-45, DEC-46, DEC-47, DEC-48 and DEC-49. Their rates come from the same Wyscout matches (`docs/match-priors.md`, "Fouls, set pieces and the ball out of play"). The reference-simulation figures of this section are those of each rule's calibration.

### WM-151: Zones and facing slots
- **Value:** 15 zones, the slots of WM-18 as 5 lines (DF, DM, MF, AM, FW) by 3 lanes (L, C, R), plus the goalkeeper; zones read in the frame of the side with the ball, and zone (line, lane) faces the opponent's zone (6 − line, opposite lane), so the home RFW zone is the away LDF zone. The clone in control is the one in that slot; two clones in one zone share it, one drawn per contest. A zone the formation leaves empty is covered by the nearest clones on the pitch, measured in lines plus lanes, ties shared, at 0.06 log units per step on the contest of that zone
- **Unit:** zones; log units per step
- **Mechanic:** `match-zones`
- **Used by:** `chain.ts`, `match.ts`
- **Rationale:** DEC-23: the zones are the slots, so the formation shapes the match and the user reads it on a mini pitch. The cover cost makes a zone left empty a weakness on that side of the pitch. The goalkeeper is a state with no contest.

### WM-152: Contest
- **Value:** each action is one contest in the zone of the ball: the side keeps it with `p = σ(logit(keep) + 13 × d)`, with `keep` per line DF 0.574, DM 0.610, MF 0.624, AM 0.623, FW 0.625, and `d = 0.15 × pair + 0.85 × (ln(O / Ō) − ln(Rs / R̄s)) + live_i − live_j ± 0.0225`. `pair = ln(ball_i / ball̄) − ln(mark_j / mark̄)` less the cover cost of the side with the ball, plus the opponent's. `ball` is attack and midfield in the proportions of the slot's WM-22 weights, `mark` defence and midfield, both × proficiency (WM-19); `ball̄` and `mark̄` are the means over the lineups that play of the DF slots, the DM and MF slots and the AM and FW slots. `O`, `Rs` (WM-23) are the side's and the opponent's over the clones on the pitch, before the match factor, and `Ō`, `R̄s` their means, as in WM-25. `live = ln(condition multiplier × in-match factor × (1 + day + lead))` (WM-80, WM-78, WM-158, WM-194). The ± term is + when the home side has the ball, − when the away side has it; `d` also holds WM-198's score term and, in the AM and FW lines, WM-232's matchup term
- **Unit:** probability per action; log units
- **Mechanic:** `match-contest`, `home-advantage`
- **Used by:** `chain.ts`, `cups.ts`, `friendlies.ts`, `match.ts` and 1 more
- **Rationale:** A clone's live factor counts in full in its own contests, so a tired or off-day clone loses its own duels and the rating reads it (WM-68). The gradient converts the WM-17 spread into the points of WM-62 and WM-63.

### WM-153: Action step
- **Value:** 3 actions a minute, 270 a match, each with one contest: a side that wins it has a chance with the probability of WM-155 and otherwise moves the ball by the tables of `docs/match-priors.md`, line first, then lane (WM-154), from the FW line by the row of the centre in CFW and of the wide zones in LFW and RFW; a side that loses it hands the ball over, on the line drawn from the taker's table and in the lane facing the zone. In the goalkeeper state there is no contest, and the ball moves by the GK row as WM-196 tilts it; a goal kick is WM-187's. After the contest one draw decides whether a restart ends the action: on a contest won, a foul against the side (WM-168), a throw-in (WM-174) or a corner (WM-175) to it; on a contest lost, a foul by the side, an offside (WM-176), or a throw-in, a corner or a goal kick to the other side. Without a restart, a contest won in an MF zone can be a long-range chance (WM-177). A ball lost in play in the MF, AM or FW line can start a break (WM-302), which is the next action of the side that won it, played by WM-303 in place of a contest
- **Unit:** actions per minute
- **Mechanic:** `match-action`
- **Used by:** `chain.ts`
- **Rationale:** one step is 20 seconds of play, the Wyscout sampling. The screen shows one line a minute. Measured by the lane, 19.6% go there from the centre and 24.0% from the wide zones, and 74.7% and 61.3% stay in the FW line. Over 1,000 followed matches a forward's won CFW contests followed by a move to the MF line or deeper fall from 10.3% to 8.5%. The rows keep the priors' definition of a kept ball, which counts one lost and won back within the 20 seconds, because WM-152's keep shares are measured the same way.

### WM-154: Lean
- **Value:** each lane of the next line weighs `laneMove × exp(12 × adv)`, with `adv` the mean `ball` of the side's clones in the zone less the mean `mark` of the clones facing it, in the log units of WM-152, cover costs and live factors included; `adv` is recomputed at minutes 1, 16, 31, 46, 61, 76, 91, 106 and after a substitution. A zone of the AM and FW lines also carries `beat`, its `adv` less the mean `adv` of those 6 zones, which enters the goal of WM-155
- **Unit:** weight per zone
- **Mechanic:** `match-lean`
- **Used by:** `chain.ts`
- **Rationale:** DEC-23: without it, what a coach gains on one flank is lost on the other, because a sum over facing pairs does not change when two clones swap. Leaning only between lanes leaves shot volume alone: a lean on lines too raised 0-0 to 14% and dropped the slope of WM-163 to 0.71. `beat` is relative to the side's own front, so a mismatch rewards the side that finds it and the club's strength stays with the team term of WM-152.

### WM-155: Chance and shot
- **Value:** a contest won in the AM or FW line is a chance with probability CFW 0.60, LFW/RFW 0.47, CAM 0.37, LAM/RAM 0.134, × clock, tempo and score (WM-156), × the sliders (WM-56) and the mentality (WM-300); in the AM line also × `exp(0.5 × ln(flair / flair̄))`, with the flair of the clone in control and `flair̄` the mean, over the three AM zones of each lineup that plays, of the flair of the clones covering the zone (WM-151). A chance in a wide zone can be a header from a cross (WM-184). The shooter comes from WM-28. The goal has probability `σ(c + (ln(f / f̄) + live_shooter − gk) + 2.5 × beat)`, with `c` CFW −1.45, LFW/RFW −2.15, CAM −2.40, LAM/RAM −2.90; `f` the clone's attack phase × proficiency, `f̄` the mean of the lineups that play weighted as WM-28; `gk` the keeper's `ln(mark / mean) + live`, −1.5 with nobody in goal. A miss is on target with probability 0.28. After a goal the conceding side kicks off in the CMF zone (WM-157); after a save the defending side has the ball in the goalkeeper state, and after a miss WM-175 gives a corner or the goalkeeper state. A contest won in an MF zone can be a long-range chance (WM-177). In the FW line an open chance that is no header is a one-on-one with WM-304's probability, and goes by WM-304 and WM-305 in place of this goal
- **Unit:** probability per contest won; probability per chance
- **Mechanic:** `match-chance`, `scorer-weights`
- **Used by:** `chain.ts`
- **Rationale:** the zone of a chance is where the move opens, so chances spread over the AM and FW lines as the Wyscout origins do, and the shot is struck from the box. The conversions keep the Wyscout order between zones and sit above it because WM-163 holds the chain to the 2.96 goals of WM-25 where the Wyscout matches have 2.69. They sit 0.05 goals under WM-25 at season 1 because goals rise over the seasons: with `c` 0.05 higher, 30 fixture seasons average 3.27 goals and 20.5% draws, against 3.16 and 22.4% for WM-25 and WM-27, and at these values 3.16 and 21.2%.

### WM-156: Tempo, score and clock
- **Value:** the chance probability of WM-155 is multiplied by a tempo `exp(0.04 × N(0,1))`, drawn once a match and shared by both sides; by `1 + 0.05 × min(2, goals behind) × clamp(1 + 5 × D, 0.4, 1.6)` for the side behind, `D` the mean over the side's outfield clones on the pitch of `ln(determination)` less the mean of `ln(determination)` over the outfield clones of the lineups that play, recomputed when a clone enters or leaves; and by a clock factor by quarter of an hour, 0.66, 0.86, 0.80, 1.00, 1.12 and 1.14, and in the added minutes of WM-181 1.08 in the first half and 1.40 in the second; the chances of WM-177 take the same factors
- **Unit:** multipliers
- **Mechanic:** `match-tempo`
- **Used by:** `chain.ts`
- **Rationale:** these hold the draw and 0-0 bands and the shape of a match. A shared tempo correlates the two scores, as WM-27's shared count does, and a side behind shoots more: 0.305 shots a sample one goal behind against 0.267 level in the Wyscout data. The clock carries the goal minutes of WM-167. It also lowered the tempo's spread from 0.20 to 0.08: a wider spread gives more 0-0 for the same goals.

### WM-157: Kick-off, extra time and neutral venues
- **Value:** the home side kicks off in the CMF zone at minute 1, the away side at minute 46, the home side at minute 91 and the away side at minute 106; each half of normal time ends with its added time (WM-181), and the next half kicks off after it; extra time is minutes 91–120 with the clock factor at 1, so a third of a match's rates; at a neutral venue the ± term of WM-152 is 0. On a kick-off's first action the kicking side's long-range chance (WM-177) in the CMF zone has its probability × 0.066
- **Unit:** minutes
- **Mechanic:** `match-restart`, `cups`
- **Used by:** `chain.ts`, `cups.ts`, `match.ts`
- **Rationale:** WM-131's extra time and neutral venue in the chain's terms; DEC-45 adds the added time. Of Wyscout's 7,321 kick-offs in the five leagues of 2017-18 the kicking side shoots on the first action (20 s) in 2.0% (1.7–2.4), 1.1% (0.8–1.3) from outside the area, and within two actions in 5.4% (4.9–5.9), 2.4% from outside. The chain's first action can only give a long shot, so 0.066 is set on the 1.1%: over 100 harness seasons 1.09% of kick-offs, and within two actions 9.9%, 6.3% from outside the area.

### WM-158: Clone form and the day's value
- **Value:** each clone holds a hidden `form`, 0 at creation. On entering a match it draws `ε = N(0,1) × 0.07 × clamp(1 − 0.3 × z(consistency), 0.5, 1.5)`, and `day = form + ε`, plus `0.02 × z(bigGameTemperament)` in the semi-finals and finals of the cups, less WM-195's dip after a move, `z` on the clones' scale (Notation) with means 181.2 and 176.9 and standard deviations 32.2 and 34.5 over the pack. After the match `form = 0.8 × (form + 0.5 × ε)`
- **Unit:** share of a clone's phase ratings
- **Mechanic:** `clone-form`
- **Used by:** `chain.ts`, `cups.ts`, `fatigue.ts`, `match.ts` and 2 more
- **Rationale:** DEC-24: form is real and hidden, and the user reads it from ratings (P3). `consistency` and `bigGameTemperament` are in every DNA and no other rule reads them. The name avoids the `form` terms of WM-101 and WM-106. The spread 0.07 is the largest that keeps WM-163's slope and WM-64 with the contest of WM-152: 0.05 gave a lowest-rated clone on a bad day in 49% of cases and a gain of 0.011 points, 0.12 took the slope to 0.77. On the clones' scale the average clone's spread is 0.07; while z read the pack statistics it was about 0.08.

### WM-159: Condition by the minute
- **Value:** at the start of minute `t` a clone that took the pitch at minute `t₀` with condition `c₀` has condition `c₀ − 15 × L × kP × (t − t₀) / 90` and in-match factor `1 − min(0.06, 0.02 × L × kP) × (t − t₀) / 90`, with `L` and `kP` of WM-78; a substitute starts its own clock from its condition of that matchday; extra time carries on at the same rate; an added minute (WM-181) keeps the minute of its half's end, so it costs neither condition nor in-match factor, and the condition a clone loses after the match counts its regular minutes only
- **Unit:** condition points; share of phase ratings
- **Mechanic:** `condition-by-minute`, `in-match-fatigue`, `condition`
- **Used by:** `chain.ts`, `fatigue.ts`, `match-view.ts`, `match.ts` and 1 more
- **Rationale:** DEC-24: WM-78 and WM-79 spread over the match what they took at its end, so a tired clone fades and a fresh one on the bench is worth something. A clone that plays 90 minutes loses the whole-match cost of WM-79, about 0.17 points a minute for a load of 1 at neutral pressing.

### WM-160: Stops
- **Value:** a followed match stops at every injury and every sending-off of a user's clone (DEC-41), at the end of the first half's added time (DEC-45, WM-181) and at any minute the user asks, and before kick-off when the user's club cannot field 11 (WM-185, DEC-49); during a stop the user calls substitutions, made at once at a stop of the match's own and at the next stoppage of play at his own (WM-161), withdraws a change called and not yet made, takes back a change made at once at this stop, moves the 6 sliders (WM-53) and changes his formation and the slot of each place: a formation of WM-18, his places carried onto it by WM-24's rule, or any order of its slots over his places, the keeper's slot on any place and an empty place (a clone sent off, or one played short) among them; each clone keeps his place, rating, condition and day, and a place whose slot changes plays that slot's terms; a stop for an injury or a sending-off of a user's clone comes right after the action in which he is hurt or sent off, or before the minute's first action when he is hurt at its start, and the match goes on from the minute's next action, on the minute's own stream; the other stops come at the end of a minute, and the match goes on from the next minute; the result-only path plays the same engine with 0 stops and the AI rule of WM-162 for injuries. A stop shows 3 data for every clone on the pitch and on the bench: the match rating, the condition and the mean of its last 5 ratings with its direction. A match draws from a generator reseeded each minute from season, fixture and minute, so a stop changes only what follows it, and a match regenerates from its seed, context and stop commands. A match of the user's club that he does not follow (Result only, Simulate to, and a cup match or a friendly played the same way) plays his side with WM-162's changes in full, his manager's, the first from his manager's minute of WM-234; his lineup, bench, sliders and formation stay his. A followed match makes only the changes the user makes, until End plays the rest of it as the result-only path does, from where it stands, his manager's changes included
- **Unit:** stops per match; data per clone
- **Mechanic:** `match-stops`
- **Used by:** `chain.ts`, `commands.ts`, `events.ts`, `match-view.ts` and 3 more
- **Rationale:** Reseeding each minute also gives the paired comparisons of WM-164…WM-166 and keeps saves free of events. End plays the rest of a followed match as Result only would, so a match opened and ended at once is the match played with Result only (MAT-113). The stop comes right after the action, and the rest of the minute draws from the minute's stream where it stopped, so a stop with no change of the user's leaves the match as it was (MAT-126, MAT-151, MAT-152).

### WM-161: Substitutions
- **Value:** at most 3 substitutions a match, AI clubs included, each bringing on a clone of the bench of WM-180 not yet on the pitch in this match; the substitute takes the slot of the clone it replaces, starts at rating 6.0, draws its `ε` (WM-158) and is exposed to the injuries of WM-178; a clone that left cannot return. An injured clone leaves at once: with no substitution left or no clone to bring on, the side plays short and the covers of WM-151 are recomputed. At a stop of a followed match (WM-160) the user's injured clone waits for his answer while a substitution can bring a clone on, the changes made and called together fewer than 3 and a bench clone in no call; with none, he stays on the stop's sheet and his side plays short when play restarts. A substitution is made only when play is stopped: after an action that ends in a goal, a foul, an offside, a shot wide, a throw-in, a corner or a goal kick, or in which a clone is hurt or sent off, at half-time and before each half of extra time. When a clone is hurt (WM-178) while the ball is in play, in an action or at the start of a minute, the side then in possession puts the ball out at once and the other side restarts with a throw-in where the ball was (WM-174), so his change and the changes called are made at that stoppage. A change decided while the ball is in play, the user's at his own stop (WM-160) and the AI's at its minutes (WM-162), is called: it counts among the 3, neither of its clones can be in another change, and it is made at the first stoppage of play after the next action, the clone coming on playing from the action after it; several called changes are made in the order called. A change at a stop for an injury or a sending-off is made at once and plays from the minute's next action; one at half-time or before extra time is made at once, from the next minute; and the user's changes still called at the half-time and before-extra-time stops are made there. At a stop the user may withdraw a change he called, and its substitution is his again. Until play restarts he may also take back a change made at once at that stop, or an injured clone he played short there: the clone who left takes his place again with its slot, or the injured clone waits again for his answer, the substitute goes back to the bench, the substitution is his again, and the match goes on as if the change had not been made, a change being recorded only when play restarts. A called change lapses when, by the time play stops, its clone has left the pitch, its substitute has come on for an injured clone or the 3 are used, and every change still called at full time lapses
- **Unit:** substitutions per match
- **Mechanic:** `substitutions`
- **Used by:** `chain.ts`, `match-view.ts`, `match.ts`, `types.ts` and 1 more
- **Rationale:** DEC-41 replaces DEC-23's 5 substitutions from the whole eligible squad with 3 from a bench of 7. A clone sent off (WM-169) leaves without replacement, as an injured clone does when no substitution is left. The whistle after a shot off the woodwork that gives the keeper the ball is no stoppage, since the record shows that ball as lost in play. A stop of the user's own falls between minutes of the chain, so the stoppage that ended the minute before it does not count.

### WM-162: AI substitutions
- **Value:** an AI club replaces an injured clone at once with the clone of its bench (WM-180) that has the highest `slotValue × condition multiplier`, ties to the lower id. From minute 65, every 5 minutes, it takes its lowest-rated outfield starter among those with a rounded rating of 6.5 or less or a condition below 85, a defender's rating counting 1.5 higher in both, and calls the change for that clone if its slot value is at least 55% of the leaving clone's; within the 3 substitutions of WM-161 (DEC-49). The change is made at the first stoppage of play after the next action (WM-161), and while it waits the side calls no other. When the side is level or behind, the clone coming on is instead the one of the bench with the highest WM-28 weight for the slot among those at 55% of the leaving clone's slot value or more, ties to the lower id. A forward who comes on for a clone in a DM or MF slot plays the FW slot of that lane (LFW, CFW, RFW), and the side's covers are those of its new slots; every other change keeps the slot. For a slot of the DF line, in the AI's changes and in either side's replacement of an injured clone, only the bench's defenders may come on, or with no defender on the bench its midfielders, never a forward; with neither, an injured defender is not replaced. An AI club with a manager makes its first such change from minute 60, 65 or 70 by its manager's game reading (WM-234). The user's club makes these changes in full in a match he does not follow (WM-160), the first from his manager's minute of WM-234, with his lineup, bench, sliders and formation; in a match he follows the rule acts on his side on injuries alone until End.
- **Unit:** substitutions per match; rating points; condition points
- **Mechanic:** `ai-substitutions`
- **Used by:** `chain.ts`, `coach.ts`, `commands.ts`, `friendlies.ts` and 2 more
- **Rationale:** DEC-23: substitutions are no edge of the user's alone. The value test keeps a weak reserve on the bench: without it the AI made 3.2 changes a side and played weaker at the end. DEC-49 sets the data's 2.85 changes a side: the triggers were a rounded rating of 5.5 or less and a condition below 75 with the value test at 85%, which gave 1.34. Reference simulation: 2.86 changes a side and match, 2.87 and 2.86 in the world's two divisions.

### WM-163: Chain reference band
- **Value:** on the same clubs, over the harness seasons, per division: goals per match within ±0.15 of the mean of `λ_home + λ_away` (WM-25); home wins, draws and away wins each within ±2.5 points of the odds of WM-27; the slope of a club's season points on its expected points under WM-25 and WM-27 between 0.90 and 1.10. The goals band is judged on every harness run; the home-win, draw and away-win bands and the slope are judged on 100 seasons or more (DEC-57, DEC-136) and printed on fewer
- **Unit:** goals per match; percentage points; slope
- **Mechanic:** `band-chain-reference`
- **Used by:** `chain.ts`, `season.ts`, `types.ts`
- **Rationale:** DEC-26: team strength keeps its calibrated effect on average, with no anchor match by match. Reference simulation, `season 100`: 2.87 goals against 2.94, home wins +0.8 points, draws −0.6, away wins −0.1, slope 0.925. On the world, Liga Prima: −0.06 goals, +0.7, −0.6 and −0.1 points, slope 0.935; Liga Secunda: −0.04 goals, +0.5, −0.9 and +0.4 points, slope 0.930. The chain narrows the extremes: with a strength gap above 0.25 the stronger home side scores 3.37 goals against the formula's 4.18. The chain's draws average about 2 points under WM-27's odds.

### WM-164: Tactics band
- **Value:** a coach who places the clones of the lineup per opponent, swapping clones of one role between slots of the formation, gains about 8 points a season over the auto-lineup, as the mean over clubs (DEC-41), between 6 and 10 points (DEC-48); among the formations a club can field, the one played included, no formation is the best in points for more than 60% of clubs; judged on the engine by the harness's tactics mode over 40 fixture seasons. `WM164 = { min: 6, max: 10, maxPct: 60 }`
- **Unit:** points per season; share of clubs
- **Mechanic:** `band-tactics`
- **Used by:** `chain.ts`
- **Rationale:** DEC-41 sets about 8 points, the size of a season's luck over 38 matches, because 1.8 points is too little for a user to notice. WM-58's ceiling of 5.7 points holds for one setting played in every match; placing clones changes with each opponent, so a larger gain does not make one answer for everyone. The coach reads the goal difference of the chain's stationary ball for each swap, so the measure is a coach who knows the values, and the user reads them only from stars and ratings.

### WM-165: Rating signal band
- **Value:** the lowest-rated outfield starter of a side at minute 60 is on a bad day, `ε` below −0.5 of its own spread (WM-158), in 40–70% of cases; any outfield starter is, in 30.9%
- **Unit:** share of clones
- **Mechanic:** `band-rating-signal`
- **Used by:** `chain.ts`
- **Rationale:** DEC-24: a low rating must say something. The lower limit is 1.3 times the share of any clone, and above 70% the rating would reveal the hidden value (P3). Reference simulation, `tactics 36 3`: 59.9% against 30.9%. Game-design band.

### WM-166: Substitution gain band
- **Value:** replacing that clone at minute 60 with an equal clone, same attributes, form 0, the same condition at kick-off, gains 0.01–0.15 points per match over the rest of the match, and more than replacing a random outfield starter
- **Unit:** points per match
- **Mechanic:** `band-substitution-gain`
- **Used by:** `chain.ts`
- **Rationale:** DEC-24: a substitution must make sense in numbers. 0.15 is WM-58's ceiling for a slider, and a change costs a place on the pitch to a reserve who is usually worse than an equal clone. Reference simulation, `tactics 36 3`: 0.029 points against 0.004 for a random outfield starter. Game-design band.

### WM-167: Match shape band
- **Value:** over the harness seasons of a Liga Prima: shots per match 22–29; conversion 9–13%; shots on target 32–40%; standard deviation of possession over matches 5–10.5 points; the share of goals in each quarter of an hour within 2.5 points of 12.3, 15.3, 15.8, 16.7, 17.3 and 22.6%
- **Unit:** shots; shares; points
- **Mechanic:** `band-match-shape`
- **Used by:** `chain.ts`, `types.ts`
- **Rationale:** Shots sit above the Wyscout figure in proportion to WM-59. Reference simulation, `season 100`: 27.8 shots, 10.3%, 34.2%, 8.9 points; goal minutes 12.5, 14.5, 15.6, 15.6, 17.8, 24.0%, largest gap 1.4 points.

### WM-168: Fouls
- **Value:** after each contest of WM-152 a foul can end the action. When the side with the ball wins the contest, the facing clone fouls the clone in control with probability `a / keep`; when it loses, the clone in control fouls the facing clone with probability `b / (1 − keep)`, with `keep` the line's value of WM-152. Rates per action, lines DF, DM, MF, AM, FW, each × 1.475 from the calibration: `a` 0.0192, 0.0627, 0.0874, 0.0880, 0.0414; `b` 0.0096, 0.0232, 0.0378, 0.0513, 0.0604. Each probability is multiplied by the committing clone's `foulMult = clamp(1 + 0.25 × z(aggression) − 0.25 × z(sportsmanship), 0.6, 1.4)`, `z` on the clones' scale (Notation) with means 169.4 and 170.3 and standard deviations 34.4 and 32.1 over the pack (DEC-48). Once booked in the match, a clone holds back: its probabilities are further multiplied by `hold = 0.27 × clamp(1 − 0.25 × z(stability) − 0.25 × z(tacticalDiscipline), 0.6, 1.4)`, on the clones' scale with means 174.8 and 182.5 and standard deviations 34.1 and 35.4 over the pack (DEC-49). The fouled side takes a free kick (WM-170), or a penalty (WM-171), in the zone of the contest read in its own frame. The goalkeeper state has no contest and no foul
- **Unit:** probability per action
- **Mechanic:** `match-fouls`, `booked-restraint`
- **Used by:** `chain.ts`, `types.ts`
- **Rationale:** DEC-41: fouls enter the chain with rates from the Wyscout data. WM-152's `keep` already counts a free kick won as a ball kept and one conceded as a ball lost, so drawing the foul inside the contest's outcome leaves `keep` as measured. The chain spends more of a match in the goalkeeper state than the data (WM-167), so the calibration scales `a` and `b` together until WM-183 holds. The two attributes correlate 0.64 over the pack, so `foulMult` has a standard deviation of 0.19 and 8% of the legends sit at a bound.

### WM-169: Cards
- **Value:** each foul gives the clone that committed it a yellow card with probability 0.153, or 0.067 when that clone is already booked in the match, and a direct red card with probability 0.0034, each × its `foulMult` (WM-168, DEC-48). A second yellow card in one match sends the clone off as a red card does. A clone sent off leaves the pitch at once and is not replaced: its side plays short and the covers of WM-151 are recomputed (WM-161). A side with `n` more clones on the pitch than the other, whether from a sending-off or from an injury with no substitution left, draws the chance of each contest it wins (WM-155, WM-177) as 1 + 1.2 × `n` tries at its probability `p`, `1 − (1 − p)^(1 + 1.2 × n)` (DEC-65). A red card to one of the user's clones stops a followed match (WM-160); suspensions follow WM-179. At a club with a manager every card probability is × (1 − 0.1 × z) of its manager's discipline (WM-234).
- **Unit:** probability per foul
- **Mechanic:** `match-cards`
- **Used by:** `chain.ts`, `types.ts`, `views.ts`
- **Rationale:** DEC-41 and Law 12 of the Laws of the Game. Wyscout: 3.83 first yellow cards, 0.085 second yellows and 0.090 direct reds a match, 4.0 cards and 0.175 sendings-off. A booked player is booked again on 6.7% of his fouls against 15.3% for the others, so a single rate would double the second yellows. 0.73 of the 4.0 cards a match follow a protest, a simulation, time-wasting or a foul off the ball; the chain gives every card on a foul in a contest, so the cards per match hold. The data's rates are 0.153, 0.067 and 0.0034.

### WM-170: Free kicks
- **Value:** the fouled side takes a free kick in the zone of the foul. In the DF, DM and MF lines it is an ordinary action of that side from that zone. In the AM line it is a direct shot with probability 0.071 and a cross with probability 0.436; in the FW line, when no penalty is given, a direct shot 0.288 and a cross 0.639; otherwise it is a pass, an ordinary action from that zone. The free-kick taker (WM-173) strikes a direct shot, which scores with probability `σ(−3.27 + ln(x / x̄) + live − gk)`, with `x` the taker's `longShots`, `x̄` its mean over the outfield clones of the lineups that play, and `live`, `gk` as in WM-155 (DEC-48); a shot not scored is blocked by the wall with probability 0.355, saved with probability 0.273 and otherwise missed (WM-175), in the shot's one draw with the wall's range next to the goal's, so the chance of a goal does not change. A shot blocked by the wall counts as a shot, neither on target nor off it, and never hits the woodwork (WM-186). After the wall one more draw sends the ball on, in proportion to 0.472, 0.220, 0.081 and 0.210: the shooting side plays on with an ordinary action from the zone of the kick, takes a corner on the side of the kick (WM-175, either side from the centre), takes a throw-in on its own touchline there (WM-174), or the defending side has the ball in the zone facing the kick. A cross is a delivery of WM-172
- **Unit:** probability per free kick
- **Mechanic:** `match-free-kicks`
- **Used by:** `chain.ts`
- **Rationale:** DEC-41. Wyscout shares of passed, crossed and shot free kicks by the line of the kick, with the penalties (11.4% of the free kicks in the FW line) taken out first: 29.07 free kicks a match, 23.48 passed, 4.45 crossed and 1.14 shot. A direct free kick is scored 6.2% of the time, saved 25.6%, blocked by the wall 33.3% and missed 34.9%, and 97% are struck from 20 metres or more. The taker is the side's best on `longShots`, so the calibration lowered the constant from the −2.72 of a mean taker until direct free kicks score 6.2%.

### WM-171: Penalties
- **Value:** a foul against the side with the ball in a FW zone is a penalty with probability CFW 0.341 × 0.703, LFW and RFW 0.068 × 0.703; so is the goalkeeper's foul in the area on a forward who has gone round him (WM-305, WM-306). The penalty taker (WM-173) faces the goalkeeper alone: the goal has probability `σ(0.685 + ln(x / x̄) + live − ln(y / ȳ) − live_gk)`, with `x` the taker's `composure` and `y` the goalkeeper's `penaltySaving`, `x̄` and `ȳ` their means over the outfield clones and the goalkeepers of the lineups that play (DEC-48). A penalty not scored is a miss (WM-175)
- **Unit:** probability per foul; probability per penalty
- **Mechanic:** `match-penalties`
- **Used by:** `chain.ts`
- **Rationale:** DEC-41. Wyscout: 0.30 penalties a match, 72.7% scored; 95% follow a foul inside the area, which happens in the CFW zone 34.1% of the time a foul is made there against the side with the ball, in LFW 7.5% and in RFW 6.1%, averaged here over the two wide zones. The data marks every penalty not scored as off target, so a save cannot be told from a miss. The calibration multiplied the data's 0.341 and 0.068 by 0.80 to hold 0.30 penalties a match, and lowers the constant from the 0.98 of mean values so that penalties score 72.7% with the side's best taker.

### WM-172: Corners and crossed free kicks
- **Value:** a corner or a crossed free kick is a delivery by its taker (WM-173). It gives a chance with probability `σ(logit(p) + ln(crossing / x̄))`, with the taker's `crossing` and `p` 0.208 after a corner and 0.173 after a crossed free kick; the chance is a header with probability 0.495 and 0.526, otherwise a shot with the foot. A header goes to a clone of the side on the pitch drawn with a weight by class (WM-210) × `(heading / 255)²`, the weights CB 1.40, FB 0.27, MF 0.75 and FW 1.02, so that of the headed shots after a corner or a crossed free kick centre-backs take about 48%, full-backs 6%, midfielders 17% and forwards 29%; a shot with the foot goes to the shooter of WM-28. Either scores with WM-155's form at 0.092 after a corner and 0.108 after a crossed free kick for mean values, a header reading the header's `heading` in place of the attack phase plus `0.5 × ln(bravery / bravery̅)`, `bravery̅` the mean over the outfield clones of the lineups that play, and a shot with the foot the shooter's attack phase (DEC-48). A delivery with no chance leaves the ball with the attacking side with probability 0.534 after a corner and 0.454 after a crossed free kick, as a ball kept in the FW zone of the delivery (WM-153), and otherwise with the defending side, as a ball lost there
- **Unit:** probability per delivery
- **Mechanic:** `match-set-pieces`, `scorer-weights`
- **Used by:** `chain.ts`
- **Rationale:** DEC-41: set pieces give headed chances, so defenders score. Wyscout: 9.95 corners and 4.45 crossed free kicks a match; 49.5% and 52.6% of the shots that follow them within 10 seconds are headers, and 52.6% of all headed shots come from corners and free kicks. Defenders score 46.4% of the goals from corners and 42.9% of those from crossed free kicks, against 5.4% of open-play goals; set pieces, penalties included, score 26.6% of the goals.

### WM-173: Takers
- **Value:** the user keeps three ordered lists of up to 3 clones of the club: penalties, free kicks and corners; the free-kick list serves direct and crossed free kicks. Any clone of the club may be listed, a goalkeeper and an academy clone included, and a clone that leaves the club or retires leaves the lists. A set piece goes to the first clone of its list on the pitch. With none of them on the pitch, a class is drawn over the outfield classes with a clone on the pitch (WM-210) at the shares (%) below, then the clone of that class with the highest value of the kind's attribute takes it, ties to the lower id: `composure` for a penalty, `longShots` for a direct free kick, `crossing` for a crossed free kick and a corner (DEC-48, DEC-66). The user's auto-pick (WM-24) fills each list with the 3 outfield starters highest on its attribute, `composure` for penalties, `longShots` for free kicks and `crossing` for corners, plus the offset of their class (WM-210) in the second table below, in the attribute's units, a goalkeeper by role in an outfield slot last, ties to the lower id; the screen offers no automatic choice, only the user's lists, unless the user leaves them to his manager, who then fills them by this auto-pick before every match (WM-257). AI clubs keep no lists, so their takers always come this way:

  | set piece | CB | FB | MF | FW |
  | --- | ---: | ---: | ---: | ---: |
  | penalty | 1.3 | 2.8 | 27.9 | 68.0 |
  | corner | 0.5 | 11.0 | 68.5 | 19.3 |
  | direct free kick | 4.5 | 10.4 | 54.0 | 31.2 |
  | crossed free kick | 1.7 | 14.1 | 69.9 | 13.8 |

  The auto-pick's offsets by class, added to the list's attribute:

  | list | CB | FB | MF | FW |
  | --- | ---: | ---: | ---: | ---: |
  | penalties (`composure`) | −58 | −40 | −29 | 0 |
  | free kicks (`longShots`) | +27 | +30 | 0 | +4 |
  | corners (`crossing`) | −43 | −18 | 0 | −5 |

- **Unit:** clones per list; share of set pieces by class
- **Mechanic:** `set-piece-takers`
- **Used by:** `board.ts`, `chain.ts`, `commands.ts`, `cups.ts` and 10 more
- **Rationale:** DEC-41. The lists are part of the save, as the lineup is. The goalkeeper stays out of the fallback (DEC-49). The shares are Wyscout's takers by class in the five leagues of 2017-18: 541 penalties, 18,181 corners, 2,038 direct and 8,134 crossed free kicks, the rest (3% at most) goalkeepers, defenders not split into the two classes and players missing from the file.

### WM-174: Throw-ins
- **Value:** the ball can leave over a touchline as the outcome of a contest (WM-153): when the side with the ball wins it, the side keeps the ball with a throw-in with probability `t₁ / keep`; when it loses it, the other side takes a throw-in with probability `t₂ / (1 − keep)`. Rates per action, lines DF, DM, MF, AM, FW, each × 0.79 from the calibration, so a match has about 25 throw-ins (DEC-49): `t₁` 0.0352, 0.0378, 0.0331, 0.0364, 0.0259; `t₂` 0.2071, 0.1337, 0.1019, 0.0934, 0.0575. On a lost contest the rate also takes the factor of the contest's lane, `centre` 0.809, 0.410, 0.362, 0.244, 0.136; `wide` 1.089, 1.253, 1.493, 1.304, 1.298. Both rates also take a factor of the contest that leaves WM-152's shared balance half out of the throw-ins: with p the contest's keep probability (WM-152, with WM-207's and WM-55's styles) and p₀ the same with the half ½(β + β of the other side) at weight `shared` 0 and the league level `level` −0.0200 in its place, β being a side's ln(O / Ō) − ln(Rs / R̄s), a won contest's rate × p₀ / p and a lost contest's × (1 − p₀) / (1 − p); a lost contest's factor above 1 raises its throw-in at most to the share its foul, offside, corner and goal kick leave. A contest then gives the throw-ins it gives with every pair of sides at the same half, the league keeps its calibrated throw-ins, and who keeps the ball stays as WM-152 draws it. The throw-in is taken in the wide lane on the touchline of the zone, from a centre zone left or right with equal chance, on the line drawn from the throw-in table of `docs/match-priors.md`, and play goes on with an ordinary action of the throwing side. The thrower is a class (WM-210) drawn at the shares (%) of the throwing side's third, the DF line in its own third, the MF line in the middle one and the FW line in the attacking one, the DM and AM lines at the mean of the two thirds they join; then the clone of that class nearest the zone of the throw-in, two lanes counting as four lines, ties evenly; with no clone of the class drawn on the pitch, the outfield clone nearest it:

  | third | CB | FB | MF | FW |
  | --- | ---: | ---: | ---: | ---: |
  | own | 14.1 | 72.1 | 9.1 | 1.2 |
  | middle | 11.9 | 70.5 | 11.7 | 2.3 |
  | attacking | 8.6 | 66.4 | 16.7 | 6.2 |

- **Unit:** probability per action; share of throw-ins by class
- **Mechanic:** `match-throw-ins`
- **Used by:** `chain.ts`
- **Rationale:** DEC-41: the ball leaving over a touchline gives a throw-in. Wyscout: 43.83 throw-ins a match, 33.93 of them to the side that did not have the ball; 91–94% are taken on the touchline beside the ball, and from the centre lane on either side about equally. Wyscout's 80,305 throw-ins of 2017-18 are taken by CB 11.3%, FB 69.4%, MF 12.8% and FW 3.4%, by third as in the table.

### WM-175: The ball over the goal line
- **Value:** as the outcome of a contest (WM-153): when the side with the ball wins it, a corner to that side with probability `k₁ / keep`; when it loses it, a corner to the other side with probability `k₂ / (1 − keep)` or a goal kick to the other side with probability `g / (1 − keep)`. Rates per action, lines DF, DM, MF, AM, FW, with the calibration's factors 1.74 on `k₁` and `k₂` and 1.52 on `g`: `k₁` 0.0003, 0.0015, 0.0036, 0.0094, 0.0173; `k₂` 0.0916, 0.0021, 0.0001, 0, 0.0002; `g` 0.0010, 0.0070, 0.0180, 0.0369, 0.0729; the corner rate of the side with the ball is multiplied by `(1 + 0.07·d)`, `d` its mentality step (WM-300). After a miss (WM-155) other than a shot off the woodwork, which goes by WM-197, the shooting side has a corner with probability 0.098; otherwise the defending side has the ball in the goalkeeper state, as a goal kick with probability 0.614 and gathered in play with probability 0.386. A goal kick is the next action of the side it goes to, by WM-187, and a corner a delivery of WM-172
- **Unit:** probability per action; probability per miss
- **Mechanic:** `match-goal-line`
- **Used by:** `chain.ts`
- **Rationale:** DEC-41: a shot off target gives a goal kick, or a corner if deflected. Wyscout: 9.95 corners and 16.38 goal kicks a match. Of the 15.16 misses a match, off target or blocked, 55.4% are followed by a goal kick, 9.8% by a corner, mostly after a block, and 34.8% stay in play; a goal kick and a ball gathered both give the defending side the ball, as WM-155's goalkeeper state already does. A save stays in the goalkeeper state as WM-155 has it: in the data 21% of saves give a corner, 1.2 corners a match, and the calibration of `k₁` and `k₂` carries them.

### WM-176: Offside
- **Value:** when the side with the ball loses a contest, it is caught offside with probability `o / (1 − keep)`, with `o` per action, lines DF, DM, MF, AM, FW, each × 1.78 from the calibration: 0.0057, 0.0109, 0.0163, 0.0233, 0.0171. On the action after its own throw-in the side is never offside, and that draw is a ball lost in play. The clone caught is drawn by class (WM-210) over the classes with a clone on the pitch at the shares (%) CB 4.8, FB 6.6, MF 22.2 and FW 66.0, never the clone in control who played the pass, and evenly within the class. The other side takes a free kick in its own DF line with probability 0.60, DM 0.36 and MF 0.04, in the lane facing the zone, as an ordinary action
- **Unit:** probability per action; share of offsides by class
- **Mechanic:** `match-offside`
- **Used by:** `chain.ts`
- **Rationale:** DEC-41: offside enters the chain as throw-ins do. Wyscout: 4.22 offsides a match, each counted at the zone of the pass that led to it. The free kick is taken in the defending side's goalkeeper zone 2.4% of the time, DF 57.4%, DM 35.8%, MF 4.0% and AM 0.2%, folded here into the DF and MF lines. Of Wyscout's 7,821 offsides, 4.28 a match, the clone caught is a centre-back in 4.8% (4.4–5.3), a full-back 6.6% (6.1–7.2), a midfielder 22.2% (21.3–23.1) and a forward 66.0% (64.9–67.0), the goalkeeper never and the passer 1.4%; a throw-in cannot give offside.

### WM-177: Long shots
- **Value:** a contest won in an MF zone that no restart ends is a long-range chance with probability `p_long`, × clock, tempo and score (WM-156) and × the sliders (WM-56). The shooter is drawn among the clones of the side on the pitch with a weight by DNA role × `(longShots / 255)²`, × 1.5 in the lane of the chance, the weights by class (WM-210) CB 0.47, FB 0.47, MF 1 and FW 0.72, a defender's weight for both his classes, set so that midfielders strike 55.7%, forwards 30.2% and defenders 14.1% of long shots. The goal has WM-155's form with `c_long` in place of the zone constant and the shooter's `longShots` in place of the attack phase (DEC-48); a miss is on target with probability `q_long`. A long shot is every shot from outside the penalty area (DEC-48): 8.76 a match, 37.1% of all shots, 3.2% scored and 26.4% on target, with `c_long` −3.72, `q_long` 0.24 and `p_long` 0.42
- **Unit:** probability per contest won; probability per chance
- **Mechanic:** `long-shots`, `match-chance`
- **Used by:** `chain.ts`
- **Rationale:** DEC-47: a long shot is rarer than a forward chance (CFW 0.90, LFW and RFW 0.70 a contest won) and scores less. `p_long` starts from about 21 MF contests won a match without a restart, 270 actions × 14.8% of the ball in the MF line × WM-152's `keep` less the restarts, and the calibration sets it. Outside the area midfielders score 53.4% of the goals, forwards 39.9% and defenders 6.7%, which is how DEC-47 moves goals to midfielders.

### WM-178: Match injuries
- **Value:** in the chain this replaces the draw of WM-29. A clone on the pitch has a non-contact injury in a minute with probability `0.28 × 0.025 / 90 × ageMult × flexMult × conditionMult × sliderMult` (WM-31; WM-80 at the condition of that minute; WM-56), `flexMult = clamp(1 − 0.15 × z(flexibility), 0.7, 1.3)` with z on the clones' scale (Notation), mean 163.6 and sd 33.8; `resistMult` plays no part in it (DEC-48 (6)). In each contest of WM-152 each of the two clones has a contact injury with probability `q × resistMult × sliderMult`, and in a foul (WM-168) the fouled clone has one with probability `r × resistMult × sliderMult` (DEC-48); `q` 0.00067 and `r` 0.0061 (DEC-49). An injured clone leaves at once (WM-161, WM-162), misses the matchdays of WM-32 and WM-33, and keeps every attribute unless the injury lasts 26 matchdays or more (WM-191)
- **Unit:** probability per clone and minute; probability per clone and contest
- **Mechanic:** `match-injuries`, `injury-model`
- **Used by:** `chain.ts`, `fatigue.ts`, `match.ts`, `types.ts` and 1 more
- **Rationale:** DEC-46. At the 2014 World Cup 36% of match injuries were non-contact, 64% came from contact with another player, and foul play caused 22% of all injuries [S29]. WM-29's 0.025 per clone and match at mean multipliers is 0.55 injuries a match: 0.20 non-contact, 0.23 from fair contests and 0.12 from 26.3 fouls, so over about 250 contests with two clones each a fouled clone is about 9 times as likely to be hurt as a clone in a fair contest. The calibration keeps that ratio and sets `q` and `r` so that WM-65 holds.

### WM-179: Suspensions
- **Value:** a clone sent off (WM-169) is suspended for 1 match. In the league a clone's 4th yellow card suspends it for 1 match and its league count starts again from 0; the league matches of every division of every league are one competition for this count and for suspensions (DEC-70). In each cup, a clone's 2nd yellow card in a different match of that cup suspends it for 1 match and that cup's count starts again; each cup keeps its own count. A suspension is served in the next match of the competition where it was earned, a league suspension in the clone's next league match whatever the division or league of his club, after a promotion, a relegation or a change of club too, and a suspended clone can be neither in the eleven nor on the bench of that match, for every club, AI clubs included. The two yellow cards that send a clone off in one match count only as the sending-off and enter neither count. The counts start again from 0 at the season rollover; a suspension not yet served is served in the next match of that competition, in the next season if needed; a clone that changes club keeps its counts and its suspension (DEC-48). A red card to one of the user's clones stops a followed match (WM-160)
- **Unit:** matches
- **Mechanic:** `suspensions`
- **Used by:** `chain.ts`, `cups.ts`, `lifecycle.ts`, `lineup.ts` and 4 more
- **Rationale:** The counts and the suspensions are part of the save. DEC-70: the league is one competition across divisions and leagues, as Italy's code serves a league suspension in the team's next league match, in Serie A or Serie B.

### WM-180: Bench
- **Value:** before each match each side names 7 substitutes besides the eleven, from its clones aged 16 or more, not injured and not suspended (WM-179); the user chooses them as the eleven, 7 or at least every eligible clone when the club has fewer, and may name his fit academy clones too (WM-39), and every substitution brings on a clone of the bench (WM-161). A clone of the user's bench who leaves the club, is injured or suspended gives way to the next clone of the order below, the others keeping theirs, or, when the bench stood by position, the 7 standing so again; the user can change it (WM-24). AI clubs, and the user's auto-pick, which the user can change, name the goalkeeper with the highest GK slot value outside the eleven, then for each DNA role D, M and F the clone of that role with the highest `slotValue × condition multiplier` (WM-21, WM-80) in a slot of the formation, then the 3 other clones highest on the same measure; ties go to the lower id, and a place with no eligible clone goes to the next best (DEC-48); the user's 7 so named are listed by main position, from the goalkeeper forward as the Squad table sorts them, and at one position in the order they were named
- **Unit:** clones
- **Mechanic:** `match-bench`
- **Used by:** `chain.ts`, `commands.ts`, `delegation.ts`, `lineup.ts` and 2 more
- **Rationale:** DEC-41 sets a bench of 7; DEC-48 says which roles it holds.

### WM-181: Added time
- **Value:** at 45' and at 90' a match shows the added time of the half, `round(b + 0.41 × s + 0.19 × k + 1.0 × i + 0.5 × g)` whole minutes, with `s` the substitutions, `k` the cards, `i` the injuries and `g` the goals of that half up to that minute, an injured clone that is replaced counted once, as an injury; `b` per half is calibrated so that the chain's means are 1.34 minutes in the first half and 3.72 in the second: 0.10 and 0.16 (DEC-48, DEC-49). The added minutes are minutes of the chain, three actions each, shown as 45+1', 45+2'… and 90+1'…, and the next half kicks off after them (WM-157); they cost no condition (WM-159), and neither a minute of WM-154's lean nor a minute of WM-162's AI substitutions falls in them, as in the calibrated reference simulation, though a change called before them is made there at a stoppage of play (WM-161); an injury there is still replaced at once (WM-162). At the end of the first half's added time a followed match stops (WM-160). The two halves of extra time have no added time (DEC-48)
- **Unit:** minutes
- **Mechanic:** `added-time`
- **Used by:** `chain.ts`, `types.ts`, `views.ts`
- **Rationale:** DEC-45. The data has no injury event: an injury takes 1.0 minute, the weight of a substitution in the first halves, where most substitutions follow an injury. Every match plays its added time, since the result-only path runs the same engine. DEC-48: a goal counts 0.5 minutes although the fit gives it −0.02, with `b` lowered so that the means hold. Reference simulation, `season 100`: 1.30 and 3.73 minutes.

### WM-182: Scorer band
- **Value:** over the harness seasons of a Liga Prima, clones of DNA role D score 11.2% of the goals, within ±2.5 points, and own goals are 3.2% of the goals, within ±1 point (DEC-48)
- **Unit:** share of goals
- **Mechanic:** `band-scorer-lines`
- **Used by:** `chain.ts`, `types.ts`
- **Rationale:** DEC-47: the scorer share by line becomes a band. By the scorers' Wyscout roles, forwards score 54.3% of the goals, midfielders 31.2%, defenders 11.2% and own goals 3.2%. Wyscout files many wingers as midfielders where the pack makes them forwards, so the band reads the defenders and the own goals, and the forwards and midfielders count together, 85.5%. Reference simulation, `season 100`: 11.0% and 2.7%; on the world's Liga Prima 10.9% and 2.7%. Game-design band.

### WM-183: Restart band
- **Value:** over the harness seasons of a Liga Prima, per match: fouls 26.3, first yellow cards 3.83, sendings-off 0.175, free kicks 29.1, penalties 0.30, corners 9.95, throw-ins 25 (DEC-49), goal kicks 16.4, offsides 4.22, headed shots 3.60; mean added time 1.34 minutes in the first half and 3.72 in the second; each count within ±10% and each mean added time within ±0.3 minutes (DEC-48)
- **Unit:** events per match; minutes
- **Mechanic:** `band-restarts`
- **Used by:** `chain.ts`, `types.ts`
- **Rationale:** Reference simulation, `season 100`: fouls 26.7, first yellow cards 3.90, sendings-off 0.18, free kicks 30.5, penalties 0.30, corners 10.0, throw-ins 25.1, goal kicks 16.4, offsides 4.16, headed shots 3.63, 1.71 of them from open play (WM-184); added time 1.30 and 3.73 minutes. Game-design band.

### WM-184: Headers from open play
- **Value:** a chance of WM-155 in a wide zone, LAM, RAM, LFW or RFW, is a cross that ends in a header with probability 0.218 × `(1 + 0.07·d)`, `d` the side's mentality step (WM-300). The header goes to the shooter of WM-28 drawn among the clones of the side other than the clone in control, who crosses; the goal has WM-155's form with the zone's `c` and `beat`, in LFW and RFW the zone's `c` plus 0.06, −1.97, the header's `heading` read as `ln(heading / heading̅)` in place of the attack phase, `heading̅` its mean over the outfield clones of the lineups that play (DEC-49), plus WM-172's bravery term. A header not scored is on target with WM-155's 0.28 and otherwise a miss (WM-175)
- **Unit:** probability per chance
- **Mechanic:** `open-play-headers`, `match-chance`
- **Used by:** `chain.ts`
- **Rationale:** The probability is set so that open play gives the data's 1.71 a match and WM-183's headed shots hold. The header goes to the open-play shooter of WM-28, not to WM-172's draw for set pieces, where defenders go up: defenders score 5.4% of open-play goals in the data. Reference simulation, `season 100`: 1.71 headed shots from open play a match, scored 12.7% of the time against the data's 13.8%, and 8.8% of them by defenders. 0.218, which is 0.185 × 1.71 / 1.450, gives open play the data's 1.71 again; WM-172's set-piece shares stay the data's.

### WM-185: Emergency signing
- **Value:** before each match, a club with fewer than 11 clones available for it, not injured and not suspended in that competition (WM-179), academy clones included (WM-24), signs free agents until 11 are available. For each place short it signs a goalkeeper when none is available, otherwise a clone of the outfield role (D, M, F) whose available clones fall furthest below its WM-41 minimum, ties in the order D, M, F; of that role, the free agent WM-42's upkeep would sign: the highest `draftScore` whose demand × 38 fits the WM-108 wage room, else the lowest demand, ties to the lower clone id, at its demand (WM-96) for its preferred length and with no fee, with the window open or closed. With no free agent of that role it takes the free agent of any role by the same choice. AI clubs sign at once; the user's club waits before the league match until the user signs, one place at a time, a free agent of the missing role, or takes the AI choice. While the user's market is blocked, its budget below 0 (WM-90) or no free agent left, the user is not asked: for each place short the club promotes a new academy clone aged 15 of the missing role, its DNA drawn as an intake's (WM-38), on a youth agreement (WM-86), with no regard to WM-39's cap; with no DNA of the role left, the place is signed as above. On the day of the user's cup match (WM-262) his club waits in the same way before that match, counting the clones available for the cup (WM-263). The reference simulation, which has no user, signs at once (DEC-49, WM-114); a free agent in open talks or with a pending signing (WM-245) is not chosen, and `sign-emergency` refuses him `not-a-free-agent`
- **Unit:** clones per match
- **Mechanic:** `emergency-signing`, `free-agency`
- **Used by:** `ai/transfers.ts`, `career.ts`, `commands.ts`, `cups.ts` and 7 more
- **Rationale:** IFAB Law 3 lets a side play on with 7 to 10 players after a sending-off or an injury; this rule is only about fielding 11 at kick-off. The signing reuses the choice of WM-42, so an emergency signing costs what an upkeep signing costs, and the clone counts against WM-41's maximum at the next rollover.

### WM-186: Woodwork
- **Value:** a shot off target, from open play (WM-155, WM-184), from range (WM-177), a free kick (WM-170), a penalty (WM-171) or after a corner or a crossed free kick (WM-172), hits the post or the bar first with probability 0.033: the top 0.033 of the off-target range of the shot's own draw, `u ≥ 1 − (1 − p)(1 − onT) × 0.033`, with no draw of its own. It is still a miss off target: no goal, no shot on target, ratings as for a miss (WM-68), and WM-197 then decides where the ball goes. Over the harness seasons of a Liga Prima it is 0.45 to 0.75 a match, pooled over the matches
- **Unit:** probability per miss off target; shots off the woodwork per match
- **Mechanic:** `match-woodwork`, `band-woodwork`
- **Used by:** `chain.ts`, `types.ts`
- **Rationale:** The draw is the shot's own, so goals, shots on target, every other count and every result stayed as they were. Reference simulation, `season 100`: 0.60 a match. With 0.033 the engine's 100 seasons give 0.60 a match, 0.51 in the lowest season and 0.73 in the highest. Game-design band.

### WM-187: Goal kicks
- **Value:** a goal kick (WM-175) is the next action of the side it goes to, taken by the clone in goal. It is long, landing on the MF line or beyond, with probability `σ(0.93 + 2.18 × x)`, where `x = ln(distribution / distribution̄)` of that clone, `distribution̄` the mean over the GK slots of the lineups that play, and `x = 0` with nobody in goal. The landing line is drawn by the line shares: of the long kicks MF 0.322, AM 0.643, FW 0.035; of the short ones DF 0.547, DM 0.453. The lane is drawn by WM-154 from the goalkeeper state. A team-mate receives the kick with the line's share DF 0.974, DM 0.833, MF 0.510, AM 0.412, FW 0.298, the logit of the MF, AM and FW shares raised by `−0.02 + 0.6 × x`, and the side has the ball in the landing zone; otherwise the other side has it in the zone facing the landing (WM-151). A ball the goalkeeper gathers in play stays with WM-155's goalkeeper state, where WM-196 moves it
- **Unit:** probability per goal kick
- **Mechanic:** `match-goal-kicks`
- **Used by:** `chain.ts`
- **Rationale:** Between goalkeepers with 30 goal kicks or more, the long share spreads by 0.18 net of sampling noise, 41% to 91% from the 10th to the 90th percentile; between those with 30 long kicks or more, the share a team-mate receives spreads by 0.044, and by 0.029 over the 89 with 100 or more. The four coefficients make the league means the data's and the spreads between goalkeepers the data's; a short kick reads no attribute, since a team-mate receives nine in ten.

## 25. The legend's career in the clone

Each clone takes the direction of its legend's career: when it reaches its peak (WM-188), how long it holds it and plays (WM-189 with WM-36), how a veteran who
keeps playing ages (WM-190, with WM-8), and what a long injury leaves (WM-191). The legend's prime year comes from the
almanac and so does the end of its playing career, through the runtime pack (`careerEnd`, `playing`,
DEC-60, `docs/runtime-design.md` §4.1). Both shifts are fixed when the clone is created.

### WM-188: Peak timing from the legend's prime
- **Value:** `primeShift = clamp(0.5 × (primeYear − birthYear − 26), −2, +2)` years, from the legend's prime year and birth year; it subtracts from the age on the rising part of every WM-5 curve
- **Unit:** years on the rising part of WM-5
- **Mechanic:** `legend-prime`, `age-curve`
- **Used by:** `ageing.ts`, `clone.ts`, `types.ts`, `validate-world.ts` and 1 more
- **Rationale:** the legends' age at their prime has a median of 26 for every role (§1); a legend at his prime at 29 gives a clone that reaches its plateau 1.5 years later, and one at his prime at 22 a clone that reaches it 2 years sooner.

### WM-189: Longevity from the legend's career
- **Value:** `longevityShift = clamp(0.5 × (careerEnd − birthYear − roleMean), −3, +3)` years, `roleMean` 35.7 outfield and 38.0 for goalkeepers; `careerEnd` is the end year of the legend's last playing season in the almanac, a comeback row left out, carried by the runtime pack (DEC-60); a legend still playing reads the Almanac's year and never goes below 0; a legend with no known end has 0. It subtracts from the age at which every WM-5 decline starts, beside WM-72's `declineDelay`, and from the age at which the clone reads its WM-36 table
- **Unit:** years
- **Mechanic:** `legend-longevity`, `retirement`, `decline`
- **Used by:** `ageing.ts`, `clone.ts`, `lifecycle.ts`, `types.ts` and 2 more
- **Rationale:** the role means are the measurement of WM-36. WM-72's delay is capped at 2 years and never decreases, so the shift is its own term. It runs from −2.35 years for the shortest careers to +3 for the longest; a legend who still plays counts the age reached in the Almanac's year.

### WM-190: A veteran's experience
- **Value:** from age 30 a clone adds up the WM-69 experience it earns as E30, 0 before; from 30 the WM-5 decline rate of vision, decisions, positioning, anticipation, composure, shortPassing and longPassing is multiplied by `max(0, 1 − E30 / 50)`. After each matchday from 30, the decline years the matchday adds to the category's declining line are multiplied by that factor at the E30 after the matchday; the years cut are the clone's `spared` years in technical, mental and tactical, and the line of those seven starts that many years later; `spared` never exceeds the years the line has declined. Decline taken before 30 is never given back
- **Unit:** multiplier on the WM-5 decline rate of seven sub-attributes from age 30; years spared per category
- **Mechanic:** `veteran-experience`, `decline`
- **Used by:** `ageing.ts`, `development.ts`, `types.ts`, `views.ts`
- **Rationale:** An average start earns 1.0 (WM-69), so about two seasons as a regular after 30 stop that decline. The same LaLiga players over 2012–20 lost 1.42% of high-intensity running and gained 0.25% of pass accuracy per year of age [S31].

### WM-191: A long injury leaves a step
- **Value:** an injury of 26 matchdays or more, in a match or in training (WM-30, WM-178), multiplies the potential of the 10 physical sub-attributes by `1 − 0.03`, rounded, at any age, and again for each further one; the potential does not come back
- **Unit:** share of the physical potential per injury
- **Mechanic:** `injury-step`, `injury-model`
- **Used by:** `match.ts`, `types.ts`
- **Rationale:** the median return to match play after an ACL rupture is 7.4 months [S32], and players over 25 are 1.9% slower at top speed in the first season after return and 3.6% slower in the third [S33]. WM-32 gives 21–38 matchdays to 2% of injuries, so 1.4% of injuries last 26 or more. Two such injuries cost a clone of 5.5 physical stars half a star and move its attack rating by less than a point.

## 26. A role for every sub-attribute

The sub-attributes the other sections do not read act here and in these rules:
agility, balance, communication, gameReading, reactions and sweeping in the phase ratings (WM-21); robustness and
flexibility in the injury risk (WM-31, WM-178); determination in the chances of a side behind (WM-156); bravery in
headers (WM-172, WM-184); flair in the chances of the AM line (WM-155); versatility, roleLearning, leadership,
adaptability and distribution in the five rules below.

### WM-192: Versatility out of position
- **Value:** on a slot the clone's legend does not list (neither its `mainPosition` nor one of its `otherPositions`, so a WM-19 fallback), the loss `1 − f` of the WM-20 factor `f`, after WM-193, is multiplied by `clamp(1 − 0.1 × z(versatility), 0.5, 1.5)`, z on the clones' scale (Notation) with mean 154.3 and sd 39.6; a listed slot keeps its factor
- **Unit:** multiplier on the loss of a slot's proficiency factor
- **Mechanic:** `proficiency`, `versatility`
- **Used by:** `derived.ts`, `positions.ts`, `strength.ts`
- **Rationale:** In the pack versatility correlates 0.341 with the number of positions a legend lists and 0.064 with their listed level: it says how many positions he plays, not how well, so it acts only on the slots he does not list. A clone +1 sd loses 10% less there (level 2: 0.90 → 0.91). In the reference simulation 0.3 concentrated the clubs' formations, the most chosen at 52.0% against the 45% of WM-66, because a versatile clone then fills a slot of another line; 0.15 gave 45.3%, and at 0.1 every band holds.

### WM-193: A position learned by playing it
- **Value:** an outfield clone (its DNA role not P) that plays an outfield slot of WM-19 level below 3 raises its value there (WM-20) by `round(85 × minutes / need)` for its regular minutes there in a match (WM-159), an integer (P7), from its level's value and up to 170, Accomplished; `need = 19 × 90 / clamp(1 + 0.5 × z(roleLearning), 0.5, 1.5)` minutes, z on the clones' scale (Notation) with mean 170.9 and sd 32.7; the value reads the WM-20 factor on the straight line between the levels. The value stays with the clone when it changes club
- **Unit:** minutes a level; proficiency value 0–170
- **Mechanic:** `proficiency`, `role-learning`
- **Used by:** `derived.ts`, `match.ts`, `positions.ts`, `strength.ts` and 2 more
- **Rationale:** WM-19 fixed a clone's proficiency for life; now a clone learns a new position by playing it, one level each 19 full matches for the average clone, 12.7 at +1 sd and 38 at −1 sd. Level 3 is the ceiling, so the main position stays the one the legend played. The goalkeeper slot and goalkeepers keep WM-19's levels, as WM-24 has an outfield clone in goal. Reference simulation: season 1 holds every band, and over 12 runs of 10 seasons starts at level 2 go from 7.0% to 10.0% and the mean factor of the starts below level 4 from 0.941 to 0.952.

### WM-194: The captain
- **Value:** each side plays with a captain on the pitch. The user lists up to 3 captains in order, each a starter; the first list, at the end of the draft, and his manager's (WM-257) are the 3 starters highest on current leadership. A later auto-pick leaves the list alone. A listed captain who is left out of the eleven keeps his place in the list: while he is out the next best leader of the eleven stands in for him, and he takes it again when he starts; a clone who leaves the club loses it. The first listed captain wears the armband at kick-off; when the captain leaves the pitch, the next listed captain after him who is on the pitch takes it. For an AI club, for a user who lists none, and when no listed captain is left on the pitch, the clone on the pitch with the highest current leadership, ties to the lower clone id, chosen at kick-off and again whenever the captain leaves. Every clone of the side reads `1 + day + lead` in WM-152's live factor, `1 + day + lead + coach` with WM-229's coach term, `lead = 0.03 × ln(L / L̄)`, `L` the captain's leadership and `L̄` the mean over the lineups that play of the leadership of each lineup's captain at kick-off
- **Unit:** share of a clone's phase ratings on the day
- **Mechanic:** `captain`
- **Used by:** `chain.ts`, `commands.ts`, `delegation.ts`, `fatigue.ts` and 3 more
- **Rationale:** Among 4,451 athletes and coaches the named captain was the best leader in all four leadership roles in about 1% of teams [S34], which favours the best leader on the pitch where nobody names one. A captain's lead is a lasting shift of his whole side, so it acts like club strength: in the reference simulation 0.1 took WM-167's possession sd over matches to 10.3% and 0.05 to 10.1%, against a band top of 10%; at 0.03 every band holds, and a captain +1 sd lifts his team-mates' day by 0.3%.

### WM-195: The first matches at a new club
- **Value:** a clone that arrives at a new club counts its matches there, `n`, from 0, whatever brings him: WM-42's upkeep, WM-185's emergency signing, WM-90's replacement, a purchase or a free agent's signing on the market (WM-92), or WM-128's entry draft; a clone's first club, the one it holds at the end of the season-1 draft (WM-16, WM-126, WM-144) or the youth draft's (WM-38), is not an arrival at a new club and starts no count; a new arrival starts the count again from 0; in each of its first 10 matches its day of WM-158 falls by `0.05 × (1 − n / 10) × clamp(−z(adaptability), 0, 2)`, z on the clones' scale (Notation) with mean 168.0 and sd 33.6, so a clone of average adaptability or above loses nothing
- **Unit:** share of the clone's phase ratings on the day
- **Mechanic:** `adaptability`
- **Used by:** `ai/transfers.ts`, `chain.ts`, `contracts.ts`, `lifecycle.ts` and 5 more
- **Rationale:** Reference simulation, 12 runs of 10 seasons: 49,395 appearances fall in a clone's first 10 matches at a club, at a mean loss of 0.3% of the day, and no league figure moves beyond the spread between runs.

### WM-196: The keeper's ball in play
- **Value:** in the goalkeeper state of WM-153 the side keeps the ball and the GK row of the line table has its MF, AM and FW entries (0.100, 0.121, 0.057) multiplied by `exp(1.9 × x)`, `x` the keeper's term of WM-187, 0 with nobody in goal; the next line is drawn in proportion to the row's entries, the GK entry keeping the ball in the goalkeeper state, and the lane by WM-154
- **Unit:** multiplier on three entries of the GK row
- **Mechanic:** `keeper-distribution`, `match-action`
- **Used by:** `chain.ts`
- **Rationale:** WM-187 reads distribution on goal kicks, 16.3 a match in Wyscout; the keeper's passes in play are 39.0 a match there, and the chain moved those balls by the GK row with no attribute. Wyscout: 39.8% of keepers' passes in play are long, and between 166 keepers the long share spreads by 0.143 net of sampling noise; 1.9 gives that spread with the keepers' x sd of 0.375. The side keeps the ball as before: with the data's turnovers on those passes four bands of WM-167 and WM-183 failed until the chain's keep shares and restarts are calibrated again.

## 27. The ball off the woodwork

WM-197 plays a shot off the post or the bar (WM-186) as the Wyscout events show it: two in three come back into play, to either side, and the clones in the zone decide
which side reaches it more often; the rest go out or stop play as the restarts the chain has. The rule draws once more after a woodwork.

### WM-197: A ball off the woodwork back in play
- **Value:** after a shot off the woodwork (WM-186) one draw decides what follows, in place of WM-175's draws after a miss. 0.131: the shooting side strikes the rebound at once, from its FW zone in a lane drawn left 0.22, centre 0.56, right 0.22; the shooter is drawn by WM-28 in that zone, the goal probability is `σ(logit(0.254) + fin + live − keeper)`, with the shooter's and the keeper's terms of WM-155, 0.287 of its misses are on target, and no clone made the chance (WM-68); a rebound that hits the woodwork again follows this rule once more. 0.133: the shooting side has the ball in that FW zone, and the next action is its own. 0.337: the defending side has the ball in its DF line, in the lane drawn left 0.156, centre 0.688, right 0.156. 0.052: its goalkeeper gathers it, the goalkeeper state of WM-196. Who reaches a ball back in play is tilted by the clones in the zone, and the draw w places the outcome at w / 0.653 along the tilted shares, so the share back in play does not move: the shooting side's share of it, 0.264 / 0.653 = 0.404 untilted, is `σ(logit(0.404) + 0.94 × (x − 0.090))`, split 0.131 : 0.133 between the rebound struck at once and the ball in the FW zone, with `x = ln(r_A / r̄_A) − ln(r_D / r̄_D)`, `r_A` the mean reactions + anticipation of the shooting side's clones covering its FW zone in the lane of the shot, `r_D` the same of the defending side's clones covering the facing zone, and `r̄_A`, `r̄_D` their means over the lineups that play, zone by zone of that lane; of the rest, the keeper's share, 0.052 / 0.389 = 0.134 untilted, is `σ(logit(0.134) + 0.55 × (y + 0.035))`, `y = ln(reactions / mean)` of the defending side's keeper against the keepers of the lineups that play, untilted with nobody in goal. 0.068: play stops, each restart in the shooting side's FW zone in the lane of the shot: 0.020 a throw-in to the defending side and 0.003 to the shooting side (WM-174); 0.020 the shooting side caught offside (WM-176); 0.017 a foul by a clone of the shooting side covering that zone on a clone of the defending side covering the facing zone, and 0.003 the reverse, each clone drawn as in a contest (WM-152), with the foul's cards, injury, free kick or penalty (WM-168…WM-171); 0.005 a whistle, the defending side's goalkeeper state with no restart. 0.269: a goal kick (WM-187). 0.010: a corner to the shooting side (WM-175). The first four, 0.653, are the balls back in play; over the harness seasons of a Liga Prima their share of the woodwork is 0.60 to 0.70, pooled over the matches
- **Unit:** probability per shot off the woodwork
- **Mechanic:** `match-woodwork-rebound`, `band-woodwork-rebound`
- **Used by:** `chain.ts`, `match-view.ts`, `types.ts`
- **Rationale:** The shooting side is then in its FW line 94% of the time, and in the centre lane 56% whatever the lane of the shot. The defending side plays it first 38.9% of the time, its goalkeeper 5.2% and its outfield players 33.7%, in their DF line or six-yard box 95% of the time.

## 28. The score in the match, and the scorers

These rules compare the engine's scorelines, the shape of its results and its scorers with Wyscout's 1,826 league
matches of 2017-18 and with the range of the five leagues taken one at a time. Two rules
let the score change the match: the side behind wins more contests (WM-198) and the side ahead makes fewer chances
from the contests it wins (WM-199). WM-28 spreads the goals over more clones and WM-162 changes the AI's
substitutions by role; level or behind it brings on its most dangerous reserve, and a forward on for a midfielder plays
up front. A fresher clone takes more of the chances and scores more of them (WM-203). Three bands judge the result:
WM-200, WM-201 and WM-202.

### WM-198: The side behind wins more contests
- **Value:** in WM-152's contest the side in control adds `0.035 × goals behind` to `d`, the goals behind counted at most 2 either way, so a side ahead by one or two takes 0.035 or 0.07 off its `d`; `WM198 = { score: 0.035, max: 2 }`
- **Unit:** log units of `d` per goal behind
- **Mechanic:** `match-score-contest`
- **Used by:** `chain.ts`
- **Rationale:** Net of each match's λ, the chain's side behind scored at 0.94 (one down) and 1.01 (two down) of its rate when level and the side ahead at 1.08 and 1.31; in Wyscout, net of fitted strength, the side behind scores at 1.12 and 1.19 and the side ahead at 0.93 and 1.08. Without the rule the first scorer won 77.2% of matches, the side behind at half-time drew 11.2% and a goal after 80' changed 12.7% of results (Wyscout 69.4%, 15.8%, 16.9%).

### WM-199: The side ahead makes fewer chances
- **Value:** the chance probability of WM-155 and WM-177 after a contest won by a side ahead is multiplied by `max(0, 1 − 0.3 × min(1, goals ahead))`: 0.7 for any lead, a lead of two goals or more cut as a lead of one; `WM199 = { lead: 0.3, max: 1 }`
- **Unit:** multiplier on the chance probability
- **Mechanic:** `match-score-chance`
- **Used by:** `chain.ts`
- **Rationale:** WM-198 alone leaves seven goals or more at 4.7–5.1% and margins up to 9 goals; the side ahead easing off cuts the high totals and leaves the comebacks where WM-198 puts them. Both rules lower the goals, which WM-155's six goal constants take back (0.285 higher each, with WM-156's trail at 0.05 and tempo at 0.04 and WM-152's gradient at 12.75). No single cut holds both with room, because the cut doubles two goals ahead: the one-goal interval asks for 0.165 or more and the two-goal one for 0.169 or less.

### WM-200: Scoreline band
- **Value:** over 100 harness seasons of a Liga Prima, the share of matches ending 0-0 is within 5.5–8.7%, 1-1 within 8.4–13.1%, 2-1 within 13.6–16.6%, with seven goals or more within 1.6–4.4%, and won by three goals or more within 14.0–20.5%; judged from 100 seasons
- **Unit:** share of matches
- **Mechanic:** `band-scorelines`
- **Used by:** `harness/bands.ts`, `harness/metrics.ts`
- **Rationale:** Each band is the range of the five leagues of Wyscout's 2017-18 taken one at a time (0-0 5.5–8.7%, 1-1 8.4–13.1%, 2-1 14.7–16.6%, seven goals or more 1.6–3.2%, won by three or more 15.0–20.5%; Wyscout's mean 7.2%, 11.2%, 15.3%, 2.3% and 18.0%). DEC-67 and DEC-114 widen some of them.

### WM-201: Shape-of-results band
- **Value:** over 100 harness seasons of a Liga Prima, matches won by five goals or more are within 2.0–3.4%; the side that scores first wins 65.6–74.4% of the matches with a goal; the side behind at half-time (goals up to minute 45, its added time included) draws 11.8–20.5% of those matches; a goal after minute 80 changes the result of 14.0–18.7% of matches; the standard deviation of points over the 20 clubs is within 16.5–20.0 and the champion has 84.9–98 points; judged from 100 seasons
- **Unit:** share of matches; points
- **Mechanic:** `band-result-shape`
- **Used by:** `harness/bands.ts`, `harness/metrics.ts`
- **Rationale:** The five leagues' range, as WM-200; Wyscout's mean 2.8%, 69.4%, 15.8%, 16.9%, 18.4 and 94.8.

### WM-202: Scorer band of a season
- **Value:** over 100 harness seasons of a Liga Prima, hat-tricks every 380 matches are within 7–18.5; the league's top scorer has 28–34 goals; a club's top scorer has 24.9–28.9% of the club's goals and its top two 41.5–46.5%, own goals for the club counted in its goals; clones who came off the bench score 5–12.0% of the goals that are not own goals; judged from 100 seasons
- **Unit:** count; goals; share of goals
- **Mechanic:** `band-scorers`
- **Used by:** `harness/bands.ts`, `harness/metrics.ts`
- **Rationale:** The five leagues' range, as WM-200; Wyscout's mean 12.7, 30.8, 26.5%, 43.7% and 10.7%. The hat-tricks' ceiling is DEC-118's.

### WM-203: Freshness in the shooter's choice and the finish
- **Value:** a clone's freshness at a minute is its condition / 100 × its in-match factor of WM-78, `max(1, cond0 − perMin × t) / 100 × (1 − drop × t / 90)` after `t` minutes on the pitch, so a clone at condition 100 is at 1 when it enters.WM-28's weight of each clone on the pitch is multiplied by its freshness to the power 1.3. An open shot, a header, a long shot and a rebound score with `sigmoid(logit(p) + 1.3 × (ln freshness of the shooter − the mean ln freshness of his side's clones on the pitch, each weighted by its weight in the shooter's choice for the chance))`, which is zero on the mean of the side's shooters; a penalty and a direct free kick score with `p`; `WM203 = { choice: 1.3, finish: 1.3 }`
- **Unit:** power of freshness; log-odds per unit of ln freshness
- **Mechanic:** `match-freshness`
- **Used by:** `chain.ts`, `fatigue.ts`
- **Rationale:** In Wyscout's 2017-18 league matches a substitute takes 1.13 times the chances a minute of the starters of his role although he is the weaker player; WM-28's choice read no condition and the finish read it only through WM-80 and WM-78, about 2% at 70', so the engine's substitutes took 0.78 times. The finish compares the shooter with his own side's shooters: compared with the defenders' mean the term added about 0.08 goals a match, because the shooters the choice draws are fresher than the outfield mean.

## 29. Where the ball goes and why it is lost

The rates come from the Wyscout events of the five leagues of 2017-18 (1,826 matches, 98 club-seasons). A contest won with no restart and no chance moves the ball by
WM-153's line table weighted by the passing of the clone in control (D1), by the pressure on him (D2) and by the two
sides' passing style and pressing; a contest lost names its cause from the attributes of the clone in control and of the
clone facing him (C1 in play, C2 out of play). The causes draw from a stream of their own, so they move no result. A
clone's attributes are read against his own side's, as the data's sizes hold the club-season fixed.

### WM-204: Composites
- **Value:** five composites, each the mean of a clone's current attributes with equal weights: pass `shortPassing`, `longPassing`, `vision`; carry `dribbling`, `ballControl`, `balance`, `strength`; defend `tackling`, `marking`, `strength`; intercept `anticipation`, `positioning`; press `workRate`, `aggression`, `stamina`. A clone reads each as `z = (composite − centre) / sd` within the class of its slot (DF; DM and MF; AM and FW, WM-152's classes): the centre the mean of his side's outfield starters of the class at kick-off, the sd over the outfield clones of the lineups that play; a substitute reads it against the same centre from his entry, and a clone in goal reads 0. A size `b` on a composite gives the factor `exp(b × z − b² / 2)`, 1 at `b = 0`
- **Unit:** z, in sd within the class
- **Mechanic:** `match-composites`
- **Used by:** `chain.ts`
- **Rationale:** The data's figures are expressed in units of the spread between players net of noise, so one sd among the clones of a class stands for one sd among the five leagues' players. The factor's mean over a normal z is 1, so over the clones of a class the weights average the data's.

### WM-205: The passer chooses the line (D1)
- **Value:** on a contest won with no restart and no chance (WM-153), each entry of WM-153's row of line `l` is multiplied by the factor of the clone in control's pass `z` with size +0.074 for each higher line, +0.081 for the same line and −0.192 for each lower line and the goalkeeper state, and the next line is drawn in proportion to the weights. From a wide lane, WM-154's weight of the far wide lane takes the factor with size +0.334. The `z` D1 reads is the pass z less the mean pass z of the clones in control of his slot's class, measured on the engine: DF 0.411, DM and MF 0.097, AM and FW 0.140; a clone in goal reads 0. Applied once a 20 s step; `WM205 = { up: 0.074, same: 0.081, down: -0.192, far: 0.334, centre: [0.411, 0.097, 0.140] }`
- **Unit:** log-odds per sd of the pass composite
- **Mechanic:** `match-pass-direction`
- **Used by:** `chain.ts`
- **Rationale:** The step table is per 20 s step, about three passes, and the sizes are applied once a step as WM-155 applies flair. The clones in control are better passers than the clones of their class, since the better ones win more contests, so with the factor centred on the class the league played back 0.3 to 2.3 points less often than WM-153's row and scored 0.03 goals a match more.

### WM-206: Pressure on the passer (D2)
- **Value:** on the same contest the clone in control in line `l` is under pressure with probability `share[l] × step[l][s] × factor(0.14, z)`, `s` the other side's pressing step and `z` the press composite of the clone facing him: share DF 0.043, DM 0.036, MF 0.036, AM 0.048, FW 0.125 (4.3%, 3.6%, 3.6%, 4.8%, 12.5%), and by pressing step 1…5 DF ×0.960, 0.983, 1, 1.014, 1.038; DM ×0.887, 0.951, 1, 1.042, 1.116; MF ×0.840, 0.930, 1, 1.061, 1.174; AM ×0.857, 0.938, 1, 1.054, 1.152; FW ×0.967, 0.986, 1, 1.011, 1.031. The weight of every line two or more lines from `l`, either way, is multiplied by `exp(−0.719 × (x − share[l]))` and, from a wide lane, the far wide lane's by `exp(−0.390 × (x − share[l]))`, `x` 1 under pressure and 0 otherwise; `WM206 = { share, step, facing: 0.14, away: -0.719, far: -0.390 }`
- **Unit:** probability; log-odds
- **Mechanic:** `match-pressure`
- **Used by:** `chain.ts`, `match.ts`
- **Rationale:** A move of two lines or more stands for the high ball, since the engine has no kinds of pass. The step table is fitted per line on the pressing intensity of the 98 club-seasons (−z of ln PPDA, quintiles; mean of the five steps 0.999), with goal difference held fixed. The two factors are centred on the line's share, so their mean over pressed and unpressed passers is about 1 and the line's moves stay the data's. Pressure leaves WM-152's contest alone, whose keep rate already holds the pressed passes.

### WM-207: Passing style
- **Value:** the fifth slider of WM-53, 1 short … 5 direct, 3 neutral. By step 1…5 the side's D1 weights are multiplied: a move two lines or more up ×0.732, 0.886, 1, 1.091, 1.240; one line up ×0.975, 0.990, 1, 1.007, 1.017; the same line ×1.056, 1.021, 1, 0.985, 0.963; a lower line or the goalkeeper state ×1.042, 1.016, 1, 0.989, 0.972; the far wide lane ×1 at every step. The probability of losing a contest, 1 − WM-152's, is multiplied by 0.880, 0.952, 1, 1.036, 1.092. A side's passes per minute of possession (WM-212) are multiplied by 1.147, 1.055, 1, 0.962, 0.910. AI clubs play at their manager's level (WM-57, WM-234), 3 with no manager; `WM207 = { up2, up1, same, down, lost, passRate }`
- **Unit:** multiplier per slider step
- **Mechanic:** `passing-style`
- **Used by:** `chain.ts`, `match.ts`, `tactics.ts`, `types.ts`
- **Rationale:** The contest is a time step, so its loss rate is the one per minute of possession.

### WM-208: The opponents' play against a press
- **Value:** the defending side's pressing step 1…5 multiplies the D1 weight of a move two lines or more up of the side in control by ×0.929, 0.970, 1, 1.025, 1.070, and in C1 and C2 (WM-209) the weight of a high ball by ×0.909, 0.961, 1, 1.033, 1.091; `WM208 = { up2, high }`
- **Unit:** multiplier per pressing step
- **Mechanic:** `press-response`
- **Used by:** `chain.ts`, `match.ts`
- **Rationale:** D2 alone moves the long ball the other way, a pressed passer giving it up, so the press needs its own multiplier for the match to show direct play against it. The data gives the high balls' steps 1 and 5; steps 2 and 4 take the mean z of those steps read from the moves' multipliers at +0.050 a sd (−0.609 and +0.494), × 0.065. The engine has no kinds of pass, so the high balls' multiplier acts on the weight of the cause "a high ball" of a lost ball, where a long ball shows.

### WM-209: The cause of a lost ball (C1, C2)
- **Value:** on a contest lost with no foul and no offside (WM-153) the cause is drawn: from C2's row of line `l` when the ball goes out over the goal line (a corner, WM-175; a goal kick, WM-187), from the row of line `l` of C2 centre or C2 wide, by the contest's lane, when it goes out over the touchline (a throw-in, WM-174), and otherwise from C1's. The shares (%), lines DF, DM, MF, AM, FW:

  | C1, in play | DF | DM | MF | AM | FW |
  | --- | ---: | ---: | ---: | ---: | ---: |
  | a ground pass cut out | 16.7 | 27.4 | 32.4 | 37.2 | 18.3 |
  | a high ball taken | 22.8 | 26.7 | 20.0 | 9.5 | 0.8 |
  | a cross taken | 0 | 0 | 0 | 4.0 | 38.7 |
  | a header taken | 8.5 | 13.5 | 11.5 | 7.4 | 2.8 |
  | a pass followed by a lost duel | 11.2 | 13.9 | 11.0 | 8.9 | 6.7 |
  | a duel lost by the carrier | 5.1 | 12.5 | 18.7 | 25.1 | 24.8 |
  | a heavy touch or a block | 2.0 | 4.1 | 6.1 | 7.9 | 7.9 |
  | a clearance | 33.6 | 1.7 | 0.3 | 0.1 | 0.0 |

  | C2, out of play | DF | DM | MF | AM | FW |
  | --- | ---: | ---: | ---: | ---: | ---: |
  | a duel on the carrier | 9.5 | 16.1 | 18.0 | 21.7 | 35.3 |
  | a ground pass | 3.4 | 14.9 | 21.7 | 26.4 | 9.7 |
  | a high ball | 4.8 | 18.4 | 24.1 | 12.6 | 1.0 |
  | a cross | 0 | 0 | 0 | 2.4 | 17.1 |
  | a header | 0.8 | 3.5 | 3.2 | 3.2 | 1.6 |
  | a clearance | 49.8 | 24.7 | 10.1 | 5.0 | 1.1 |
  | a touch | 31.7 | 22.4 | 22.9 | 28.6 | 34.1 |

  | C2 centre, a throw-in from the centre lane | DF | DM | MF | AM | FW |
  | --- | ---: | ---: | ---: | ---: | ---: |
  | a duel on the carrier | 5.3 | 11.9 | 7.3 | 10.2 | 15.2 |
  | a ground pass | 2.3 | 21.3 | 30.4 | 47.7 | 22.8 |
  | a high ball | 4.5 | 41.6 | 52.3 | 28.4 | 2.0 |
  | a cross | 0 | 0 | 0 | 0 | 3.0 |
  | a header | 0.7 | 3.1 | 1.9 | 3.4 | 8.1 |
  | a clearance | 80.3 | 18.5 | 6.5 | 5.1 | 1.5 |
  | a touch | 6.9 | 3.6 | 1.5 | 5.2 | 47.2 |

  | C2 wide, a throw-in from a wide lane | DF | DM | MF | AM | FW |
  | --- | ---: | ---: | ---: | ---: | ---: |
  | a duel on the carrier | 13.1 | 16.9 | 20.8 | 24.4 | 31.8 |
  | a ground pass | 5.8 | 14.5 | 21.6 | 22.8 | 9.4 |
  | a high ball | 8.3 | 13.2 | 11.3 | 4.6 | 0.4 |
  | a cross | 0 | 0 | 0 | 0.6 | 9.1 |
  | a header | 1.0 | 3.7 | 3.9 | 3.7 | 1.2 |
  | a clearance | 48.2 | 26.6 | 12.1 | 6.3 | 2.1 |
  | a touch | 23.7 | 25.2 | 30.2 | 37.7 | 46.0 |

  Each weight takes the factors (WM-204) of the clone in control's pass and carry and of the facing clone's defend and intercept: a pass taken in play (ground, high, cross, header in C1) pass +0.018, carry +0.057, intercept +0.14; a pass out of play (the same four in C2, C2 centre and C2 wide) pass +0.124; a pass followed by a lost duel pass +0.124; a duel pass −0.090, carry −0.058, defend +0.141; a touch pass −0.141; a clearance pass +0.051, carry −0.045; a high ball × WM-208. The draw comes from the minute's stream `stream(seed, 'cause', season, fixture, minute, plus)`, so it moves no other draw
- **Unit:** share of the balls lost; log-odds per sd
- **Mechanic:** `match-loss-cause`
- **Used by:** `chain.ts`, `match-view.ts`
- **Rationale:** The facing clone's defending raises the carrier's chance of losing a ground duel by +0.183 a sd, and the duel's weight takes +0.141. The engine has no receiver. 2019, *Scientific Data* 6, 236, CC BY 4.0; 1,826 matches, 80,305 throw-ins, 28.8 a match to the side that did not have the ball); a corner and a goal kick keep C2.

## 30. Who acts on the pitch

### WM-210: A clone's class on the pitch
- **Value:** a clone in the GK slot, or with DNA role P, is a goalkeeper (GK); a clone with role D is a centre-back (CB) in a slot of the centre lane and a full-back (FB) in a slot of a wide lane; role M is a midfielder (MF) and role F a forward (FW). The class follows the slot the clone plays now. A draw by class (WM-173, WM-174, WM-176) takes one of the 4 outfield classes at its share, then a clone of that class; it comes from the minute's stream `stream(seed, 'who', season, fixture, minute, plus)`, so it moves no other draw of the match
- **Unit:** class of a clone
- **Mechanic:** `play-class`, `set-piece-takers`, `match-throw-ins`, `match-offside`
- **Used by:** `chain.ts`, `derived.ts`, `lineup.ts`, `positions.ts`
- **Rationale:** A clone's DNA role is its legend's, and the lane of its slot stands for the lateral position, so a back four has two centre-backs and two full-backs and a back five three and two. WM-172 and WM-177 weigh clones by class.

### WM-211: Where a class's moves back go
- **Value:** on a move WM-205 draws from line `l` of 2 or more, the DF line's entry among the moves back takes the factor `exp(back)` of the passer's class (WM-210), and the entries below line `l` (the goalkeeper state, the DF line and the lines between) are rescaled so that their total, his share of moves back, stays WM-205's; the entries of line `l` and above stay WM-205's, and a move from the DF line is WM-205's. `back` is 1.47 for a forward and 1 for a midfielder; the keeper, a centre-back and a full-back read 0, and the keeper's moves are WM-196's. `WM211 = { back: { MF: 1, FW: 1.47 } }`
- **Unit:** log of the factor on the DF line's entry
- **Mechanic:** `match-pass-direction`, `play-class`
- **Used by:** `chain.ts`
- **Rationale:** The engine has no receiver (WM-209): after a move, its next clone of the side in control is the one covering the zone of the next 20 s step, about three passes on. The term moves where the moves back go and not how many there are, so WM-205's back shares stand. The forward's term alone put WM-200's won by three or more under its floor on both samples (13.98% and 13.75% against 14.0%); the midfielder's adds goals and holds it.

## 31. The match's statistics

### WM-212: Passes and take-ons
- **Value:** each action gives the side that had the ball at its start a number of passes drawn from a Poisson law of mean 9.03 / 3 (passes per minute of possession, three actions a minute) × WM-207's multiplier of its passing style × WM-221's factor of its strength, and a number of take-ons of mean 0.290 / 3. A pass is long with probability 0.106 and is completed with `σ(logit(p) + f + ln(a / ā) − ln(x / x̄))`: `p` is 0.559 for a long pass and 0.860 for any other, `f` the fit of its kind, 0.317 long and 1.379 otherwise, `a` the passer's `longPassing` or `shortPassing` and `x` the opponent's `anticipation`. The passer is the clone in control of the action's contest and the opponent the facing clone; an action with no contest takes the keeper in the goalkeeper state, with no opponent's term, and elsewhere a clone covering the zone and a clone covering the facing zone, each drawn evenly. A take-on's dribbler is a clone of the side on the pitch, the keeper left out, drawn in proportion to his `dribbling`; his opponent is drawn evenly among the clones covering the zone facing the dribbler's slot; the take-on is won with `σ(logit(0.601) + 0.122 + ln(dribbling / mean) − ln(tackling / mean))` plus WM-221's term of the side's strength. Each mean is over the outfield clones of the lineups that play. An action the side loses, the ball going to the other side with no shot, ends with its last pass or take-on failed: of n passes and t take-ons, the last is a take-on with probability t / (n + t). Every draw comes from the minute's stream `stream(seed, 'stats', season, fixture, minute, plus)`, so no result and no other draw moves. `WM212 = { passes: 9.03, long: 0.106, longOk: 0.559, shortOk: 0.860, takeOns: 0.290, takeOnOk: 0.601, fit: { short: 1.379, long: 0.317, takeOn: 0.122 } }`
- **Unit:** passes and take-ons per minute of possession; probability; log-odds
- **Mechanic:** `match-passes`, `match-take-ons`
- **Used by:** `chain.ts`
- **Rationale:** A pass is a `Pass` event, goalkeepers included; long is `High pass` or `Launch`, 10.6% of the passes, completed 55.9% (93,116 of 166,517); every other pass, the 3.7% of crosses (completed 31.3%) counted with the short ones so that the long share and the pooled completion stay Wyscout's, is completed 86.0% (1,203,360 of 1,398,839); all passes 82.8%.

### WM-213: Statistics band
- **Value:** over the harness's matches pooled, per match: passes 857.3 and take-ons 27.5, each within ±10%; the share of passes completed 82.8% and of take-ons won 60.1%, each within ±2.5 points. `WM213 = { passes: 857.3, takeOns: 27.5, countPct: 10, completed: 82.8, won: 60.1, sharePts: 2.5 }`
- **Unit:** passes and take-ons per match; percent
- **Mechanic:** `band-match-statistics`
- **Used by:** `harness/bands.ts`, `harness/metrics.ts`, `harness/report.ts`
- **Rationale:** WM-212's Wyscout figures with DEC-48's tolerances, ±10% for a count as in WM-183 and ±2.5 points for a share as in WM-182.

### WM-214: Friendlies
- **Value:** every club plays 4 friendlies in each summer window, on window days 5, 9, 13 and 17 of its 21 days (WM-91), four days apart and four days before the deadline day, day 21. Each is against a club of another league, drawn with its venue by WM-218. Winter windows have none, and a world of one league has none
- **Unit:** matches; window days
- **Mechanic:** `friendlies`
- **Used by:** `career.ts`, `events.ts`, `friendlies.ts`, `lifecycle.ts` and 3 more
- **Rationale:** DEC-69: friendlies against clubs of another league let the user watch the squad drafted and try a formation before matchday 1. They leave time to recover before the league starts (WM-33).

### WM-215: A friendly is a cup match
- **Value:** a friendly is played as a cup match: the chain (WM-131) with the means of the day's lineups that play (WM-152), the strength means of WM-17's opening lineups of the world's clubs, the means a season would fix that day (WM-25), and the ratings, experience, condition loss and match injuries of WM-29, WM-68, WM-69 and WM-79. The two clubs and the venue are those of WM-214. A friendly level at 90 minutes ends level, with no extra time and no penalties. The opponents and the venues are drawn from a stream of their own, `'friendly', season`, so no league, cup or market draw moves
- **Unit:** matches
- **Mechanic:** `friendlies`
- **Used by:** `friendlies.ts`
- **Rationale:** Reusing WM-131's chain keeps one match engine for every competition.

### WM-216: What a friendly changes
- **Value:** a friendly gives each clone that plays a rating and experience, takes condition from it and can injure it, as WM-215 says. It gives no league points and no entry in the league table, the scorer tables or any other league statistic (WM-131: tables count league matches only). It is a competition of its own and enters no cup's table or count
- **Unit:** none
- **Mechanic:** `friendlies`
- **Used by:** `friendlies.ts`, `lineup.ts`, `match.ts`
- **Rationale:** DEC-69: a friendly counts as a cup match, with no points and no league statistics. The friendly counts for the squad's state and not for the competitions.

### WM-217: Cards in a friendly
- **Value:** a card in a friendly leads to no suspension. A yellow card in a friendly enters no yellow-card count, and a clone sent off in a friendly is not suspended; WM-179's counts and suspensions read league and cup matches only
- **Unit:** matches
- **Mechanic:** `friendlies`
- **Used by:** `friendlies.ts`, `lineup.ts`, `match.ts`
- **Rationale:** DEC-69: a friendly is a competition of its own (WM-179), as each cup keeps its own count; a suspension earned in a try-out would cost the user a league match.

### WM-218: Who plays a friendly
- **Value:** every club of the world plays the friendlies of WM-214. When the window opens they are drawn from the stream `'friendly', season`, day by day: while clubs are unpaired, the club taken is the lowest id of the league with the most unpaired clubs (ties to the lower league), its opponent a club drawn with equal chance among the unpaired clubs of the other leagues it has not met in the window, and the taken club plays at home with even chance; a day that leaves a club with no opponent is drawn again. So on each friendly day every club plays exactly one friendly, against a club of another league, and no two clubs meet twice in a window. An AI club fields the lineup it would field in a league match (WM-24, WM-75) and makes WM-162's changes. The user plays his friendly on the match screen, as a league match, or simulates it to the result; the day's other friendlies are played with it, and a friendly day the user passes by is simulated
- **Unit:** matches
- **Mechanic:** `friendlies`
- **Used by:** `commands.ts`, `friendlies.ts`, `news.ts`, `queries.ts` and 2 more
- **Rationale:** With every club playing, a rival's friendlies show its form before the season, and every squad takes the same condition and injury risk (WM-216). The pairing across leagues keeps the league's matches for the season; the rule taking a club of the largest unpaired league first never leaves the clubs of one league unpaired, and the draw's stream of its own moves no league, cup or market draw.

### WM-219: Friendly calendar
- **Value:** the friendlies sit on window days 5, 9, 13 and 17 of the summer window only; they are not part of the 38 league matchdays, add no matchday and move no clone's curve age (WM-123, which advances on matchdays only). Skipping or simulating one does not change the window's days. A friendly is played at the start of its window day, before the day's negotiation steps (WM-91), so an injury in it is known before the day's offers; its experience converts with the next league matchday's (WM-70…WM-73)
- **Unit:** window days
- **Mechanic:** `friendlies`
- **Used by:** `friendlies.ts`, `season.ts`, `types.ts`
- **Rationale:** WM-136's calendar is the league's and the cups'; a friendly is on the window's calendar (WM-91) so the league's 38 matchdays and the season's age stay as they are.

### WM-220: Redraw of the user's 18
- **Value:** in the four-league world, while the user's club is on the clock in the first round of the season-1 draft (WM-16, WM-126) and has not picked, the user may draw its 18 again, any number of times. The n-th Redraw releases the club's 18 and draws them again by WM-144's rule for this club alone: its candidates shuffled by `stream(seed, 'ex-players', clubId, n)` are taken in that order while their role has an open place of 2 GK, 6 DEF, 6 MID and 4 FW, a DNA whose clone is at another club skipped; a taken DNA's free clone joins, and a taken DNA with no clone is grown, aged by WM-13 from the same stream, in place of a clone of the released 18 of its role whose DNA is a candidate and is not taken again, the first in ascending id, which leaves the world (WM-146 keeps its generation used). Every place still open takes a free clone of its role aged 16 or more, one uniform `u` each from `stream(seed, 'fill', clubId, n)`, roles GK, DEF, MID, FW, the clone at place ⌊u × m⌋ of the m free clones of the role in ascending id. The other 159 clubs keep their clones and the picks made before the user's turn, the world keeps WM-12's 576 GK, 1,536 DEF, 1,536 MID and 1,152 FW, and no DNA has two clones (WM-14). After the user's first pick no Redraw is allowed
- **Unit:** clones per club
- **Mechanic:** `world-draft`
- **Used by:** `commands.ts`, `draft.ts`, `events.ts`, `types.ts` and 1 more
- **Rationale:** Each Redraw has its own two streams, so the draws do not depend on one another and a journal with its Redraws replays to the same world. A grown clone takes the place of a released one of its role, so the pool's split of WM-12 holds whatever the user draws; AI-only runs never redraw.

### WM-221: Passes and take-ons by the side's strength
- **Value:** a side's strength is its WM-152 team term `s`, ln(O / Ō) + ln(Rs / R̄s) of the clones it has on the pitch against the means of the lineups its division plays that matchday, taken again at each substitution and sending-off. WM-212's passes per minute of possession are multiplied by `0.914 × (1 + 2.9 × max(0, s))`: 8.25 a minute of possession at or below the division's mean strength, 0.24 more for each 0.01 of `s` above it, before WM-207's multiplier of the passing style. A take-on's logit gains `−1.03 × s`, `s` of the dribbler's side. Both draw from WM-212's stream of the minute, so no result and no other draw moves. `WM221 = { scale: 0.914, slope: 2.9, takeOn: -1.03 }`
- **Unit:** log units (`s`); factor; log-odds per log unit
- **Mechanic:** `match-statistics-strength`
- **Used by:** `chain.ts`
- **Rationale:** The engine gets no new rating: a side's strength is the team term its contests already read, and the balance harness cuts the club-seasons of the top division into fifths by points a match as Wyscout's are cut, 400 of the 2,000 club-seasons of 100 seasons in each. The term of one match moves around its club-season's mean (sd 0.054 within a club-season against 0.086 between the club-seasons' means; correlation of a club-season's mean with its WM-17 strength 0.94), so the factor reads the term of each action.

## 32. The coaches

### WM-222: Coach clones at New Career
- **Value:** at the end of New Career's draft in the four-league world, after the academy seed (WM-15), 200 coach clones: 200 coach DNA without replacement, one weight each, from `stream(seed, 'coach-draw')`, one uniform each over the pack's people with a coach profile in ascending id that have no living clone, player or coach, and are not cooling down (WM-14, WM-40), the pick at place ⌊u × n⌋ of the n left; coach ids from 1 in draw order. Each coach's age is a whole year from 35 to 70, uniform, from `stream(seed, 'coach-age')` in id order. Sorted by stars as a coach, most first, ties to the lower id, the first take the AI clubs of the four Liga Prima and the next those of the four Liga Secunda, each tier's AI clubs in ascending id shuffled in turn by one `stream(seed, 'coach-bench')`: 159 managers, one per AI club, none at the user's club, and 41 free coaches. A coach clone's name is WM-145's, its first name from `stream(seed, 'coach-name', coachId)`, and its generation WM-146's, counted with the player clones of the same DNA. In the 20-club fixture (DEC-77) the same draw at the end of New Career's draft gives one coach clone per AI club, 19, all managers and none free. `WM222 = { coaches: 200, minAge: 35, maxAge: 70 }`. A world of WM-248's smaller sizes draws round(200 × clubs / 160) coach clones, 1.25 a club
- **Unit:** coach clones; years of age
- **Mechanic:** `coach-draw`
- **Used by:** `career.ts`, `pack-index.ts`, `people.ts`, `types.ts` and 3 more
- **Rationale:** Every coach of the pack has one weight, so a coach at 5 stars is drawn as often as one at 6.5, and the stars decide only the bench. The players stay first, so the season-1 player world is the one the same seed draws without coaches.

### WM-223: Coach retirement
- **Value:** at the rollover, after the players' retirement (WM-36), each coach clone in id order retires when one draw of `stream(seed, 'coach-retire', season played, coachId)` falls below the coach table at his age after ageing: 0% up to 35, then 0.1 point more a year to 2.1% at 56, then 1 point more a year, at most 95%, so a coach can always stay. A retired coach leaves the world, his record kept by WM-238 (DEC-84), a `coach-retired` event names his club, and his DNA cools down WM-40's 3 seasons from the season played. `WM223 = { from: 35, slow: 0.1, knee: 56, fast: 1, max: 95 }`
- **Unit:** percent a season, at an age
- **Mechanic:** `coach-retirement`
- **Used by:** `events.ts`, `lifecycle.ts`, `people.ts`, `queries.ts` and 3 more
- **Rationale:** measured on the coaches of the pack: the median first spell is at 35, and the share of coaches who stop in a year is 0.2% from 35 to 44, 0.7% at 45–49, 1.7% at 50–54, 3.9% at 55–59, 7.1% at 60–64, 11.1% at 65–69 and 18% from 70. Two straight segments from 35 give the table.

### WM-224: Coach replacement and the benches
- **Value:** at the rollover of a world with coach clones: after WM-128's exits, the manager of each club that left goes free (`coach-freed`, in coach id order) unless he retired; after the entry draft, one coach clone aged 35 joins the free coaches for each coach who retired, its DNA drawn as WM-222's from `stream(seed, 'coach-draw', season played)` over the coach DNA with no living clone and not cooling at that moment, ids from `nextCoachId` in draw order; then the clubs with no manager but the user's, in the order of tier (the Liga Prima first), then `rank` (WM-127), then league, offer their benches in WM-285's round (`coach-appointed`). The user's acceptance of a WM-135 job offer frees that club's manager (`coach-freed`). There are always 200 coach clones, in the fixture 19 (DEC-77); the managers are the clubs with one, so the free count moves with the sackings and the empty benches (WM-282, WM-283, WM-285). `WM224 = { age: 35 }`
- **Unit:** coach clones; years of age
- **Mechanic:** `coach-replacement`
- **Used by:** `events.ts`, `lifecycle.ts`, `offers.ts`, `types.ts` and 1 more
- **Rationale:** A newcomer starts at 35, the median age of a first spell in the almanac (WM-223), and one replaces each retirement, so the count stays at 200.

### WM-225: Coach bands
- **Value:** in the four-league world, at New Career (after the coach draw, `… --seasons N --world`) and at matchday 1 of every season of the long runs (`… --long --world`): 200 coach clones and no AI club without a manager, at matchday 1 (WM-285's rounds of the summer window fill the benches the rollover's round left); at New Career, no Liga Secunda manager with more stars than a Liga Prima one, no free coach with more than a manager, and every age from 35 to 70; the coach DNA with no living clone, player or coach, and not cooling down (WM-14, WM-40) at least 5% of the pack's coaches, 38 of 756, and no coach draw short of DNA. Over every rollover of the long runs, the coaches who retire lie within 3 standard deviations of the count the coach table expects at their ages (WM-223), (retired − expected) / √expected. `WM225 = { retiredSd: 3, minPct: 5 }`. In a world of WM-248's smaller sizes the coach count is WM-222's for its clubs, and without Liga Secunda the tier-gap band does not apply
- **Unit:** coach clones; stars; years; share of the pack's coaches; standard deviations
- **Mechanic:** `band-coaches`
- **Used by:** `harness/bands.ts`, `harness/long.ts`, `harness/metrics.ts`, `harness/report.ts`
- **Rationale:** the design's invariants checked where the career runs, beside WM-137, whose 5% margin the coach DNA take: a person lives as a player or as a coach (WM-14), so the players' youth draws take coach DNA too, and the coach draws need DNA left. A retirement is one draw per coach and season, so its count over a run is close to Poisson around the table's expectation, and 3 standard deviations hold whatever the run's size. At New Career 421 of 756 coach DNA are free (WM-222).

## 33. The coaches' attributes

A coach clone carries two attributes measured on his career in the almanac, developing young players and motivating a squad, and one formation he knows. They act only at an AI club with a manager; the user manages his own club (DEC-71, DEC-78), so at his club every rule below reads its neutral value.

### WM-226: Developing and motivating from the coach's career
- **Value:** the contract derives two attributes for every coach of the pack from the pack and the almanac (`buildRuntimePack`). A coach's seasons are those of his spells that have a start year and are not caretaker spells: each season starting in a year from `from` to `to − 1`, the year `from` alone when `to` equals it, and up to 2025 for an open spell. **Developing:** in each of his club seasons, each legend of the almanac with a season at that club starting that year counts once, a legend-season, and is young when that year minus his birth year is 21 or less; `D = (young + 20 × p̄) / (legend-seasons + 20)`, with `p̄` the share of young legend-seasons over every coach of the pack. **Motivating:** over his club and national spells, `U` counts the trophies of that club or nation in his seasons whose record names him or no coach, and `B` its trophies in as many seasons before the spell began; `r = (U − B) / √(U + B + 1)`. Each attribute is a z over the coaches with data (a legend-season for D, a trophy in U or B for r), clamped to −2…+2, and developing's and motivating's z each then raised to −1 where it reads lower (`developFloor`, `motivateFloor`); a coach without data reads 0, and without the almanac every developing z is 0. `WM226 = { youngAge: 21, prior: 20, zMax: 2, lastSeason: 2025, developFloor: -1, motivateFloor: -1 }`. A coach whose profile stores a row of developing or motivating (−2…+2, WM-234) takes that level as the z, and the pack's z-scores are computed as before (WM-234).
- **Unit:** standard deviations over the pack's coaches
- **Mechanic:** `coach-attributes`
- **Used by:** `coach.ts`, `new-career.ts`, `people.ts`, `views.ts`
- **Rationale:** both attributes are read from the coach's career in the almanac. The 20 pseudo-seasons at `p̄` keep a coach with few legend-seasons near 0.

### WM-227: The coach's formation
- **Value:** each coach clone knows one or several of WM-18's 25 formations for his whole life, his preferred first (DEC-82). A coach whose profile stores a formation knows the stored ones and no other, the preferred (DEC-83) first, then the others in their order (`otherFormations`) (DEC-116). A coach whose profile stores none draws them: his preferred is `E[⌊|E|u⌋]` with `u` the first draw of `stream(seed, 'coach-formation', coachId)` and `E` the formations of his career's era in `FORMATION_IDS` order (DEC-86). His career centres on `careerYear`, the median start year of his spells' seasons (the lower middle one of an even count; caretaker spells and spells with no start year left out, an open spell running to 2025 as WM-226 reads it); a coach with no dated spell reads 2025. The eras, a formation open from its first year to the year before its last: 2-3-5, 2-3-2-3 and 3-2-2-3 before 1960; 4-2-4 from 1955 to 1975; 4-4-2, 4-4-1-1, 4-3-3, 4-1-4-1, 4-2-3-1, 4-5-1, 4-1-2-1-2, 4-3-1-2, 4-3-2-1 and 3-3-1-3 from 1960; 4-2-2-2, 4-6-0, 3-5-2, 3-4-3, 3-4-2-1, 3-4-1-2, 5-3-2 and 5-4-1 from 1990; The libero formations 1-3-3-3, 1-3-3-1-2 and 1-2-5-2 from 1950 to 1999. A coach of 1952 draws among six, of 1957 among seven, of 1965 among 14, of 1980 among 13, of 1995 among 21, undated among 18. Then his count `n`, the first `k` with the next draw `u` below the sum of `counts[0…k−1]`, and while he knows fewer than `n` one more `E'[⌊|E'|u⌋]`, each `u` the next draw, `E'` his era's formations he does not know yet, until `E'` is empty. `counts` is the spread of the 68 coaches whose English or Italian Wikipedia page confirms a formation: 27, 13, 7, 3, 7, 5, 2 and 4 of 68 know 1 to 8. `WM227 = { undated: 2025, counts, eras: [before 1960, 1955 before 1976, from 1960, from 1990, 1950 before 2000] }` The coaches of New Career (WM-222), the newcomers (WM-224) and the coaches of an older save read it the same way, so the world holds no formation per coach; the user's manager draws the same way on `stream(seed, 'user-coach-formation', coachId)` (WM-233).
- **Unit:** one formation
- **Mechanic:** `coach-formation`
- **Used by:** `coach.ts`, `familiarity.ts`, `types.ts`, `user-manager.ts` and 1 more
- **Rationale:** the eras follow the history of the shapes: the pyramid, the Metodo and the WM until the 4-2-4 of the late 1950s, the four-back shapes from the 1960s, the modern back three, the box and the false nine from about 1990.

### WM-228: The manager's formation in the AI's choice
- **Value:** at every auto-lineup of a club with a manager (WM-24, WM-75, `openingLineups` included; the user's club under his manager, WM-233), WM-24 chooses only among the formations its manager knows (WM-227): with one the club plays it; with several the highest `s` among them, each raised by WM-254's familiarity weight, ties to the first in `FORMATION_IDS` order. A club with no manager (the 20-club fixture, an empty bench) chooses among the first six of WM-18: 4-4-2, 4-3-3, 4-2-3-1, 4-1-2-1-2, 3-5-2 and 5-3-2. `WM228 = { unmanaged: the six }`
- **Unit:** log-strength units (`s`, WM-17)
- **Mechanic:** `coach-formation`, `auto-lineup`, `formations`
- **Used by:** `coach.ts`, `commands.ts`, `cups.ts`, `delegation.ts` and 4 more
- **Rationale:** a club on its manager's formation gives up at most 0.035 of `s`, 0.42 of WM-17's spread; WM-229's knowledge term returns what the choice costs on average.

### WM-229: The coach on the day
- **Value:** at kick-off every clone of a side whose club has a manager reads `coach = 0.006 × k × a / 255 + 0.002 × z_M`, `a` the club's adaptation to him (WM-240), `k` 1 on his formation when he knows one, 2/3 on his preferred (0.004) and 1/2 on each other (0.003) when he knows several (DEC-82), 0 on a formation he does not know (WM-227), `z_M` his motivating (WM-226), in WM-152's live factor, which becomes `1 + day + lead + coach` (WM-158, WM-194), for the whole match and in every competition; at a club with no manager these terms are 0. Every side, the user's and a club with no manager included, adds WM-254's familiarity term `0.006 × fam / 255`, `fam` its club's familiarity with the formation it kicks off in. Club strength `s` (WM-17), the reference of WM-25 and the auto-lineup read no coach term. `WM229 = { knowledge: 0.006, preferred: 0.004, other: 0.003, motivate: 0.002 }`. At a club with a manager, the user's included, the term also holds WM-234's style term, 0.002 × the share of the five sliders played at his levels.
- **Unit:** share of a clone's phase ratings on the day
- **Mechanic:** `coach-day`
- **Used by:** `chain.ts`, `coach.ts`, `cups.ts`, `familiarity.ts` and 3 more
- **Rationale:** a live shift `x` moves a side by about `2x` of `s`. Motivating is 0.004 of `s` a standard deviation, 0.05 of WM-17's spread: a coach at +2 lifts his side by 0.008, about 1.7 points a season by WM-25's reference (WM-231), and knowledge is worth about 2.5. Both terms widen the spread between sides, which WM-167's possession sd reads.

### WM-230: Developing in the AI lineup
- **Value:** at a club with a manager, the user's included, WM-75's bonus for a clone aged 21 or less is `6 × clamp(1 + 0.5 × z_D, 0, 2)` slot-value points, `z_D` his developing (WM-226): 0 at −2, 6 at 0, 12 at +2. At a club with no manager it stays 6. `WM230 = { perZ: 0.5, maxFactor: 2 }`
- **Unit:** slot-value points
- **Mechanic:** `coach-development`, `ai-rotation`
- **Used by:** `coach.ts`, `commands.ts`, `delegation.ts`, `lineup.ts`
- **Rationale:** a coach whose clubs gave their minutes to young players does the same in the game, and the minutes develop them (WM-69…WM-71). The clamp at 0 keeps a coach from benching a young clone for his age.

### WM-231: Coach attribute bands
- **Value:** over the AI club-seasons with a manager at matchday 1: (1) on `make balance SEASONS=100` (the fixture) and on `make balance SEASONS=20 WORLD=1` (both tiers pooled), 45–70% of them play their manager's preferred formation, the first of those he knows (WM-227, WM-228); on the world run, and printed for the fixture: (2) the slope of a club-season's starts by clones aged 21 or less on its manager's developing z is above 0 by at least 2 standard errors (WM-230); (3) the slope of a club-season's points minus its expected points (WM-163) on its manager's motivating z is above 0 by at least 2 standard errors (WM-229); (4) the club-seasons on their manager's formation score more points above their expected points than those off it, by at least 2 standard errors (WM-229), printed and not judged. WM-66 holds in the fixture and the Liga Prima, and WM-138's formation row is judged in every Liga Secunda. `WM231 = { onMin: 45, onMax: 70, se: 2 }`
- **Unit:** share of club-seasons; standard errors
- **Mechanic:** `band-coach-attributes`
- **Used by:** `harness/bands.ts`, `harness/metrics.ts`, `harness/report.ts`
- **Rationale:** Each band checks that one rule acts as written. The other three ask only for the direction of each effect. The existing bands, WM-17, WM-77, WM-81, WM-163 and WM-167 among them, keep their limits (P4).

### WM-232: Matchup term
- **Value:** in a contest of the AM or FW line, `d` of WM-152 for the side with the ball gains `3.5 × (T_side − T_other)`, with `T` each side's lean gain: over the five lines DF…FW, the mean of `Σ (w − 1/3) × adv` over the line's three zones, `adv` the zone's WM-154 advantage and `w` its share of the line's `exp(12 × adv)`. `T` is recomputed whenever WM-154 recomputes the lean: at its minutes and after a substitution. `WM232 = { size: 3.5 }`. At a club with a manager `T` is × (1 + 0.15 × z) of its manager's game reading (WM-234).
- **Unit:** log units of WM-152
- **Mechanic:** `match-matchup`
- **Used by:** `chain.ts`
- **Rationale:** `T` is what the lean of WM-154 gains a side over an even spread of its play: a coach who puts his strong clones against the opponent's weak ones raises it, and a lineup that faces a mirror leaves it near 0. Over 100 harness seasons on each of the seeds 1, 201, 401, 601, 801 and 1001 at 3.5, hat-tricks are 18.0 every 380 matches (WM-202's ceiling 18.5), draws 2.3 points under WM-27 (WM-163's floor 2.5), the result changed after 80' 14.1% (WM-201's floor 14.0%), the points' sd 16.60 (floor 16.5) and possession's sd 9.2%.

### WM-233: The user's manager
- **Value:** at New Career, before WM-222's draws, the user chooses any coach of the pack; the draws then leave that person's DNA out (WM-14). Every career has a user manager. The user's manager is that coach's clone, named `{firstName} {dnaCode}-{generation}` as DEC-71 names a clone, the generation counted with that DNA's player clones. The first name is offered drawn as WM-145 draws a clone's first name; the user may replace it with one he types (1 to 20 characters: letters of any script, spaces, hyphens and apostrophes, no digit, a capital first letter) or draw another from the same list, each draw from `stream(seed, 'user-coach-name', season, n)` with the season of the pick (1 at New Career) and a counter n from 0; the code and the generation are fixed, and the name chosen when the career starts is stored by value and never changes (WM-145). He knows his coach's formations (WM-227) and carries his legend's values (DEC-81 amended): his developing and motivating (WM-226), stored from the coach at the pick and fixed for the whole career, and his style, discipline and game reading (WM-234); page 150's card shows them under a heading that names them the legend's and says they become the user's. At the user's club this rule replaces the user's clause of WM-228 and WM-229: WM-229's term is its knowledge term plus his motivating's and WM-234's style term, and the user's auto-pick chooses its formation by WM-228 with his formation; WM-230's bonus follows his developing. His age is a whole year from 35 to 70 drawn from `stream(seed, 'user-coach-age', season)` as WM-222 draws a coach clone's, and he ages with the seasons. At the rollover, after the coach clones' retirement, he retires when one draw of `stream(seed, 'user-coach-retire', season played)` falls below WM-223's table at his age after ageing; his DNA then cools down as a coach clone's (WM-40), WM-224 draws no coach for him, and the new season does not start until the user picks the next manager: a coach of the pack whose person lives as no clone, player or coach, and had no clone retire at the season's end just passed, as the user's manager, as a coach clone or as a player; a coach whose clone retired then is offered again from the next season's pick, and a DNA cooling since an earlier season may be picked. Page 150's list holds only these coaches, and its head counts them. The pick takes a first name offered, typed or drawn as above; his clone takes the next generation of that DNA (WM-146), a new age drawn the same way in the season of the pick, his coach's formation, and the user's club stays. He goes with the user when the user accepts a job offer (WM-135, WM-285). He holds a reputation (WM-284) from his legend's stars, his club's board judges him as it judges any manager (WM-280–WM-283), and when it sacks him the user leaves the club with him (WM-134); a manager picked after a retirement arrives as a new manager (WM-281). WM-234's card and matchup factors act at his club as at an AI club; the user sets his own sliders, so WM-57's shift does not act there.
- **Unit:** standard deviations over the pack's coaches; years of age
- **Mechanic:** `user-manager`
- **Used by:** `career.ts`, `coach.ts`, `commands.ts`, `events.ts` and 10 more
- **Rationale:** Developing reads 0 because WM-230 acts only on the AI's lineup and the user picks his own. The auto-pick on WM-228 is the AI's rule for a club with a manager. The pick refuses such a coach with `just-retired`; who retired is read from History's records of the season just ended (WM-148, WM-238), so the save stores nothing new.

### WM-234: The coach's style, discipline and game reading
- **Value:** every coach of the pack carries a style on WM-53's six sliders (each 1–5; mentality the sixth), a discipline and a game reading (each 0–255, P7), which `buildRuntimePack` derives (`coachCharacteristics`, packages/contract). A characteristic his coach profile stores (`characteristics`) gives its level: a slider's as it is, discipline's or reading's z (−2…+2) as `coachValue(z, s)` = `clamp(round(19 × (2r − 0.8)), 1, 255)` with `r` on WM-1's scale from `z' = clamp(z, −2, 2)` and `s` his stars as a coach: his base is `b = 5.75 − 0.5 × (7 − s)` and his top `t = 7 − 0.25 × (7 − s)`, and `r = b + (t − b) × z' / 2` above the base, `r = b + 0.75 × z'` under it, clamped to 0.5–7. A 7-star coach's base is 5.75, a 5-star one's 4.75, a 4-star one's 4.25 and a 2-star one's 3.25; level +2 reads 7.0 at 7 stars, 6.5 at 5 and 6.0 at 4, and −2 reads 1.5 stars under the base (3.0 at 5 stars); a 7.0 needs 6.5 stars or more and a z of +1.61 or more at 7 stars, +1.83 at 6.5. Page 150's card reads his developing and motivating z through the same `coachValue` on his stars. A stored row of developing or motivating (−2…+2) stands for WM-226's z of that coach, in the card and in WM-229 and WM-230. Mentality is read from the almanac's `coach.characteristics.mentality` (the Open Football Almanac 1.1) as the other sliders are. With no row a slider reads 3, the middle, and discipline or reading takes z = 0.5 × √(−2 ln u₁) cos(2π u₂), u₁ and u₂ the same hash of `<id>:<kind>:1` and `:2`. In the match: at an AI club with a manager WM-57's choice adds `level − 3` of his style to each fitted slider before the rounding, and passing style and mentality are his levels (WM-301 then moves the mentality with the score and the minute); at every club with a manager, the user's included (WM-233), the side's coach term (WM-229) gains `0.002 × m / 5`, `m` the sliders of the first five it plays at his levels (mentality is not counted, because WM-301 moves it during the match); with `z = clamp((x − centre) / 57, −2, 2)`, the centre 163 for discipline and 165.1 for reading, the mean value of the 159 managers a four-league world seats at New Career (the 200 coaches WM-222 draws, the most stars on the benches), so an average manager there changes nothing and a great coach's high value acts, WM-169's card probabilities are × (1 − 0.1 × z_discipline), WM-232's lean gain `T` is × (1 + 0.15 × z_reading), and WM-162's first substitution comes at minute 65 − 5 × clamp(round(z_reading), −1, 1). At a club with no manager there is no style term, the factors are 1 and the first change stays at 65; at the user's club the first change is his own, and WM-162 acts there on injuries alone in a match he follows; in a match he does not follow WM-162's first change comes at his manager's minute, as at an AI club. Page 150's card shows the legend's discipline and reading as numbers on WM-1's 0.5–7.0 scale with one decimal and his six sliders. `WM234 = { style: 0.002, centre: { discipline: 163, reading: 165.1 }, star: 57, zMax: 2, card: 0.1, matchup: 0.15, subStep: 5, shift: 1 }`; the contract's `WM234 = { sliderDefault: 3, drawnSd: 0.5, base: 5.75, baseStars: 7, perStar: 0.5, perZ: 0.75, top: 7, topPerStar: 0.25, zMax: 2 }`
- **Unit:** slider levels; 0–255; probability multipliers; minutes
- **Mechanic:** `coach-characteristics`
- **Used by:** `ai/sliders.ts`, `chain.ts`, `coach.ts`, `cups.ts` and 6 more
- **Rationale:** centred on the pack's middle, each value moves only with its own evidence, and the engine reads discipline and reading as z scores. The user's manager carries them as his legend's (WM-233), and the game shows a stored value and a drawn one in the same way.

## 34. Market value bands

### WM-235: Market value bands
- **Value:** market values are read in bands of Cr 10M: under Cr 10M, Cr 10–19M, 20–29M, 30–39M, 40–49M, 50–59M, 60–69M, 70–79M, 80–89M and 90–99M, and no value reaches Cr 100M (WM-106's and WM-107's ceiling of Cr 99.9M); a clone aged 27 or less with three or more seasons of contract, neutral form and popularity 85 (WM-106, WM-244) enters each band from Cr 10M up at these `draftScore`s by the line of his main position: a forward at 170.2, 187.3, 198.1, 206.1, 212.5, 217.9, 222.6, 226.7 and 230.5, and the ceiling at 233.8; a midfielder at 172.7, 190.0, 201.0, 209.1, 215.6, 221.1, 225.9, 230.1 and 233.8, and the ceiling at 237.2; a defender at 175.5, 193.1, 204.2, 212.5, 219.2, 224.7, 229.6, 233.8 and 237.7, and the ceiling at 241.1; a goalkeeper at 178.8, 196.7, 208.0, 216.5, 223.2, 228.9, 233.8, 238.2 and 242.1, and the ceiling at 245.6; judged on every long run: the most valuable eligible clone at the clubs at each season end is worth at least Cr 40M in the run's lowest season and at most Cr 99.9M in its highest
- **Unit:** Cr M
- **Mechanic:** `band-market-value`
- **Used by:** `harness/bands.ts`, `harness/long.ts`
- **Rationale:** values in credits read as euros of the early 2000s, with the champions under Cr 100M. The four highest fees of 2000 and 2001 ran from €52M to €77.5M, so the top band holds the very strongest clones only.

### WM-236: The referees
- **Value:** at New Career, after the coach clones (WM-222), the world takes one referee clone for each person of the pack who holds a referee profile and neither a player nor a coach profile, in ascending person id (DEC-85). Each is named as a coach clone is (WM-145, WM-146): the first word of the first name of a legend drawn uniformly from every DNA with a player profile by stream(seed, 'referee-name', person id), the code of his person, and the generation after the last that `bank.generations` holds for that person. A referee clone keeps his post for the whole career: he does not age, retire or leave the world. Each match played, in the divisions, the cups and the friendlies, has one referee: with `n` referee clones and `P` the order of 0…n − 1 shuffled by stream(seed, 'referee', season, competition), the match of fixture index `i` takes the clone at place `P[i mod n]`, so the matches of one matchday of a competition, ten consecutive indices, never share one. His name is stored with the result. A world with no referee clone, from a pack with no referee, plays its matches with none. The referee draws from no other stream and acts on nothing in the match.
- **Unit:** clones; names
- **Mechanic:** `referees`
- **Used by:** `career.ts`, `clone.ts`, `match-view.ts`, `pack-index.ts` and 5 more
- **Rationale:** A referee who ages and retires waits for a milestone that gives the referees a career; his clone stays for the whole career meanwhile.

## 35. Nationality, a retired coach's record, shirt sponsors, adaptation to the manager and the Accord's sale order

### WM-237: A clone's nationality
- **Value:** 1 nationality per clone, player or coach: the `nationality` of his DNA's person in the pack, a 3-letter country code (DEC-58). Every clone has a DNA (a drafted, academy or youth-draft clone, an AI coach clone and the user's manager alike), so no clone draws a nationality and none takes his club's country. The card view reads it from the pack at view time (DEC-12, runtime-design §13.7), and a DNA the pack lacks gives none. The PlayerCard and page 150's coach card show the country's name from the game's country table, the code when the table lacks it.
- **Unit:** a country code
- **Mechanic:** `nationality`
- **Used by:** `views.ts`
- **Rationale:** a clone is his legend's DNA reborn, and the DNA carries the person's identity, so the nationality follows it as the name's code does (WM-145); no fallback is needed because no clone exists without a DNA.

### WM-238: Record of a retired coach
- **Value:** on entering the summary, after WM-148's rows, every coach clone (WM-222) and the user's manager (WM-233) add one season row, {season, club he manages at that moment or none}, the user's manager's club being the user's club or none (WM-135), and one trophy row, {season, competition}, for each of WM-148's 14 competitions the club he manages won that season, with no bound of age; when a coach clone retires (WM-223) or the user's manager retires (WM-233), his DNA id, name, birth season, retirement season (the season played), whether he was the user's manager, season rows and trophy rows enter `history.retiredCoaches`, a list appended in the order of retirement, the coach clones in id order and then the user's manager, which never changes or drops a record; his clubs, seasons and trophies derive from the rows; a record holds no stars and no attribute, and no draw or result reads it
- **Unit:** rows per retired coach
- **Mechanic:** `coach-record`
- **Used by:** `almanac.ts`, `board.ts`, `history.ts`, `lifecycle.ts` and 7 more
- **Rationale:** DEC-84: the archive keeps a retired coach's clubs, seasons and trophies as it keeps a retired player's (WM-148). A coach's row has no starts and no goals, which a coach does not have, so a record is the club of each season and the trophies won there. The user's manager leaves a record as a coach clone does, so the Almanac of the world keeps the user's own former managers. At WM-223's steady state about 7 of the 200 coaches retire a season, so 30 seasons leave about 210 records of about 15 rows each.

### WM-239: Shirt sponsors
- **Value:** every club holds 1 shirt sponsor contract: a sponsor, one of the setting's 48 companies (docs/setting.md §11), none held by 2 clubs of one league; a fee a season; and a last season. The fee is `round(0.18 × E × (P / P̄)^2.5)` k a season, with `E` 85% of its division's media pot over its 20 clubs (WM-100, WM-130, after WM-43's league revenue factor; WM-100's equal share before WM-43's league revenue factor), `P` the club's popularity and `P̄` the mean popularity of its division's clubs when it signs. The fee is paid in 38 instalments with the league matchdays (WM-87: the instalment's rounded cumulative share) on the ledger's sponsor line; on entering the summary each trophy the club won in the season (its division's title, a cup's final) pays it a bonus of 25% of the fee, rounded to the k, on the same line; WM-102 takes 30% of both. At world creation each club, in ascending id, signs with a sponsor at place ⌊u × n⌋ of the n sponsors its league's clubs do not yet hold, in ascending order, and its contract's last season is season 1, 2 or 3, uniform; both draws from `stream(seed, 'sponsor', 1, club)`. At the rollover, after the moves (WM-127, WM-128), a club whose contract has ended, or that plays in another division, signs again with its sponsor for 3 seasons at the fee its popularity gives then in its division, and an entering club signs for 3 seasons with a sponsor drawn as at world creation from `stream(seed, 'sponsor', season, club)`. WM-108's season-1 estimate and WM-129's estimate after a move count the fee of the contract the club holds
- **Unit:** k a season; seasons
- **Mechanic:** `sponsors`
- **Used by:** `events.ts`, `finance.ts`, `lifecycle.ts`, `news.ts` and 6 more
- **Rationale:** The division enters through `E`, so a Liga Secunda club earns about 0.6 times a Liga Prima club as popular as its division's mean, the ratio of the two pots (WM-130); the popularity ratio to the power 2.5 lets the most followed clubs reach Cr 10–20M while a club at its division's mean earns 18% of `E` (the square gave the most followed club Cr 9.3–11.3M at the start of season 1). The staggered first contracts spread the renewals over the first three seasons, as WM-85 does for the clones.

### WM-240: A club's adaptation to its manager
- **Value:** every club holds its adaptation to its manager, a whole number 0–255 shown in stars (P7): 255 at New Career, for every club; 51 when a manager arrives on its bench: a coach clone appointed by WM-224 or WM-285, the user's next manager picked after a retirement (WM-233), and the user's manager when the user accepts a job offer (WM-135); 13 more after each league or cup match the club plays, at most 255; a friendly (WM-216) and a rollover leave it. WM-229's knowledge term is × adaptation / 255 at kick-off, so a club on a formation its manager knows reads all of it at New Career, 0.2 when a manager arrives and all of it again after 16 matches with him; a formation he does not know gives none at any adaptation. `WM240 = { start: 255, arrival: 51, perMatch: 13, max: 255 }`
- **Unit:** adaptation points, 0–255
- **Mechanic:** `coach-adaptation`
- **Used by:** `bench.ts`, `coach.ts`, `cups.ts`, `finance.ts` and 7 more
- **Rationale:** Only league and cup matches count, so the user's friendlies give his club no head start over the AI clubs. The knowledge term is worth about 2.5 points a season (WM-231); a new manager's club gives up the term of about 6.7 matches over his first 16, under a fifth of a 38-match season's, about 0.4 points.

### WM-241: The Accord's sale order
- **Value:** after each league matchday's money, its cup date's included, a club whose budget is below −Cr 10.0M (strictly) counts one more consecutive matchday below the line, and a club at or above it counts 0; the transfer windows and the rollover leave the count. At its 4th consecutive matchday below the line a club with no order receives the Accord's sale order, open for 4 more league matchdays. An order is lifted at the first matchday the budget is back at or above the line. At the 4th matchday of the order, if the budget is still below, the Accord sells one clone: the user's choice when his club holds the order and the clone may still be sold, otherwise the club's clones by market value, highest first, ties to the lower id; the first with an offer is sold to the best one. Each club that is not the seller nor the user's, holds no order and has fewer than 32 eligible clones (WM-41's maximum), its pending arrivals and the clones it lent out counted (WM-41), offers floor(min(V*, 0.6 × max(0, budget − committed fees − reserve))) k (WM-106, WM-108, WM-245); the highest positive offer wins, ties to the lower club id; the buyer pays the fee, the clone joins it at his demand for his preferred length (WM-96) and the sale is a purchase in the transfer news on that matchday. A clone may be sold when it is eligible, under contract, not in the academy, in no open negotiation and with no pending transfer (WM-245), and its departure keeps WM-41's minimums or a free agent of its role can replace it, whom the club signs at demand first (WM-90). When no club can pay, the sale is tried again after each matchday. A sale clears the order and the count. The user's choice is a decision while his club's order is open below the line and no clone that may still be sold is chosen; with no clone to sell there is none. `WM241 = { lineK: 10000, matchdays: 4, window: 4 }`
- **Unit:** k (the line), league matchdays (the trigger and the window)
- **Mechanic:** `accord-sale-order`
- **Used by:** `accord.ts`, `career.ts`, `commands.ts`, `events.ts` and 8 more
- **Rationale:** the line is reached only by a club that has overspent for weeks. The user chooses whom to sell first, and the Accord chooses when he does not.

## 36. A player's popularity

### WM-242: A clone's popularity
- **Value:** every clone holds a popularity, an integer 0–255 (P7) shown in stars on its card (WM-1, WM-9). A clone is created with `P₀ = clamp(round(36 × (statureScore − 2.5) × clamp((age − 15) / 9, 0, 1) + 12 × N(0,1)), 0, 255)`, `statureScore` its legend's and `age` its age when it enters the world, the draw the first normal of `stream(seed, 'popularity', cloneId)`: a clone of 25 or more of a stature-7 legend starts near 162 (4.5★), of a stature-4 legend near 54 (1.5★), an academy clone of 14 or 15 near 0. On entering the summary, after WM-148's rows and WM-104's club step, each trophy row of the season and a share of its division's most goals (at least 1) add `round(16 × (255 − P) / 255)` each, one after another; then a clone above its base `B = round(0.5 × its club's popularity × min(1, starts / 19))`, 0 with no club, loses `round(0.2 × (P − B))`
- **Unit:** popularity 0–255
- **Mechanic:** `player-popularity`
- **Used by:** `lifecycle.ts`, `popularity.ts`, `types.ts`, `views.ts` and 1 more
- **Rationale:** A legend's name carries a following, so his clone starts with part of it, more as he is older and has played longer; a clone is not the legend, so the start stays under 5★ and the rest is earned. The season end rewards trophies and the top scorer's title, and pulls back toward what the clone's club and his place in its side sustain: a regular starter at a club of 200 settles toward 100 unless he keeps playing well, a clone who does not play or has no club fades by a fifth a season.

### WM-243: A match's popularity step
- **Value:** after each league or cup match, every clone that played moves by `Δ = round(4 × g × w × (255 − P) / 255)` when `g > 0` and `round(4 × g × w × P / 255)` otherwise, within 0–255, with `g = rating − 6.1 + goals` (WM-68's rating and the clone's goals in the match), `w = (its club's popularity + the opponent's) / 255` (WM-104) and `P` its popularity before; a friendly moves nothing (WM-216)
- **Unit:** popularity points a match
- **Mechanic:** `player-popularity`
- **Used by:** `match.ts`, `popularity.ts`
- **Rationale:** the rating carries the decisive actions (WM-68), and a goal counts as a point of rating, so a striker who scores rises fastest. `w` makes a match between popular clubs count more, about twice a match between the least followed, and a clone at a popular club gains more from the same rating. The room term slows the climb near 255 and the fall near 0, so no clone sticks at either end; 6.1 is the league's mean rating (WM-106), so an average performance leaves popularity where it is.

### WM-244: What popularity moves
- **Value:** V* (WM-106) and the wage demand (WM-96) are multiplied by `0.9 + 0.3 × P / 255`, 0.90 at 0, 1.00 at 85 and 1.20 at 255, inside WM-106's floor and ceiling and WM-96's floor; a club that completes a negotiation for a clone (a purchase or a free agent's signing, WM-97) gains `round(0.05 × max(0, P − its popularity))`, at most 255
- **Unit:** multiplier; popularity points
- **Mechanic:** `player-popularity`
- **Used by:** `contracts.ts`, `negotiation.ts`, `popularity.ts`, `valuation.ts`
- **Rationale:** The factor is 1.00 at 85, the eligible clones' mean, so the market's values and wages keep their level and their bands (WM-117, WM-235) while a famous clone costs up to a fifth more than an unknown one of the same ability; AI clubs read popularity as they read every visible value (WM-10). A signing lends the club a share of the clone's following, which WM-104's season step pulls back over the seasons; the media share, the sponsor's fee and the tickets follow it (WM-100, WM-101, WM-239).

## 37. Pending transfers

### WM-245: Pending transfers
- **Value:** a purchase whose personal terms are agreed on a matchday, outside a window, is a pending transfer: the clone, the buyer, the seller, the fee, the wage a matchday, the length of 1–5 seasons, the season and matchday agreed, the window it moves in (the winter window of the season when agreed on matchdays 1–19, else the summer window of the next season) and the bidders (WM-113). A purchase of a clone who joined a club this season (WM-92) is a pending transfer wherever its personal terms are agreed, a window day included, marked `nextSeason`, with the next season's summer window as its window and as matchday agreed 0 in the summer window and 19 in the winter one; its pre-agreement item names the window and day it was agreed on. The negotiation ends completed with a pre-agreement item, and the clone stays at the seller and plays for it. Until the move the fee is committed: every fee check reads the buyer's budget less the fees of its pending arrivals (WM-99, WM-108, WM-241), an AI buyer's wage bill counts their agreed wages (WM-108), the buyer's pending arrivals that join this season count against its 32 (WM-41's maximum) and the seller's pending departures leave its 22 and role minimums (WM-41). A purchase of a clone on loan has his owner as its seller; if the buyer is his borrower he counts once in the buyer's 32 while he plays there, and for any buyer the agreed wage enters its next-season bill and the move is a pending arrival of next season. The clone is in no other talks (`clone-in-talks`), no AI opening (WM-109) and no forced sale (WM-241); `release-clone` refuses him (`release-not-allowed`) and his contract does not expire at the rollover (WM-89). As the window opens, before anything else of it, every pending transfer due moves in agreement order: the buyer pays the fee even when it takes the budget below 0, the clone signs for the buyer (WM-147, WM-244) on the agreed wage for the agreed length from that season, his listing ends, WM-90's sell-and-replace signs the seller's replacement when the move breaks a minimum, and a purchase item with the window's day 1 and the bidders is published. A transfer due whose buyer has no free place (WM-41) leaves the pending transfers and becomes an open deal agreed and waiting for a place, its fee still committed; a clone whose contract ended with the old season is a free agent by then, and his deal a signing with no fee. A pending transfer whose clone retired or left the seller (for a clone on loan, his owner, to whom he has returned by then), or whose buyer or seller left the world, lapses with no fee; a clone it leaves at the seller with a contract that ended meanwhile then becomes a free agent (WM-89). The negotiations that ended on the matchdays leave the market as the window opens; a pre-contract is held as a pending transfer with fee 0 and `preContract`, the next season's summer window as its window; it moves at the rollover in WM-89's expiry, never as a window opens; a free-agent signing whose personal terms are agreed on a matchday is a pending signing, a pending transfer with no seller (`sellerId` null) and fee 0: the clone, the buyer, the wage a matchday, the length, the season and matchday agreed, the window it moves in (the winter window of the season when agreed on matchdays 1–19, else the summer window of the next season) and `bidders` 1. The negotiation ends completed with a pre-agreement item from no club (WM-113), and the clone stays a free agent, playing for no club. Until the move he is in no other talks (`clone-in-talks`), no AI opening (WM-109), no WM-42 upkeep signing, no WM-128 entry-draft pick, no WM-90 sell-and-replace and no WM-185 emergency signing; the buyer's pending arrivals count him against its 32 (WM-41) and an AI buyer's wage bill his agreed wage (WM-108). As his window opens he signs for the buyer with the pending transfers due, in agreement order (WM-147, WM-195, WM-244), on the agreed wage for the agreed length from that season, with no fee and a free-agent item from no club with the window's day 1. At the rollover between he does not retire (WM-36), and his agreed wage and length stand while a free agent's demand falls (WM-96). A pending signing whose clone left the world or is no longer a free agent, or whose buyer left the world, lapses
- **Unit:** k (fee; wage a matchday); seasons; matchdays
- **Mechanic:** `pending-transfers`
- **Used by:** `accord.ts`, `ai/loans.ts`, `ai/market.ts`, `ai/transfers.ts` and 10 more
- **Rationale:** The winter window opens after matchday 19, so a deal agreed up to then moves in it and a later one in the next summer. The fee is committed at agreement so a club cannot spend the same money twice before the move, and the squad counts include the moves so a club cannot pass WM-41's maximum or fall below its minimums when they happen. The clone keeps playing for the seller and his new contract starts with the move, as a real pre-agreement does.

## 38. Transfer rumours

### WM-246: Transfer rumours
- **Value:** on a window day after the first the newspaper prints at most 4 rumours (`cap`), each naming a clone, a buyer that is an AI club and the clone's club. A clone is notable when he is one of the 11 most valuable eligible clones (`starters`) of a club of the user's league, one of the world's 30 most valuable club clones (`top`), or a clone the user's club opened a purchase of in the window. A report of talks is the first purchase talks of an AI club for a notable clone in the window (not opened on a matchday), opened in the advance into that day (on the deadline day also the deadline's openings), with a seller and still open as the paper is read; one a clone, a clone the user's club bid for first, then by market value. A purchase already completed is a deal of WM-113 instead, and talks that ended before the paper is read print nothing; a rumour is never withdrawn when its talks fail later. Links, with no talks behind them, make about 35% of the rumours (`linkShare`): their number is ⌊talks × 0.35 / 0.65 + u⌋ with u the first draw of stream(seed, 'rumour-link', season, window, day), and when the cap binds the talks and the links share it in proportion; each link is a notable clone at an AI club, not in a pending transfer (WM-245) and not already named that day, the candidates shuffled by the same stream, with a buyer drawn by it among the AI clubs, his own excluded, that hold no purchase talks for him in the window, have no eligible clone at his main position worth as much as he is, and have WM-108's fee limit at least his market value. The rumours are printed the most valuable clone first and are derived from the world as it is read, never stored, so reading them changes nothing and no other draw reads their stream
- **Unit:** rumours a window day; clones; share of rumours
- **Mechanic:** `transfer-rumours`
- **Used by:** `ai/market.ts`, `news.ts`, `rumours.ts`, `views.ts`
- **Rationale:** In English papers 11–35% of transfer rumours came true, and about two thirds of German papers' reports on the Bundesliga; one English paper printed 187–191 unique rumours in a winter window, and the dailies printed from 0.26 to 4.86 rumours a day. On the two seeds the paper printed 166 and 150 rumours against 1,523 and 1,558 purchases, 2.4–2.7 a window day. The cap of 4 keeps the band under a phone screen's height on page 100. The links are drawn from a stream of their own, so the market, the results and the balance are those of a world without rumours

### WM-247: A move a player makes only by mistake
- **Value:** two moves of the chain are ones a player makes only by mistake: from the FW line into the own half, to the goalkeeper state, the DF line or the DM line (`back`), and from a wide zone of the DF line to the wide zone of the DF line on the other flank, across the own box (`box`). On the followed match's record (the trace of the match the user watches) such a move is a mistake with probability `min(1, base[kind] × c × exp(−2 × ln(decisions / mean)))`, `base` 0.02 for `back` and 0.015 for `box`; `c` is 1 without pressure and `3 × exp(−2 × ln(composure / mean))` under WM-206's pressure; decisions and composure are the clone in control's current ones and the means those of the lineups that play (WM-152). The draw is the first of stream(seed, 'mistake', season, match, minute, plus, place), read only when the record is kept, so no other draw moves and a simulated match plays as a watched one. A mistake is named by the commentary and drawn as one ball; a move of these kinds that is not a mistake is drawn through a team-mate on the way. `WM247 = { base: { back: 0.02, box: 0.015 }, pressed: 3, decisions: 2, composure: 2 }`
- **Unit:** probability a move
- **Mechanic:** `match-mistake`, `match-pass-direction`
- **Used by:** `chain.ts`, `match-view.ts`, `views.ts`
- **Rationale:** A step of the chain is 20 s of play, about three passes, and about a fifth of the FW line's moves go to the DM line or below (WM-205's row, with WM-211's term for a forward): most of those are a ball recycled through midfield, which the page draws through a team-mate. The share drawn as one ball played back or across is a judgement, kept under Wyscout's rates. The factors are a judgement: a clone with half the mean decisions makes the mistake four times as often, and under pressure one with half the mean composure four times as often again.

## 39. World sizes and generated players, clubs and coaches

### WM-248: World sizes
- **Value:** after the DNA database New Career offers six world sizes: 2, 3 or 4 leagues, each with its Liga Prima and Liga Secunda (40 clubs) or with its Liga Prima alone (20 clubs), so 40, 60, 80, 80, 120 or 160 clubs; 4 leagues with Liga Secunda is the four-league world of DEC-21. An almanac with n areas of its own offers only the sizes of up to n leagues, and fills the four-league world only with 4 areas. Each league is one WM-124 area: by default the areas with the most of the almanac's clubs with a legend, ties to the lower area, in area order, and the player may choose others. The default size is the largest the chosen almanac fills alone, its players of each role at least WM-249's need and its clubs of each area at least WM-251's, the sizes ranked by the players they need; when it fills none, 2 leagues without Liga Secunda. With Liga Secunda league l holds divisions 2l (Liga Prima) and 2l + 1; without, division l. A league without Liga Secunda has no promotion, relegation, exits or entries (WM-127, WM-128); it is ranked by its final table at each rollover, and that ranking seeds its cups and orders its youth draft (WM-38); it takes the fixture's economy (WM-100, WM-101, WM-46) and the fixture's intake of 40 (WM-37); a free agent of any world of several leagues retires after 2 unsigned seasons (WM-36). The league cup takes its league's clubs: with 40 as WM-131; with 20, the 13th–20th by ranking play a preliminary round on the cup's first date and the 4 winners join the other 12 in a round of 16 on the last-16 date. With 3 or 4 leagues the continental cups take each Liga Prima's 1st–2nd (Calix Victorum) and 3rd–4th (Calix Bellatorum) in two groups, a league's two clubs in different groups; with 3 leagues each group holds three clubs and plays 4 of its 6 dates, resting on the others; with 2 leagues each league sends its 1st–4th to the Calix Victorum and its 5th–8th to the Calix Bellatorum, each group holding two clubs of each league, each pair of a league (1st and 2nd, 3rd and 4th) drawn into different groups
- **Unit:** leagues; clubs
- **Mechanic:** `world-sizes`
- **Used by:** `cups.ts`, `fixtures.ts`, `generate.ts`, `lifecycle.ts` and 6 more
- **Rationale:** Two leagues send four clubs each so each continental group is still an inter-league contest of four clubs.

### WM-249: The players and coaches a size needs
- **Value:** the players of each role, of a stature WM-14 draws, and the coaches a world of each size needs, measured on the official almanac over 4 runs of 25 seasons from seed 1: 2 leagues without Liga Secunda P 204, D 528, M 535, F 387 and 109 coaches; 3 leagues P 305, D 798, M 794, F 589 and 165; 4 leagues P 408, D 1,069, M 1,063, F 782 and 218; 2 leagues with Liga Secunda P 397, D 1,050, M 1,056, F 783 and 207; 3 leagues with Liga Secunda P 603, D 1,577, M 1,569, F 1,158 and 312; 4 leagues with Liga Secunda, today's world, P 800, D 2,086, M 2,111, F 1,533 and 411. An almanac fills a size when it holds at least these players of each role and these coaches; the game generates the difference (WM-250, WM-252)
- **Unit:** players of each role; coaches
- **Mechanic:** `world-size-needs`
- **Used by:** `generate.ts`, `new-career.ts`, `views.ts`
- **Rationale:** WM-12's pool, WM-37's intake and WM-40's cooldown fix how much DNA a world holds at once, so the need is measured rather than derived. For each role it is the most DNA in use at any draw of the runs (the season-1 draft and every youth draw), divided by 0.95 so that WM-137's 5 % stays free, or that DNA plus the next draw's intake when larger; for the coaches, the most coach DNA in use at any matchday 1, divided by 0.95 for WM-225's 5 %. The official almanac fills every size

### WM-250: Generated players
- **Value:** when the almanac holds fewer players of a role than its size needs (WM-249), the game generates the rest at New Career, from `stream(seed, 'generate', 'players', role)`: each copies the whole profile of a player of that role and of a stature WM-14 draws (4.0–7.0) of the official almanac's runtime pack, drawn uniformly without replacement in ascending id (role, positions, foot, stature, prime year, career end and every rating), and leaves out the prose, the palmarès (none, `noHonours`) and the club, which is the first generated club he is an ex-player of (WM-251), else none. His person is new: a known name of a first name and a last name of two people of the official almanac of the donor's nationality (`stream(seed, 'generate', 'names')`; any other person when the nationality has one), redrawn up to 20 times while another person holds it; the donor's birth year, height and nationality; a free three-letter DNA code from his last name's last word. People, players and coaches take ids after the almanac's highest. The almanac, the size and the seed give the same players every time; under the Legends switch a generated player shows his invented name
- **Unit:** players
- **Mechanic:** `generated-players`
- **Used by:** `generate.ts`
- **Rationale:** Copying an official profile whole keeps every rating, position and age on the scale the engine is balanced on, so a generated player plays as the legends do; drawing without replacement keeps two generated players from being one profile twice.

### WM-251: Generated clubs
- **Value:** an area a league takes needs 43 clubs with a legend with Liga Secunda (its 40 and WM-128's 3 entering) and 20 without; when the almanac's area holds fewer, the game generates the rest, from `stream(seed, 'generate', 'clubs', area)`: each takes the heritage and country of a club of the official almanac's same area (for an almanac's own area, the official area in which most of its clubs' countries fall, ties to the lower area, area 0 with no club), drawn by heritage without replacement as WM-125 draws, an invented Latin name of a place and an epithet (`inventCloneName`, none repeated) with a free short name, two different colours and a crest partition and charge drawn from the pack's lists, and one club of the official almanac as its original. Its ex-players (WM-144) are as many generated players as the donor club has ex-players in the official almanac's clubs.json, drawn without replacement from `stream(seed, 'generate', 'ex-players', club)`
- **Unit:** clubs
- **Mechanic:** `generated-clubs`
- **Used by:** `generate.ts`
- **Rationale:** a generated club carries an invented name, colours and crest. The donor's heritage and ex-player count give it the place in the draw (WM-125) and the squad of ex-players (WM-144) an official club of that area would have.

### WM-252: Generated coaches
- **Value:** when the almanac holds fewer coaches than its size needs (WM-249), the game generates the rest, from `stream(seed, 'generate', 'coaches')`: each copies the whole profile of a coach of the official almanac drawn uniformly without replacement in ascending id (stars, developing, motivating, career counts, formations, style, discipline and reading), on a new person named as WM-250 names a player, with no height; the spells and honours of the copied coach are his own real career and are left out
- **Unit:** coaches
- **Mechanic:** `generated-coaches`
- **Used by:** `generate.ts`
- **Rationale:** every AI club takes a coach clone (WM-222), so a small almanac needs coaches as it needs players; copying a profile whole keeps WM-225's star order and WM-226's attributes on the official scale.

## 40. Pre-contracts

### WM-253: Pre-contracts
- **Value:** from the winter window's day 1 to the season's last matchday (the winter window's days and the matchdays 20–38 about to be played), any club but his owner (his borrower included) may open a pre-contract with another club's clone of eligible age (WM-39) in the last season of a professional contract (no youth agreement, no renewal agreed), whether or not he is on loan, with no pending transfer (WM-245) and in no open talks but his owner's renewal (WM-98) and other clubs' pre-contract, purchase and loan talks, none waiting for a place; several clubs may hold pre-contract talks with one clone, an AI club opens none while 3 AI clubs' talks for him are open and the user's club is held back by no other club (WM-92); a pre-contract between the club and the clone that ended without agreement bars its club as a renewal does (WM-98): in a window it is barred for 3 days after the day it ended (`WM98.retryDays = 3`: on window day d barred while the day is under d + 3), outside a window until the next matchday's talks drop it, and a save's closed pre-contract with no ending day is barred for the rest of that window. `open-negotiation` with `preContract` is refused `pre-contract-closed` outside that period, `own-clone` for his owner, `not-expiring` for any other clone (`academy` for a youth agreement), `clone-in-talks` for a clone in other talks or with a pending transfer and `pre-contract-ended` for a pair whose talks ended. It is personal terms with the clone alone (WM-96, WM-97), no fee, and his club is no party: the club offers a wage a matchday and 1–5 seasons, the clone asks his demand for his preferred length and answers no sooner than two days after the first still-open pre-contract with him opened (`WM253.hearsDays`), one matchday later outside the windows, and at once on the winter window's deadline day or the season's last matchday; a refusal may end the talks at once; with several clubs he answers all his open pre-contract talks together, takes the one he scores highest with the wage agreed (WM-97), and the others end `chose-other` with one transfer-news item from the rival club to the club he chose, fee 0, wage 0 and length 0 (WM-113); WM-97's counters, walk-away and 3 offers. As the talks open the clone scores the move by WM-97's `S = place + level + wage + past + taste` plus `time = 0.5 × (m − 19) / 19`, m the matchday about to be played (19 in the winter window, so 0 there and 0.5 before the last matchday); he refuses the club when `S < −1` and otherwise his reservation wage moves × clamp(1 − 0.1 × S, 0.85, 1.2); a club's chance that he joins is WM-97's `Φ((place + level + wage + past + time + 1) / σ)`. When he answers, and in that chance, S falls by 0.75 for each pre-contract beyond 2 the club has signed for next season (`WM253.crowd`), as every one of them was promised a place; a refusal it causes gives `place` as the reason. A club below 0 opens none and agrees none (WM-90); agreed with the buyer's squad at 32, it is signed all the same (WM-41). His club's renewal agreed first ends every open pre-contract talk (`renewed`); a pre-contract agreed or waiting for a place ends every other club's open purchase, loan and renewal (`signed-elsewhere`) and every other pre-contract talk (`chose-other`, with its item). Agreed, it is a pending transfer (WM-245) with fee 0 and `preContract`, its window the next season's summer one: the clone stays at his club and plays for it to the season's end, is in no other talks, renewal, sale, forced sale (WM-241) or release, counts as a pending departure of his club and takes no place of the buyer's squad this season (WM-41), and a `pre-contract` item names the clubs, wage, length and window (WM-113). At the rollover, in WM-89's expiry, he leaves his club and signs for the buyer on the agreed wage for the agreed length from the new season, a free-agent item of the rollover from his club with no fee; with no place at the buyer, its clones whose contracts end left out, he becomes a free agent with a pending signing for the summer window (WM-245); a pre-contract whose clone retired lapses, and one whose buyer or seller left the world lapses with his contract ending by WM-89. AI pre-contracts: on each winter window day before the deadline day after the day's WM-109 openings, in the day's club order, and on matchday m from 20 to 37 after its WM-109 openings when the club's id + m is a multiple of 4, each AI club with a budget of 0 or more, no pre-contract talks open, fewer than 3 open purchase, signing or pre-contract talks and fewer than 32 eligible clones plus pending arrivals and those talks looks at the slots of its current auto-lineup by their next-season value: the starter's slot value when his contract runs beyond the season or was renewed and he has no pending transfer, else the slot's bench cover (WM-109), and at least the best slot value there of the club's pending arrivals; over the two lowest, ties to the lower starter id, it opens with the candidate whose slot value there exceeds that value by at least 8 points, the largest gain, ties to the lower demand then the lower id, and that passes `talksAllow`'s pre-contract test (fewer than 3 AI clubs' talks for him open and none waiting), whose demand × 38 fits WM-108's wage room on the next season's bill and whose chance of joining is at least 0.35, offering 0.9 × his demand for his preferred length and answering his counters within that room (WM-110). Over a slot whose starter leaves at the season's end (his contract ends unrenewed, or he is sold for the summer) the pre-contract replaces him; over a slot whose starter stays it strengthens, at most once a season for the club (a strengthening pre-contract of its own open or signed this season stops the next), and only with a candidate whose slot value there is above that of every clone of his role who stays at the club next season or is coming to it. In that reading a clone in open renewal talks with the club counts as staying, a starter or a bench cover, and the wage he asks there (his demand, then his last counter) counts in that next season's bill of the room; a signed pre-contract's agreed wage counts in the buyer's next season's bill only, never in this season's bill of its purchases and renewals (WM-108). `WM253 = { fromMatchday: 20, timeMax: 0.5, joinBar: 0.35, weakest: 2, matchdayEvery: 4, hearsDays: 2 }`. After the winter window the pre-contract is the only way to sign such a clone (WM-92), and in it a club may buy him at once or offer the pre-contract.
- **Unit:** score points (the time term 0–0.5); slot-value points (a gain of 8 or more); matchdays (an AI club's turn every 4)
- **Mechanic:** `pre-contracts`
- **Used by:** `ai/market.ts`, `contracts.ts`, `index.ts`, `negotiation.ts` and 5 more
- **Rationale:** Since the 1995 ruling of the European Court of Justice on free transfers a player in the last months of his contract may agree to join another club on a free from the next season, and his club has no say; it may still extend him until he signs.

## 41. A club's familiarity with each formation

### WM-254: A club's familiarity with each formation
- **Value:** every club holds its familiarity with each formation of WM-18, a whole number from 38 (15%) to 255 (P7). A formation the club does not store reads 38, and only values above 38 are stored; an older save keeps its values, and a formation it lacks or holds under 38 reads 38. After each match the club plays, league, cup and friendly, its value for the formation it kicked off in rises by 5 when its manager knows the formation (WM-227) and by 4 when he does not or the club has none, at most 255: about 26 matches from 128 to full and 45 from 77; a formation the user changes during a followed match counts as the one kicked off in. After the same match every other formation it holds above 38 falls by 1 when the draw of `stream(seed, 'familiarity', season, key, club, formation)`, `key` the match's (matchKey) and `formation` its id, is below (value − 38) / (255 − 38): at 255 a formation loses about 1 point (0.4%) a match, and the loss slows to nothing as the value nears 38. At each rollover each value's part above 38 is multiplied by 0.9 and rounded down, and a value reaching 38 is left out. A clone who joins from another club of the world (a purchase, a pending transfer, an Accord sale: every arrival through `signClone`) moves each of the buying club's values, over every formation either club stores, 1/25 of the way towards the selling club's, a value either club does not store read as 38, rounded to the nearest whole number; a free agent, an academy clone, a draft pick and a departure move nothing. At New Career, at the end of the draft, every club holds every formation of WM-18 at 77 (30%), and a club with a manager holds his preferred formation at 128 (50%) and each other he knows at 102 (40%); a club that enters the world at a rollover (WM-128) takes its new manager's values the same way, and an older career takes them when it loads. In the match, WM-229's coach term gains `0.006 × fam / 255`, `fam` the club's value for the formation it kicks off in, at every club, the user's and a club with no manager included; in the choice of formation (WM-24, WM-228) each formation's `s` gains twice that, `2 × 0.006 × fam / 255`. Tactics shows the user's club's value for the formation chosen as a bar, `round(fam / 255 × 100)`%. `WM254 = { least: 38, start: 77, other: 102, preferred: 128, known: 5, unknown: 4, drop: 1, max: 255, fall: 0.9, newcomer: 25, term: 0.006, choice: 2 }`
- **Unit:** familiarity points, 38–255
- **Mechanic:** `formation-familiarity`
- **Used by:** `career.ts`, `chain.ts`, `coach.ts`, `cups.ts` and 13 more
- **Rationale:** The term adds to WM-229's knowledge and motivating terms and WM-240's adaptation, which stay as they are. The weight makes a squad keep the shape it knows: a club changes formation when another's `s` is higher by more than the familiarity it would give up. At full familiarity the term is worth WM-229's knowledge term, about 2.5 points a season by WM-231's reference, so the 20% a club's other known formations start below its preferred is worth about 0.5.

### WM-255: The formation against the opponent
- **Value:** at the kick-off of a league or cup match an AI club with no stored lineup chooses again among the formation lineups WM-228 lets it choose from, with its opponent in view. The opponent is read through its own auto-lineup (WM-228, without this rule), never through the lineup it will field: at the user's club too, whose stored lineup the AI does not see. Each lineup's score is WM-228's, `s` plus WM-254's familiarity weight, plus three terms; the highest is fielded, ties to the first in `FORMATION_IDS` order. (1) Cover: `0.04 × gap × shape × temper`. `gap` is the opponent's auto-lineup's `s` less the club's highest `s` among those lineups, divided by 0.12 and held within −1…1. `shape` is the formation's defenders (the DF slots, the libero included) plus half its DM slots, less 4.5, divided by 1.5 and held within −1…1: among WM-18's, from −1 (three defenders and no DM) to 1/3 (five defenders, or four and two DM). `temper = 1 − 0.5 × sign(gap) × bold`, with `bold` the sum of the manager's tempo, pressing and line height (WM-234), each less 3, divided by 4 and held within −1…1, 0 with no manager: a bold manager covers half as much against a stronger side and opens up half as much again against a weaker one. (2) Matchup: `0.5 × (1 + 0.25 × z_R) × (T_own − T_opponent)`, with `T` the two lean gains of WM-232 at kick-off between that lineup and the opponent's auto-lineup, with no live factor, `ball̄`, `mark̄` and the keeper's mean taken over the two sides' auto-lineups, and `z_R` the manager's game reading (WM-234), 0 with no manager. (3) Preferred: 0.01 on the manager's preferred formation (WM-227). A manager who knows one formation plays it. The user's club chooses by this rule too while he leaves the tactics to his manager (WM-257). The season's means (WM-17), the market's lineups, the friendlies and the user's auto-pick keep WM-228's choice; a run of Simulate to uses this rule while the tactics are left to the manager (WM-259). The pre-match page's probable eleven of an AI club is this rule's against its next league opponent. `WM255 = { cover: 0.04, gap: 0.12, back: 4.5, backSpan: 1.5, holding: 0.5, temper: 0.5, boldSpan: 4, matchup: 0.5, reading: 0.25, preferred: 0.01 }`
- **Unit:** log-strength units (`s`, WM-17)
- **Mechanic:** `opponent-formation`, `auto-lineup`, `formations`
- **Used by:** `commands.ts`, `cups.ts`, `delegation.ts`, `index.ts` and 3 more
- **Rationale:** a coach who knows several formations uses them to answer the opponent (DEC-117).

## 42. A keeper lost during a match

### WM-256: A keeper lost during a match
- **Value:** when the place that holds a side's keeper's slot is left empty during a match, by an injury that brings nobody on (WM-161) or by a sending-off (WM-169), the side fills it at once, in the same action. A side whose changes are its manager's (the AI's, and the user's side in a match he does not follow), with fewer than 3 substitutions made and a goalkeeper on its bench, brings on the bench goalkeeper with the best WM-162 value for the slot for the lowest-rated outfield clone of its line with the most clones (ties to the more forward line, then the lower place): the goalkeeper takes the keeper's slot in that clone's place, and the empty place takes that clone's slot. Otherwise the outfield clone on the pitch with the highest mark value in the keeper's slot (WM-152: his goalkeeping phase × his proficiency there) moves into goal, ties to the lower-rated, then the lower place: his place takes the keeper's slot and the empty place takes his. The side plays a clone short in the line he left, its covers recomputed (WM-151), and the clone in goal plays WM-155's keeper's term with his own value. A goalkeeper who later comes on in an outfield place while an outfield clone holds the keeper's slot takes the keeper's slot, and the outfield clone takes his place's slot. In the user's followed match the move is made at once and shown at the stop (WM-160), where the user may swap any two places or bring a clone on; play never restarts with the keeper's slot on an empty place: the move is made again then. A save is resolved only with a clone in the keeper's slot
- **Unit:** clones in the keeper's slot (1 at every minute of a match)
- **Mechanic:** `keeper-lost`
- **Used by:** `chain.ts`, `match-view.ts`, `match.ts`, `views.ts`
- **Rationale:** the Laws of the Game let any player change places with the goalkeeper at a stoppage, and a team that loses its keeper puts an outfield player in goal at once; with a change left and a keeper on the bench a manager sends him on for an outfield player.

## 43. The user's manager choosing for him

### WM-257: The user's delegation
- **Value:** the user may leave three parts of his club to his manager (WM-233), each with its own switch, all off at New Career. **Lineup:** the eleven and the bench, chosen as an AI club's manager chooses them in the formation the club holds: WM-24's assignment under the lineup policy the user stored with the switch (WM-313), balanced by default, which is WM-75's rotation (a clone under condition 70 rested while 11 others can play) and WM-230's bonus of 6 for a clone aged 21 or less under the manager's developing, for the competition of the match, and WM-180's bench of 7; with the captains not delegated, the user's captains keep their places as WM-194 says and his takers' lists stay as they are. **Captains and takers:** WM-194's auto-pick, the 3 starters highest on current leadership, and WM-173's, each list the 3 outfield starters highest on its attribute plus the offset of their class, on the eleven that plays. **Tactics:** the formation is the one an AI club's manager chooses for the same match, by the same function: WM-255's choice against the opponent at a league or cup match, WM-228's at a friendly, both among the formations he knows and with the squad's familiarity weighed (WM-254), against the means an AI club's formation reads in that competition (the division's WM-17 means at a league match, the mean of those of the cup's divisions at a cup match, WM-131, the means of the clubs' 4-4-2 lineups at a friendly), the user's eleven carried onto it when the lineup is his; the sliders are WM-57's on the eleven that plays against his division's slider means, shifted by the manager's style (WM-234). The manager chooses after every command the engine accepts in the summer window, on matchdays and in the winter window, for the next league match of the user's club, the formation being the friendly's on the day of a friendly still to play, and at the kick-off of every league match, cup match and friendly of the user's club, on that day's condition, injuries and suspensions; with fewer than 11 clones able to play he leaves the eleven and the formation as they are, and against an opponent with fewer than 11, which WM-185 completes at the kick-off, the formation is WM-228's until then. The formation he makes the club kick off in is the one its familiarity counts (WM-254). While a part is on, the command that would change it is rejected `delegated`: `set-lineup` for the lineup, except one that keeps the held eleven and bench and changes only the captains while the captains are the user's, `set-formation` and `set-tactics` for the tactics, `set-takers` for the captains and takers; the auto-pick stays accepted, and the manager then chooses the delegated parts again. In a followed match the user's changes at a stop (WM-161) and the clone in goal for a lost keeper (WM-256) apply to that match, and the switches cannot change until it ends. Switching a part off leaves it as the manager last chose it, and the user's commands change it again. A save keeps the switches; an older save resumes with all 3 off. A run of Simulate to leaves to the manager the parts chosen for that run and no other (WM-259), without changing the switches
- **Unit:** switches per club
- **Mechanic:** `user-delegation`
- **Used by:** `commands.ts`, `cups.ts`, `delegation.ts`, `friendlies.ts` and 8 more
- **Rationale:** The manager chooses by the rules that already choose for an AI club (WM-24, WM-75, WM-180, WM-194, WM-173, WM-228, WM-255, WM-57), so a user who delegates a part plays it as the AI clubs do and the balance bands measured on them hold for him. The choice is made at each kick-off because condition, injuries and suspensions change between commands and the match; it is made after every command too so that the screens show the choice that will play.

## 44. Withdrawn offers

### WM-258: AI withdrawals
- **Value:** as each window day before the deadline day advances, before WM-111's renewals and WM-109's openings, every open purchase and free-agent signing whose buyer is an AI club (the user's club under the harness, WM-114), oldest first, not agreed and waiting for its seller's replacement (WM-99), is withdrawn on either side's turn, closing `walked-away`, when (1) its need is gone: the club has completed in this window a purchase or a signing of another clone of the role of the clone in talks, and the need the talks serve (WM-109) no longer holds: a role minimum (WM-41: 2 GK, 6 DEF, 6 MID, 4 FW) met by its eligible clones of that role, its pending departures left out and its pending arrivals counted; the squad minimum of 22 met the same way; a seller's replacement (need (0)) with no sale of the club's clone of that role still waiting for it; an upgrade whose starter no longer starts in the club's lineup; a bench target (need (4)) whose clone no longer beats the club's bench cover, read with the clones of its older open bench bids, by 8 points in a lineup slot where he does not exceed the starter, and exceeds no starter (by that signing alone before); or (2) its fee, the fee agreed once personal terms are open and else the buyer's last offer, is above the club's budget less the fees committed to its pending arrivals (WM-245), the budget WM-99's `insufficient-budget` reads, with the budget at 0 or above (below it WM-90 ends the purchase `budget-negative` as before); a purchase of the user's clone whose fee is agreed is left out of (2), since its buyer asks him to wait for the money (WM-311). Each negotiation is checked once a window day; a renewal is never withdrawn. A withdrawal closes the talks as a walk-away does (WM-99): the pair counts as failed for the window (WM-109), and a sale of the user's clone whose fee was agreed is told as having fallen through (WM-113); a bargain bid (WM-109's need (5)) has no need a signing fills, so only (2) withdraws it
- **Unit:** negotiations; Cr (k)
- **Mechanic:** `ai-withdrawal`
- **Used by:** `ai/market.ts`, `negotiation.ts`
- **Rationale:** a club does not keep bidding for a clone whose place another signing has filled, or for a fee its budget no longer covers; the second check reads the same budget as the command check that would refuse the fee at completion.

## 45. The user's manager during a simulation

### WM-259: What the user's manager does during a simulation
- **Value:** a run of Simulate to carries 4 choices of the user's, which hold for that run alone: **starters and bench**, **captains and takers**, **formation and style** (the 3 parts of WM-257) and **bids and talks**. In the app the first 3 start on and the fourth off, and the last choice is remembered. With starters and bench on, the run also carries a lineup policy (WM-313), which starts from the career's stored one until the user first chooses one here, and from then on from the last chosen here; it leaves the career's stored policy as it is. **The parts:** during the run the manager chooses exactly the parts left to him, whatever the switches of WM-257 say, and the user's own choice plays in the others. At the end of the run each part he chose goes back to what the user held at its start, the eleven carried onto the formation when only one of the two goes back; the place of a clone who left or cannot play is filled by WM-24, and a part the switches of WM-257 always leave to the manager stays as he last chose it. **Bids and talks off:** the run stops on each decision. **Bids and talks on:** the user's manager (WM-233) answers for the club whatever would wait for the user, by the rules WM-114 gives the user's club under the harness. *Bids:* each bid for a clone of the club is answered by WM-93 against WM-94's reservation price, with the draws of an AI seller, all the bids for one clone together, in the day's step or the matchday's in which an AI club would answer. *Renewals:* on day 1 of each window the run passes he opens WM-111's renewals, and he answers a clone's counter by WM-110 and WM-111. *Talks the user opened* as the buyer go on by WM-110; the fee limit of a purchase is W with a rating gain of 0, and a fee agreed with no wage offered yet gets WM-110's first wage offer. On a deadline day each side keeps WM-91's 3 answers. *Squad:* with fewer than 11 clones able to play he takes WM-185's choice; a squad outside WM-41 on the summer window's last day gets WM-42's upkeep, and the day passes even if a minimum is still unmet, as for an AI club. *The Accord's sale order* (WM-241) sells the clone the user chose, or with none chosen the most valuable. *The youth draft:* each pick is the one WM-38 gives an AI club. He opens no purchase, signing or pre-contract, and the user's transfer list (WM-95) stays as the user set it. Such a run stops for its target, the season's summary, the pick of the next manager (WM-233), an offer to manage a club (WM-134, WM-135), the season-1 draft (WM-16) and the user's own Stop. The career keeps a report of a run with at least one of the 4 on: the bids he accepted, refused or asked more for, the contracts agreed or not, the youth picks, the signings and the forced sales, the loan talks he answered (a clone of the club lent, refused, not agreed or agreed and fallen through, with the borrower and the share of the wage, and the loans the user had asked for as they ended), and the number of matches he picked the side for. A new run replaces it, and it ends with the first window day or match the user plays himself
- **Unit:** decisions of the user's club
- **Mechanic:** `season-autopilot`
- **Used by:** `accord.ts`, `ai/transfers.ts`, `api.ts`, `autopilot.ts` and 10 more
- **Rationale:** The AI clubs' rules already answer every one of these decisions, and the balance bands are measured with the user's club under them (WM-114), so a season on autopilot is played as the AI clubs play theirs. The draws are those of an AI club, so a run on one seed gives the same season again (P4).

## 46. The day of the cup match

### WM-262: The day of the user's cup match
- **Value:** when the user's club plays a cup match on a cup date (WM-136), the career stops on a day of its own, 1 stop a date: the league matchday is played and its clones have had the first half-week's recovery (WM-132), or the whole week's before a continental final (WM-264); the opponent is drawn; he picks lineup and tactics (WM-263) and watches the match or plays it for the result only, as a league match. A Liga Prima club in a continental cup has at most 13 such days a season, a Liga Secunda club at most 6. When the date is played the matchday closes: the second half-week's recovery, the league's and the cup's money, the Accord, the values, the development, the moments, the talks and the news, once a matchday, in that order. With no cup match of his club on the date, with no club (WM-135), and for the harness's club (WM-114), there is no stop and the date is played with its matchday
- **Unit:** stops per cup date
- **Mechanic:** `cup-day`
- **Used by:** `ageing.ts`, `career.ts`, `commands.ts`, `cups.ts` and 7 more
- **Rationale:** The day belongs to its matchday, so offers are answered and the newspaper comes out once a matchday, after the cup date, as before.

### WM-263: The lineup of the cup match
- **Value:** the user's club has 1 lineup, with its captains, takers' lists and sliders, for the league and the cups. On the day of its cup match (WM-262) the checks and the automatic fills are those of a league matchday (WM-24, WM-173, WM-180, WM-194), with the suspensions of the cup (WM-179) read in place of the league's, Sunday's injuries and the condition of that day: a starter injured, or suspended in the cup, gives his slot as before a league match. With fewer than 11 clones available for the cup the user signs the missing ones by the decision he has before a league match (WM-185). The parts he leaves to his manager (WM-257) are chosen for the cup match. No lineup is set aside: the one he leaves after the cup match is the one he finds for the league
- **Unit:** lineups per club
- **Mechanic:** `cup-day-lineup`
- **Used by:** none
- **Rationale:** the user alone changes the user's lineup; a cup match works as a league match.

### WM-264: The week of the finals
- **Value:** after matchday 38, a Sunday, the league cups' finals are played on the Wednesday and the 2 continental finals on the Sunday after it (WM-136). A club in its league cup's final recovers half a week before it and half a week after it (WM-132); every other club recovers the whole week, so both continental finalists have recovered a week when they play. Injuries are counted in league matchdays (WM-32, WM-33), so none gets shorter between matchday 38 and the continental finals, and no training injury is drawn (WM-30). Matchday 38 closes once, after the last of its dates: the money of the three is in the season's books before the summary (WM-133), their experience converts in one development step (WM-74), and a cup won in either final is a moment of matchday 38. One club may play both finals. A final already played on another date stays with its winner and its date, and its cup draws no other
- **Unit:** days; finals
- **Mechanic:** `finals-week`
- **Used by:** `cups.ts`, `moments.ts`, `season.ts`
- **Rationale:** The days between the two finals keep a club in both from playing them together.

## 47. Loans

### WM-270: Loans
- **Value:** A club (the owner) may lend an eligible clone (aged 16 or more, WM-39) under contract or on a youth agreement (WM-86) to another club (the borrower) until the end of the season in which the loan is agreed, in the summer or the winter window (WM-271); his contract or youth agreement, which runs at least to that season's end as every club clone's does, stays as it is; there is no fee and no option to buy. While on loan the clone is the borrower's: he plays and grows there (WM-69…WM-74), the borrower picks him like any clone of its squad, and he counts in the borrower's 22–32 and role minimums and, as a pending arrival does, against his owner's 32 (WM-41). Each matchday the borrower pays the share of his wage agreed in the loan, `round(wage × share / 100)` with a share of 0, 25, 50, 75 or 100%, and the owner pays the rest (WM-87). The loan is the clone's one loan of the season (WM-92): it signs him at the borrower as an arrival (WM-195: his matches there counted from 0; WM-254: the borrower's familiarity moved), and no club may lend a clone already lent this season, nor buy one who joined a club this season but for the next one (WM-92). While he is on loan his owner may renew him (WM-98), and any club, his borrower included, may buy him from his owner by the ordinary purchase (a fee with the owner, then his personal terms, WM-92); if his contract ends this season, any club but his owner may open a pre-contract with him (WM-253); no club may lend him again. The loan runs to its end whatever is agreed (unless the borrower ends it early: the user's club or an AI club): the purchase is a pending transfer for the next season's summer window (WM-245), so the clone, his shirt and the split of his wage stay as they are, he returns to his owner at the rollover and moves to the buyer as that window opens. While the loan runs he counts once among the borrower's clones (WM-41), now as one of its squad and after the return as a pending arrival when his buyer is his borrower, and his agreed wage enters his buyer's next-season bill alone; the owner cannot recall him; the borrower cannot lend him on, sell him, list him (WM-95), release him (WM-88), so his card at the borrower quotes no release cost, or renew him; WM-42's upkeep and WM-241's sale order pass over him. The borrower, the user's club or an AI club, may end the loan early: the user's club in the summer or winter window, on a matchday or on a cup day, and an AI club on the winter window's first day when the clone is neither a starter nor a slot's bench cover of its lineup, under the same minimums and budget and unless it has an open or agreed purchase of him. It pays the owner its share of the wage for every league matchday left to be paid (38 in either window, 19 in the winter window, and from the next matchday on a matchday or a cup day, a cup day paying the matchday before it), on the fees ledger lines, and the clone returns to his owner at once with his count of matches there as it stood when he left, a shirt, no loan and a `loan-return` item of the window or matchday; the owner then pays his whole wage each matchday. The user is told when an AI borrower returns one of his clones (WM-276). The command fails `wrong-phase` in the draft and at the season-end summary, `invalid-command` for a malformed clone, `unknown-clone`, `not-on-loan-here` for a clone not on loan at the user's club, `release-not-allowed` when an eligible loanee would leave the borrower below 22 eligible clones or a role minimum, its pending departures already gone, and `insufficient-budget` when the cost is above 0 and above the borrower's budget; at the user's club as borrower the card's loan block carries `endCostK` and `endRefusal` (WM-87). A purchase agreed with his owner goes on as it was and, for a clone who joined a club this season, remains a pending transfer for next season's summer window. At the rollover, after the ended season's news is closed (WM-113) and before retirements and contract expiry (WM-89), every loan ends: the clone returns to his owner with his count of matches there as it stood when he left, no shirt until WM-147 numbers the squad, and a `loan-return` item (WM-276); a retirement, an expiry or a pre-contract then finds him at his owner. So, in an AI club's plan for the next season (WM-108's next-season wage bill, WM-253's pre-contract pick), a clone on loan at it leaves it and a clone it lent returns to it. A club under WM-114's AI rule, the user's club in the harness included, lends and borrows as an AI club (WM-274, WM-275)
- **Unit:** share of the wage paid by the borrower (0, 25, 50, 75 or 100%); loan length (to the end of the season agreed in)
- **Mechanic:** `loans`
- **Used by:** `accord.ts`, `ai/loans.ts`, `ai/market.ts`, `club-index.ts` and 12 more
- **Rationale:** Loans are common in real football: big-five clubs held 2.62 loanees each a season over 2009/10–2013/14 and 3.09 over 2014/15–2018/19 [S44], and on 1 March 2023 9.5% of the players of 75 leagues were on loan [S46]. After a loan 29.6% of players returned to their owner, 27% were loaned again and 43.4% were transferred [S44]; in the game every loan ends with the return, and a sale or another loan may follow from the next window.

### WM-271: Loan negotiation
- **Value:** A loan negotiation (kind `loan`) runs in the windows only, between the borrower (its buyer) and the owner (its seller), then the clone. The borrower opens it with an offer of a share of 0, 25, 50, 75 or 100%, the part of the wage it will pay (`open-negotiation` with `loanShare`); the owner answers when the next window day begins, or at once in the deadline day's rounds (WM-91), by WM-272: a yes, a counter at a higher share, or the end of the talks (`rejected`); the borrower answers a counter by accepting it, by a new offer at a higher share (`counter` with `loanShare`; an offer at or above the owner's last counter is agreed at its share) or by walking away; the borrower makes at most 3 offers. As an AI owner agrees, or the user's club accepts an AI owner's counter, the clone answers at once by WM-273: he refuses (`refused`, with his main reason) or joins; an AI owner answers every loan offer waiting for it for one clone together, and of those it agrees he joins the club he scores highest (WM-273, ties to the earlier talk). The user's club as the owner may agree several loans of one clone: each stays agreed at its share (`loan.agreed`, the clone's turn) and he answers them together before the other talks of the next window day's step, or as the deadline day closes; he refuses the clubs under WM-273's bar and joins the highest of the others, and when that loan fails a check of completion he takes the next. A loan agreed during a day's step waits for the next. The loan completes after the checks of completion: `budget-negative` (a share above 0 with the borrower's budget below 0) and `seller-minimum` when the loan would leave the owner below 22 eligible clones or a WM-41 role minimum, its pending departures and loans out counted; at 32 the loan waits for a place in the borrower's squad (WM-41); a failed check ends the talks with its reason. The user's club answers an AI club's loan offer for one of its clones as it answers a bid (a decision): `accept`, `counter` with a share above the offer, or `walk-away`, which ends the talks `rejected`; an AI borrower accepts a counter whose part of the wage × 38 fits its wage room (WM-108) and walks away from any other. A loan negotiation counts among its club's open purchase and free-agent negotiations (at most 3 for an AI club and 6 for the user's, WM-92); it opens for a clone with no pending transfer (WM-245) whose every other open negotiation is another club's loan or purchase, none agreed and waiting (WM-92); an owner gives each of its loan requests for one clone its own answer, and the first loan that completes or waits for a place ends the others `lent` (WM-93); leaving a window's deadline day closes it `deadline`; WM-258's withdrawals pass it over. `open-negotiation` with `loanShare` fails with the first reason that applies: `window-closed`, `unknown-clone`, `own-clone` (a clone of the buyer's club, or one it lent), `not-loanable` (a free agent), `academy` (a clone aged 15 or less, WM-39, as for a purchase), `on-loan` (a clone on loan), `clone-in-talks`, `lent-this-season` (a clone already lent this season), `negotiation-limit`, `invalid-amount` (a share other than 0, 25, 50, 75 or 100), `budget-negative`; a `counter` with `loanShare`, the owner's or the borrower's, fails `invalid-amount` unless its share is one of the five and above the borrower's last offer; WM-99's other reasons apply to a loan negotiation's commands as to a purchase's. `on-loan` also rejects a second loan of a clone on loan and a purchase of him without a fee; a purchase with a fee opens with his owner as seller and a pre-contract opens with any club but his owner, his borrower included; his borrower's renewal, `release-clone` and `set-listed` are refused. Under WM-114's AI rule and on autopilot (WM-259) the user's club answers a loan offer by WM-272
- **Unit:** share of the wage (5 levels); borrower's offers (≤ 3); rejection reasons (2 new: `not-loanable`, `on-loan`)
- **Mechanic:** `loans`, `negotiation`
- **Used by:** `ai/market.ts`, `commands.ts`, `negotiation.ts`, `types.ts` and 2 more
- **Rationale:** The share is the loan's one term in the game, so the borrower names it; three offers bound the talks as WM-97 bounds personal terms. The clone answers as the owner agrees because a loan opens no personal terms: his wage stays the contract's.

### WM-272: The owner's loan answer
- **Value:** An AI owner answers the borrower's offer of a share `s` with one uniform draw `u` from stream(seed, 'loan-answer', season, period, borrower, clone, round): with `L = −0.6 + place + age + 0.6 × (s − 50) / 25 + listed + money` and `p = 1 / (1 + exp(−L))` it agrees when `u < p`; it ends the talks (`rejected`) when `u < p + (1 − p) × 0.25`; otherwise it counters at the lowest share above `s` whose `p` is at least 0.5, and ends the talks when no share is. `place` is −3.5 for a starter of the owner's current auto-lineup, −1.0 for a lineup slot's bench cover (the best eligible non-starter there) and 0 otherwise; for the user's club and AI clubs alike, a clone on the owner's loan list reads `place` 0 whatever his place in the auto-lineup, so the listed figures below hold for him and the bench-cover and starter figures are an unlisted clone's; `age` is +0.8 for a clone aged 21 or under, +0.4 at 22 or 23 and 0 from 24; `listed` is +1.0 for a clone on the owner's loan list (WM-274), the negotiation being answered not taking him off it; `money` is `0.4 × (s − 50) / 25` when the owner's budget is below 0 or 38 × its wage bill exceeds WM-108's wage share of its expected revenue (WM-94's money condition), else 0. It agrees to an offer at or above its last counter with no draw; after the borrower's 3rd offer it agrees when `u < p` and otherwise ends the talks; it ends them with no draw (`seller-minimum`) when the loan would leave it below 22 eligible clones or a WM-41 role minimum. At shares 0, 25, 50, 75 and 100 `p` is 0.50, 0.65, 0.77, 0.86 and 0.92 for a listed non-starter aged 21 or under; 0.31, 0.45, 0.60, 0.73 and 0.83 for a listed non-starter aged 24 or more; 0.14, 0.23, 0.35, 0.50 and 0.65 for an unlisted one; 0.06, 0.10, 0.17, 0.27 and 0.40 for an unlisted bench cover aged 24 or more; and at most 0.05 for a starter aged 24 or more, 0.11 aged 21 or under
- **Unit:** probabilities of a draw; logit points
- **Mechanic:** `loans`
- **Used by:** `ai/loans.ts`, `index.ts`, `negotiation.ts`
- **Rationale:** No source gives clubs' answers to loan offers, so the curve's shape follows the design and its size the loans it yields against the real count of loans per club and share of loanees aged 21 or under (WM-277): 27.9% of the loanees of 75 leagues were 21 or under in 2023 [S46], and big-five loanees averaged 24.6 years over 2009/10–2018/19 [S44]. An owner short of money cares more for the share because the share is the wage it saves.

### WM-273: The clone's loan answer
- **Value:** As the owner agrees, the clone scores the loan by WM-97's parts with no wage term, his wage being the contract's: `S = place + level + past + taste − 0.25`, with `place` (his place at the borrower against his place at his owner), `past` and `taste` as in WM-97 and `N_talks` from the `'negotiation'` stream, and the loan's own level, `level = 0.5 × clamp(1 + z, 0, 2) × 0.8 × (the borrower's popularity − his owner's) / 51` at every age, with no λ or tier part and none of WM-97's level age weights; WM-97's idle applies to the loan, his place at his owner counting × (1 − idle) (0 stays 0 for a clone on his club's loan list) and a negative level multiplied by 1 − 0.75 × idle in his score and in a club's chance alike, and a clone on his club's loan list reads idle 1 in the level of both (his club told him he will not play); he refuses when `S < −0.5`, naming as his main reason the most negative of place, level and taste (`stay` for the taste, and when none is negative), and otherwise joins. For the user's club and AI clubs alike, a clone on his own club's loan list reads his place at his owner as 0, neither starter nor bench cover, in his score and in a club's chance that he joins, his club having said it does not count on him. A club's chance that he joins is `Φ((place + level + past − 0.25 + 0.5) / σ)` at `z = 0` with no taste, σ as in WM-97. At `z = 0` a clone aged 23 or under who is no starter or cover at his owner refuses a loan with no place at a club as popular as his own 33% of the time, at one 51 popularity points below 60% and at one 102 points below 83%; offered a starting place he refuses an equal club almost never, one 102 points below 10% of the time and one 204 points below 53%; on his club's loan list the four last are 40%, 47%, 1% and 2%
- **Unit:** score points (refusal below −0.5); the level's age weight (0.8 at every age)
- **Mechanic:** `loans`, `personal-terms`
- **Used by:** `ai/loans.ts`, `ai/market.ts`, `index.ts`, `negotiation.ts`
- **Rationale:** A loan pays him his own wage, so the wage term goes; with it goes the wage's pull toward a move, and a bar of −0.5 in place of −1 makes the place at the borrower decide, as the design asks. Real loans went to a club of a lower level 63.5% of the time, of the same level 20.9% and of a higher one 15.5% [S46]. A clone idle at his club, and one his club put on the loan list, accepts a less popular borrower more readily (WM-97).

### WM-274: Loan lists
- **Value:** An AI club's loan list is every eligible clone of its squad who does not start in its current auto-lineup and is either aged 18 or under, on a youth agreement (WM-86) or a contract of any length, his contract's last season included, or aged 19 or more under a professional contract running beyond the current season and either of a role holding more eligible clones than WM-15's quota or, whatever his role's count, unused: not a lineup slot's bench cover (the best eligible non-starter there, WM-272), who is not on loan, was not lent this season, is in no negotiation but other clubs' loans and purchases with none agreed and waiting (WM-92) and has no pending transfer (WM-245), and whose loan would leave the club at 22 eligible clones and every WM-41 role minimum, its pending departures and loans out counted; the list is read from the world as it stands and is not stored; the Market and the card go on showing a clone in open talks as for loan until a deal is agreed. Of these clones it lists the strongest by slot value in their main position, ties to the lower clone id, and never more than 4 counting the clones it has lent. The user's club lists for loan the clones the user lists: `set-loan-listed` lists or unlists one of the user's clones, rejected, in this order, `invalid-command` (an id that is not an integer or a flag that is not a boolean), `unknown-clone`, `not-your-clone` (another club's clone, a free agent or a clone the user lent), `academy` (a clone aged 15 or less, WM-39), `on-loan` (a clone the user borrowed) and `lent-this-season` (a clone already lent this season); a loan listing lasts until it is removed, the clone leaves the club or is lent, or the user leaves the club, and it is part of the world. AI clubs ask on loan only for clones on a loan list (WM-275); the user may offer for any clone of another club
- **Unit:** listing conditions (age 18 or under on any contract; older, a contract beyond the season and a role above WM-15's quota or no bench cover's place); set-loan-listed rejection reasons (6)
- **Mechanic:** `loans`, `transfer-list`
- **Used by:** `ai/loan-standing.ts`, `ai/loans.ts`, `ai/market.ts`, `commands.ts` and 7 more
- **Rationale:** A surplus clone aged 19 or more in his contract's last season would return to an owner about to lose him, so an AI club lends none. A clone aged 18 or under is lent on a youth agreement or in his contract's last season too, as real clubs lend the young players they train: FIFA exempts from its cap on international loans the players loaned before the end of the season in which they turn 21 and trained at the club [S47], and the 29 players a Serie A club loaned out in 2020/21 counted its youth players [S49].

### WM-275: AI loans in
- **Value:** On each window day before the deadline, and in each wave of the deadline day (WM-91), an AI club whose turn opens no negotiation by WM-109 may open one loan negotiation instead, from season 1, for the first need it can serve; on a day before the deadline day a club whose turn opened one may still open a loan for need (4) alone. The needs: (1) a starter: a clone on another club's loan list (WM-274, the user's included) whose slot value in the slot of one of its two weakest starters exceeds that starter's by at least 8 points; (2) bench cover: one whose slot value beats its bench cover in one of its lineup slots by at least 8 points, as in WM-109's need (4); (3) depth: one of a role of which the club holds fewer clones than WM-15's quota, counting its eligible clones, its loans out, its pending arrivals and the clones its open purchase, signing and loan talks are for, less its pending departures; (4) a young reserve: one aged 25 or under who would be the first reserve of his role, his slot value in his main position above that of each of the club's non-starters of the role; in needs (1) and (2) it takes the largest gain, in need (3) the highest current slot value in the clone's main position, and in need (4) the clone the fewest AI clubs have asked for in the window, then the nearest in slot value to its best non-starter of the role, ties to the lower clone id. At most 3 AI clubs ask for a clone in one window, whatever the need, their ended talks counted, and a club with 4 loanees and open loan talks together asks for none. It asks for a candidate other clubs hold loan or purchase talks for, by WM-92's test. It skips a candidate it holds talks for itself, one a loan negotiation between the two clubs for him ended earlier in the same window, one whose chance of joining (WM-273) is under 0.35 for a starter or a young reserve or 0.5 for cover or depth, and one for whom no share fits: it offers the lowest share whose owner's yes, as WM-272 gives it with no draw, is at least 0.6 and whose part of his wage × 38 fits its wage room (WM-108), a share of 0 alone with its budget below 0. It holds fewer than 3 open negotiations (WM-92) and fewer than 32 eligible clones with its pending arrivals and loans out (WM-41). The card of a clone the user lists for loan, with no loan talk for him in the window, says how he stands by these same conditions, read for every AI club with him as the only candidate: the number of clubs with a need he serves, whose join bar and share he passes; with none, that no club has such a need, or that the join bar, the share or both stop every club that has; before them, that no window is open, or that the user's squad could not lend him (WM-41)
- **Unit:** slot-value points (8); clones of a role (WM-15's quota); join-chance bars (0.35, 0.5); owner's-yes bar 0.6; clubs a clone a window (3); loanees a club (4); age (25)
- **Mechanic:** `loans`
- **Used by:** `ai/loan-standing.ts`, `ai/loans.ts`, `ai/market.ts`, `index.ts` and 5 more
- **Rationale:** The needs and the gain of 8 are WM-109's, so a club borrows where it would have bought; it borrows on a turn that opens no purchase or signing, and from season 1, since a loan costs no fee. Its share is the lowest it judges likely to pass, which no club knows for sure (WM-272); the bar of 0.6 and the join bars are set by the measure of WM-277. The loan for need (4) may follow a purchase of the same day, since from season 2 a purchase took the turn on 51 to 58% of the club-days.

### WM-276: Loan news and record
- **Value:** A completed loan is a transfer-news item `loan` (WM-113) with the window, the day, the clone, the owner as the club left, the borrower as the club joined, fee 0, his wage, length 0 and the share; his return is a `loan-return` item at the rollover (window `rollover`, day 0) from the borrower to the owner, with the share; an early return by the borrower, the user's club or an AI club, is a `loan-return` item of the window (`summer` or `winter`, the window's day) or of the matchday (`season`, the matchday about to be played, on a matchday or a cup day), with the share; both are moves the transfers keep, and a kept move holds an eighth value, `loan` or `return`, on a loan's or a return's move alone. Each answer of the other side that ends or completes a loan negotiation the user's club opened as the borrower is an answer item of kind `loan` with the share: the owner ends the talks, the clone refuses with his main reason, a completion check fails, the deadline day ends, or the loan completes; a loan of one of the user's clones that his club agreed and that did not then happen (the clone refused or a completion check failed) is a `fell-through` item with the share, fee 0 and its end. As for a purchase, no answer or fell-through item is published when the harness plays the user's club (WM-114). The autopilot's report (WM-259) lists the club's loan talks as they end, with the other club and the share of the wage agreed, or last offered
- **Unit:** news items (2 new kinds)
- **Mechanic:** `loans`, `transfer-news`
- **Used by:** `index.ts`, `loans.ts`, `manager-report.ts`, `negotiation.ts` and 4 more
- **Rationale:** The feed tells where a clone went on loan and when he came back; the return is kept in the transfers so that a clone's chain of clubs stays whole on his card, and his season rows show the borrower, the club he played for. The user hears the end of his own loan talks as he hears the end of his purchases, and the refusal of a loan he agreed as he hears a sale that fell through.

### WM-277: Loan band
- **Value:** Loans per club per season, each completed loan counted once and averaged over all the world's clubs, between 1.5 and 5.0; of the loaned clones, the share aged 21 or under between 20% and 40%; printed and not judged: the share of loans to a club of lower popularity than the owner's, the share of the borrowers' league starts made by clones on loan, and the loans by share of the wage. Measured by `make balance SEASONS=100` (season 1 of the 20-club fixture) and on two seeds of the four-league world over 2 seasons
- **Unit:** loans per club per season; share of loaned clones
- **Mechanic:** `band-loans`
- **Used by:** `harness/bands.ts`, `harness/metrics.ts`, `harness/report.ts`
- **Rationale:** big-five clubs held from 2.3 to 3.31 loanees each a season from 2009/10 to 2018/19, from 1.69 in the Bundesliga to 4.87 in Serie A over the decade [S45], and 2.62 and then 3.09 over its two halves [S44]; on 1 March 2023 the 1,254 squads of 75 leagues held 3,178 loanees among 33,482 players, about 2.5 a squad [S46]; in 2020/21 big-five clubs took between 2.0 and 6.1 players on loan each [S49]. The band holds every decade mean of a league and the 75 leagues' mean, and fails a market where loans are too rare to matter or where every bench is lent out.

## 48. Boards, sackings and the empty bench

### WM-280: Board objectives
- **Value:** as the summer window opens (after the draft at New Career, after the youth draft in every later season), the board of every club, the user's included, sets the season's objectives, kept to the season's end whoever manages the club. At the season's review (WM-283) every club's board writes its last three final places in its league, latest first (`finishes`), a Liga Secunda place counting the Liga Prima's clubs plus the place, with or without a manager. **League:** the club's expected place `e` is its rank in its division by WM-17's club strength `s` of its opening lineup under its manager, or with neutral attributes when it has none (DEC-78), against its division's means (the strongest 1, ties to the lower club id); when the club has any finish, `e` becomes `0.5 × e + 0.5 × mean(finishes)` (`past`), each finish read for its present division: as stored in the Liga Prima, in the Liga Secunda minus the Liga Prima's clubs, at least 1; an old save without `finishes` reads the last three `history.seasons` tables for the club (the user's division's; the table's division is the one whose `champions` entry is its first club, tier 0 without `champions`); the demand is `d = e − (P − P̄) / 25`, with `P` the club's popularity (WM-104) and `P̄` its division's mean; the objective is the title (1st) when `d < 1.5`, the top 3 when `d < 3.5`, the top half (10th or better of 20) when `d < n / 2 + 0.5`, otherwise staying up (17th or better: n − 3); a club that stays in the same division tier has an objective at most one level higher than its previous season's (level number at least the previous less 1), lowering has no limit, and a club that changed tier or has no previous objectives has no limit. In the Liga Secunda the top 3 is promotion (WM-127) and staying up is staying in the world (WM-128); in a league without Liga Secunda (WM-248) the same places name no move. **Cup:** in a world with a league cup, the club's place `q` in its league, the Liga Prima's clubs first and each division by `s`, gives `q' = q − (P − P̄ₗ) / 25`, `P̄ₗ` the league's mean popularity; the objective is the semi-final when `q' < 2.5`, the quarter-final when `q' < 6.5`, and none otherwise; no continental objective. **Money:** at the season's end the budget is not below Cr 0 (WM-90) and WM-108's annual wage room is not below 0. The board keeps each club's `s`, as thousandths, for WM-281's expected points. `WM280 = { popularityPerPlace: 25, title: 1.5, top3: 3.5, cupSemi: 2.5, cupQuarter: 6.5, past: 0.5, seasons: 3 }`
- **Unit:** places; popularity points per place
- **Mechanic:** `board-objectives`
- **Used by:** `board.ts`, `lifecycle.ts`, `queries.ts`, `season.ts` and 3 more
- **Rationale:** A board expects the place its squad is worth, and a club whose fans and money are bigger than its squad expects more: 25 popularity points, about one star, move the demand by a place. The cup objective goes to the six clubs per league that a board would expect to go far; the others play it without one. Bookmakers' expectations, the measure the studies use for a club's expected result (van Ours [S61]), are not in the game; the squad's strength is what the game knows of a club's prospects, and the last three finishes keep one lucky season from demanding the title every year while the one-level rise lets a club climb gradually.

### WM-281: Board confidence
- **Value:** each board holds one confidence in its manager, a whole number 0–255 shown as a number out of 100, `round(C × 100 / 255)`. It starts at 160 at New Career and when a manager arrives (WM-285, WM-135, WM-233's pick of the next manager), and at each objectives day (WM-280) a manager kept on starts the season at `B = round(0.5 × C + 0.5 × 160)`, `C` the confidence after his last review (WM-283). After every league match of the club, `C = clamp(B + R + L + F + M, 0, 255)`: **results** `R = round(12 × f)`, with the form `f ← 0.8 × f + (points − xp)`, 0 at each objectives day and arrival, and `xp = 3 × p(win) + p(draw)` from WM-27's odds of `λ_home = 1.40 × e^{1.5 (s_home − s_away)}` and `λ_away = 1.12 × e^{1.5 (s_away − s_home)}`, the two clubs' objectives-day strengths; **place** `L = round(w × (−3 × max(0, g) + 2 × min(5, max(0, −g))))`, `g` the club's place less its league objective's place and `w` the share of its league matches played; **fans** `F = round(100 × (t − 1) × P / P̄)`, `t` WM-101's ticket form (its last 5 league matches) and `P / P̄` the club's popularity against its division's mean; **money** `M`: −20 while the budget is below Cr 0, −10 while the annual wage room is below 0. The form is kept in hundredths. `WM281 = { start: 160, carry: 0.5, formDecay: 0.8, results: 12, placeBelow: 3, placeAbove: 2, placeAboveCap: 5, fans: 100, budget: 20, wages: 10, slope: 1.5 }`
- **Unit:** confidence points, 0–255; points per match
- **Mechanic:** `board-confidence`
- **Used by:** `board.ts`, `commands.ts`, `queries.ts`, `types.ts` and 2 more
- **Rationale:** The studies find dismissals follow results below expectations and a low place (van Ours [S61], Wilson and Flint [S62]): the form term reads results against the strength-expected points, halving in about three matches, and the place term grows as the season goes on, so an early bad table weighs little and a late one much. A run of six defeats where the squad was expected 1.5 points a match takes about 60 points off; a club six places under its objective at the season's end loses 18.

### WM-282: Sacking during the season
- **Value:** after every league matchday but the last, after WM-281's confidence, a board whose manager has led the club in at least 10 league matches and whose confidence `C` is below its threshold `T` sacks him when one draw of `stream(seed, 'board-sack', season, matchday, club)` falls below `2.5 × ((T − C) / T)² × max(0, 1 − p / 10)`, `p` the points of the club's last 5 league matches. After a league win no manager is sacked. With no point in 5 matches the sacking is certain once `C` is under 37% of `T`. `T = clamp(130 − round((reputation − P) / 4), 90, 160)`, the manager's reputation (WM-284) against the club's popularity: a manager bigger than the club is given more time. The user's manager is judged by the same rule; a sacked user has no club (WM-134), and the club he leaves keeps neither his stored lineup nor his takers, so from its next match it plays the AI's lineup and takers as every AI club does (WM-24, WM-75, WM-173). The sacked coach clone goes free; the club plays with neutral attributes until its bench is filled (WM-285). `WM282 = { protect: 10, threshold: 130, patience: 4, low: 90, high: 160, peak: 2.5, recent: 5, safePoints: 10 }`
- **Unit:** league matches; confidence points; probability per matchday
- **Mechanic:** `board-sacking`
- **Used by:** `board.ts`, `commands.ts`, `events.ts`, `queries.ts` and 3 more
- **Rationale:** The constants are fitted to WM-287's bands, measured on the real leagues: about 0.4 sackings per top-flight club and season and more in the second tiers ([S55]–[S58], [S60]), half of them before the season's midpoint ([S59], [S60]), most with the club in the last third of its table ([S60], [S62]), most relegated clubs having sacked their manager during the season ([S60]). The last matchday is left to the season-end review (WM-283).

### WM-283: The season-end review
- **Value:** at the season's end, once the season is recorded (WM-148) and popularity has moved (WM-104, WM-242), every board reviews its manager. The league levels are the title, the top 3, the top half, staying up and below; the miss `m` is the level reached less the objective's (a club 12th against a top-half objective misses by 1; a negative miss beats it). Confidence moves by +20 when the objective is met, `+20 + 15 × (−m)` when it is beaten, `−25 × m` when missed, except that a miss of exactly 1 against the title (objective 0, reached 1) moves by `−8` (`titleClose`) in place of −25; +5 for a cup objective met and −10 for one missed; +50 for the Calix Victorum won, +30 for the Calix Bellatorum and +15 for the league cup; −10 for each money objective missed (WM-280). A manager whose club won a continental cup this season and was not relegated is not sacked at the review (`p` = 0). The board sacks a manager who has led the club in at least 10 league matches, as WM-282's sacking does (the user's club then dropping his lineup and takers), when one draw of `stream(seed, 'board-review', season, club)` falls below `p = min(0.95, max(f, C < T ? 0.9 × (T − C) / T : 0))`, `C` the confidence after the review, `T` WM-282's threshold and `f` 0.95 for a Liga Prima club relegated against an objective of the top half or higher, 0.8 for a miss of 3 levels or more, 0.6 for a miss of 2, 0 otherwise. A Liga Secunda club leaving the world (WM-128) is not reviewed: its manager goes free at the rollover (WM-224), the user is sacked there (WM-134). A manager kept starts the next season from his review's confidence (WM-281). `WM283 = { met: 20, beaten: 15, missed: 25, titleClose: -8, cupMet: 5, cupMissed: 10, money: 10, trophy: { league: 15, victorum: 50, bellatorum: 30 }, peak: 0.9, missTwo: 0.6, missThree: 0.8, relegated: 0.95, cap: 0.95 }`
- **Unit:** objective levels; confidence points; probability
- **Mechanic:** `board-review`
- **Used by:** `board.ts`, `events.ts`, `lifecycle.ts`, `queries.ts` and 3 more
- **Rationale:** an objective missed by far makes a sacking likely, relegation against a top-half objective makes it almost sure, and an objective met raises confidence for the next season; a title missed by a place or two costs little, so a season near the top is not treated as a failure. Managers who leave in the summer by consent are not modelled.

### WM-284: Reputation
- **Value:** the user's manager and every coach clone hold a reputation, a whole number 0–255 shown in stars (P7), starting at the midpoint of his legend's stars (WM-1's inverse, `starMidpoint`) when the clone is drawn (WM-222, WM-224) or picked (WM-233). At each season's end, after the review (WM-283), it moves by: a league title +12 in a Liga Prima or a league without Liga Secunda and +6 in a Liga Secunda; promotion +6; the league cup +6; a continental cup +12; the league objective beaten +4 a level, met +3, missed −4 a level; relegation or leaving the world −8; each sacking that season, during it or at the review, −6. A league result counts for the manager in charge at the season's end, a trophy for the manager WM-238 credits it to. Then every reputation moves toward its start by `round(0.15 × (start − reputation))`, and stays within 0–255. `WM284 = { titlePrima: 12, titleSecunda: 6, promotion: 6, leagueCup: 6, continental: 12, beaten: 4, met: 3, missed: 4, relegated: 8, sacked: 6, pull: 0.15 }`
- **Unit:** reputation points, 0–255
- **Mechanic:** `coach-reputation`
- **Used by:** `board.ts`, `lifecycle.ts`, `season.ts`, `types.ts` and 2 more
- **Rationale:** The pull toward the start keeps a reputation within about seven seasons' worth of results of the legend's; a manager who wins the Liga Prima and beats his objective every season settles about 100 points above his start.

### WM-285: The empty bench
- **Value:** a club with no manager plays with neutral attributes (DEC-78) and the AI's lineup, and offers its bench in each bench round: after every league matchday, after its sackings (WM-282); as each transfer-window day begins, summer and winter; and at the rollover, where WM-224 filled the benches, after the new coach clones are drawn. In a round each club with no manager, in WM-224's order (tier, then `rank`, then league), asks one candidate: the free coach clone, or the user while he has no club, whose reputation (WM-284) is nearest the club's popularity, ties to the higher reputation, then to the lower coach id, the user after the coach clones. A candidate the club asked for this bench, and a manager it sacked in this season or the one before, are not asked; the rollover's round asks coach clones only. A coach clone answers at once, yes when one draw of `stream(seed, 'bench', season, round, club)` falls below `clamp(0.95 − 0.01 × max(0, reputation − P), 0.3, 0.95)`, and is appointed (WM-240's adaptation 51; confidence 160, WM-281); the user's offer is a job offer he answers before the game goes on, as WM-135's: accepting makes the club his at once, declining sends the club to its next candidate in the next round. A window's first-day round comes after WM-135's draw and asks the user only while he holds no offer at all. Bench offers take ids from 1,000,000 up, one counter for the world. `WM285 = { accept: 0.95, perPoint: 0.01, floor: 0.3, offerBase: 1000000 }`
- **Unit:** clubs per round; probability; offer ids
- **Mechanic:** `empty-bench`
- **Used by:** `bench.ts`, `board.ts`, `commands.ts`, `events.ts` and 5 more
- **Rationale:** A coach far above the club is less willing to take it. The rollover's round leaves the user out because the youth draft runs before the summer window, and the summer window's first day asks him.

### WM-286: Sackings in the news and the record
- **Value:** every sacking emits `manager-sacked` with the club, the coach clone (none for the user's manager), the matchday (none at the review) and its reasons; the user's own also emits WM-134's `user-sacked`, now with the club, the matchday and the reasons. **Reasons**, for the sheet that tells the user why: during the season, each of WM-281's results, place, fans and money terms below 0, the most negative first; at the review, the league objective missed (the objective and the level reached), relegation, the cup objective missed and each money objective missed. History keeps every sacking: season, matchday or review, club, coach clone or the user, confidence, place and reasons. The newspaper reports every sacking in the user's league, his own as WM-134's lead, and "the board is worried" the first time in a season the user's board's confidence falls under `T + 20` (WM-282). `WM286 = { worried: 20 }`
- **Unit:** sackings; confidence points
- **Mechanic:** `board-news`
- **Used by:** `board.ts`, `events.ts`, `news.ts`, `press.ts` and 3 more
- **Rationale:** the screens draw the sheet from these reasons.

### WM-287: Board bands
- **Value:** over the long runs of the four-league world (`make balance-long WORLD=1`, 25 seasons, seeds 101 and 102): sackings during the season per club and season 0.25–0.55 in the Liga Prima and 0.34–0.90 in the Liga Secunda; 45–65% of them after a matchday of the season's first half (1–19); 55–90% with the club in the last third of its table (14th–20th) at the sacking; of the clubs finishing 18th–20th, 50–85% in the Liga Prima and 65–95% in the Liga Secunda with a sacking during that season; the mean time at the club of the managers sacked from season 6 on, in seasons of 38 league matches, 0.7–2.9 (a manager at his club at New Career counts his time from season 1, so the first five seasons would shorten it). The season-end review's sackings per club and season are reported beside them. `WM287 = { primaRate: [0.25, 0.55], secundaRate: [0.34, 0.90], firstHalf: [0.45, 0.65], lastThird: [0.55, 0.90], relegatedPrima: [0.50, 0.85], leavingSecunda: [0.65, 0.95], tenure: [0.7, 2.9] }`
- **Unit:** sackings per club-season; shares; seasons
- **Mechanic:** `band-boards`
- **Used by:** `harness/bands.ts`, `harness/long.ts`
- **Rationale:** the real leagues' figures, each band around the range the sources give. Sackings per club and season: top flights 0.33 (Premier League) to 0.48 (Serie A) over 2022–23 to 2024–25, single seasons 0.10–0.65 [S60], the LMA's Premier League 0.25 in 2014–15, 0.55 in 2015–16 and 0.45 in 2024–25 [S55] [S56] [S58]; second tiers 0.34 (Ligue 2) to 0.87 (Serie B) [S60], the Championship 0.83, 0.75 and 0.54 [S55] [S56] [S58].

## 49. Mentality, counter-attacks and one-on-ones

### WM-300: Mentality
- **Value:** the sixth slider of WM-53, `mentality`, 1 very defensive to 5 very attacking, 3 neutral; `d = level − 3`, the level the side plays at that action (WM-301). For a side at step `d`: its chance probability of WM-155 and WM-177 × `(1 + 0.07·d)`, beside WM-56's sliders; the share of its wide chances that are a headed cross (WM-184) × `(1 + 0.07·d)`; its corner rate on a contest won, WM-175's `k₁`, × `(1 + 0.07·d)`; the breaks the other side starts after a ball the side loses (WM-302) and the one-on-ones among the other side's ordinary chances in the FW line (WM-304) × `exp(0.47·d)`. By step 1…5 its chances read ×0.86, ×0.93, 1, ×1.07, ×1.14, and the breaks and one-on-ones it concedes ×0.39, ×0.63, 1, ×1.60, ×2.56. The slider moves no clone between the lines of the chain, adds no match load (WM-78), has no fit set (WM-54) and no injury term (WM-55). `WM300 = { own: 0.07, header: 0.07, corner: 0.07, conceded: 0.47 }`
- **Unit:** multipliers per slider step
- **Mechanic:** `mentality`, `sliders`
- **Used by:** `ai/sliders.ts`, `chain.ts`, `coach.ts`, `new-career.ts` and 3 more
- **Rationale:** DEC-130 (1a): the slider acts on the chances and the breaks, and the match page draws `d` more of the side's clones forward when it has the ball; moving clones between lines would change every line's contests and WM-17's strengths with no data to calibrate them. The 0.07 is a starting value that WM-58's band bounds: breaks and one-on-ones carry about 22% of the open-play goals, so at the design's step of 0.25 a side at 5 scores 14% more open-play goals in an even match and concedes 14% more, and at 1 scores 14% fewer and concedes 9% fewer.

### WM-301: The mentality a side plays
- **Value:** the user's club plays the level he sets in Tactics and at the stops of a match he follows; the game never moves it. An AI club, the user's club whose tactics he leaves to his manager (WM-257) or on autopilot (WM-259), and the harness's club with `userAi`, play the manager's rule: his level on the coach's mentality (WM-234; 3 with no manager or no level), plus the score's and the minute's term below, clamped to 1–5. The level is read at every action from the score and the minute, so it changes at the first action after a goal and at minutes 61 and 76; the added minutes of the first half read the band to 60, those of the second half and extra time the band from 76. A user whose tactics are his manager's and who sets the sliders at a stop plays his own level for the rest of that match. The harness's fixed tactics (WM-58's replays) hold the level. WM-57's choice of the other sliders stays as it is

  | score | to minute 60 | 61–75 | 76 to the end |
  | --- | ---: | ---: | ---: |
  | behind by 2 or more | 0 | 0 | +1 |
  | behind by 1 | 0 | +1 | +2 |
  | level | 0 | 0 | 0 |
  | ahead by 1 | −1 | −1 | −2 |
  | ahead by 2 or more | −1 | −1 | −1 |

  `WM301 = { bands: [60, 75], behind2: [0, 0, 1], behind1: [0, 1, 2], level: [0, 0, 0], ahead1: [-1, -1, -2], ahead2: [-1, -1, -1] }`
- **Unit:** slider level
- **Mechanic:** `ai-mentality`
- **Used by:** `ai/sliders.ts`, `chain.ts`, `match.ts`, `tactics.ts`
- **Rationale:** DEC-130. The table follows Wyscout's counter-attack shots conceded by the score and the minute (WM-300) and the substitutions of the same matches: the attacking ones a side behind by one makes grow from 37% to 48.5% after minute 75, the defensive ones of a side ahead by one from 19% to 38%. The level of a user who takes the sliders back at a stop is his from then on, because the stop sheet shows him the level he sets (DEC-132).

### WM-302: The break: when it starts
- **Value:** when side A loses a contest in its MF, AM or FW line and the ball is lost in play (WM-209's C1), side B, which wins it in the zone WM-153 gives, starts a break with probability `min(1, p × exp(0.47·d_A) × v^0.5 × (s / s̄)^0.5)`: `p` 0.192 in the MF line, 0.304 in AM, 0.285 in FW; `d_A` A's mentality step (WM-300, WM-301); `v` the mean pace of B's two most advanced clones (its outfield clones on the pitch in the slots of the highest lines, ties to the lower place) over the mean pace of A's outfield clones on the pitch whose slot is in a line under the line of the loss (all of A's outfield clones when none is); `s` the mean of shortPassing, longPassing and vision of B's clone who won the contest (WM-204's pass composite) and `s̄` its mean over the outfield clones of the lineups that play. The break is B's next action, in that zone, when it follows the loss at once with no restart; a half's end or a ball put out for an injury cancels it. A ball lost in a break (WM-303) starts none. The draw, and every draw of WM-303 to WM-306 outside the shot's own (WM-155), comes from the minute's stream of the counter-attacks, opened at its first draw, so no other draw of the match moves. `WM302 = { p: { MF: 0.192, AM: 0.304, FW: 0.285 }, pace: 0.5, pass: 0.5 }`
- **Unit:** probability per ball lost in play
- **Mechanic:** `match-break`
- **Used by:** `chain.ts`
- **Rationale:** The engine's losses are coarser: 6.79 a match in the AM and FW lines against Wyscout's 87, and 5.58 in MF, so `p` keeps the data's order 2.8 : 4.5 : 4.2 scaled to about 5 breaks a match at step 3. The square roots are the form and size of WM-155's flair term; no data measure them. The scale alone gives 4.63 breaks, 1.25 shots and 0.195 goals; with WM-300's step at 0.47, 4.95, 1.34 and 0.203 over 100 seasons.

### WM-303: How the break plays
- **Value:** the break is one action of side B (20 s), with no contest of WM-152 and no restart drawn by WM-153. Its runner is one of B's two most advanced clones (WM-302) drawn evenly, against a defender of A drawn evenly among the clones covering the zone that faces B's FW zone in the runner's lane. It reaches a chance with probability `σ(logit(0.25) + ln v)`, `v` as WM-302 read at the break's start. Otherwise the defender gets back: 40% he wins the ball, and A has it in that zone; 10% he fouls the runner in B's AM zone of the runner's lane (WM-168's foul with WM-169's card, a free kick of WM-170); 50% B keeps the ball in that AM zone and plays on with ordinary actions. The chance is in B's FW zone of the runner's lane: a one-on-one (WM-304) with probability 0.285, otherwise the runner's shot with goal probability `σ(−1.95 + (ln(f / f̄) + live − gk))`, WM-155's terms, the clone who won the ball its maker; a miss is on target with probability 0.36 and otherwise goes by WM-175. The figures it aims at, a match, both sides: about 5 breaks, 1.23 shots, 0.18 goals, 14.9% of their shots scored, 47% on target and 28% of them one-on-one. `WM303 = { chance: 0.25, lost: 0.4, foul: 0.1, oneOnOne: 0.285, c: -1.95, onTarget: 0.36 }`
- **Unit:** probabilities per break
- **Mechanic:** `match-break`
- **Used by:** `chain.ts`
- **Rationale:** The one-on-one proxy has 0.35 shots a match from counter-attacks with no duel, 28% of their shots. A one-on-one gives a goal about 24.5% of the time (WM-304, WM-305) and 92% of them a shot, so the break's chance share is 1.26 / 5 ≈ 0.25, and the other shots score `(0.149 − 0.285 × 0.245) / 0.715 = 0.111`, logit −2.08, and are on target `(0.47 − 0.285 × 0.56) / 0.715 = 0.434`, 0.36 of their misses.

### WM-304: The one-on-one
- **Value:** a one-on-one is a chance of side B in its FW line with only A's goalkeeper to beat: 0.285 of the breaks' chances (WM-303), and among B's ordinary open chances in the FW line (WM-155, headers aside) with probability `0.12 × exp(0.47·d_A)`, `d_A` the defending side's mentality step (WM-300). With nobody in A's goal there is none. The forward, the runner or WM-28's shooter, goes round the goalkeeper with probability `min(0.5, 0.15 × (x / x̄)^0.5 × (g / ḡ)^−0.5)`, `x` the mean of his dribbling, ball control and pace, `g` the mean of the goalkeeper's one-on-ones and sweeping, `x̄` and `ḡ` their means over the outfield clones and the goalkeepers of the lineups that play; the outcome is WM-305's. Otherwise he shoots: the goal has probability `σ(−1.53 + ln(f / f̄) + live − ln(k / k̄) − live_gk)`, `f` the mean of his finishing and composure, `k` the mean of the goalkeeper's one-on-ones, reactions and positioning, `f̄` and `k̄` their means over the outfield clones and the goalkeepers of the lineups that play; a miss is on target with probability 0.48 and otherwise goes by WM-175. `WM304 = { share: 0.12, round: 0.15, roundMax: 0.5, c: -1.53, onTarget: 0.48 }`
- **Unit:** probability per chance; probability per one-on-one
- **Mechanic:** `match-one-on-one`
- **Used by:** `chain.ts`
- **Rationale:** 0.35 come from breaks; the other 0.95 are 16.7% of the engine's 5.70 open chances a match in the FW line, the passes behind a defence that beat the offside (WM-176) and the defenders' mistakes. `−1.21` is logit(0.229); a miss on target 0.48 gives 59.9% of the shots on target. Wyscout's goalkeepers are taken on 0.21 times a match, and 0.16 of 1.30 one-on-ones gives 0.21.

### WM-305: Going round the goalkeeper
- **Value:** a forward who goes round the goalkeeper (WM-304) scores in the empty goal with probability `p = σ(logit(0.211) + 0.5 × ln(x / x̄) − 0.5 × ln(g / ḡ))`, WM-304's terms; the rest, `1 − p`, goes to the other outcomes in Wyscout's proportions: his shot is saved, off target or blocked 26.8 (saved 47%, otherwise a miss by WM-175); the goalkeeper fouls him in the area 12.5 (a penalty, WM-171's taker, WM-306) or outside it 3.0 (a free kick in B's AM zone of the lane, WM-170; WM-306); the goalkeeper takes the ball 7.7 (A in the goalkeeper state); he is pushed wide and the ball goes out 7.7 (a goal kick 5.7, a corner to B 1.5, a throw-in to A 0.6); a defender back takes it 14.9 (A has the ball in the zone facing); the forward fouls the goalkeeper 2.1 (A's free kick, WM-169's card); he keeps the ball and plays on 1.5. The goal in the empty net and the shot not scored are shots of WM-155's statistics. `WM305 = { goal: 0.211, size: 0.5, rest: { shot: 26.8, saved: 0.47, boxFoul: 12.5, foul: 3.0, keeper: 7.7, out: [5.7, 1.5, 0.6], recovered: 14.9, attackerFoul: 2.1, keep: 1.5 } }`
- **Unit:** probabilities per goalkeeper rounded
- **Mechanic:** `match-one-on-one`
- **Used by:** `chain.ts`
- **Rationale:** With the penalties a forward who goes round the keeper scores about 33% of the time (33.6% in the data), against 22.9% for the shot; in the data the forwards who try it are the better dribblers. In a season of 38 matches a club's forwards go round the goalkeeper about 4 times and score about 1.3 goals that way, penalties included.

### WM-306: The goalkeeper's foul and its card
- **Value:** the goalkeeper's foul on a forward who has gone round him (WM-305) is a foul of WM-168 with no draw of WM-171: in the area a penalty, outside it a free kick. Its card is drawn at Wyscout's shares, with neither the clone's foul factor nor his manager's discipline (WM-169, WM-234): in the area yellow 0.26 and red 0.05; outside it red 0.40 and yellow 0.60. A yellow to a goalkeeper already booked is his second; a goalkeeper sent off leaves as WM-169 says and his place goes in goal by WM-256. `WM306 = { box: { red: 0.05, yellow: 0.26 }, out: { red: 0.40, yellow: 0.60 } }`
- **Unit:** probability per foul
- **Mechanic:** `match-one-on-one`, `match-cards`
- **Used by:** `chain.ts`
- **Rationale:** DEC-130 (7b): of the goalkeepers' fouls on a forward who had gone round them in Wyscout's data, in the area 26% were booked and 5% sent off, outside it 40% sent off and the rest booked; WM-169's cards for any foul (yellow 15.3%, red 0.34%) would make the foul a cheap way to stop a goal. Leaving out the foul factor and the discipline keeps the data's shares (DEC-132).

### WM-307: Counter-attack and one-on-one bands
- **Value:** over the harness's league matches, a match, both sides: shots from breaks 1.0–1.9; goals from breaks 0.14–0.30; the share of the breaks' shots scored over the share of all shots scored 1.2–1.6; one-on-ones 1.1–1.5; one-on-ones scored, penalties after the goalkeeper's foul included, 0.19–0.27 of them; goalkeepers gone round 0.16–0.26; the shots from breaks a side concedes while behind by one over those it concedes while level, a minute of each, 1.08–1.43
- **Unit:** per match; ratio; share
- **Mechanic:** `band-counter`
- **Used by:** `harness/bands.ts`, `harness/metrics.ts`, `harness/report.ts`
- **Rationale:** Wyscout has 1.23 shots and 0.18 goals from counter-attacks a match, Opta 1.01–1.84 and 0.14–0.30; a break's shot is scored 1.4 times as often as the others in both. The one-on-one proxy gives 1.30 a match and 22.9% scored, ±15%; the goalkeeper taken on is 0.21 a match, ±25%, because a season of 380 matches holds about 80.

### WM-308: The score's effect on the shots
- **Value:** over the harness's league matches, the shots a side makes and concedes, a minute, while behind by one against while level: 1.22–1.31 and 0.69–0.74; while behind by two or more: 1.39–1.57 and 0.55–0.60. The measure is the fixed-effect fit of each side against itself in the same match
- **Unit:** ratio of shots a minute
- **Mechanic:** `band-score-effect`
- **Used by:** none
- **Rationale:** Wyscout's 1,826 matches, 3,652 side-matches: behind by one ×1.268 made and ×0.715 conceded; behind by two or more ×1.48 and ×0.58; the bands are the 95% intervals.

## 50. Commercial income

### WM-309: Commercial income
- **Value:** each division's clubs share a commercial income of 50% of its media pot a season (WM-100, WM-130): Cr 180.88M in the 20-club fixture, Cr 216.75M in a Liga Prima, Cr 129.064M in a Liga Secunda (the pots after WM-43's league revenue factor), on top of the media rights and the shirt sponsors (WM-239). It is paid with each league matchday: a club's instalment is WM-87's rounded cumulative share `round(C × md / 38) − round(C × (md − 1) / 38)` of `C = 0.50 × pot × P² / ΣP²`, `P` the club's popularity raised to the power 2 and the sum over its division's clubs, each at its popularity when the matchday's money is paid at its close, before the steps of its matches (WM-104). The ledger's commercial line takes it and WM-102 takes 30% of it. WM-108's season-1 estimate and WM-129's estimate after a move count `C` at the club's popularity then
- **Unit:** k a season
- **Mechanic:** `commercial-income`
- **Used by:** `finance.ts`, `types.ts`
- **Rationale:** UEFA's figures for the 2024 financial year, revenue without player transfers, in €M [S73]:

  | League | Median club revenue | Richest club's revenue | Richest / median | Commercial share of the league's revenue | Median club's commercial income / median revenue | Mean / median commercial income |
  |---|---|---|---|---|---|---|
  | Premier League | 265 | 854 | 3.22 | 31.9% | 17.7% | 2.53 |
  | Bundesliga | 164 | 765 | 4.66 | 38.4% | 37.2% | 1.36 |
  | La Liga | 77 | 1,064 | 13.82 | 31.4% | 20.8% | 3.81 |
  | Serie A | 71 | 406 | 5.72 | 29.3% | 25.4% | 2.39 |
  | Ligue 1 | 68 | 808 | 11.88 | 29.7% | 17.6% | 3.50 |
  | Mean of the five | | | 7.86 | 32.1% | 23.7% | 2.72 |

  By revenue rank, against the median club: the Premier League's 2024/25 runs 3.19, 3.16, 3.13 for the three richest, 2.56 for the 5th, 1.01 for the 10th and 0.70 for the 20th [S74]; Ligue 1's 2024/25 runs 15.2, 3.48, 3.42, 2.12 for the 5th and 0.37 for the 18th [S75]. Commercial income counts the shirt sponsors, so the rule's share is read with WM-239's fees added. 50% of the pot puts the commercial line and the shirt sponsors at 32.5% of a Liga Prima's revenue in season 1, the five leagues' mean of 32.1% (29.3–38.4%). The power sets how far the income follows popularity. The power is 2: over 12 seeds × 25 seasons the champion averages 87.8 points (target 84–90), 39% of the league-seasons are won with 90 or more (at most 45%), a league has 9.3 distinct champions (at least 6) and the champion wins again 32% of the time (30–45%). Two targets are missed: 2.9% of the league-seasons are won with more than 102 points (at most 2%) and the most successful club takes 7.8 titles (8–12). A higher power brings more titles and more points above 102 together: at 3 they are 8.4 and 5.0%, with 47% at 90 or more. With the power 2 the richest club's revenue is 1.63 times its league's median in season 1, below the five leagues' 3.2–13.8; the 2nd's is 1.42 times, the 3rd's 1.34, the 5th's 1.19 and the last's 0.72. The median club's commercial income is 30.9% of the median revenue (17.6–37.2% in the five) and the mean commercial income 1.1 times the median, below their 1.4–3.8. The highest ratio of the richest club's revenue to the median in those 1,200 league-seasons is 3.1. A share of a pot keeps a division's commercial income fixed when its clubs' popularity rises or spreads, as it does without a pull back (WM-104), so a club gains it only from its rivals. The commercial income comes on top of step 1's media split and pots, which it raises by about 32% of a Liga Prima's revenue.

## 51. The asking price

### WM-310: The asking price
- **Value:** a clone on a transfer list (WM-95) may carry an asking price, his club's announced price, which every club sees. (1) The user's: every clone on his transfer list has one, set by `set-listed` with `askingK` (WM-95), an integer in k from WM-99's fee minimum to its maximum, or, when he lists him with no price, his market value clamped to that range; it is kept until he changes it, unlists the clone or the clone leaves; `askingK: null` is rejected `invalid-command`; a save's listed clone with no price takes that same default when it is loaded. (2) An AI club's, the user's club's too under the AI rule (WM-114): every clone on its list carries an announced asking price `A = min(WM-99's fee maximum, max(WM-99's fee minimum, round(B × m)))`, where `B = max(WM-99's fee minimum, E × (1 − cut)^t, min(E, 0.34 × M))` is his club's estimate before rounding, with `E = M × place × money × age × window` his price with no unsold window and `m = clamp(1.3 × exp(0.3 × z), 1.05, 2.2)` the margin (`WM310`'s `marginMid`, `marginSpread`, `marginMin`, `marginMax`), `z` a standard normal from stream(seed, 'asking-margin', season, window, clone) and `window` the season's summer or winter window, or outside a window the next one, so `m` is the same for every buyer and within a window; the cut never takes the estimate below 0.34 of his market value, and an estimate already below that is not cut; the buyers' reading (4), the seller's reservation price, the first bid (5), the price ratio (6) and every AI reading use `B` before rounding and without `m`, while the view shows `A` and the seller honours `A`; with WM-94's listed place, money, age and window factors, so the estimate and the announced price of the day rise in a window's last week and are lower in the winter window, and `t` his unsold windows; `cut = 0.10`, plus 0.05 when the club's WM-94 money factor is below 1, plus 0.05 when his role holds more eligible clones at the club than WM-15's quota, plus 0.05 when he is in WM-94's last age band (29 or more). A counter waiting for the buyer never stands above today's announced price: after a day's value step (WM-107), when no other club's agreed fee is above `A`, it is lowered to `A` (WM-93). (3) Unsold windows `t`: as a window's deadline day is left, every eligible club clone on his club's transfer list counts one more and every other loses his count; a move to another club (or to none) and the user's unlisting clear it. (4) A buyer reads a clone with an asking price at it (WM-94): the user's price as set, the same for every buyer; an AI club's estimate `B` before rounding × WM-94's buyer factor, so the AI seller's reservation price `R` falls by the same (1 − cut)^t and stops at the same floor; every AI reading (the first bid (5), the bargain ratio (6), the seller's reservation price and the AI buyer's estimate) is on `B` without `m`, while the announced price `A` is the same for every buyer and is what the view shows and the seller honours. In the seller's answer (WM-93), for a clone on his club's transfer list with announced asking price `A`, when no other club's agreed fee is above `A`, an offer at `A` or above is agreed with no draw, the reservation price counts at most `A` and at least 0.95, 0.88 and 0.80 of `A` at the buyer's 1st, 2nd and later offers (`hold`), the chance of a yes has slope 0.15 (`holdSlope`) instead of WM-93's, and every counter is at most `A`; a clone with no asking price is unchanged, and another club's agreed fee above `A` counts (WM-93). A seller's counter waiting for the buyer never stands above today's announced price: after a day's value step (WM-107), when no other club's agreed fee is above `A`, it is lowered to `A`. (5) The first bid: an AI buyer opens for a clone with an estimate `B` at `min(W, max(WM-99's fee minimum, B × b))` rounded down (WM-110), `B` before rounding, with no buyer factor, no view and no margin, and opens no bid when that is below the fee minimum; every first bid is below the price, or at it for a price at the fee minimum; `b = 1 / (1 + exp(−(ln 9 − 0.3 × t + 0.5 × N(0,1))))`, the normal draw from stream(seed, 'asking-bid', season, period, buyer, clone): always below 1, 0.90 at the median with no unsold window, 0.87 after one, 0.83 after two, 0.79 after three, and 0.84–0.94 for draws within one standard deviation with none; it then raises it by WM-110's counters. (6) The bargain: on each window day, deadline day included, a club clone with an asking price `A` and estimate `B` and in no talks is a bargain of the day when the draw of stream(seed, 'bargain', season, window, day, clone) is below `p = 0.25 × (t + 1) / (t + 2) / (1 + exp(ln(x / 0.5) / 0.08))`, with `x = B / (M × min(1, WM-94's age factor))` his estimate against his market value, or against the fees paid for it at his age where those are lower (29 or more); the AI clubs bid for the day's bargains by WM-109's need (5), the wage room of WM-108 and the fee limit applying as to every purchase. With no unsold window `p` is 0.0000 at x = 1, 0.0008 at 0.75, 0.012 at 0.6, 0.063 at 0.5 and 0.118 at 0.4 a day, so over a summer window's 21 days a clone priced at half his value is a bargain on at least one day 74% of the time, one at 0.6 22% and one at three quarters 2%, and over a winter window's 10 days 48%, 11% and 1%; after one unsold window the summer's are 84%, 28% and 2%; marking a clone Not for sale takes his asking price and unsold windows off
- **Unit:** Cr (k); windows unsold; multipliers; probabilities of a draw a window day
- **Mechanic:** `asking-price`
- **Used by:** `ai/market.ts`, `commands.ts`, `negotiation.ts`, `season.ts` and 4 more
- **Rationale:** of the 55 players at 15 of Europe's largest clubs that a transfer site listed as up for sale a week before a summer deadline [S71], 62% had left by the end of the next winter window and 84% by the end of the next summer's; 26% were ever sold for a fee [S72].

### WM-311: Purchases waiting for the money
- **Value:** a purchase of the user's whose terms are agreed does not end when the budget is short: if its fee, with the agreed fees of his other open purchases that may still complete, is above the budget less the fees committed to it (WM-245), it waits (`ask`), nothing is paid and nothing is committed. The purchases waiting so make one decision, `purchases-over-budget`, which holds the calendar. `settle-purchases` answers it: those in `buy`, whose fees together must be within the budget left, complete at once; for those in `wait` the seller is asked to wait; the others close `walked-away`. The seller answers at once, yes with probability `clamp(0.7 + 0.2 if the clone is on the transfer list (WM-95) − 0.25 if another club has an open purchase for him − 0.02 × days left in the window, or matchdays left outside one, 0.1, 0.95)`, one draw from stream(seed, 'purchase-wait', season, negotiation); a no closes the talks `insufficient-budget`. A yes holds the deal (`held`) and closes the rival talks: it completes by itself as soon as the budget left covers its fee, the oldest first, after every window day and matchday and after a sale of the user's, and he may walk away before that. `accept` with `wait` asks the same of the seller where the fee is above the budget left. At the end of the talks (WM-91) a deal still waiting closes `insufficient-budget`. An AI buyer short of money for a clone of the user's asks him in the same way with the decision `wait-request`, answered by `answer-wait`: a yes holds the deal, a no closes it `rejected`; WM-258 (2) does not withdraw a purchase of the user's clone whose fee is agreed. While the user's manager runs his talks (WM-259), the purchases covered complete, the oldest first, the others close `insufficient-budget`, and an AI buyer is answered yes. A purchase between AI clubs ends `insufficient-budget`, unless the buyer sells to buy (WM-312)
- **Unit:** probability of a yes; Cr (k)
- **Mechanic:** `purchase-wait`
- **Used by:** `ai/market.ts`, `career.ts`, `commands.ts`, `negotiation.ts` and 4 more
- **Rationale:** the user chooses whom to buy when he cannot pay for all, and a seller may prefer a later payment to a new search.

### WM-312: An AI club sells to buy
- **Value:** in a window and up to 4 days before its last, an AI club with a budget of 0 or more may chase one clone a window that it cannot pay. Whether it does is one draw a window from stream(seed, 'chase', season, window, club), yes below 0.2. The target is a clone of another club, the user's included, whose slot value beats one of the club's two weakest starters by at least 12 and whose estimated fee is above WM-108's fee limit; he passes every other test of WM-109's need (3). The club names one clone of its own to sell: eligible, under a professional contract that runs beyond the season, not on loan, not joined this season, in no talks, with no transfer agreed, of a lower slot value than the target in the slot, and whose sale keeps WM-41's minimums. His expected price is 0.9 × the lower of his estimated fee and the highest fee limit among the other AI clubs; of the clones whose price covers what is missing, the one of the lowest price is named, ties to the lower id. The bid limit is WM-110's with the budget above the reserve plus that price in place of the fee limit, and the wage room gains the wage of the named clone. A target whose estimated fee is above that bid limit is passed over, and a club with no target opens its other bids as WM-109 says. From the moment the fee is agreed the named clone is on the club's transfer list (WM-95). With the terms agreed and the fee above the budget left, the seller is asked to wait as in WM-311 and a yes holds the deal, which completes when the budget left covers the fee; at the end of the talks it closes `insufficient-budget`, nothing is paid and the named clone leaves the list. WM-258 (2) does not withdraw such a purchase
- **Unit:** probability; slot-value points; Cr (k)
- **Mechanic:** `sell-to-buy`
- **Used by:** `ai/market.ts`, `ai/market-lists.ts`, `constants.ts`, `negotiation.ts`, `negotiation/completion.ts`
- **Rationale:** the dearest clones cost more than any club's fee limit, so without a sale they never change club; the user may already agree a purchase and sell to pay for it.

### WM-313: Lineup policies
- **Value:** the user's club picks its eleven by one of 4 policies, all of them WM-24's assignment with the fewest Awkward fills first. **Best:** slot value times match factor alone, with no rest and no bonus. **Balanced:** WM-75 with WM-230's bonus, as an AI club picks. **High rotation:** as balanced, with the rest threshold at condition 88 in place of 70 while 11 others can play, and `25 × (1 − min(1, starts / matchdays played))` slot-value points more for each clone, from his league starts of the season and the league matchdays his club has played, 0 before the first. **Develop the young:** as balanced, with 18 slot-value points added to WM-230's bonus for a clone aged 21 or less. Auto-pick picks the eleven and the bench by the policy chosen and stores it with the career, as the lineup's switch of WM-257 does; balanced when none is stored, and it stays stored with the switch off. A run of Simulate to takes its own (WM-259). AI clubs always play balanced. `WM313 = { turnover: { rest: 88, fresh: 25 }, youth: { bonus: 18 } }`
- **Unit:** condition points; slot-value points
- **Mechanic:** `auto-lineup`, `user-delegation`
- **Used by:** `commands.ts`, `delegation.ts`, `lineup.ts`, `opponent.ts`
- **Rationale:** over 12 to 13 simulated seasons a policy, the 11 clones used most made 82% of the starts under balanced, 84% under best, 73% under high rotation and 82% under develop the young, and clones aged 21 or less made 18%, 16%, 21% and 25% of them. The clubs' final positions stayed close to one another, high rotation's slightly lower.

### WM-314: A manager who develops the young
- **Value:** at a club with a manager, the user's included, a clone aged 21 or less multiplies WM-71's growth of the matchday by `1 + sign(u) × 0.15 × z_D`, with `u` the matchday score of WM-70 and `z_D` the manager's developing (WM-226), whoever picks the lineup; 1 at a club with no manager and for a free agent. `WM314 = { perZ: 0.15 }`
- **Unit:** multiplier on the matchday's growth
- **Mechanic:** `coach-development`, `development`
- **Used by:** `development.ts`
- **Rationale:** under the best developer (+2) a young clone who plays gains 30% more and one who sits out loses 30% less, as with a growth Intangible one standard deviation up (WM-73); under the worst (−1) the reverse by 15%, and an average manager changes nothing. A clone who starts at least 60% of the matchdays from 18 to 21 is then about 0.3 years further along his curve than under an average manager. The peak stays the same (WM-71).

### WM-315: The weight of heritage
- **Value:** where the starting budget (WM-46), the starting popularity (WM-104) and the seats (WM-105) read a club's heritage, they read `max(1, round(heritage × pct / 100))`, and 0 for a heritage of 0. `pct` is one whole percentage for the world: `round(100 × reference / mean)`, `reference` 28.8 legends a club with Liga Secunda and 47.8 without, `mean` the mean heritage of the clubs of 20 worlds of the career's size that WM-125 draws from `stream('heritage-weight', 'world', i)`, i from 0 to 19; from 90 to 110 it is 100. It depends on the DNA bank, with its generated clubs (WM-251), and on the size, not on the career's seed or its redraws. The world keeps it, so an entering club (WM-128) reads the same one; a career started before this rule has none and counts 100. Heritage itself, the draws and the rankings that read it (WM-103, WM-125, WM-126) do not change
- **Unit:** percent
- **Mechanic:** `heritage-weight`
- **Used by:** `finance.ts`, `world.ts`, `career.ts`, `lifecycle.ts`, `new-career.ts`
- **Rationale:** a bank of 116 clubs for 8,153 players gives a club drawn 100 legends on average, where a bank of 1,189 clubs gives 28.8: unweighted, its first divisions started with 63M on average against 33M. The references are that large bank's means at four leagues with Liga Secunda and at Liga Prima alone. Design value.

## 52. Sources

- [S1] Wikipedia season pages, Premier League, Serie A and La Liga, 2015–16 to 2024–25, e.g. <https://en.wikipedia.org/wiki/2023%E2%80%9324_Premier_League>, <https://en.wikipedia.org/wiki/2023%E2%80%9324_Serie_A>, <https://en.wikipedia.org/wiki/2023%E2%80%9324_La_Liga> (goals per match, final tables).
- [S2] betinf.com season pages, e.g. <https://www.betinf.com/football/england-2023-2024.htm>, <https://www.betinf.com/football/italy-2023-2024.htm>, <https://www.betinf.com/football/spain-2023-2024.htm> (home/draw/away shares 2021–22 to 2024–25).
- [S3] Premier League, home-win shares 2018/19–2021/22: <https://www.premierleague.com/news/2916832>.
- [S4] The Analyst, 0-0 shares by league: <https://theanalyst.com/articles/premier-league-changes-killing-off-0-0-draws>.
- [S5] Wage bill vs position, Premier League 2012-13, r = −0.73: <https://ibmathsresources.com/2014/05/04/correlation-between-premier-league-wages-and-league-position/>; long-run R² ≈ 90%: <https://swissramble.substack.com/p/european-wages-202122>.
- [S6] Ekstrand, Hägglund, Waldén, "Injury incidence and injury patterns in professional football: the UEFA injury study", Br J Sports Med 2011, doi:10.1136/bjsm.2009.060582 (8.0 injuries/1000 h; 27.5 match, 4.1 training; 2.0 injuries per player-season; about 50 per 25-player team-season; re-injuries 12%, 24 vs 18 days absence).
- [S7] Walden, Hägglund, Ekstrand, UEFA Champions League study 2001–02, injuries over four weeks 15%: <https://pmc.ncbi.nlm.nih.gov/articles/PMC1725291>.
- [S8] Dendir, "When do soccer players peak? A note", Journal of Sports Analytics 2(2), 2016: <https://lida.sport-iat.de/dfb/Record/4045076?lng=en>.
- [S9] "The Last Whistle: Unveiling the Relationship between the Career Path and Retirement Age in Professional Soccer", Journal of Human Kinetics 98 (2025) 253–261, n = 3,467, retirement at 32.70 ± 4.27 years after 17.51 ± 4.89 professional years: <https://pmc.ncbi.nlm.nih.gov/articles/PMC12360933>.
- [S10] Premier League transfer window dates 2024/25: <https://www.premierleague.com/en/news/4012986>.
- [S11] Football365, Premier League prize money 2022/23: <https://www.football365.com/news/premier-league-prize-money-calculated-tv-arsenal-record>.
- [S12] Deloitte, Annual Review of Football Finance 2026, Europe: wage-to-revenue ratios 2024/25 (Serie A 66%, La Liga 60%, Bundesliga 54%, Ligue 1 80%; 2023/24 Bundesliga 58%, Ligue 1 73%) and Serie A revenue 2024/25 (broadcast 50%, commercial 33%, matchday 17%): <https://www.deloitte.com/global/en/industries/telecom-media-entertainment/perspectives/annual-review-of-football-finance-europe-premier-league.html>.
- [S13] Deloitte, Annual Review of Football Finance, Premier League clubs: wage-to-revenue 65% (2024/25), 64% (2023/24): <https://www.deloitte.com/global/en/industries/telecom-media-entertainment/perspectives/annual-review-of-football-finance-premier-league-clubs.html>.
- [S14] UEFA, The European Club Finance and Investment Landscape 2024: top-division wage-to-revenue 60% (2019), 67% (2020), 71% (2021), 67% (2022), 61% (2023): <https://ecfil.uefa.com/2024>.
- [S15] Calcio e Finanza, Serie A media-rights distribution after the 2018 reform (50% equal, 30% results, 20% audience and spectators): <https://www.calcioefinanza.it/?p=29336>.
- [S16] Calcio e Finanza, Serie A 2020/21 share by league position: 1st €23.4M, 20th €0.9M: <https://www.calcioefinanza.it/2021/05/15/serie-a-ricavi-classifica/>.
- [S17] Planet Football, Premier League 2023/24 payments by club, from £109.7M to £175.9M: <https://www.planetfootball.com/premier-league/club-by-club-breakdown-2023-24-premier-league-prize-money-arsenal-man-city-liverpool>.
- [S18] Calcio e Finanza, Serie A club revenues 2023/24, from €63M to about €473M: <https://www.calcioefinanza.it/?p=178296>.
- [S19] CIES Football Observatory, contract policy 2018: average remaining contract of three first-team squads, 2.95, 3.18 and 3.23 years: <https://www.cies.ch/cies/news/news-detail/article/contract-policy-spanish-giants-head-the-table>.
- [S20] Müller, Simons, Weinmann, "Beyond crowd judgments: Data-driven estimation of market value in association football", European Journal of Operational Research 263(2), 2017, 611–624: 845 paid transfers, Transfermarkt values against fees MAE €3.24M, RMSE €5.79M: <https://repub.eur.nl/pub/120757>.
- [S21] StadiumDB, Serie A attendance 2023/24: average 30,952; fill rates from 55.9% to 98.5%; capacities from about 16,200 to about 75,900: <https://stadiumdb.com/news/2024/06/italy_serie_a_stadium_attendance_during_202324_season>.
- [S22] FIFA Regulations on the Status and Transfer of Players, art. 18.2: a contract runs at most five years, and at most three for a player under 18: <https://terrybrennanlawyer.com/2022/12/29/escape-room-young-mls-signings-and-the-contracts-that-may-bind-them/>.
- [S23] Karlis, Ntzoufras, "Analysis of sports data by using bivariate Poisson models", Journal of the Royal Statistical Society Series D (The Statistician) 52(3), 2003, 381–393, doi:10.2307/4128211 (a shared Poisson component correlates the two scores; independent Poisson models underestimate draws).
- [S24] FIFA Regulations on the Status and Transfer of Players, art. 5: a player may be registered with at most three clubs in a season and play official matches for at most two: <https://lawinsport.com/topics/blogs/squire-patton-boggs/item/ben-arfa-what-constitutes-an-official-match-under-art-5-3-fifa-regs>.
- [S25] Sky Sports, newly promoted teams since 1995, when the 38-match season began: 56% survived their first Premier League season: <https://www.skysports.com/football/news/11661/11764098/premier-league-newly-promoted-teams-and-the-battle-to-avoid-relegation>.
- [S26] Racing Post, FA Cup third rounds 2015–16 to 2021–22: in 96 matches between a Premier League club and a lower-division club the lower-division club won 17 (18%) after 90 minutes, 24 were drawn (25%) and the Premier League club won 55 (57%): <https://www.racingpost.com/sport/football-tips/fa-cup/backing-the-draw-in-potential-fa-cup-upsets-could-be-the-best-route-to-profit-asTNU3v38nc4/>.
- [S27] Wikipedia season pages, 2023–24 Serie B (958 goals in 380 matches, 122 draws, champion 76 points, last 26) and 2023–24 Ligue 2 (933 goals, 109 draws, champion 74 points, last 29): <https://en.wikipedia.org/wiki/2023%E2%80%9324_Serie_B>, <https://en.wikipedia.org/wiki/2023%E2%80%9324_Ligue_2>.
- [S28] Deloitte, Annual Review of Football Finance 2024: Championship wages / revenue 94% in 2022/23, revenue above wages for the first time since 2016/17: <https://www.deloitte.com/uk/en/about/press-room/deloitte-annual-review-of-football-finance-european-football-market-revenue.html>.
- [S29] Junge, Dvořák, "Football injuries during the 2014 FIFA World Cup", Br J Sports Med 49(9), 2015, 599–602, doi:10.1136/bjsports-2014-094469: 104 match injuries, 63.4% from contact with another player, 36% non-contact, foul play 34.9% of contact injuries and 22.2% of all: <https://pmc.ncbi.nlm.nih.gov/articles/PMC4413685>.
- [S30] Benson, "What if Every Shot That Hit the Post or Crossbar Actually Went In?", The Analyst (Opta), 19 April 2024: the 2023-24 Premier League up to that date, 222 shots off the post or the bar that stayed out; by club from 5 to 21: <https://theanalyst.com/articles/what-if-every-shot-hit-post-crossbar-actually-went-in/>.
- [S31] Rey et al., age-related changes in the match running and passing of the same LaLiga players, 2012–20, J Sci Med Sport 2022;25(6):535–539: high-intensity running −1.42% and pass accuracy +0.25% per year of age.
- [S32] Waldén et al., return to play after an anterior cruciate ligament rupture in elite football, Br J Sports Med 2016;50:744–750: median return to match play 7.4 months.
- [S33] Manchón-Davó et al., Biol Sport 2026;43:1161–1170: top speed after an ACL reconstruction, 1.9% lower in the first season after return and 3.6% lower in the third for players over 25.
- [S34] Fransen et al., the team captain and the athlete leaders of sport teams, J Sports Sci 2014;32(14):1389–1397: 4,451 athletes and coaches; the named captain was the best leader in all four leadership roles in about 1% of teams.
- [S35] Witvrouw et al., muscle flexibility and muscle injuries in male professional football players, Am J Sports Med 2003;31(1):41–46: preseason flexibility of 146 Belgian professionals and the hamstring and quadriceps injuries that followed.
- [S36] van Dyk et al., flexibility and hamstring injury in professional football players, a prospective cohort, Am J Sports Med 2018;46(9):2203–2210: 438 professionals; flexibility a weak predictor of hamstring injury.
- [S37] The Irish Times, "Rising bill shows it pays to play", 12 April 2001: the average Premier League player earns £400,000 a year; club wage bills 1999/00 from £6.01M to £47.0M: <https://www.irishtimes.com/sport/rising-bill-shows-it-pays-to-play-1.300890>.
- [S38] When Saturday Comes, citing the Financial Times: the average Premier League player earned £600,000 gross in 2001/02, about 24 times the average wage: <https://www.wsc.co.uk/?p=1595>.
- [S39] Frick, "Die Entlohnung von Fußball-Profis", Hamburg University Press: the Bundesliga's average salary rose from €550,000 in 1995/96 to almost €1.3M in 2007/08 (Kicker data): <https://hup.sub.uni-hamburg.de/oa-pub/catalog/download/213/chapter-05/1221?inline=1>.
- [S40] l'Unità, 25 July 2002, p. 19: a top-flight captain renewed at €700,000–850,000 a year, and the highest wages near €9M a year: <https://archivio.unita.news/assets/main/2002/07/25/page_019.pdf>.
- [S41] Planet Football, the highest-paid Premier League player of every season: £52,000 a week in 1999/00–2000/01 and £90,000 in 2001/02–2002/03: planetfootball.com, "highest-paid Premier League player every season".
- [S42] Sky Sport, Serie A minimum wages of the players' agreement, 2019: €27,290 net a year from age 24, €21,300 at 20–23, €15,420 at 16–19: <https://sport.sky.it/calcio/serie-a/2019/10/25/serie-a-stipendi-minimi>.
- [S43] Porru, thesis citing Deloitte's Annual Review of Football Finance: labour costs 2000/01–2004/05 of the five leagues, Serie A €1,010M (99% of revenue) in 2001/02, the Premier League €1,049M; p. 49, table 2, from Stage Up, the five leagues' revenue in 2010/11 by source, broadcasting / matchday / sponsorship and marketing: England 53% / 26% / 21%, Germany 34% / 23% / 43%, Spain 44% / 26% / 30%, Italy 63% / 13% / 24%, France 68% / 14% / 18%: <https://www.rdes.it/TESI_PORRU.pdf>.
- [S44] CIES Football Observatory, Monthly Report 48, October 2019, loans in the big-five leagues 2009/10–2018/19: loanees per club and season 2.62 over the first five seasons and 3.09 over the last five; Serie A 4.87 and La Liga 3.85 over the decade; loanees' average age 24.6; loanees played 11.5% of big-five minutes in 2018/19, and over the decade 6.3% in the Bundesliga and 14.5% in La Liga; after a loan 29.6% of players returned to their owner, 27% were loaned again and 43.4% were transferred: <https://football-observatory.com/IMG/sites/mr/mr48/en/>.
- [S45] Sky Sport, 7 October 2019, citing CIES: loanees per club over 2009/10–2018/19, Serie A 4.87, La Liga 3.85, Ligue 1 2, Premier League 1.75, Bundesliga 1.69; the big-five average by season from 2009/10 to 2018/19 2.3, 2.35, 2.66, 2.82, 2.99, 3.31, 3.05, 2.93, 3.02, 3.12: <https://sport.sky.it/calciomercato/2019/10/07/giocatori-prestito-squadre>.
- [S46] CIES Football Observatory, Monthly Report 83, snapshot of 1 March 2023: 3,178 loanees among 33,482 players in 1,254 squads of 75 leagues, 9.5%; Serie A 19.0% and Serie B 22.8% of players on loan; 27.9% of loanees aged 21 or under and 47.9% aged 24 or more; average age 24.41 against 26.54 for the other players; 63.5% loaned to a club of a lower level, 20.9% of the same level and 15.5% of a higher one: <https://football-observatory.com/IMG/sites/mr/mr83/en/>.
- [S47] FIFA, explanatory notes on the new loan provisions of the Regulations on the Status and Transfer of Players (2022): a loan lasts at least from one registration period to the next and at most one year; at most 8 international loans in and 8 out per club at any time from 1 July 2022, 7 from 1 July 2023 and 6 from 1 July 2024; players loaned before the end of the season in which they turn 21 and trained at the club exempt; at most 3 loans between two clubs at a time: <https://digitalhub.fifa.com/m/785652de48694c8c/original/Explanatory-Notes-on-the-New-Loan-Provisions-in-the-Regulations-on-the-Status-and-Transfer-of-Players.pdf>.
- [S48] Premier League, "How many loans are allowed for Premier League clubs?", Handbook 2026/27, Section V: at most 2 temporary transfers in at a time and 4 in a season, at most one at a time from the same club, loans from clubs of another national association not counted: <https://www.premierleague.com/news/464747>.
- [S49] Sky Sport, 18 February 2022, citing the European Club Footballing Landscape report: 4,463 players loaned out by 663 first-division clubs in 2020/21; players loaned in and out per club, Serie A 6.1 and 29 (youth players included), Premier League 2 and 18.1, La Liga 3.2 and 8.8, Bundesliga 2.8 and 7.9, Ligue 1 2.3 and 7.7: <https://sport.sky.it/calciomercato/2022/02/18/serie-a-prestiti-giocatori-atalanta-sassuolo>.
- [S52] Clemente, Couceiro, Martins, Ivanova, Mendes, "Activity profiles of soccer players during the 2010 World Cup", Journal of Human Kinetics 38, 2013, 201–211, doi:10.2478/hukin-2013-0060: FIFA's data of the 443 players who played 90 minutes or more, distance covered a minute played, keepers 45.69 (35 keepers), external defenders 110.05, central defenders 101.88, midfielders 118.12, forwards 109.72, outfield players 109.94: <https://pmc.ncbi.nlm.nih.gov/articles/PMC3827759/>.
- [S53] Di Salvo, Benito, Calderón, Di Salvo, Pigozzi, "Activity profile of elite goalkeepers during football match-play", Journal of Sports Medicine and Physical Fitness 48(4), 2008, 443–446, PMID 18997646: 62 Premier League keepers over 109 matches, Prozone, a mean total distance of 5,611 ± 613 m a match: <https://europepmc.org/article/MED/18997646>.
- [S54] White, Hills, Cooke, Batten, Kilduff, Cook, Roberts, Russell, "Match-Play and Performance Test Responses of Soccer Goalkeepers: A Review of Current Literature", Sports Medicine, 2018, doi:10.1007/s40279-018-0977-2: from 26 eligible records, outfield players cover about 10–12 km a match and keepers 4–6 km, about 50% of the outfield players' distance (author's version): <https://cronfa.swansea.ac.uk/Record/cronfa43261>.
- [S55] Sky Sports, 5 June 2015, the LMA's 2014–15 figures: dismissals "Premier League: 5, Championship: 20, League One: 12, League Two: 10, Total: 47"; the dismissed managers' average time in the job Premier League 1.8 years, Championship 0.86, League One 1.41, League Two 1.44: <https://www.skysports.com/football/news/11688/9875915/average-tenure-of-managers-in-england-just-1-23-years>.
- [S56] Sky Sports (PA Sport), 26 May 2016, the LMA's 2015–16 report: "A record 56 managers were sacked in the 2015/16 season", Premier League 11, Championship 18, League One 14; ESPN's copy: the 56 dismissed managers' average tenure "one year 113 days", the Premier League's "two years seven days", League One's "354 days": <https://www.skysports.com/football/news/30964/10294999/2015-16-sets-new-record-for-manager-sackings-according-to-lma-report>, <https://africa.espn.com/football/story/_/id/37472220/managerial-sackings-hit-record-high-2015-16-season-study>.
- [S57] FourFourTwo, 14 June 2013, the LMA's 2012–13 figures: "63 dismissals in 2012/13"; the Championship's "13 sackings and six resignations"; the dismissed managers' tenure Championship 1.04 years, Premier League 2.81, League One 1.37, League Two 2.57: <https://www.fourfourtwo.com/news/championship-bosses-living-borrowed-time>.
- [S58] BBC Sport, republished by AOL, the LMA's 2024–25 report: "The Premier League saw nine managers dismissed last season with an average tenure of 0.87 years"; 13 of the Championship's 22 managerial movements were sackings, its dismissed managers' tenure 0.74 years; 51 dismissals across the top four leagues: <https://www.aol.com/articles/more-200-managers-coaches-lost-144321000.html>.
- [S59] World Soccer Talk, 19 January 2016, the LMA: "A record 29 managers in the top four English divisions were sacked in the first half of this season" (1 June to 31 December 2015), against 27 by the same date in 2014–15: <https://worldsoccertalk.com/news/lma-report-record-number-of-managers-fired-during-first-half-of-the-season-20160119-CMS-162459.html>.
- [S60] Wikipedia, the "Managerial changes" tables of the 2022–23, 2023–24 and 2024–25 seasons of Serie A, Bundesliga, La Liga, Ligue 1, Premier League, Serie B, 2. Bundesliga, Segunda División, Ligue 2 and EFL Championship (pages `https://en.wikipedia.org/wiki/<season>_<league>`, such as <https://en.wikipedia.org/wiki/2022–23_Serie_A>), counted row by row: an in-season exit is a row with a position in the table, caretaker spells' ends left out. Sacked over club-seasons: Serie A 29 of 60, Bundesliga 20 of 54, La Liga 26 of 60, Ligue 1 23 of 56, Premier League 20 of 60, Serie B 52 of 60, 2. Bundesliga 32 of 54, Segunda 43 of 66, Ligue 2 20 of 58, Championship 42 of 72; single league-seasons 0.10–0.65 in the top flights and 0.25–0.90 in the second tiers. In-season exits from August to December: 69 of 135 in the top flights, 122 of 219 in the second tiers. In the last third of the table at the exit: Serie A 23 of 31, Bundesliga 17 of 23, La Liga 26 of 28, Ligue 1 18 of 28, Premier League 19 of 25, Serie B 39 of 57, 2. Bundesliga 26 of 35, Segunda 34 of 45, Ligue 2 16 of 24, Championship 37 of 58. Relegated clubs with an in-season sacking, matched by name: 28 of 43 in the top flights, 44 of 53 in the second tiers.
- [S61] van Ours, "Dust in the Wind", Tinbergen Institute Discussion Paper TI 2026-059/V, the Dutch top flight 2018/19–2024/25: "Mid-season, about 15% of the managers were replaced, while by the end of the season this added up to about 25%"; "within-season managerial replacements are more likely when there is disappointment, that is, when both surprise indicators are negative": <https://papers.tinbergen.nl/26059.pdf>.
- [S62] Wilson and Flint 2019, *Sport, Business and Management*, English leagues 2000/01–2015/16: managerial changes EPL 87, Championship 150, EFL 1 133, EFL 2 155; in the bottom half at the change EPL 69 of 87, Championship 118 of 150, EFL 1 100 of 133, EFL 2 121 of 155: <https://eprints.leedsbeckett.ac.uk/id/eprint/5737/1/MakingSenseoftheSackRaceAM-FLINT.pdf>.
- [S63] Premier League, "About: Finance" (23 June 2020): UK broadcast revenue 50% equally shared, 25% by how often a club's matches are broadcast in the UK (facility fees), 25% by where a club finishes in the league (merit payments); international broadcast revenue equally shared at its 2019/20 level, any increase by league finish with the ratio capped at 1.8 to 1; central commercial revenue equally shared: <https://www.premierleague.com/news/1693127>.
- [S64] Football365, "Premier League prize money table revealed" (25 May 2025), the 2023/24 payments: equal shares of £31.2M UK broadcasting, £55.7M international broadcasting and £8.2M central commercial a club; merit payments from £56.4M to the 1st to £2.8M to the 20th, about £2.8M a place; facility fees from £9.3M to £26.9M: <https://www.football365.com/news/premier-league-prize-money-table-tv>.
- [S65] Calcio e Finanza, "Quanto vale la classifica di Serie A" (25 May 2025): the Serie A rights split by the Melandri law as amended in 2017, 50% equal, 28% results (11.2% the season's position, 2.8% its points, 9.33% the last five seasons, 4.67% history), 22% social roots (12.54% paying spectators, 8.36% television audience, 1.1% minutes of young players); the 2024/25 position share from €15.7M to the 1st to €0.3M to the 20th: <https://www.calcioefinanza.it/2025/05/25/quanto-vale-classifica-serie-a-ricavi-posizione/>.
- [S66] Spain, Real Decreto-ley 5/2015 (30 April 2015), article 5: 90% of the rights' revenue to the Primera División, 10% to the Segunda; of the Primera's, 50% equal, 25% by sporting results over the last five seasons, 25% by social roots (a third by season tickets and gate over five seasons, two thirds by the club's part in generating the rights' revenue): <https://www.boe.es/buscar/act.php?id=BOE-A-2015-4780>.
- [S67] ZDFheute, "DFL: Kein Bonus für Traditionsclubs" (27 January 2025): the DFL's key for national media revenue from 2025/26, 50% equal, 43% performance, 4% youth, 3% interest (TV reach, club members), 80% to the Bundesliga and 20% to the 2. Bundesliga: <https://www.zdfheute.de/sport/bundesliga-dfl-tv-gelder-verteilung-keine-reform-100.html>.
- [S68] DFL, bundesliga.com (27 January 2025), the presidium's unanimous decision on the new distribution key: half in equal shares, youth 4%, interest 3%, the pillars keeping their weighting; international revenue under a separate key: <https://www.bundesliga.com/de/bundesliga/news/einstimmiger-beschluss-des-dfl-praesidiums-neuer-verteilerschluessel-sichert-leistungs-und-solidarprinzip-im-deutschen-profifussball-30668>.
- [S69] French Senate, Législation comparée LC 275 (January 2017), the distribution of Ligue 1's rights revenue in 2014/15 by the LFP: of €467.9M, a fixed share of €130.96M, the club licence €87.3M, ranking (the season's and the last five) €130.96M, notoriety (broadcasts over five seasons) €118.7M: <https://www.senat.fr/lc/lc275/lc275.pdf>.
- [S70] Wikipédia, "Football à la télévision", the Ligue 1 split of 2014/15 from the LFP's table: 46.6% fixed, 27.9% ranking (23.3% the season's, 4.6% the last five), 25.4% notoriety by broadcasts: <https://fr.wikipedia.org/wiki/Football_%C3%A0_la_t%C3%A9l%C3%A9vision>.
- [S71] FootballTransfers, "The transfer list: Every player at a major club up for sale", 24 August 2022, a table of 55 players at 15 clubs of the five largest leagues "very much on the market as Deadline Day approaches": <https://www.footballtransfers.com/en/transfer-news/uk-premier-league/2022/08/transfer-list>.
- [S72] transfermarkt-datasets (github.com/dcaribou/transfermarkt-datasets, CC0-1.0, Transfermarkt's transfers and values), `transfers.csv.gz` (SHA-256 90326983…) and `player_valuations.csv.gz` (SHA-256 608e32e5…): each player of [S71] followed by name and selling club to his first move after 24 August 2022, a move with a fee a sale, one back to his club a year later a loan, any other a free move; the value at the listing the last valuation on or before that day; fee over market value at the sale for the 13 sold for a fee: 0.150, 0.333, 0.350, 0.500, 0.571, 0.600, 0.667, 0.800, 0.832, 0.875, 0.880, 1.075, 2.500.
- [S73] UEFA, *The European Club Finance and Investment Landscape 2025*, financial year 2024: p. 12, the top-division clubs' median, average and aggregate revenue by league (Premier League €265M, €372M, €7,447M; Bundesliga €164M, €217M, €3,902M; La Liga €77M, €194M, €3,881M; Serie A €71M, €146M, €2,922M; Ligue 1 €68M, €140M, €2,527M); p. 13, the top clubs' revenue, 2025 with 2024 in brackets (the richest of each league €1,184M (€1,064M), €855M (€854M), €837M (€808M), €861M (€765M), €411M (€406M)); p. 24, sponsorship and commercial revenue, median, average and aggregate (Premier League €47M, €119M, €2,372M; Bundesliga €61M, €83M, €1,497M; La Liga €16M, €61M, €1,218M; Serie A €18M, €43M, €857M; Ligue 1 €12M, €42M, €750M): <https://cdn.vev.design/private/BtTnX3Tn4aZIHco9Lmn27s3YNbm2/1nsbp2-the-european-club-finance-and-investment-landscape-2025.pdf>.
- [S74] Deloitte, *Annual Review of Football Finance 2026*, p. 24, chart 8, the Premier League clubs' revenue in 2024/25 (£M): 703, 697, 691, 667, 565, 491, 370, 335, 230, 222, 219, 197, 197, 194, 187, 184, 175, 172, 158, 155; median 220.5: <https://www.deloitte.com/content/dam/assets-shared/docs/industries/financial-services/2026/deloitte-annual-review-of-football-finance-2026.pdf>.
- [S75] LFP, DNCG, *Comptes individuels des clubs, saison 2024/2025*, Ligue 1, pp. 3–20, each club's "produits hors mutations" (€M): 837.0, 191.8, 188.7, 159.0, 116.9, 94.9, 93.4, 93.4, 68.8 … 20.6; median 55.1: <https://patrickbayeux.com/wp-content/uploads/2026/04/2604-Dds-lfp-sncg-COMPTES_INDIVIDUELS_CLUBS_2024_2025.pdf>.
