# Style guide

The look of the game: one dark style, "Smog and sodium" (DEC-22). The values below are tokens (`docs/runtime-design.md` §12.5), and components use the tokens, never raw colours. The intro keeps its own palette and typefaces (section 8).

Sources, abbreviated in the tables:

| Short name | File |
|---|---|
| styles | `game/src/styles/`: tokens, shapes and motion |
| crests | `game/src/components/crest.ts` |
| match page | `game/pages/match/`: the figures in play, the match's motion and sound |
| intro page | `game/pages/intro/page.html`: the intro |

## 1. Direction

DEC-22: the look modernises the flat-polygon vector look of the early 1990s, in the spirit of *Another World*, for a sense of futurism. Each screen is minimal, shows the information needed to choose and nothing else, and is readable on a phone; the base layout is mobile (390 px wide, 44 px touch targets). PC Calcio and Championship Manager are references for how information is organised. No art, palette, screen or character is copied from them.

- Geometric cuts: angled, chamfered corners and diagonal slices on buttons and panels.
- Cyberpunk colours.
- The game's intro follows the pacing of the polygon cinematic intros of the early 1990s.

The style: the intro's heat smog carried into the screens. Warm near-blacks and rust sit under sodium-amber light, one cyan neon marks the user's club, and buttons and panels are cut as slanted plates. Every surface is one flat colour, with no gradient, no drop shadow and no rounded corner.

## 2. Palette

One dark theme. Light mode does not exist.

### Interface tokens

| Token | Hex | Role |
|---|---|---|
| `bg` | `#0e0b09` | page; the ground band of a crest's rim |
| `surface` | `#1d1712` | panels, the table of rows |
| `lit` | `#2b2119` | a band of the screen head |
| `shade` | `#140f0c` | the screen head above its bands, the action bar, the control bar, the tab bar |
| `raised` | `#33281e` | the plate of a button, the selected row |
| `line` | `#55453a` | 1 px dividers, the edge of a button, empty stars, the outer band of a crest's rim |
| `text` | `#f2e8d8` | body text |
| `muted` | `#bba98f` | labels and secondary text |
| `accent` | `#ffae2e` | sodium amber: the primary action, the current tab, the goal, the match minute and clock, lit stars, the panel that needs you |
| `accent-shade` | `#c27616` | progress bar fill |
| `on-accent` | `#1a1006` | text and marks on accent |
| `own` | `#2fe8f2` | cyan neon: the user's club, the focus ring |
| `rust` | `#a4581e` | a band of the screen head, the top border of the bars, the strip of a told line |
| `ochre` | `#c87a28` | the lowest band of the screen head, the card's shirt number |
| `success` | `#9bd65e` | up, done |
| `warning` | `#ff8a3d` | foul, offside, a tired player |
| `danger` | `#ff4b3a` | alarm, stop, rating down |
| `shirt-2`, `shirt-3`, `shirt-4` | `#ecc42a`, `#a3c43a`, `#3fae46` | the role shirt of a clone at level 2, 3 and 4 in a role: yellow (the club yellow), yellow-green, full green |
| `shirt-1` | `#ff4b3a` (= `danger`) | the role shirt of a clone placed in a slot he cannot play, level 1; red, because orange is the primary action's colour |
| `comp-league`, `comp-national`, `comp-international` | `#bba98f` (= `muted`), `#ffae2e` (= `accent`), `#7fbcdc` (= `club-sky`) | the competition label's fill: a league match, a national cup's (a league's own cup), an international cup's (Calix Victorum, Calix Bellatorum), with `on-accent` text and a glyph per kind; a friendly's label takes `raised` with `text` |

The terminal (DEC-61, DEC-63) has five tokens of its own: `glass` `#080605` (the screen behind the 40 columns), `tt-frame` `#2b2119` (the plate round it), `tt-ring` `#5a3a1c` (the 1 px ring round the glass), `tt-bar` `#c87a28` (inverse rows such as the header) and `tt-bar-text` `#1a1006` (text on them).

Fixed colours, the same everywhere: yellow card `#f4cd1f`, red card `#e5383f`, ball `#f7f5ee` with its outline in `bg`.

### Contrast

Measured with WCAG 2.2's formula (§12.6 asks AA: 4.5:1 for text, 3:1 for large text and for controls):

| Pair | Ratio |
|---|---|
| `text` on `bg` / `surface` / `raised` | 16.2 / 14.6 / 11.8 |
| `muted` on `bg` / `surface` / `shade` / `raised` | 8.6 / 7.8 / 8.3 / 6.3 |
| `accent` on `bg` / `surface` / `shade` | 10.6 / 9.6 / 10.3 |
| `on-accent` on `accent` | 10.1 |
| `own` on `bg` / `surface` / `shade` | 13.0 / 11.8 / 12.6 |
| `success` / `warning` / `danger` on `surface` | 10.3 / 7.6 / 5.3 |
| `text` on `glass`; `tt-bar-text` on `tt-bar` | 16.7; 5.6 |
| `on-accent` on `comp-league` / `comp-national` / `comp-international` | 8.2 / 10.1 / 9.0 |

`line` reaches 2.2:1 on `bg`. It draws dividers and the edge of a surface button, whose label carries the control; it is never the only sign of a state.

### Club colours

The 14 colour names of `packages/contract` (crests, `CLUB_COLOURS`):

| Name | Hex | Name | Hex |
|---|---|---|---|
| white | `#efe6d4` | red | `#dc3a2c` |
| grey | `#a59c8c` | maroon | `#88282e` |
| black | `#1b1712` | orange | `#ec7820` |
| navy | `#2e3d7a` | yellow | `#ecc42a` |
| blue | `#3a72c8` | green | `#50b04a` |
| sky | `#7fbcdc` | pink | `#ec729c` |
| purple | `#8054c0` | brown | `#8e5a2e` |

A club's home kit fills its crest, or its two palette colours when it has no kit (section 6). On the pitch a club wears its kit (shirt, pattern, second colour, trim, sleeves, shorts, socks; DEC-55); the 14 colours serve as the kit when it has none (`kitFrom` in `game/pages/match/kits.mjs`). Goalkeepers take the colour furthest from both outfield kits and from the pitch, among: yellow `#f4cd1f`, orange `#f5832a`, sky `#74c8f2`, pink `#ff6fae`, lime `#c6e84a`, purple `#8a55e0`, grey `#a3a0b5`, black `#1a1822`, red `#e5383f`, blue `#2f7bea`, white `#f3f1ea` (`GK_COLOURS`). The mark colour that stands for a club on the dark interface (a strip beside its name, the zone of its action on the pitch) is its shirt colour, or its second colour or trim when the shirt's CIELAB lightness is below 25 (`finish`). Two shirts closer than 50 CIE76 units count as a clash (`CLASH`).

### Pitch and figures

| Token | Value | Use |
|---|---|---|
| `surround` | `#120d09` | the canvas round the pitch |
| `pitch` | `#263019` | the pitch |
| `pitch-a`, `pitch-b` | `#2b361c`, `#303c20` | ten mowing bands, alternating |
| `pitch-line` | `rgba(255,236,205,.55)` | the lines and spots |
| `floor` | `#1c140d` | the floor of the card's figure |
| `beam` | `#ffd27a` | the floodlight beams of the card, at 16% and 10% |
| `edge` | `#ffd27a` | the floodlights' edge on a figure's crown and shoulders |

The figures' own colours (skin, hair, boots, the referees' kits) are in section 5.

## 3. Typefaces

| Family | Use | Weights | Designer | Licence |
|---|---|---|---|---|
| Saira | all text: body at 87.5% width, headings, the score and titles in capitals at 62.5% width, labels at 100% | one variable file, width 50–125 and weight 100–900; in use 500, 600, 700, 800 | Omnibus-Type | SIL Open Font License 1.1 |
| IBM Plex Mono | the terminal, numbers, minutes, the control bar | 400, 500, 600 | Mike Abbink, Bold Monday for IBM | SIL Open Font License 1.1 |

The game bundles its fonts: the woff2 files of the Latin and Latin Extended subsets (names carry diacritics) with each family's `OFL.txt`, `font-display: swap`, and no request to a font service. Fallbacks: `'Arial Narrow', Arial, sans-serif` for Saira; `ui-monospace, Menlo, Consolas, monospace` for IBM Plex Mono. The intro's faces are in section 8.

Type scale:

| Step | Size | Setting | Use |
|---|---|---|---|
| Label | 12 px | Saira 600 at 100% width, capitals, letter spacing 0.08 em | field labels, column heads, tab labels, captions, sub-lines |
| Data | 14 px | IBM Plex Mono 500 | numbers in grids and rows, ratings, the control bar |
| Body | 15 px | Saira 500 at 87.5% width | running text, names, rows; buttons at 14 px in capitals, letter spacing 0.04 em, weight 600 (700 on the primary) |
| Heading | 22 px | Saira 700 at 62.5% width, capitals, letter spacing 0.03 em | screen and section heads, the clone's code |
| Title | 40 px, 52 px from 700 px wide | Saira 800 at 62.5% width, capitals | the score, the game's name |

Line height 1.4 for running text, 1.1 for headings, 1 for the score. Numbers use `font-variant-numeric: tabular-nums`. A size between two steps takes the nearer one. Text drawn on a canvas (the names over the figures, the banners) is sized with the drawing and stays out of the scale.

## 4. Shapes and icons

No corner is rounded.

| Element | Shape | Fill and edge | Source |
|---|---|---|---|
| Button, link in a row of links | parallelogram slanted 9 px: `polygon(9px 0, 100% 0, calc(100% - 9px) 100%, 0 100%)`; 6 px on the control bar and the back button | a 1 px edge in `line` round a plate in `raised`; the primary in `accent` with `on-accent` text; a pressed toggle on the control bar has an `accent` edge and `accent` text; at least 44 px high | styles `.btn` |
| Tag | the same parallelogram | `accent` with `on-accent` text, padding 3 px by 14 px | styles `.art .tag` |
| Panel | square, the top-right corner sliced 14 px: `polygon(0 0, calc(100% - 14px) 0, 100% 14px, 100% 100%, 0 100%)` | `surface`; the panel that needs you carries a 4 px inset strip in `accent` on its left edge, a told line one in `rust` | styles `.panel` |
| Screen head (top bar, match score) | a full-width band, at least 60 px high | over flat bands, each thinner than the one above it, as the intro's skies: from the bottom `ochre` 2 px, `rust` 4 px, `lit` 5 px, `surface` 6 px, then `shade` | styles `.bar`, `.score` |
| Action bar, control bar, tab bar | full-width bands at the foot | `shade` with a 2 px `rust` top border | styles `.act`, `.ctl`, `.tabs` |
| Tab | one of six equal columns, at least 56 px high, the icon over the label | `muted`; the current tab in `accent`, with a 4 px `accent` parallelogram (slant 4 px) along its top edge from 24% to 76% of its width | styles `.tabs` |
| Rows and grids | rows with a 1 px `line` under each; a grid of facts as cells of `bg` parted by 1 px of `line` | | styles |
| Terminal | a plate in `tt-frame` with the top-right corner sliced 14 px and a 3 px `rust` strip inside its bottom edge; the glass in `glass` with a 1 px `tt-ring` ring, half a cell round the 40 columns; inverse rows in `tt-bar` with `tt-bar-text`; text in IBM Plex Mono 500 | | styles `.bezel`, `.glass` |
| Terminal key | a word on the page's last row, in its quarter of 10 cells (fastext): red `danger`, green `success`, yellow `accent`, cyan `own`, except that a key drawing the whole world (Draw all) is yellow and always first, at the left; its row and touch area at least 44 px high; under focus or hover the quarter turns to the word's colour with the text in `glass` | | styles `.fx-k` |
| Label over a figure | `[x,y, x+w-cut,y, x+w,y+cut, x+w,y+h, x+cut,y+h, x,y+h-cut]`, `cut = h × 0.32` | the user's clone on `accent` with `on-accent` text; another on `bg` at 88% with `text`; a 3 px strip on the left in the club's mark colour (`on-accent` for the user's) | styles |
| Role shirt | a shirt in one polygon, no number, 24 units square (`RoleShirt`) | the level the clone has in the role now, born or learned by playing it, with no mark of which: `shirt-2` yellow, `shirt-3` yellow-green, `shirt-4` full green; level 1 is not drawn on the card's pitch of roles, and is `shirt-1` red where the clone stands in a slot: Squad's pitch, a slot's sheet | `game/src/components/RoleShirt.tsx` |
| Lineup pitch | a real pitch of 68 × 105 units, upright with the attack at the top, across the screen with the own goal on the left on Squad below 1000 px in landscape; the same shape for every formation. The touch and goal lines, the halfway line, the centre circle (r 9.15, 24 sides) and spot, both penalty areas (40.32 × 16.5) with their spots and both goal areas (18.32 × 5.5) at their true places, 0.5 units wide; ten mowing bands. Each slot is a box of 12 × 12.5 units at its line's depth (forwards 17, attacking midfield 31, midfield 45, defensive midfield 59, defence 72.5, libero 85.5, goalkeeper 98.5) and its lane (a line with a wide slot spread from 9 to 59 across, a central line 14 apart round the middle), so no two slots of any formation overlap and a formation change moves the shirts only; upright the pitch is at most the screen's height less 160 px (250 px on Squad) | `pitch` with bands in `pitch-a`, the lines in `pitch-line`. A slot is a shirt (the Role shirt's polygon) with a label under it on `bg`: on Tactics and the coach card a shirt in `muted` with the slot's position in `muted`; on Squad the Role shirt of the clone's level in that slot (`shirt-1` red where he cannot play it) with his shirt number on it in `on-accent`, his name (first name and DNA code, DEC-25) under it in `text`, in `danger` when a lineup problem names the slot, his condition bar on the upright pitch, the captain's C on `accent` and the injury cross at the shirt's top corners; the slot selected for a swap on `raised` with its name on `own` | `game/src/components/Pitch.tsx`, `pitch-geometry.ts` |
| Credits glyph | a C cut with straight edges and one upright bar through it, two polygons, 0.8 em, before every money value (`Money`) | the text's colour | `game/src/components/Money.tsx` |
| Radar | the five visible categories on five axes, technical at the top and clockwise; rings at 7, 5, 3 and 1 stars as solid pentagons in `raised` and `lit`; the current values in `accent`, with no range (DEC-88); each axis's short name in `muted` and its precise number in IBM Plex Mono | | `game/src/components/Radar.tsx` |
| Player card popup | a plate in `bg` with a 2 px `rust` edge and a head in `shade` over a 2 px `ochre` line, over the screen it came from with no veil; from the bottom on a phone, 40 px of the screen left above it to tap; centred and two columns from 1000 px wide in landscape | | `.card-pop` in `game/src/styles/index.css` |
| Banner | parallelogram `[sl,y0, W,y0, W-sl,y0+bh, 0,y0+bh]`, `sl = bh × 0.3`, `bh = clamp(W × 0.2, 72, 124)` | the colour of the event (section 5, labels) | match page `banner` |

The tab bar's labels are `t-label`, all at the same width and letter spacing.

The focus ring is a 2 px outline in `own`, 2 px outside the element. Touch targets are at least 44 × 44 px (`--touch-min`), except the six number heads of the draft's candidates on the phone, 2rem × 28 px (above WCAG 2.5.8's 24 px), so that their labels stand over the first row as one row stands over the next. Spacing follows a 4 px scale: 4, 8, 12, 16, 24 px. Content column: `max-width: 480px`, centred (§12.5).

In an action bar, in any row of buttons and in a dialog, the primary action (`btn-primary`, amber) is the rightmost button and the secondary actions stand to its left; a lone primary stands at the right edge. A column of full-width buttons, as on the start screen, has no left or right, so the primary stands first.

A table with column heads (the draft's candidates) lays its head and every row on one grid, the same columns and the same cells, so each head stands over its values at any width and text size; a number and its head label are centred in their cell, and the sorted column is `accent` in the head and in the rows. A list whose rows show the five categories without a head (Squad's list, the lineup's starters, bench and stands) puts each value after its short label in a cell of fixed width, the value at the cell's right edge, so the values stand in columns down the list; the goalkeeping value of an outfielder is `muted`.

From 1000 px wide in landscape, New career, Your squad (page 400), the draft and Home put the terminal in a column on the left, its cells capped at 10 px (a frame 442 px wide), held under the top bar as the lists scroll, and the lists to its right; page 400, which can be taller than the screen, scrolls with it instead, so none of its rows is cut. On page 400 the columns are the page, the squad shown and the clubs (the clubs under the squad below 1200 px); on the draft they are the squad by role on the left, the candidates' table in the middle, and page 500 over the ticker of the picks on the right; the draft's opening page puts page 500 beside the four roles. The draw keeps the same size, centred. On New career the two division tables stand one under the other in the lists' column. Below 1000 px the terminal spans the column and the lists come under it; the draft's board then reads page 500, the picks, the candidates and the squad, in one column. A club name in a list wraps only between words.

From 900 px wide, a match's summary stands in a column on the left (the score panel, goals, cards, changes and injuries) and the chosen tab in a column on the right, Ratings, Statistics or Commentary, whose keys stand over it; the Summary key goes, since the summary is always in view. The round's results stand in two columns, the user's match first at the top left. Both pages are 1000 px wide there and keep the phone's single column below 900 px.

### Icons

Each icon is drawn in a 24-unit box as a left and a right half of flat polygons, both in the current text colour. The left half moves 0.8 units left and the right half 0.8 units right, so a stencil gap splits the figure, as it splits the intro's title. Icons are 22 px in the tab bar and 20 px in a button. The eleven drawings are the set: home, squad, tactics, league, market, more, play, pause, sub, sound, stop.

### Stars

A star is two facets: left `50,4 39,38 3,38 32,60 21,95 50,73`, right `50,4 61,38 97,38 68,60 79,95 50,73`, each moved 2.5 units away from the middle. A lit facet is `accent`, an empty one `line`; a half star lights its left facet. Seven stars make a row 112 × 16 px. The game draws no star row: every value on the 0.5–7.0 scale is its number with one decimal in `t-data`, on the coach card as on the draft and the squad.

## 5. Figures and pitch

### Model E

One figure for the cards, the match screen and the intro. Each surface draws it with its own code from the measures below.

- Build: in profile, facing the way he moves, about seven heads tall. In body units: thigh 1.4, shin 1.34, torso 1.7, neck 0.62, upper arm 0.96, forearm 0.86. The head, from the top of the hair to the chin, is 2.08 × 0.38 units, about a seventh of the figure, with a skull and a jaw in profile (`E_SKULL`, 14 points; `E_JAW`, the side of the jaw and the ear, two 4-point polygons in shade).
- Polygons: flat fills, no strokes, no gradients. A limb is two tapered quadrilaterals; each elbow (radius 0.125) and knee (0.165) has an octagon filled on its own, so a bent limb shows no notch. Hands are diamonds (radius 0.15; a goalkeeper's glove 0.24); boots have 4 points; the torso has 4 points, the shorts 5.
- Colours: the skin on the near arm and the head, the skin in shade on the near leg, the neck and the jaw; the far arm is the skin × 0.66 and the far leg the shade × 0.62, so the legs sit a tone below the arms. Hair `#4a4258` on a figure with no look (the referees); the clones' hair follows the Skin rule below. The floodlights light the crown and the shoulders with an edge in `edge`. Boots `#0e0c18`, far boot `#07060c`. Goalkeepers' gloves in `text`, the far glove `#bdb8c8`.
- Skin and look (DEC-62: the clones are grey, and the legend's look is the Accord's deepfake): the Clones/Legends switch of the panel sets both, with the names. Under Clones every clone is drawn in `#c4bbd0`, `#968ca8` in shade, with one short crop in `#2c2a40` (darker than the black hair `#403a48`) and no beard (`CLONE_LOOK`). Under Legends each clone wears his legend's hair, beard and tone, one of five: very light `#ecd2c2`, light `#d8b096`, medium `#b5845e`, dark `#7e5338`, very dark `#563727`, the shade being the tone × 0.77. A legend with no look in the almanac draws one from his seed, the same in every session. Each referee draws his tone per match the same way under both settings. One source for every surface: `lookOf`, `CLONE_LOOK`, `skinFills` and `refereeTone` in `game/pages/shared/look-shapes.ts`.
- The switch's transition: each name on screen scrambles through the teletext block glyphs `▖▗▘▙▚▛▜▝▞▟▀▄▌▐█` into the other in 0.5 s, the characters that differ going in from left to right and coming out in the same order. On the match screen the figures repaint on the same clock: a cyan `#19f0ff` line rises from the feet to the crown, the new look below it and the old above, with two short flickers at 35% opacity. Under reduced motion the names and figures change at once. The first switch on the device shows one terminal row under the panel, `DEEPFAKE` in `own` and `legend faces for the colonies` from column 12, for 6 s or until tapped; it never shows again (`game/pages/shared/names-switch.js`).
- Kit: the shirt, its pattern (stripes, hoops, halves, sash) clipped to the torso with no outline, the sleeves on the upper arm, the shorts and the socks on the lower shin, the far sleeve and sock × 0.62. The shirt's hem casts a shadow on the shorts, the shorts' colour × 0.55 in a band from 0.22 to 0.05 units above the hip, so shirt and shorts stay apart in a kit of one colour.
- Card only: the lower half of the torso turned towards rust, `#4a2008` at 45%, below a hard line across it.
- Pitch only: no outline round the torso; the head is never drawn shorter than 8 CSS px, scaled about the base of the skull when the camera is far.
- Tank mode (the intro's growth tanks): the whole figure one flat shape in `#021014`, with the edge on the crown and the shoulders in `#2fd8c6`, in the float pose (legs straight, the near arm a little forward and the far one back). The tanks hold clones, so the shape stays `#021014` under both settings, with the crop a third of `#2c2a40`.

Kits worn:

- Clone's card and match screen: the kit of the clone's club, as section 2 states; goalkeepers in `GK_COLOURS`.
- Referee and the two assistants: black `#15141a` by default; a lime shirt and socks (`#c6f03c`) with black shorts when either side's shirt is dark (CIELAB lightness under 40); magenta (`#ff2bd6`) in place of lime when either side's shirt is also yellow or green (a CIELAB hue from 70° to 170° with a chroma of 30 or more in a colour that makes the shirt read). `refKit` in `game/pages/match/kits.mjs`. The assistant's flag: pole `#d9d4e4`, flag `#f4cd1f` and `#e5383f`.

The stronger foot: a clone strikes every pass, cross, shot and restart he plays with his foot with his legend's stronger foot (`footedness` in the pack): a wind-up, the contact as the ball leaves him, and a follow-through (`STRIKE`), turned to the ball. Facing right his right side is the near one, so a right-footed clone kicks with the near leg facing right and the far leg facing left; a two-footed clone kicks with the near leg. A shooter on the wing on his weaker side, right-footed in the left lane or left-footed in the right lane, cuts inside onto his stronger foot before he shoots: he runs with the ball towards the middle, inside the zone of the action. Headers, deliveries from corners and crossed free kicks, and free kicks and penalties he shoots himself have no cut.

### On each surface

Card figure: model E in a 300 × 240 frame, drawn from the clone's or legend's id by a seeded generator, so a figure is always the same.

- Backdrop: a floor band in `floor`, two beams in `beam` at 16% and 10% from a lamp at the top, and a hexagonal shadow under the figure in black at 40%.
- Poses: 11 (run, strike, dribble, header, arms-up, stance, slide, volley, and the goalkeeper's dive, catch and ready), the arms joined at the shoulder, mirrored half the time. On the card the boot turns with the shin.
- Tones are role names (`skin`, `shirt`, `hem`, …), coloured from tokens, so a token change repaints every figure.

The clone's card: the figure at full width; the clone's code at top left (heading step); the role tag at top right (section 4); the shirt number at bottom right in `ochre`, Saira 800 at 62.5% width, 34 px. Under it, the name and a sub-line at the label step, then the five categories in the radar (section 4), each value a number in IBM Plex Mono; a goalkeeping value of an outfielder in `muted`. No card shows the stature or a range (DEC-88). The card is a popup (section 4), and a list shows a star value as its number with no star symbol. The card's second column opens on one row of tabs, the five categories' attributes, then Seasons and Contract, as the current tab of section 4; on a card narrower than 460 px the two take a second row, half each.

Pitch clones (match page, `drawPose`): model E drawn each frame on the canvas, one body unit to one field unit. The stride follows the speed; a standing tackle lunges with the near leg out, a sliding tackle and a keeper's dive tilt the whole figure, a kick follows the stronger foot above. Kicks are off balance: on a shot, a lofted ball and a clearance the kicking heel comes up to about hip height on the backswing, the trunk leans over the ball as he plants and the free arm is flung up straight. A clone running with the ball leans 0.15 rad further forward with his head down and the near arm out, on the same stride. A chest control (chest out, near arm up, 0.32 s) happens only when the ball as drawn on screen comes down to his chest from in front and drops at his feet; a ball from behind or over the shoulder keeps the plain reception. The referee uses the same figure, 12% smaller (scale 0.88); the two assistants stand on the touchlines and raise a two-colour flag for an offside.

Intro (intro page, `figure`): model E in tank mode, floating in each growth tank of scene 5.

Pitch: a 2:1 dimetric view (`proj` and `groundT`) of a 68 × 95 field (95 units draw 105 m) with a camera that follows play (zoom 7 to 14), on `surround`. The pitch is `pitch` with ten bands of `pitch-a` and `pitch-b`; the lines, about 0.25 field units wide in `pitch-line`, are mitred; the centre circle is a 16-point polygon; spots, ball and shadows are polygons (6 or 8 sides). A shadow under each figure is a hexagon of black at 32%. The floodlights lay two flat bands of `accent` at 7% and 6% across the top of the view. The goals are drawn as four quads with a 1-unit net grid, the net in `text` at 12%, the posts and bar in `text`; on a goal the net turns `accent` at 18% to 68%.

Zone overlays: the 15 zones (5 lines by 3 lanes) plus the goalkeeper zone. Zone lines are dashed (0.9 on, 0.9 off) in `text` at 12%, 0.2 units wide, shown when "Zones" is pressed. The zone of the current action is a rectangle filled with the attacking club's mark colour at 18%, outlined at 50% (0.25 units). The ball holder is ringed with a hexagon in `accent` (0.3 units, radius 1.7) and the opponent he faces in `text` at 60% (0.18 units).

Labels over figures (`drawLabels`): the name on the cut-corner box of section 4, and the colour of the event for a goal (`accent`), a stop (`danger`), a foul or offside (`warning`), a yellow card (`#f4cd1f`) and a red card (`#e5383f`), with the text in `on-accent`, or `text` on a red card. A card is held over the booked clone as a rectangle in the card's colour with a 1.5 px `bg` outline.

## 6. Crests

Every fictional club has a crest composed from four values: its first and second colour, its partition and its charge (DEC-20, DEC-22). The two colours are those of its home kit, which the runtime pack carries as `kit`: the shirt fills the shield and the second colour of a striped, hooped or halved shirt fills the partition; a plain shirt's partition takes whichever palette colour stands further from the shirt, and when the charge cannot reach 3:1 on the pair the partition takes the other palette colour, then white, then black. A club with no kit keeps its two palette colours. `game/src/components/crest.ts` draws it; it has no imports, so the game's `Crest` component imports it inside the UI layer. `composeCrest(club)` returns the crest as flat polygons in painting order and `crestSvg(club, height)` as an SVG element of that height. No drawing is copied from a club's crest or from a game: each charge is drawn from its name as a simple geometric figure.

- Shield: a flat pentagon cut from plate, 100 units wide and 120 high, `0,0 100,0 100,72 50,120 0,72`. Round it runs a rim of two bands, `bg` 4.5 units wide and then `line` 3.5 units, mitred at the corners. Nothing inside the rim has an outline, a gradient or a shade.
- Fields: the first colour fills the shield and the second fills the partition's regions.

| Partition | Second colour |
|---|---|
| plain | none |
| per-pale | the right half |
| per-fess | the lower half, below y 60 |
| per-bend | below the line from the top-left corner to the point |
| per-bend-sinister | below the line from the top-right corner to the point |
| per-saltire | the left and the right triangle, meeting at the centre (50, 60) |
| per-chevron | below a chevron with its apex at (50, 44) |
| quarterly | the top-right and the bottom-left quarter |
| chief | the top band, above y 34 |
| bordure | a band 12 units wide inside the shield's edge |

- Charge: drawn in a 100-unit box and placed with its centre at (50, 50) at 68% of the shield's width. On a chief it sits on the field below the band, centred at (50, 67) at 56%; inside a bordure it is centred at (50, 48) at 58%. The beasts are heads (leo, lupa, equus, aper, taurus, ursus, cervus); the birds, the fish, the bee, the dragon and the serpent are whole; the heavenly bodies, objects, buildings and plants are plain figures (a five-pointed star, a crescent, a sun with twelve rays, a crown of three points, a wheel of eight spokes, a tower, a gate between two towers, a bridge of two arches).
- Charge colour: when the club's two colours reach 3:1 against each other (WCAG 2.2 SC 1.4.11), the charge is counterchanged: it takes the second colour on the first and the first on the second, so it changes colour where it crosses the partition. Otherwise it is the club white or the club black, whichever has the higher lowest contrast against the colours under it (the first colour, and the second when the charge lies on the partition).
- Legibility: a charge reaches 3:1 against every field it lies on, and covers at least 20 px² on a crest 24 px high, about a 4.5 × 4.5 px patch. `node scripts/check-crests.ts` paints every club's crest on a grid of one shield unit, measures both, and fails on a colour, partition or charge with no drawing, a club whose crest cannot be composed, or a charge that runs outside the shield; `bash run_tests.sh unit` runs it.
- Sizes: 24 to 32 px high in a table row, 30 to 34 px in a screen head and beside a team's name in the score, about 96 px on a card.

## 6b. Marks and the app icon

The game, its newspaper and the 14 competitions each have a mark written by `node scripts/marks.ts` as SVG files in `game/src/assets/marks/`; `node scripts/marks.ts --png` also renders the icon's PNGs. The SVGs hold only flat polygons (`M`, `L` and `Z` paths, one colour each, even-odd fill), with no text, font, image or gradient: letters are drawn as polygons.

- Plate: every square mark is 100 × 100 units on the guide's panel, the top-right corner sliced 20 units (`0,0 80,0 100,20 100,100 0,100`), edged by the crest's rim (`bg` 4.5 units, then `line` 3.5), so the dark band of the rim separates the mark from a light page and the `line` band from the dark one.
- Letters: capitals 10 units wide and 16 high with strokes of 3.5 units, the corners chamfered 3 units as the cut plates are; drawn only for the letters the marks use (F, O, T, B, A, L, R, E, N).
- Blocs: each league takes its machine's colour from the intro (§8): Mare Nostrum orange `#f2711c`, Oceanus teal `#14c8b4`, Septentrio crimson `#e8264a`, Novus Orbis sulphur `#e8c81e`, and a sign that tells the blocs apart without colour: Mare Nostrum the sun on the sea (half an octagon over a bar), Oceanus two zigzag waves, Septentrio a four-pointed star, Novus Orbis a globe (an octagon parted by its equator and meridian).

| Mark | File | Drawing |
|---|---|---|
| The game | `game.svg` | the monogram FR in the wordmark's two colours, F in `text` and R in `accent`, on a `shade` field |
| The wordmark | `game-wordmark.svg` | FOOTBALL in `text` and REBORN in `accent` on one line, on a plate slanted 8 units as the buttons are; for a head or a title, where it shows at least 24 px high |
| The newspaper | `newspaper.svg` | a sheet in `text` with its corner cut, a masthead in `bg`, a headline in `rust` and three lines of text in `line`, on a `shade` field; the newspaper takes its masthead's name from the league (runtime-design §12.9), so its mark carries no name |
| Liga Prima of a league | `liga-prima-<league>.svg` | the bloc's sign in `on-accent` on a field of the bloc's colour, one bar under it |
| Liga Secunda of a league | `liga-secunda-<league>.svg` | the bloc's sign in the bloc's colour on a `shade` field, two bars under it |
| A league's cup | `calix-<league>.svg` | a calix (an octagonal bowl, a stem and a foot) in `shade` on a field of the bloc's colour, the bloc's sign on the bowl in the bloc's colour |
| Calix Victorum | `calix-victorum.svg` | the calix in `accent` with a five-pointed star on the bowl, on a `shade` field, four bars in the blocs' colours under it |
| Calix Bellatorum | `calix-bellatorum.svg` | the calix in `muted` with two blades crossed in saltire, on a `shade` field, the four bars under it |

`<league>` is the Latin genitive of the bloc's name, as in the division names: `maris-nostri`, `oceani`, `septentrionis`, `novi-orbis`. The 14 competitions take the engine's ids (runtime-design §19.1): 0–7 the divisions, 2 × league + tier; 8–11 the league cups; 12 Calix Victorum; 13 Calix Bellatorum. `COMPETITIONS` in `scripts/marks.ts` holds each one's name and file.

The app icon: `icon.svg`, the game's mark, rendered as `icon-192.png` and `icon-512.png` with a transparent corner; `icon-maskable.svg`, `bg` to the edges and the two-colour monogram 40 units high inside the central circle of radius 40 (the maskable safe zone), rendered as `icon-maskable-192.png` and `icon-maskable-512.png`.

Legibility: every piece of a mark reaches 3:1 against the colour it lies on and shows at least 4 px² on the mark 24 px high; the lowest contrast is the Septentrio sign on its crimson field, 4.29:1, and the smallest piece a bloc bar of the continental cups, 5.1 px². `node scripts/check-marks.ts` measures both on the painted SVG files and fails on a competition with no mark, a missing mark or icon file, an SVG that does not parse, an SVG with text, a font, an image or a link, and an icon PNG of the wrong size; `bash run_tests.sh unit` runs it.

## 7. Motion and sound

Things appear in hard steps, with no slide and no fade; the one slide is the live table's during a Simulate to run.

| Element | Motion | Duration | Source |
|---|---|---|---|
| A new screen | comes in three bands (the head, the content, the bars at the foot), each shown whole at once | at 0, 50 and 100 ms | styles `.in` |
| Score on a goal | the score switches to `accent` and back, twice | 300 ms a blink, 600 ms in all | styles `.goal` |
| Banner | comes in on three steps 50 ms apart and goes in one step; the pitch dims under it to 0.3 to 0.38 | 100 ms in; it stays up for the stoppage (goal 3.4 s, injury 3.8 s, substitution 2.4 s, half-time 2.8 s, kick-off 1.1 s at 1x) | match page `HOLD` |
| Replay mark | opacity 1 to 0.3 and back, in steps | 1.1 s, repeating | match page `rblink` |
| Rating change | the value in `success` (up) or `danger` (down) on `raised`, then back in one step | 1.8 s | match page `rup`, `rdown` |
| Live table | while a Simulate to run plays a matchday, each row of the user's division's table slides from its old place to its new one; beside the club, ↑ and the places gained in `success`, ↓ and the places lost in `danger` | 300 ms, ease-out; the arrows stay until the next matchday | `LiveRun` |
| Card, call | card 1.4 s, red-card banner 2.4 s, the word for a foul or offside 1 s | as stated | match page `CARD_SHOW`, `RED_SHOW`, `CALL_SHOW` |
| Camera and ball | blend between targets, ease-in-out | 0.38 s | match page `blend` |
| Progress bar | fills at the rate of the work | 0.25 s, linear | styles `.prog` |
| Terminal page turn | page 100's rows hide under its header, the header's date steps through each calendar day to the new one, then the rows come back one after another; a tap or a key shows the page whole | 60 ms a calendar day (one a frame at most) and 40 ms a row, 0.6-0.7 s a window day; Simulate to… a quarter of that, with each day whole for 30 ms and at least one frame | game |
| Draft ticker | the other clubs' picks appear one at a time at the top of the list, the newest in `accent` | each round's first pick a second after the one before, each next gap 0.8 of the one before down to 250 ms a pick, faster when more clubs pick, so a playback's fast part takes 3 s at most; the rest of a round after the user's pick plays at that fast pace from its first pick; Skip shows them whole | `DraftTicker`, `ticker-pace.ts` |
| Draft candidate taken | as the ticker plays a pick, the clone's candidate row turns `shade` with `muted` text and "→ club" in place of its Pick key, then leaves the list; the count of free clones drops as the pick plays | 1 s taken, then gone in one step; Skip, and reduced motion, take every taken row out at once | `Candidates` in `Draft.tsx`, `boardCandidates` |
| Match clock | one match minute | 4 s of play at 1x, plus stoppages; 2x, 4x, 8x divide it | match page `SPM` |

Under `prefers-reduced-motion` the interface does not move: screens and banners appear whole, the score and the replay mark do not blink, and a terminal page and the draft's ticker show whole, the draft's taken candidates leaving the list at once, and the live
table's rows jump to their places. The figures on the pitch still move.

The world draw's beep, with the panel's sound on: each club that appears on a league's page plays a 75 ms square tone through a low-pass at 2.2 times its pitch, with a 5 ms attack and an exponential fall, peak 0.1; C6 (1046.5 Hz) on a Liga Prima page, G5 (784 Hz) on a Liga Secunda page. A complete page plays a triangle chord, C major on a Liga Prima page and G major on a Liga Secunda page, 0.42 s, peak 0.07 a note, 0.09 s after the last tone. Skip, a tap that fills the page and reduced motion play the chord alone; Draw all and Esc play nothing. Page 400 sounds the same as its 18 clones come out, at the pitch of the user's division, and so does each window day page 100 turns to, one tone as its date settles, with no chord. Same compressor and master gain 0.4 as the intro; the audio context opens in a tap, a click or a key and closes 0.7 s after the draw, or page 400's fill, ends.

Match sound (match page; the recordings are listed in `THIRD_PARTY.md`): off by default; the first tap on the sound button creates the audio context. The crowd is recorded (five CC0 clips: a murmur bed, a roar that rises near the box and in a chance, goal cheers for home and away, groans for misses and saves, a chant in calm stretches); clapping, fans' whistles, ball contacts, the referee's whistle and booing are synthesised. Crowd levels follow the play: they rise in the penalty area and on chances, drop after a miss, and stop on pause; the crowd protests fouls more when the foul is on its own side.

## 8. The intro

The intro (`game/pages/intro/page.html`) tells the setting of DEC-52 in six scenes and a title, drawn on a canvas. It keeps its own palette and its own typefaces, listed here; the screens after Continue follow sections 2 to 7. The game opens on the intro at every load, with the two faces bundled.

- Drawing: flat polygons with few vertices, flat fills, hard edges, the clipped corners of the panels, silhouettes instead of detail. No pixel art and no gradients, the title included.
- Skies: stacks of flat colour bands, each thinner than the one before it, crossed by drifting bands of translucent fog.
- Colour: Blade Runner at night, dark but with vivid neon.
  - Dark smog and fog as the base; the mid-tones carry colour (deep blue-violet, teal, petrol), never plain grey.
  - The horizon glows purple and magenta on the low smog, and on the wet ground below it.
  - Light sources are fully saturated (neon cyan, magenta and red, sodium amber) and sit inside one or two flat translucent glow bands.
  - Lit windows appear only in scene 1, the last human city, where they go dark. From scene 2 on, the world has no inhabited buildings and no signs: neon is machine light only (status strips, data pulses, beacons), and the domes are the only places lit from inside.
  - The bloc colours are saturated, short of candy tones.
- References, as influences only (no composition, character, object or frame is taken from them):
  - Another World (1991): deep blues and cold purples, skies in a few flat bands, black silhouettes. Used for the night skies, the dusk of scene 6 and the backdrops of scenes 3 to 5.
  - Blade Runner (1982): a near-black night, sodium amber, light glowing in haze, the city's light on low smog, orange flare stacks, searchlights, red warning lights. Used for every light source, the horizon glow, scene 2's heat stacks and the searchlights; its orange haze gives scene 1's smog.
  - Flashback (1992): cold teal and petrol metal, murky liquid. Used for the machines and the growth tanks.
- Scenes:
  1. The past: the last human city under a huge pale sun seen through orange smog, with heat haze, its windows going dark one by one, red warning lights on the spires, and two ships climbing away.
  2. The present, 7863: four windowless data-centre monoliths with cut corners wake as their bloc names are typed. Their bloc colour runs up the face as status strips with data pulses, lights a status band under the cap and blinks in a beacon on the mast. Cooling towers vent steam at both ends, heat stacks burn between the machines, pylons carry cables in through the gaps, and cyan pulses run along the cooling-water main, under a night sky that glows magenta at the horizon.
  3. A simulated war on a cyan grid. The tiles fall with magenta, then red edges, and four equal strength bars fall together.
  4. A ball bouncing off a grid wall while four predicted arcs miss it. The cells it crosses light magenta, its trail runs from sodium amber to magenta, and the floor line is cyan.
  5. A DNA helix in cyan and magenta feeding growth tanks of teal liquid, the last one frozen. A clone floats in each of the others: model E in tank mode (section 5).
  6. A faceted dome in a desert at dusk, the sky violet over a magenta horizon. The dome is lit amber from inside as the floodlights come on, and stands on a ring-shaped base that curves with its rim and carries a row of lit windows. Red warning lights blink on the masts.
  7. The title FOOTBALL / REBORN over the ruins of the old city, half-buried in dust, dark and broken, with no lights. Among the ruins stand machine monoliths with status strips and red beacons, cooling towers venting steam, and pylons with cables; in the distance, three domes lit amber from inside. Then Continue.
- Title:
  - Black Ops One 400, stencil capitals, upright, on two lines, letter spacing 0.03 em. FOOTBALL spans about 86% of the screen width, up to 980 px, unless the screen is too short.
  - Letters in flat night violet, with a flat dark magenta extrusion down and to the right, 7% of the type size deep, a dark outline and the unlit tube.
  - A neon edge outside the letters, from the outside in: a magenta glow band, a cyan glow band, a cyan tube and its pale core. It sputters on when the title lands, then stutters at irregular intervals; while it is off, the unlit tube shows in dark violet.
  - No scanlines. Every few seconds a horizontal glitch slides one to three bands sideways for a few frames, each cut marked by a cyan or magenta line.
  - The title falls into place in 0.7 s and lands with a short jolt.
- Text: Oxanium 500, typed at 40 characters a second, each sentence on its own line, under the picture. Each bloc name takes its bloc's text colour.
- Typefaces: Black Ops One (James Grieshaber and Eben Sorkin, one weight) for the title only; Oxanium (Severin Meyer) for the typed text. Both are under the SIL Open Font License 1.1, and the game bundles them with the other faces (section 3). The title's face is set in one constant, `TITLE_FACE` (family, weight, letter spacing); its colours are in `TITLE_MAT`. A different face needs changes there only, and the title is resized from the face's own width and cap height.
- Pacing:
  - A scene lasts at least 5.5 s, longer when its text needs it: 3.6 words a second, then a 0.7 s hold.
  - The scenes last 10.2, 10.2, 5.5, 8.0, 10.5 and 11.3 s, about 56 s in all before the title.
  - Each scene fades in from black and out to black in steps, over 0.35 s.
  - The scenes advance on their own. A click, Space or Enter moves to the next one at once, with a 0.25 s fade-in.
  - Esc or Skip goes to the title.
- Sound:
  - Synthesised with Web Audio, with no audio files.
  - Off by default in the browser, on by default in the Android app, where it plays from the first scene. The sound button next to Skip (44 px, cut corners, the sound icon) creates the audio context on the first tap; a second tap mutes.
  - A low drone sits under every scene, on a different note per scene: A1, F1, D1, E1, F♯1, and D1 for the title. Each drone is three slightly detuned saws under a slowly breathing low-pass, and a sine under them.
  - On a scene change, on its own or by a click, Space, Enter, Esc or Skip, the outgoing drone and the incoming one overlap and crossfade over 1.5 s at equal power, so the bass never stops or dips. A second change during a crossfade starts a new one from the levels the drones have reached. Esc or Skip from scene 3 keeps its drone, because the title has the same note.
  - Over the drone:
    - scene 1: wind, a thin heat hiss, and a rumble as each ship climbs;
    - scene 2: a hum as each machine wakes;
    - scene 3: low impacts, and a deeper boom as the grid falls;
    - scene 4: a thud at each bounce;
    - scene 5: a slow pulse and a few bubbles in the tanks;
    - scene 6: a muffled crowd that grows with the floodlights, and a clunk as each mast switches on;
    - title: a heavy metallic hit with a six-second tail as the title lands, and the hum of the neon, which drops out when the neon flickers.
  - Soft ticks follow the typed characters.
  - A manual advance cuts the scene's sounds in 30 ms, while the drones crossfade. Mute fades the drone out in about 30 ms. Continue stops all sound and closes the audio context.
  - A compressor and a master gain of 0.4 keep the level modest; the title hit, the loudest moment, peaks near −7 dBFS.
  - The sound also plays under reduced motion.
- Screen: the screen stays on from the start of the intro to Continue, with the match page's method (`AWAKE`): a Screen Wake Lock in a secure context, otherwise a muted, invisible looping video made from a canvas. It is dropped while the page is hidden and taken again when the page comes back.
- Reduced motion: each scene is a still with its text shown whole; the scenes still advance on their own.

| Role | Hex | Where |
|---|---|---|
| Base | ink `#020407`, night `#060b16`, deep `#0a1630`, navy `#0b1640` | grounds, silhouettes, backdrops, dome glass |
| Mid-tones, petrol to teal | `#12263a` `#1e4a5a` `#2f6a7a` | machine faces, pipes, masts, tank caps, glass outlines |
| Night sky, top to the horizon glow | `#020407` `#050a18` `#0a0f2a` `#141440` `#22185a` `#3a1a66` `#6a1a6e` `#a02a7a` | scenes 2 and 7; fog in `#2a1c5a`; wet ground `#1c0c30` in scene 2 |
| Dusk, top to horizon | `#03040e` `#080a24` `#10123a` `#1e1650` `#341a60` `#5a1a6a` `#8a2470` `#b83a6a` | scene 6 sky |
| Heat smog, top to horizon | `#140a0c` `#24100f` `#3a1a12` `#5a2a16` `#7e3e1a` `#a4581e` `#c87a28` `#e0a040` | scene 1 sky and fog; dust in scene 6 |
| Pale sun | disc `#fbeec2`, light side `#fffae6`, glow bands `#ffe6a8` `#ffd88a` | scene 1 |
| Sodium amber | `#ffae2e` (light `#ffd27a`, dark `#b8661a`) | scene 1 windows, road line, ships, impact rings, ball trail, floodlights, domes in scenes 6 and 7, typing cursor |
| Neon cyan | `#19f0ff`, searchlights `#9fe8ff` | scene 2 water main, scene 3 grid and counter, scene 4 floor line, scene 5 helix and tanks, title tube and inner glow band |
| Neon magenta | `#ff2bd6` | scene 3 falling tiles, scene 4 lit cells and trail, scene 5 helix, title outer glow band |
| Neon red | `#ff2a3a` | warning lights in scenes 1, 2, 6 and 7 (spires, pylons, masts, the title's monoliths), scene 3 falling tiles and flash |
| Flare | `#ff6a1a`, core `#ffd27a` | scene 2 heat stacks |
| Steam | `#6a6896` `#8a86b4` | cooling towers in scenes 2 and 7; towers `#0c0a22`, lit facet `#17153c` |
| Ruins and dust | far `#140e2a`, slabs `#1c1536`; near `#07060e`, slabs `#16122a`; dunes `#22143a`/`#100a1e`, `#2a183c`/`#0e0818`, `#38204a`/`#140a1e`; blown dust `#5a4470` | scene 7 |
| Tank liquid | `#031a1e` `#053038` `#08505a` `#0e7a80`; frozen `#0e1a30` `#1a3050` `#3a6a90` `#9fd8f0` | scene 5 |
| Dunes, lit and shaded | `#3a1a3a`/`#1e0c22`, `#7a3a2a`/`#3a1420`, `#a8562a`/`#5a2018` | scene 6, far to near |
| Mare Nostrum, orange | `#f2711c` (dark `#7a3009`, light `#ffb27a`); text `#ff8a3d` | machine strips, pulses, status band and beacon, army, prediction, helix rungs; bloc name in the text |
| Oceanus, teal | `#14c8b4` (dark `#0a5a52`, light `#8af2e4`); text `#2fd8c6` | same |
| Septentrio, crimson | `#e8264a` (dark `#6e0f22`, light `#ff8ca0`); text `#ff5470` | same |
| Novus Orbis, sulphur | `#e8c81e` (dark `#6a5a0a`, light `#fff08a`); text `#f0d23a` | same |
| Title letters | night violet `#1c1446`, extrusion `#4a0e44`, outline `#020407`, unlit tube `#2a1e5a`; neon glow bands `#ff2bd6` and `#19f0ff` at 45% opacity, tube `#19f0ff`, core `#d8fcff` | scene 7 (`TITLE_MAT`) |

The four bloc text colours reach 6.6:1 (crimson) to 13.7:1 (sulphur) against the intro background `#020407`.
