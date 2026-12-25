// The Dutch commentary of the chronicle, read beside COMMENTARY_EN: the same keys, each with as many lines in the same order, since
// the pitch reads a line's move from its key and its place in the list. Placeholders as in commentary.en.ts; terms: docs/glossary-nl.md.
export const COMMENTARY_NL: Record<string, readonly string[]> = {
  lane: ['op links', 'door het midden', 'op rechts'],
  from: ['van links', 'vanuit het midden', 'van rechts'],

  'kick-off': ['We zijn begonnen: {team} trapt af.', 'Aftrap. De eerste bal is voor {team}.', '{team} neemt de aftrap.'],
  'second-half': ['De tweede helft is begonnen.', 'We gaan verder met de tweede helft.', 'De ploegen zijn terug op het veld voor de tweede helft.'],
  'extra-time': ['Verlenging.', 'Negentig minuten zijn niet genoeg: we krijgen een verlenging.', 'De verlenging begint.'],
  'extra-second': ['De tweede helft van de verlenging.', 'De ploegen wisselen van kant voor de laatste vijftien minuten.', 'De laatste vijftien minuten van de verlenging beginnen.'],
  'added-time': ['{n} minuten blessuretijd.', 'Het bord geeft {n} extra minuten aan.', 'De vierde official laat zien: {n} minuten extra.'],
  'added-time.one': ['Eén minuut blessuretijd.', 'Het bord geeft één extra minuut aan.', 'Maar één minuut extra.'],
  'added-time.none': ['Geen blessuretijd.', 'Het bord geeft geen extra tijd aan.', 'Er komt geen tijd bij.'],
  'half-time': ['Rust: {score}.', 'De scheidsrechter fluit voor de rust: {score}.', 'De eerste helft zit erop: {score}.'],
  'full-time': ['Afgelopen: {score}.', 'De scheidsrechter fluit af: {score}.', 'Het eindigt in {score}.'],
  'regular-end': ['Einde van de reguliere speeltijd: {score}.', 'Negentig minuten gespeeld: {score}.', 'De reguliere speeltijd eindigt in {score}.'],
  'extra-half-time': ['Einde van de eerste helft van de verlenging: {score}.', 'Vijftien minuten verlenging gespeeld: {score}.', 'Halverwege de verlenging: {score}.'],
  'extra-end': ['Einde van de verlenging: {score}.', 'De verlenging zit erop: {score}.', 'De scheidsrechter maakt een einde aan de verlenging: {score}.'],

  'quiet.back': [
    '{name} laat de bal achterin rondgaan.', '{team} houdt de bal achterin bij {name}.', '{name} kijkt op en vindt niemand.', '{name} neemt de tijd {lane}.',
    'De bal gaat naar {name}, zonder haast.', '{name} legt de bal kort af.', '{name} schermt de bal af voor {other}.', '{name} draait weg bij {other} en blijft achterin.',
    'Trage opbouw van {team}: nu is {name} aan de bal.', '{name} begint van achteren opnieuw.', '{name} zoekt een korte een-twee.', '{name} wacht tot de ploeg opschuift.',
  ],
  'quiet.mid': [
    '{name} pikt de bal op het middenveld op.', '{name} probeert het tempo te bepalen.', '{name} glipt langs {other} en kijkt vooruit.', '{team} speelt rond op het middenveld, met {name}.',
    '{name} trekt het spel breed.', '{name} verlegt het spel.', '{name} houdt de bal {lane}.', '{name} draait knap weg bij {other}.', 'Het tempo zakt: {name} houdt de bal.',
    '{name} speelt kort en vraagt de bal terug.', '{name} vraagt de bal op het middenveld.', '{name} houdt {other} van zich af en blijft aan de bal.',
  ],
  'quiet.front': [
    '{name} gaat naar voren {lane}.', '{name} gaat op {other} af.', '{name} zoekt de pass net voor het laatste derde deel van het veld.', '{team} drukt door met {name}.',
    '{name} houdt de bal vast op de rand van het strafschopgebied.', '{name} wint terrein {lane}.', '{name} haalt de vaart eruit en wacht op steun.', 'Fraaie balaanname van {name} tussen de linies.',
    '{name} is {other} te snel af.', '{name} legt de bal terug en gaat diep.', '{team} probeert op te rukken: {name} heeft de bal.', '{name} trekt naar binnen.',
  ],
  'quiet.box': [
    '{name} komt het strafschopgebied in.', '{name} is dicht bij het doel.', 'Gewoel in het strafschopgebied, {name} houdt de bal.', '{name} ontsnapt aan {other}.',
    '{team} zet {opp} vast in het eigen strafschopgebied.', '{name} neemt de bal aan in de zestien en zoekt ruimte.', '{name} draait in de zestien, {other} zit er kort op.',
    '{name} houdt de bal vast met de rug naar het doel.', '{name} wacht in de zestien op een ploeggenoot.',
  ],
  'quiet.flank': [
    '{name} haalt de achterlijn {lane}.', '{name} komt het strafschopgebied in {from}.', '{name} passeert {other} bij de achterlijn.', '{name} brengt de bal voor, de verdediging werkt hem kort weg.',
    '{name} geeft voor {from}, niemand kan erbij.', '{name} zoekt vanaf de achterlijn een ploeggenoot.', '{name} kapt naar zijn goede been en kijkt voor het doel.',
    '{name} gaat om {other} heen {lane}.', '{team} speelt de bal naar de vleugel, naar {name}.',
  ],
  'quiet.keeper': [
    'Terug naar {name}.', 'De bal gaat terug naar {name}.', '{name} krijgt de bal van zijn verdedigers.', '{team} speelt terug op {name}.', '{name} controleert de terugspeelbal.',
    '{name} heeft de bal aan de voet.', '{name} wacht tot een ploeggenoot zich aanbiedt.', '{team} begint opnieuw bij {name}.',
  ],
  'lost.back': [
    '{name} zet {other} onder druk.', '{name} is eerder bij de bal dan {other}.', '{name} verovert de bal terug.', '{name} smoort de aanval van {opp}.', '{name} wint het duel met {other}.',
    '{name} leest de pass en onderschept.', 'Goed blok van {name}.', '{other} komt verkeerd uit, {name} profiteert.', '{name} kopt de bal weg.', 'Zuivere tackle van {name} op {other}.',
  ],
  'lost.mid': [
    '{name} pikt de bal af van {other}.', '{other} is de bal kwijt, {name} neemt over.', '{name} wint het duel op het middenveld.', 'Slechte pass van {other}: {name} is er als eerste bij.',
    '{name} onderschept op het middenveld.', '{other} neemt slecht aan, {team} gaat verder met {name}.', '{name} verovert de bal {lane}.', '{other} wordt vastgezet door {name}.',
  ],
  'lost.front': [
    '{name} steelt de bal hoog op het veld, {other} heeft het nakijken.', 'Druk van {name}: {other} is de bal kwijt.', '{other} treuzelt aan de bal en {name} zit er al bovenop.',
    '{team} verovert de bal hoog op het veld met {name}.', '{name} duikt op de bal die {other} verspeelt.', '{other} aarzelt en {name} pakt hem de bal af.',
    '{name} jaagt op {other} en wint de bal.', '{opp} verspeelt de bal op eigen helft: {name} heeft hem.',
  ],
  'lost.keeper': [
    '{name} komt uit en pakt de bal.', '{name} raapt de bal op.', '{name} komt van zijn lijn en is er als eerste bij.', 'Eenvoudige bal voor {name}.',
    '{name} pakt de bal voor {other} erbij kan.', '{name} duikt op de bal voor de voeten van {other}.', 'De bal loopt door naar {name}.', '{name} pakt de bal zonder problemen.',
  ],
  'lost.loose': [
    '{team} wint de bal {lane}.', 'De bal valt voor {team} {lane}.', '{opp} levert de bal in {lane}.', 'Balwisseling {lane}: {team} heeft hem.',
    '{team} pikt de losse bal op {lane}.', 'Slordige pass, en {team} neemt over {lane}.', '{opp} raakt de draad kwijt {lane}.', '{team} heeft de bal terug {lane}.',
  ],
  distribute: [
    '{name} trapt de bal ver uit.', '{name} jaagt de bal richting de middenlijn.', '{name} speelt de bal kort uit.', '{name} neemt de tijd.', '{name} geeft de bal aan een verdediger.',
    'Lange uittrap van {name}.', '{name} gooit de bal uit naar de flank.', '{name} rolt de bal naar een back.',
  ],
  'throw-in': ['Ingooi voor {team} {lane}.', '{team} gooit in {lane}, {name} krijgt de bal.', '{name} gooit snel in {lane}.'],
  'goal-kick': ['Doeltrap voor {team}.', '{name} neemt de doeltrap.', '{opp} speelt de bal over de achterlijn: doeltrap voor {team}.'],
  corner: ['Corner voor {team} {from}.', '{team} krijgt een corner {from}.', '{team} dwingt een corner af {from}.'],
  recycled: ['De voorzet van {name} komt terug, {team} houdt de bal.', '{name} brengt de bal voor, hij komt terug bij {team}.', '{opp} werkt de voorzet van {name} maar half weg.'],
  cleared: ['De voorzet van {name} wordt weggewerkt.', '{name} brengt de bal voor, {opp} werkt hem weg.', '{opp} kopt de voorzet van {name} weg.'],
  offside: ['{name} loopt in de buitenspelval.', 'De vlag gaat omhoog: {name} staat buitenspel.', 'Buitenspel van {name}.'],
  foul: ['{name} maakt een overtreding op {other}.', '{name} haalt {other} neer.', 'Vrije trap: {name} laat {other} struikelen.', '{name} komt te laat in op {other}.'],
  'foul.danger': [
    '{name} haalt {other} neer vlak bij het strafschopgebied: vrije trap voor {opp}.', 'Vrije trap voor {opp} op schietafstand: {name} op {other}.', '{name} stopt {other} op de rand van het strafschopgebied: vrije trap.',
  ],
  'foul.penalty': ['{name} haalt {other} neer in het strafschopgebied: strafschop voor {opp}!', 'Strafschop! {name} maakt in de zestien een overtreding op {other}.', '{name} vloert {other} in de zestien: de scheidsrechter wijst naar de stip!'],
  'foul.lost': [
    '{name} verliest de bal en maakt een overtreding op {other}.', '{name} verliest de bal en haalt {other} neer.', 'Vrije trap: {name} verliest de bal en laat {other} struikelen.',
    '{name} verliest de bal en komt te laat in op {other}.', '{name} verliest de bal aan {other} en trekt hem terug.',
  ],
  'foul.lost.danger': [
    '{name} verliest de bal en haalt {other} neer vlak bij het strafschopgebied: vrije trap voor {opp}.', 'Vrije trap voor {opp} op schietafstand: {name} verliest de bal en maakt een overtreding op {other}.',
    '{other} pakt de bal af van {name}, die hem vlak bij het strafschopgebied neerhaalt: vrije trap voor {opp}.',
  ],
  'foul.lost.penalty': [
    '{name} verliest de bal en haalt {other} neer in het strafschopgebied: strafschop voor {opp}!', 'Strafschop! {name} verliest de bal en maakt in de zestien een overtreding op {other}.',
    '{other} pakt de bal af van {name}, die hem in het strafschopgebied neerhaalt: strafschop voor {opp}!',
  ],
  yellow: ['{name} krijgt geel.', 'Gele kaart voor {name}.', 'De scheidsrechter geeft {name} een gele kaart.'],
  'second-yellow': ['Tweede geel voor {name}: {team} moet verder met een man minder.', '{name} pakt zijn tweede gele kaart en moet eraf.', 'Tweede geel, en dus rood, voor {name}.'],
  red: ['Direct rood voor {name}! {team} moet verder met een man minder.', '{name} wordt met direct rood van het veld gestuurd.', 'Rode kaart! {name} moet eraf.'],

  'wide.near': [
    '{name} schiet vanuit het strafschopgebied: naast.', '{name} jaagt de bal over.', 'De poging van {name} {from} gaat naast.', '{name} haalt ineens uit: over.', 'Kans voor {name}: verprutst.',
    '{name} van dichtbij, naast de paal.', '{name} trekt de bal naast vanuit een goede positie.', 'Laag schot van {name}: net naast.', '{name} mist het doel.',
  ],
  'wide.far': [
    '{name} probeert het van afstand: over.', 'Afstandsschot van {name}, geen gevaar.', '{name} schiet vanaf de rand van het strafschopgebied: naast.', '{name} haalt uit van afstand: naast.',
    '{name} waagt een schot van buiten de zestien: naast.', '{name} beproeft zijn geluk van ver: ruim naast.', '{name} van afstand: over de lat.', '{name} schiet: de tribune in.',
  ],
  'wide.header': ['{name} kopt naast.', '{name} komt het hoogst maar kopt over.', 'Kopbal van {name}: naast het doel.'],
  'wide.free-kick': ['{name} neemt de vrije trap: over de muur en over de lat.', '{name} krult de vrije trap naast.', '{name} schiet de vrije trap op doel: naast.'],
  'wide.penalty': ['{name} mist de strafschop!', '{name} schiet de strafschop naast.', '{name} jaagt de strafschop over de lat!'],
  // a shot that wins a corner is told as deflected, never as wide, over or no danger
  'deflected.near': [
    '{name} schiet vanuit het strafschopgebied: van richting veranderd en over de achterlijn.', 'De poging van {name} {from} wordt aangeraakt en gaat over de achterlijn.',
    '{name} haalt ineens uit en een tegenstander werkt de bal over de achterlijn.', 'Laag schot van {name}: via een tegenstander over de achterlijn.',
  ],
  'deflected.far': [
    '{name} probeert het van afstand: van richting veranderd en over de achterlijn.', 'Afstandsschot van {name}: via een tegenstander over de achterlijn.',
    '{name} schiet van buiten het strafschopgebied, en de bal gaat na een lichte aanraking over de achterlijn.',
  ],
  'deflected.header': [
    '{name} kopt op doel: van richting veranderd en over de achterlijn.', 'Kopbal van {name}: via een tegenstander over de achterlijn.',
    '{name} wint het kopduel en een tegenstander werkt de bal over de achterlijn.',
  ],
  'deflected.free-kick': [
    '{name} schiet de vrije trap op doel: van richting veranderd en over de achterlijn.', '{name} krult de vrije trap, die via een tegenstander over de achterlijn gaat.',
    'De vrije trap van {name} wordt aangeraakt en gaat over de achterlijn.',
  ],
  'deflected.penalty': [
    '{gk} krijgt een hand tegen de strafschop van {name} en tikt de bal over de achterlijn!', '{name} neemt de strafschop en {gk} duwt de bal over de achterlijn!',
    'De strafschop van {name} gaat via {gk} over de achterlijn!',
  ],
  'woodwork.near': ['{name} schiet op de paal!', '{name} van dichtbij: op de lat!', '{name} haalt uit en raakt het houtwerk!', 'Laag schot van {name}: op de paal!'],
  'woodwork.far': ['{name} probeert het van afstand: op de lat!', 'Afstandsschot van {name}, en de paal staat in de weg!', '{name} van afstand: op het houtwerk!'],
  'woodwork.header': ['{name} kopt op de lat!', 'Kopbal van {name}: op de paal!', '{name} springt hoog en kopt op het houtwerk!'],
  'woodwork.free-kick': ['{name} neemt de vrije trap: op de paal!', '{name} krult de vrije trap over de muur en op de lat!', 'De vrije trap van {name} belandt op het houtwerk!'],
  'woodwork.penalty': ['{name} schiet de strafschop op de paal!', '{name} knalt de strafschop op de lat!', 'De strafschop van {name} stuit terug van het houtwerk!'],
  'woodwork.corner': [
    '{name} raakt de paal, en de bal gaat via de keeper over de achterlijn!', '{name} raakt de lat, en de bal gaat via de keeper over de achterlijn!',
    'Het schot van {name} komt van het houtwerk en gaat via de keeper over de achterlijn!',
  ],
  'save.near': [
    'Geweldige redding van {gk} op de inzet van {name}.', '{name} oog in oog met {gk}: gered.', '{gk} stompt het schot van {name} weg.', '{name} haalt hard uit: {gk} heeft er een antwoord op.',
    'Katachtige reflex van {gk} op {name}.', '{gk} komt uit en blokt {name}.',
  ],
  'save.far': [
    'Schot van {name} vanaf de rand van het strafschopgebied: {gk} klemt de bal.', '{gk} heeft geen moeite met het schot van {name}.', '{name} van afstand, {gk} pakt de bal in tweede instantie.',
    'Slap schot van {name}, {gk} raapt op.', '{gk} klemt het afstandsschot van {name}.', '{name} schiet recht in de handen van {gk}.',
  ],
  'save.header': ['{name} kopt, {gk} klemt de bal.', '{gk} houdt de kopbal van {name} uit het doel.', 'De kopbal van {name} gaat recht op {gk} af.'],
  'save.free-kick': ['{name} neemt de vrije trap: {gk} tikt de bal weg.', 'De vrije trap van {name} wordt gered door {gk}.', '{gk} gaat naar de grond en redt op de vrije trap van {name}.'],
  'save.penalty': ['{gk} stopt de strafschop van {name}!', 'De strafschop van {name} wordt gestopt door {gk}!', '{gk} kiest de goede hoek en houdt {name} van een goal vanaf de stip!'],
  'blocked.free-kick': ['{name} neemt de vrije trap: in de muur.', 'De vrije trap van {name} wordt geblokt door de muur.', 'De muur stopt de vrije trap van {name}.'],
  'one-on-one.save': ['{name} gaat alleen op het doel af, maar {gk} redt.', '{gk} blijft staan en houdt {name} oog in oog van een goal.', 'Oog in oog met {gk} ziet {name} zijn inzet gestopt worden.'],
  'one-on-one.wide': ['{name} komt oog in oog met {gk} en schiet naast.', 'Alleen voor het doel schiet {name} de bal langs {gk} en naast.', '{name} schiet voorbij {gk}, maar ook naast het doel.'],
  'one-on-one.blocked': ['{name} gaat alleen op het doel af, maar {gk} blokt het schot.', '{gk} gooit zich voor de inzet van {name}, die alleen op hem afkwam.', 'Oog in oog met {gk} wordt {name} geblokt.'],
  'one-on-one.woodwork': ['Alleen voor het doel verslaat {name} {gk}, maar hij raakt het houtwerk.', '{name} staat oog in oog met {gk} en schiet op het houtwerk.', '{name} schiet langs {gk}: op het houtwerk.'],
  // a shot that wins a corner is told as deflected, never as wide, over or no danger
  'one-on-one.deflected': [
    '{name} gaat alleen op het doel af, maar {gk} zit eraan en werkt de bal over de achterlijn.', 'Oog in oog met {gk} schiet {name}, en de bal gaat via de keeper over de achterlijn.',
    '{gk} komt uit en krijgt een hand tegen het schot van {name}, dat over de achterlijn gaat.',
  ],
  'rounded.shot': ['{name} omspeelt {gk}, maar de hoek is te klein.', '{name} gaat om {gk} heen en schiet uit een moeilijke hoek, maar de bal gaat er niet in.', 'Voorbij {gk} wordt {name} naar buiten gedwongen en is de kans weg.'],
  // a shot that wins a corner is told as deflected, never as wide, over or no danger
  'rounded.deflected': [
    '{name} omspeelt {gk} en schiet: van richting veranderd en over de achterlijn.', '{name} gaat om {gk} heen, en het schot gaat via een tegenstander over de achterlijn.',
    'Voorbij {gk} schiet {name}, en een tegenstander werkt de bal over de achterlijn.',
  ],
  'rounded.keeper': ['{name} omspeelt {gk}, maar de bal loopt door naar de keeper.', '{name} gaat om {gk} heen, en {gk} is op tijd terug om de bal te pakken.', '{name} passeert {gk}, maar de bal springt te ver weg en de keeper pakt hem.'],
  'rounded.box-foul': ['{name} omspeelt {gk} en wordt neergehaald in de zestien: strafschop!', '{name} gaat om {gk} heen, die hem in het strafschopgebied laat struikelen: strafschop!', 'Strafschop! {gk} haalt {name} neer nadat die hem heeft omspeeld.'],
  'rounded.foul': ['{name} omspeelt {gk} en wordt neergehaald: vrije trap.', '{name} gaat om {gk} heen, die hem buiten het strafschopgebied raakt: vrije trap.', 'Vrije trap: {gk} laat {name} struikelen nadat die hem is gepasseerd.'],
  'rounded.goal-kick': ['{name} omspeelt {gk} en de bal gaat over de achterlijn: doeltrap.', '{name} gaat om {gk} heen en schiet naast; doeltrap voor {opp}.', '{name} passeert {gk} en de aanval eindigt in een doeltrap voor {opp}.'],
  'rounded.corner': ['{name} omspeelt {gk} en de bal gaat eruit: corner voor {team}.', '{name} gaat om {gk} heen, en {team} krijgt een corner.', '{name} passeert {gk} en het schot wordt over de achterlijn gewerkt: corner voor {team}.'],
  'rounded.throw-in': ['{name} omspeelt {gk} en speelt de bal over de zijlijn: ingooi voor {opp}.', '{name} gaat om {gk} heen en de bal gaat uit: ingooi voor {opp}.', '{name} passeert {gk} en de aanval eindigt in een ingooi voor {opp}.'],
  'rounded.recovered': ['{name} omspeelt {gk}, maar {opp} herstelt zich.', '{name} gaat om {gk} heen, maar de bal springt weg en {opp} is op tijd terug.', 'Voorbij {gk} kan {name} de bal niet houden en {opp} verovert hem.'],
  'rounded.attacker-foul': ['{name} omspeelt {gk} en maakt een overtreding op hem: vrije trap voor {opp}.', '{name} gaat om {gk} heen en duwt hem omver: vrije trap voor {opp}.', 'Vrije trap voor {opp}: {name} raakt {gk} nadat hij hem heeft omspeeld.'],
  'rounded.keep': ['{name} omspeelt {gk} en houdt de bal voor {team}.', '{name} gaat om {gk} heen, en {team} houdt de bal.', '{name} passeert {gk} en houdt de bal in bezit voor {team}.'],
  error: ['Fout van {name}.', '{name} levert de bal in met een slechte uitverdediging.', '{name} geeft de bal cadeau.'],
  'mistake.back': [
    '{name} draait voor het doel om en speelt de bal helemaal terug naar zijn eigen verdediging, een fout.', 'Fout van {name}, die het doel voor zich heeft en de bal terugspeelt richting zijn eigen strafschopgebied.',
    '{name} heeft ploeggenoten voor zich maar speelt terug naar zijn eigen helft, een slechte keuze.',
  ],
  'mistake.box': [
    'Fout van {name}, die de bal vanaf de flank dwars door zijn eigen strafschopgebied speelt.', '{name} speelt de bal vanaf de flank langs zijn eigen doel, een fout.',
    '{name} stuurt de bal vanaf de vleugel dwars door zijn eigen zestien, een riskante keuze.',
  ],

  'goal.opener': ['GOAL! {team} komt op voorsprong: {name} scoort.', 'GOAL! {name} breekt de ban.', 'GOAL! De eerste goal van de wedstrijd is van {name}.'],
  'goal.lead': ['GOAL! {name} zet {team} weer op voorsprong.', 'GOAL! {team} staat weer voor dankzij {name}.', 'GOAL! {name} geeft {team} opnieuw de leiding.'],
  'goal.equaliser': ['GOAL! {name} maakt gelijk.', 'GOAL! {name} zorgt voor de gelijkmaker.', 'GOAL! {team} komt langszij via {name}.'],
  'goal.late': ['GOAL! {name} zet {team} in de slotfase op voorsprong.', 'GOAL! {name} scoort met de klok bijna op nul.', 'GOAL! Een late goal van {name} zet {team} op voorsprong.'],
  'goal.more': ['GOAL! {name} vergroot de voorsprong van {team}.', 'GOAL! {team} loopt verder uit via {name}.', 'GOAL! Weer {team}: {name}.'],
  'goal.pullback': ['GOAL! {name} doet iets terug.', 'GOAL! {team} doet weer mee dankzij {name}.', 'GOAL! {name} verkleint de achterstand voor {team}.'],
  'how.penalty': ['Vanaf de stip.', 'Hij stuurt {gk} vanaf de stip de verkeerde hoek in.', 'Hij benut de strafschop.'],
  'how.free-kick': ['Een directe vrije trap over de muur.', 'Rechtstreeks uit de vrije trap.', 'Hij krult de vrije trap binnen.'],
  'how.header': ['Met het hoofd.', 'Hij kopt de bal binnen.', 'Hij zet zijn hoofd ertegen.'],
  'how.long': ['Van buiten het strafschopgebied.', 'Een schot van afstand.', 'Hij scoort van ver.'],
  'how.one-on-one': ['Alleen voor het doel verslaat hij {gk}.', 'Hij is helemaal vrij en schuift de bal langs {gk}.', 'Oog in oog met {gk} scoort hij.'],
  'how.rounded': ['Hij omspeelt {gk} en loopt de bal in het lege doel.', 'Hij gaat om {gk} heen en rolt de bal in het verlaten doel.', 'Voorbij {gk} schuift hij de bal in het lege doel.'],
  assist: ['Op aangeven van {other}.', '{other} gaf de pass.', '{other} speelde hem vrij.'],
  'assist.cross': ['Uit een voorzet van {other}.', '{other} legt de bal op zijn hoofd.', 'De voorzet komt van {other}.'],
  'own-goal': ['GOAL! Het schot van {name} gaat erin via een verdediger van {opp}.', 'GOAL! Een eigen goal: het schot van {name} wordt in het doel van {opp} gewerkt.', 'GOAL! {opp} werkt het schot van {name} in eigen doel.'],
  counter: ['{name} verovert de bal en {team} schakelt meteen om.', '{name} wint de bal; {team} is weg in de counter.', 'Balverovering: {name} wint de bal en {team} gaat in de counter.'],
  // an own goal naming its author ({other}) and the clone who played the ball in ({name}), a cross or a pass
  'own-goal.cross': ['GOAL! {other} werkt de voorzet van {name} in eigen doel.', 'GOAL! Een eigen goal: {name} geeft voor en {other} verschalkt zijn eigen keeper.', 'GOAL! De voorzet van {name} gaat erin via {other}.'],
  'own-goal.pass': ['GOAL! {other} werkt de pass van {name} in eigen doel.', 'GOAL! Een eigen goal: {other} glijdt de bal van {name} in eigen doel.', 'GOAL! {name} speelt de bal voor en {other} werkt hem in eigen doel.'],

  injury: ['{name} ligt op de grond en moet eraf.', 'Een probleem bij {name}: hij vraagt om een wissel.', '{name} houdt in, het lijkt een spierblessure.'],
  stop: ['STOP: {name} is geblesseerd.', 'STOP: {name} kan niet verder.', 'STOP: {name} heeft pijn en de wedstrijd wacht op jouw keuze.'],
  'stop.red': ['STOP: {name} is van het veld gestuurd.', 'STOP: {team} heeft een man minder, {name} is eraf.', 'STOP: {name} heeft rood gekregen.'],
  'stop.half-time': ['STOP: rust. Je kunt nu wisselen en de tactiek aanpassen.', 'STOP: rust. Voer nu je wissels door.', 'STOP: pauze. Wissels en instellingen staan open.'],
  'stop.user': ['STOP: de wedstrijd wacht op je wissels.', 'STOP: tijd voor een wissel.', 'STOP: jij houdt de wedstrijd hier stil.'],
  'stop.extra': ['STOP: voor de verlenging. Je kunt nu wisselen en de tactiek aanpassen.', 'STOP: de verlenging komt eraan. Voer nu je wissels door.', 'STOP: pauze voor de verlenging.'],
  sub: ['Wissel bij {team}: {name} erin, {other} eruit.', '{team} wisselt: {name} voor {other}.', '{name} komt in het veld voor {other}.'],
  // the ball put out at an injury while play runs; {team} is the side that puts it out, {name} the injured clone
  'put-out': ['{team} speelt de bal uit zodat de geblesseerde {name} kan worden vervangen.', '{team} trapt de bal over de zijlijn: {name} is geblesseerd en moet worden vervangen.', 'De bal gaat met opzet uit: {team} geeft gelegenheid om de geblesseerde {name} te vervangen.'],
  'put-out.short': ['{team} speelt de bal uit zodat de geblesseerde {name} eraf kan.', '{team} trapt de bal over de zijlijn: {name} is geblesseerd en moet eraf.', 'De bal gaat met opzet uit: {team} geeft de geblesseerde {name} gelegenheid om eraf te gaan.'],
  // an outfield clone goes in goal for the keeper who left; {name} the clone in goal, {other} the keeper
  'in-goal': ['{name} trekt het keepersshirt aan: {team} heeft niemand anders voor op doel.', '{team} is zijn keeper kwijt en {name} gaat op doel staan.', 'Nu {other} weg is, trekt {name} de handschoenen aan voor {team}.'],
  'injury-sub': ['Gedwongen wissel bij {team}: {name} vervangt {other}.', '{name} komt in het veld voor de geblesseerde {other}.', '{team} vervangt {other} door {name}.'],
  // a change still called at full time, naming the clone who stays on
  lapsed: ['Het is afgelopen voor {team} kan wisselen: {name} blijft staan.', 'De wissel van {team} voor {name} gaat niet door: de wedstrijd eindigt voor het spel stilligt.', '{name} blijft tot het einde staan: de wissel van {team} wachtte op een onderbreking die niet kwam.'],
  short: ['{team} speelt verder met een man minder: {name} kan niet door.', '{name} gaat eraf en {team} speelt met één man minder.', '{team} heeft een man minder: {name} is eraf.'],
}
