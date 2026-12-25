// The English commentary of the chronicle: docs/match-commentary.en.json's keys and lines, which follow the sample
// judged in docs/match-chronicles.md, with alternatives added so every key holds at least 3 lines and every quiet key at least 8,
// and the keys the engine's events need beside them (lost.loose, stop.user, stop.extra). `lane` and `from` are lookups by lane
// (left, middle, right), not alternatives. Placeholders: {name} the clone the line is about, {other} the second clone, {gk} the
// keeper, {team} the side of the line, {opp} the other side, {lane} and {from} the lane, {n} a count, {score} the score line.
export const COMMENTARY_EN: Record<string, readonly string[]> = {
  lane: ['on the left', 'through the middle', 'on the right'],
  from: ['from the left', 'from the middle', 'from the right'],

  'kick-off': ["We're under way: {team} gets us started.", 'Kick-off. {team} moves it first.', '{team} kicks off.'],
  'second-half': ['The second half is under way.', 'We go again for the second half.', 'The teams are back out for the second half.'],
  'extra-time': ['Extra time.', 'Ninety minutes are not enough: extra time.', 'Extra time begins.'],
  'extra-second': ['The second half of extra time.', 'They change ends for the last fifteen minutes.', 'The last fifteen minutes of extra time begin.'],
  'added-time': ['{n} minutes of added time.', 'The board shows {n} added minutes.', 'The fourth official signals {n} added minutes.'],
  'added-time.one': ['One minute of added time.', 'The board shows one added minute.', 'Just one added minute.'],
  'added-time.none': ['No added time.', 'The board shows no added time.', 'No time is added on.'],
  'half-time': ['Half-time: {score}.', 'The referee blows for half-time: {score}.', 'That is the first half: {score}.'],
  'full-time': ['Full-time: {score}.', 'The referee blows for full-time: {score}.', 'It ends {score}.'],
  'regular-end': ['End of normal time: {score}.', 'Ninety minutes played: {score}.', 'Normal time ends {score}.'],
  'extra-half-time': ['End of the first half of extra time: {score}.', 'Fifteen minutes of extra time played: {score}.', 'Halfway through extra time: {score}.'],
  'extra-end': ['End of extra time: {score}.', 'Extra time is over: {score}.', 'The referee ends extra time: {score}.'],

  'quiet.back': [
    '{name} plays it around at the back.', '{team} keeps it in defence with {name}.', '{name} looks up and finds nobody.', '{name} takes his time {lane}.',
    'The ball goes to {name}, in no hurry.', '{name} lays it off short.', '{name} shields the ball from {other}.', '{name} gets away from {other} and stays deep.',
    'Slow build-up from {team}: {name} has it now.', '{name} starts again from the back.', '{name} plays a short one-two.', '{name} waits for the team to push up.',
  ],
  'quiet.mid': [
    '{name} picks it up in midfield.', '{name} tries to set the tempo.', '{name} skips past {other} and looks forward.', '{team} passes it around in midfield with {name}.',
    '{name} spreads the play.', '{name} switches the play.', '{name} keeps the ball {lane}.', '{name} turns neatly away from {other}.', 'The tempo drops: {name} keeps it.',
    '{name} plays it short and asks for the return.', '{name} calls for it in midfield.', '{name} holds off {other} and keeps the ball.',
  ],
  'quiet.front': [
    '{name} goes forward {lane}.', '{name} runs at {other}.', '{name} looks for the pass on the edge of the final third.', '{team} pushes forward with {name}.',
    '{name} holds it up on the edge of the area.', '{name} gains ground {lane}.', '{name} slows it down and waits for support.', 'Good touch from {name} between the lines.',
    '{name} gets past {other} for pace.', '{name} lays it back and makes the run.', '{team} tries to get up the pitch: {name} has it.', '{name} cuts inside.',
  ],
  'quiet.box': [
    '{name} gets into the area.', '{name} is close to goal.', 'A scramble in the area, {name} keeps it.', '{name} slips away from {other}.',
    '{team} pins {opp} back in its area.', '{name} controls it in the area and looks for space.', '{name} turns in the area, {other} closes him down.',
    '{name} holds the ball with his back to goal.', '{name} waits in the area for a team-mate.',
  ],
  'quiet.flank': [
    '{name} reaches the byline {lane}.', '{name} gets into the area {from}.', '{name} beats {other} on the byline.', '{name} puts it in, the defence clears it short.',
    '{name} crosses {from}, nobody gets there.', '{name} looks for a team-mate from the byline.', '{name} cuts back onto his stronger foot and looks across.',
    '{name} goes round {other} {lane}.', '{team} works it wide to {name}.',
  ],
  'quiet.keeper': [
    'Back to {name}.', 'The ball goes back to {name}.', '{name} takes it from his defenders.', '{team} goes back to {name}.', '{name} controls the back-pass.',
    '{name} has it at his feet.', '{name} waits for a team-mate to show.', '{team} starts again from {name}.',
  ],
  'lost.back': [
    '{name} closes down {other}.', '{name} gets there before {other}.', '{name} wins it back.', '{name} snuffs out the {opp} move.', '{name} wins the challenge with {other}.',
    '{name} reads the pass and cuts it out.', 'Good block from {name}.', '{other} mistimes it, {name} takes advantage.', '{name} heads it clear.', 'Clean tackle from {name} on {other}.',
  ],
  'lost.mid': [
    '{name} nicks it off {other}.', '{other} loses it, {name} picks it up.', '{name} wins the challenge in midfield.', 'Misplaced pass from {other}: {name} takes it.',
    '{name} intercepts in midfield.', '{other} miscontrols, {team} goes again with {name}.', '{name} wins it back {lane}.', '{other} is closed down by {name}.',
  ],
  'lost.front': [
    '{name} steals it high up the pitch, {other} is left behind.', 'Pressure from {name}: {other} loses it.', '{other} is caught in possession, {name} is already there.',
    '{team} wins it back high up with {name}.', '{name} pounces on the ball {other} lost.', '{other} hesitates and {name} takes it off him.',
    '{name} hunts down {other} and wins it.', '{opp} loses it in its own half: {name} has it.',
  ],
  'lost.keeper': [
    '{name} comes out and claims it.', '{name} gathers the ball.', '{name} comes off his line and gets there first.', 'An easy one for {name}.',
    '{name} collects it before {other} can reach it.', '{name} smothers it at the feet of {other}.', 'The ball runs through to {name}.', '{name} picks it up cleanly.',
  ],
  'lost.loose': [
    '{team} wins the ball {lane}.', 'The ball breaks to {team} {lane}.', '{opp} gives it away {lane}.', 'Possession changes {lane}: {team} has it.',
    '{team} picks up the loose ball {lane}.', 'A loose pass, and {team} takes it {lane}.', '{opp} loses the thread {lane}.', '{team} gets the ball back {lane}.',
  ],
  distribute: [
    '{name} kicks it long.', '{name} launches it towards halfway.', '{name} plays it short.', '{name} takes his time.', '{name} gives it to a defender.',
    'Long kick from {name}.', '{name} throws it out to the flank.', '{name} rolls it out to a full-back.',
  ],
  'throw-in': ['Throw-in to {team} {lane}.', '{team} takes the throw {lane}, {name} has it.', '{name} takes a quick throw {lane}.'],
  'goal-kick': ['Goal kick for {team}.', '{name} takes the goal kick.', '{opp} puts it out: goal kick to {team}.'],
  corner: ['Corner to {team} {from}.', '{team} wins a corner {from}.', '{team} earns a corner {from}.'],
  recycled: ["{name}'s delivery comes back out, {team} keeps it.", '{name} puts it in, the ball comes back to {team}.', "{opp} only half-clears {name}'s delivery."],
  cleared: ["{name}'s delivery is cleared.", '{name} puts it in, {opp} gets it away.', "{opp} heads {name}'s delivery clear."],
  offside: ['{name} is caught offside.', 'The flag goes up: {name} offside.', 'Offside against {name}.'],
  foul: ['{name} fouls {other}.', '{name} brings down {other}.', 'Free kick: {name} trips {other}.', '{name} catches {other} late.'],
  'foul.danger': [
    '{name} brings down {other} near the area: free kick to {opp}.', 'Free kick to {opp} within range: {name} on {other}.', '{name} stops {other} on the edge of the area: free kick.',
  ],
  'foul.penalty': ['{name} brings down {other} in the area: penalty to {opp}!', 'Penalty! {name} fouls {other} in the box.', '{name} takes {other} down in the box: the referee points to the spot!'],
  'foul.lost': [
    '{name} loses the ball and fouls {other}.', '{name} loses the ball and brings down {other}.', 'Free kick: {name} loses the ball and trips {other}.',
    '{name} loses the ball and catches {other} late.', '{name} loses the ball to {other} and pulls him back.',
  ],
  'foul.lost.danger': [
    '{name} loses the ball and brings down {other} near the area: free kick to {opp}.', 'Free kick to {opp} within range: {name} loses the ball and fouls {other}.',
    '{other} takes the ball off {name}, who brings him down near the area: free kick to {opp}.',
  ],
  'foul.lost.penalty': [
    '{name} loses the ball and brings down {other} in the area: penalty to {opp}!', 'Penalty! {name} loses the ball and fouls {other} in the box.',
    '{other} takes the ball off {name}, who brings him down in the area: penalty to {opp}!',
  ],
  yellow: ['{name} is booked.', 'Yellow card for {name}.', 'The referee shows {name} a yellow card.'],
  'second-yellow': ['Second yellow for {name}: {team} is down a man.', '{name} picks up a second booking and is sent off.', 'A second yellow, then red, for {name}.'],
  red: ['Straight red for {name}! {team} is down a man.', '{name} is sent off with a straight red card.', 'Red card! {name} is off.'],

  'wide.near': [
    '{name} shoots from inside the area: wide.', '{name} blazes it over.', "{name}'s effort {from} goes wide.", '{name} hits it first time: over.', 'A chance for {name}: wasted.',
    '{name} from close range, wide of the post.', '{name} drags it wide from a good position.', 'Low shot from {name}: just wide.', '{name} cannot find the target.',
  ],
  'wide.far': [
    '{name} tries from distance: over.', 'A long-range effort from {name}, no danger.', '{name} shoots from the edge of the area: wide.', '{name} lets fly from distance: wide.',
    '{name} tries a shot from outside the box: wide.', '{name} tries his luck from range: well off target.', '{name} from distance: over the bar.', '{name} shoots: into the stand.',
  ],
  'wide.header': ['{name} heads it wide.', '{name} rises highest but heads over.', 'Header from {name}: off target.'],
  'wide.free-kick': ['{name} takes the free kick: over the wall and over the bar.', '{name} curls the free kick wide.', '{name} goes for goal from the free kick: wide.'],
  'wide.penalty': ['{name} misses the penalty!', '{name} puts the penalty wide.', '{name} sends the penalty over the bar!'],
  // a shot that wins a corner is told as deflected, never as wide, over or no danger
  'deflected.near': [
    '{name} shoots from inside the area: deflected behind.', "{name}'s effort {from} takes a deflection and goes behind.",
    '{name} hits it first time, and an opponent turns it behind.', 'Low shot from {name}: it goes behind off an opponent.',
  ],
  'deflected.far': [
    '{name} tries from distance: deflected behind.', 'A long-range effort from {name}: it goes behind off an opponent.',
    '{name} shoots from outside the area, and a touch takes it behind.',
  ],
  'deflected.header': [
    '{name} heads it at goal: deflected behind.', 'Header from {name}: it goes behind off an opponent.',
    '{name} wins the header, and an opponent turns it behind.',
  ],
  'deflected.free-kick': [
    '{name} goes for goal from the free kick: deflected behind.', '{name} curls the free kick, and it goes behind off an opponent.',
    "{name}'s free kick takes a touch and goes behind.",
  ],
  'deflected.penalty': [
    "{gk} gets a hand to {name}'s penalty and turns it behind!", '{name} takes the penalty, and {gk} pushes it behind!',
    "{name}'s penalty goes behind off {gk}!",
  ],
  'woodwork.near': ['{name} hits the post!', '{name} from close range: off the bar!', '{name} goes for goal and hits the woodwork!', 'Low shot from {name}: it hits the post!'],
  'woodwork.far': ['{name} tries from distance: off the bar!', 'Long-range shot from {name}, and the post denies him!', '{name} from distance: it hits the woodwork!'],
  'woodwork.header': ['{name} heads it against the bar!', 'Header from {name}: off the post!', '{name} rises and heads it onto the woodwork!'],
  'woodwork.free-kick': ['{name} takes the free kick: off the post!', '{name} curls the free kick over the wall and onto the bar!', "{name}'s free kick hits the woodwork!"],
  'woodwork.penalty': ['{name} hits the post from the spot!', '{name} smashes the penalty against the bar!', "{name}'s penalty comes back off the woodwork!"],
  'woodwork.corner': [
    '{name} hits the post, and the ball goes behind off the goalkeeper!', '{name} hits the bar, and the ball goes behind off the goalkeeper!',
    "{name}'s shot comes off the woodwork and goes behind off the goalkeeper!",
  ],
  'save.near': [
    'Great save from {gk} to deny {name}.', '{name} one on one with {gk}: saved.', "{gk} parries {name}'s shot.", '{name} hits it hard: {gk} is equal to it.',
    'Sharp reflexes from {gk} against {name}.', '{gk} comes out and blocks {name}.',
  ],
  'save.far': [
    "{name}'s shot from the edge of the area: {gk} holds it.", "{gk} saves {name}'s shot comfortably.", '{name} from distance, {gk} gathers at the second attempt.',
    'Weak effort from {name}, {gk} collects.', "{gk} holds {name}'s long-range shot.", '{name} shoots straight at {gk}.',
  ],
  'save.header': ['{name} heads it, {gk} holds it.', "{gk} keeps out {name}'s header.", "{name}'s header is straight at {gk}."],
  'save.free-kick': ['{name} takes the free kick: {gk} tips it away.', "{name}'s free kick is saved by {gk}.", '{gk} gets down to save the free kick from {name}.'],
  'save.penalty': ['{gk} saves the penalty from {name}!', "{name}'s penalty is saved by {gk}!", '{gk} guesses right and stops {name} from the spot!'],
  'blocked.free-kick': ['{name} takes the free kick: it hits the wall.', "{name}'s free kick is blocked by the wall.", 'The wall stops the free kick from {name}.'],
  'one-on-one.save': ['{name} is through on goal, but {gk} saves.', '{gk} stands tall and keeps out {name} one on one.', 'One on one with {gk}, {name} is denied.'],
  'one-on-one.wide': ['{name} goes one on one with {gk} and drags it wide.', 'Through on goal, {name} puts it wide of {gk}.', '{name} shoots past {gk} and wide.'],
  'one-on-one.blocked': ['{name} is through on goal, but {gk} blocks the shot.', "{gk} throws himself in the way of {name}'s one-on-one.", 'One on one with {gk}, {name} is blocked.'],
  'one-on-one.woodwork': ['Through on goal, {name} beats {gk} and hits the woodwork.', '{name} is one on one with {gk} and strikes the woodwork.', '{name} goes for goal past {gk}: off the woodwork.'],
  // a shot that wins a corner is told as deflected, never as wide, over or no danger
  'one-on-one.deflected': [
    '{name} is through on goal, but {gk} gets a touch and turns it behind.', 'One on one with {gk}, {name} shoots, and it goes behind off the goalkeeper.',
    "{gk} comes out and gets a hand to {name}'s shot, which goes behind.",
  ],
  'rounded.shot': ['{name} goes round {gk}, but the angle is too tight.', '{name} rounds {gk} and shoots from the angle, but it does not go in.', 'Past {gk}, {name} is forced wide and the chance goes.'],
  // a shot that wins a corner is told as deflected, never as wide, over or no danger
  'rounded.deflected': [
    '{name} goes round {gk} and shoots: deflected behind.', '{name} rounds {gk}, and the shot goes behind off an opponent.',
    'Past {gk}, {name} shoots, and an opponent turns it behind.',
  ],
  'rounded.keeper': ['{name} goes round {gk}, but the ball runs through to the keeper.', '{name} rounds {gk}, and {gk} gets back to gather the ball.', '{name} goes past {gk}, but the ball runs away and the keeper collects.'],
  'rounded.box-foul': ['{name} goes round {gk} and is brought down in the box: penalty!', '{name} rounds {gk}, who trips him in the area: penalty!', 'Penalty! {gk} brings down {name} after he goes round him.'],
  'rounded.foul': ['{name} goes round {gk} and is brought down: free kick.', '{name} rounds {gk}, who catches him outside the area: free kick.', 'Free kick: {gk} trips {name} after he goes past him.'],
  'rounded.goal-kick': ['{name} goes round {gk} and the ball runs out for a goal kick.', '{name} rounds {gk} and shoots wide; goal kick to {opp}.', '{name} goes past {gk} and the move ends in a goal kick to {opp}.'],
  'rounded.corner': ['{name} goes round {gk} and the ball goes out for a corner to {team}.', '{name} rounds {gk}, and {team} wins a corner.', '{name} goes past {gk} and the shot is turned behind for a corner to {team}.'],
  'rounded.throw-in': ['{name} goes round {gk} and puts the ball out for a throw-in to {opp}.', '{name} rounds {gk} and the ball goes out for a throw-in to {opp}.', '{name} goes past {gk} and the move ends in a throw-in to {opp}.'],
  'rounded.recovered': ['{name} goes round {gk}, but {opp} recovers.', '{name} rounds {gk}, but the ball runs away and {opp} gets back to recover.', 'Past {gk}, {name} cannot keep the ball and {opp} recovers it.'],
  'rounded.attacker-foul': ['{name} goes round {gk} and fouls him: free kick to {opp}.', '{name} rounds {gk} and pushes him over: free kick to {opp}.', 'Free kick to {opp}: {name} catches {gk} after going round him.'],
  'rounded.keep': ['{name} goes round {gk} and keeps the ball for {team}.', '{name} rounds {gk}, and {team} keeps possession.', '{name} goes past {gk} and holds on to it for {team}.'],
  error: ['Mistake from {name}.', '{name} gives it away with a poor clearance.', '{name} gifts possession.'],
  'mistake.back': [
    '{name} turns in front of goal and plays it all the way back to his own defence, a mistake.', 'Mistake from {name}, who has the goal ahead of him and plays it back towards his own area.',
    '{name} has team-mates ahead of him but plays it back into his own half, a poor choice.',
  ],
  'mistake.box': [
    'Mistake from {name}, who plays it across his own area from the flank.', '{name} plays it across the face of his own goal from the flank, a mistake.',
    '{name} sends it across his own box from the wing, a risky choice.',
  ],

  'goal.opener': ['GOAL! {team} takes the lead: {name} scores.', 'GOAL! {name} breaks the deadlock.', 'GOAL! The first goal of the match, from {name}.'],
  'goal.lead': ['GOAL! {name} puts {team} back in front.', 'GOAL! {team} leads again through {name}.', 'GOAL! {name} gives {team} the lead once more.'],
  'goal.equaliser': ['GOAL! {name} equalises.', 'GOAL! {name} levels it.', 'GOAL! {team} is level through {name}.'],
  'goal.late': ['GOAL! {name} puts {team} ahead late on.', 'GOAL! {name} scores with time running out.', 'GOAL! A late goal from {name} puts {team} in front.'],
  'goal.more': ['GOAL! {name} extends the lead for {team}.', 'GOAL! {team} goes further ahead through {name}.', 'GOAL! {team} again: {name}.'],
  'goal.pullback': ['GOAL! {name} pulls one back.', 'GOAL! {team} is back in it through {name}.', 'GOAL! {name} reduces the gap for {team}.'],
  'how.penalty': ['From the penalty spot.', 'He sends {gk} the wrong way from the spot.', 'He scores from the spot.'],
  'how.free-kick': ['A direct free kick over the wall.', 'Straight from the free kick.', 'He curls the free kick in.'],
  'how.header': ['A header.', 'He heads it in.', 'He gets his head to it.'],
  'how.long': ['From outside the area.', 'A shot from distance.', 'He scores from long range.'],
  'how.one-on-one': ['Through on goal, he beats {gk}.', 'Clean through, and he slips it past {gk}.', 'He is one on one with {gk} and scores.'],
  'how.rounded': ['He goes round {gk} and walks it into the empty net.', 'He rounds {gk} and rolls it into the unguarded goal.', 'Past {gk}, he passes it into the empty net.'],
  assist: ['Set up by {other}.', '{other} with the pass.', '{other} played him in.'],
  'assist.cross': ["From {other}'s delivery.", '{other} puts it on his head.', 'The cross comes from {other}.'],
  'own-goal': ["GOAL! {name}'s shot goes in off a {opp} defender.", "GOAL! An own goal: {name}'s shot is turned into the {opp} net.", "GOAL! {opp} puts {name}'s shot into its own net."],
  counter: ['{name} wins it and {team} breaks at once.', '{name} wins the ball; {team} is away on the break.', 'Turnover: {name} wins it and {team} launches the counter.'],
  // an own goal naming its author ({other}) and the clone who played the ball in ({name}), a cross or a pass
  'own-goal.cross': ["GOAL! {other} turns {name}'s cross into his own net.", 'GOAL! An own goal: {name} crosses and {other} puts it past his keeper.', "GOAL! {name}'s cross goes in off {other}."],
  'own-goal.pass': ["GOAL! {other} turns {name}'s pass into his own net.", "GOAL! An own goal: {other} slides {name}'s ball into his own goal.", "GOAL! {name} plays it across and {other} puts it in his own net."],

  injury: ['{name} is down and has to come off.', 'A problem for {name}: he asks to come off.', '{name} pulls up, it looks muscular.'],
  stop: ['STOP: {name} is injured.', 'STOP: {name} cannot go on.', 'STOP: {name} is hurt and the match waits for your choice.'],
  'stop.red': ['STOP: {name} is sent off.', 'STOP: {team} is down a man, {name} is off.', 'STOP: {name} has been sent off.'],
  'stop.half-time': ['STOP: half-time. Changes and tactics can be made now.', 'STOP: half-time. Make your changes now.', 'STOP: the break. Substitutions and sliders are open.'],
  'stop.user': ['STOP: the match waits for your changes.', 'STOP: time for a change.', 'STOP: you hold the match here.'],
  'stop.extra': ['STOP: before extra time. Changes and tactics can be made now.', 'STOP: extra time is next. Make your changes now.', 'STOP: a break before extra time.'],
  sub: ['{team} substitution: {name} on, {other} off.', '{team} makes a change: {name} for {other}.', '{name} comes on for {other}.'],
  // the ball put out at an injury while play runs; {team} is the side that puts it out, {name} the injured clone. Singular after a club
  'put-out': ['{team} puts the ball out so the injured {name} can be replaced.', '{team} kicks the ball into touch: {name} is hurt and has to be replaced.', 'The ball goes out on purpose: {team} lets the injured {name} be replaced.'],
  'put-out.short': ['{team} puts the ball out so the injured {name} can come off.', '{team} kicks the ball into touch: {name} is hurt and has to come off.', 'The ball goes out on purpose: {team} lets the injured {name} come off.'],
  // WM-256: an outfield clone goes in goal for the keeper who left; {name} the clone in goal, {other} the keeper
  'in-goal': ['{name} pulls on the keeper\'s shirt: {team} has nobody else to go in goal.', '{team} has lost its keeper, and {name} goes in goal.', 'With {other} gone, {name} takes the gloves for {team}.'],
  'injury-sub': ['Forced change for {team}: {name} replaces {other}.', '{name} comes on for the injured {other}.', '{team} replaces {other} with {name}.'],
  // a change still called at full time, naming the clone who stays on
  lapsed: ['Full time comes before {team} can make its change: {name} stays on.', '{team}\'s change for {name} is never made: the match ends before play stops.', '{name} stays on to the end: {team}\'s change waited for a stoppage that never came.'],
  short: ['{team} plays on a man short: {name} cannot continue.', '{name} goes off and {team} plays with one fewer.', '{team} is a man down: {name} is off.'],
}

/** The keys a quiet minute draws from, each with at least 8 lines so a match runs through them before one repeats. */
export const QUIET_KEYS: readonly string[] = [
  'quiet.back', 'quiet.mid', 'quiet.front', 'quiet.box', 'quiet.flank', 'quiet.keeper', 'lost.back', 'lost.mid', 'lost.front', 'lost.keeper', 'lost.loose', 'distribute',
]
