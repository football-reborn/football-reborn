// The Italian commentary of the chronicle, read beside COMMENTARY_EN: the same keys, each with as many lines in the same
// order, since the pitch reads a line's move from its key and its place in the list. A club's name takes no article and no joined
// preposition (docs/glossary-it.md). Placeholders as in commentary.en.ts.
export const COMMENTARY_IT: Record<string, readonly string[]> = {
  lane: ['a sinistra', 'per vie centrali', 'a destra'],
  from: ['da sinistra', 'dal centro', 'da destra'],

  'kick-off': ['Si parte: primo pallone per {team}.', 'Calcio d’inizio. Muove {team}.', '{team} dà il calcio d’inizio.'],
  'second-half': ['Comincia il secondo tempo.', 'Si riparte per la ripresa.', 'Squadre di nuovo in campo per il secondo tempo.'],
  'extra-time': ['Tempi supplementari.', 'Novanta minuti non bastano: si va ai supplementari.', 'Cominciano i supplementari.'],
  'extra-second': ['Secondo tempo supplementare.', 'Si cambia campo per gli ultimi quindici minuti.', 'Cominciano gli ultimi quindici minuti dei supplementari.'],
  'added-time': ['{n} minuti di recupero.', 'La lavagna indica {n} minuti di recupero.', 'Il quarto uomo segnala {n} minuti di recupero.'],
  'added-time.one': ['Un minuto di recupero.', 'La lavagna indica un minuto di recupero.', 'Un solo minuto di recupero.'],
  'added-time.none': ['Nessun recupero.', 'La lavagna non indica recupero.', 'Non si recupera nulla.'],
  'half-time': ['Intervallo: {score}.', 'L’arbitro manda tutti negli spogliatoi: {score}.', 'Finisce il primo tempo: {score}.'],
  'full-time': ['Finita: {score}.', 'Triplice fischio: {score}.', 'Finisce {score}.'],
  'regular-end': ['Fine dei tempi regolamentari: {score}.', 'Giocati i novanta minuti: {score}.', 'I regolamentari finiscono {score}.'],
  'extra-half-time': ['Fine del primo tempo supplementare: {score}.', 'Giocati quindici minuti di supplementari: {score}.', 'Metà dei supplementari: {score}.'],
  'extra-end': ['Fine dei supplementari: {score}.', 'I supplementari sono finiti: {score}.', 'L’arbitro chiude i supplementari: {score}.'],

  'quiet.back': [
    '{name} fa girare palla in difesa.', '{team} gestisce dietro con {name}.', '{name} alza la testa e non trova nessuno.', '{name} se la prende comoda {lane}.',
    'Palla a {name}, senza fretta.', '{name} appoggia corto.', '{name} protegge palla su {other}.', '{name} si libera di {other} e resta basso.',
    'Manovra lenta di {team}: ora ce l’ha {name}.', '{name} ricomincia da dietro.', '{name} cerca l’uno-due corto.', '{name} aspetta che la squadra salga.',
  ],
  'quiet.mid': [
    '{name} riceve a centrocampo.', '{name} prova a dettare i tempi.', '{name} salta {other} e guarda avanti.', '{team} palleggia a centrocampo con {name}.',
    '{name} allarga il gioco.', '{name} cambia fronte.', '{name} tiene palla {lane}.', '{name} si gira bene su {other}.', 'Il ritmo cala: {name} la tiene.',
    '{name} la dà corta e chiede il ritorno.', '{name} si fa vedere a centrocampo.', '{name} resiste a {other} e tiene palla.',
  ],
  'quiet.front': [
    '{name} avanza {lane}.', '{name} punta {other}.', '{name} cerca il passaggio sulla trequarti.', '{team} spinge con {name}.',
    '{name} difende palla al limite dell’area.', '{name} guadagna metri {lane}.', '{name} rallenta e aspetta i compagni.', 'Bel controllo di {name} tra le linee.',
    '{name} brucia {other} in velocità.', '{name} scarica dietro e si butta dentro.', '{team} prova a risalire il campo: palla a {name}.', '{name} si accentra.',
  ],
  'quiet.box': [
    '{name} entra in area.', '{name} è vicino alla porta.', 'Mischia in area, {name} la tiene.', '{name} sguscia via a {other}.',
    '{team} schiaccia {opp} nella sua area.', '{name} controlla in area e cerca lo spazio.', '{name} si gira in area, {other} lo chiude.',
    '{name} tiene palla spalle alla porta.', '{name} aspetta un compagno in area.',
  ],
  'quiet.flank': [
    '{name} arriva sul fondo {lane}.', '{name} entra in area {from}.', '{name} salta {other} sulla linea di fondo.', '{name} la mette dentro, la difesa allontana corto.',
    '{name} crossa {from}, non ci arriva nessuno.', '{name} cerca un compagno dal fondo.', '{name} rientra sul piede forte e guarda in mezzo.',
    '{name} aggira {other} {lane}.', '{team} allarga il gioco per {name}.',
  ],
  'quiet.keeper': [
    'Indietro da {name}.', 'Il pallone torna a {name}.', '{name} riceve dai suoi difensori.', '{team} torna da {name}.', '{name} controlla il retropassaggio.',
    '{name} ha palla tra i piedi.', '{name} aspetta che un compagno si smarchi.', '{team} riparte da {name}.',
  ],
  'lost.back': [
    '{name} chiude su {other}.', '{name} anticipa {other}.', '{name} la recupera.', '{name} spegne l’azione di {opp}.', '{name} vince il contrasto con {other}.',
    '{name} legge il passaggio e lo intercetta.', 'Ottima chiusura di {name}.', '{other} sbaglia il tempo, {name} ne approfitta.', '{name} allontana di testa.', 'Contrasto pulito di {name} su {other}.',
  ],
  'lost.mid': [
    '{name} la soffia a {other}.', '{other} la perde, {name} la raccoglie.', '{name} vince il contrasto a centrocampo.', 'Passaggio sbagliato di {other}: la prende {name}.',
    '{name} intercetta a centrocampo.', '{other} sbaglia il controllo, {team} riparte con {name}.', '{name} recupera palla {lane}.', '{name} va a chiudere {other}.',
  ],
  'lost.front': [
    '{name} la ruba in zona alta, {other} resta indietro.', 'Pressione di {name}: {other} la perde.', '{other} si fa sorprendere, {name} è già lì.',
    '{team} la recupera in avanti con {name}.', '{name} si avventa sul pallone perso da {other}.', '{other} esita e {name} gliela porta via.',
    '{name} bracca {other} e la conquista.', '{opp} la perde nella propria metà campo: è di {name}.',
  ],
  'lost.keeper': [
    '{name} esce e la fa sua.', '{name} raccoglie il pallone.', '{name} esce dai pali e arriva per primo.', 'Facile per {name}.',
    '{name} la raccoglie prima che ci arrivi {other}.', '{name} si tuffa sui piedi di {other}.', 'Il pallone scorre fino a {name}.', '{name} la blocca senza problemi.',
  ],
  'lost.loose': [
    '{team} conquista palla {lane}.', 'Il rimpallo favorisce {team} {lane}.', '{opp} la regala {lane}.', 'Cambia il possesso {lane}: palla a {team}.',
    '{team} raccoglie la palla vagante {lane}.', 'Passaggio impreciso, {team} la prende {lane}.', '{opp} perde il filo {lane}.', '{team} torna in possesso {lane}.',
  ],
  distribute: [
    '{name} rinvia lungo.', '{name} la lancia verso la metà campo.', '{name} gioca corto.', '{name} se la prende comoda.', '{name} la dà a un difensore.',
    'Rinvio lungo di {name}.', '{name} la lancia con le mani sulla fascia.', '{name} la fa scorrere verso un terzino.',
  ],
  'throw-in': ['Rimessa laterale per {team} {lane}.', '{team} batte la rimessa {lane}, palla a {name}.', '{name} batte in fretta la rimessa {lane}.'],
  'goal-kick': ['Rimessa dal fondo per {team}.', '{name} batte la rimessa dal fondo.', '{opp} la mette fuori: rimessa dal fondo per {team}.'],
  corner: ['Calcio d’angolo per {team} {from}.', '{team} conquista un angolo {from}.', '{team} guadagna un angolo {from}.'],
  recycled: ['Il cross di {name} viene respinto, {team} la tiene.', '{name} la mette dentro, il pallone torna a {team}.', '{opp} allontana solo a metà il cross di {name}.'],
  cleared: ['Il cross di {name} viene allontanato.', '{name} la mette dentro, {opp} libera.', '{opp} respinge di testa il cross di {name}.'],
  offside: ['{name} finisce in fuorigioco.', 'Si alza la bandierina: {name} in fuorigioco.', 'Fuorigioco di {name}.'],
  foul: ['Fallo di {name} su {other}.', '{name} stende {other}.', 'Punizione: {name} sgambetta {other}.', '{name} arriva in ritardo su {other}.'],
  'foul.danger': [
    '{name} stende {other} vicino all’area: punizione per {opp}.', 'Punizione da buona posizione per {opp}: fallo di {name} su {other}.', '{name} ferma {other} al limite dell’area: punizione.',
  ],
  'foul.penalty': ['{name} stende {other} in area: rigore per {opp}!', 'Rigore! Fallo di {name} su {other} in area.', '{name} atterra {other} in area: l’arbitro indica il dischetto!'],
  'foul.lost': [
    '{name} perde palla e fa fallo su {other}.', '{name} perde palla e stende {other}.', 'Punizione: {name} perde palla e sgambetta {other}.',
    '{name} perde palla e arriva in ritardo su {other}.', '{name} si fa portare via palla da {other} e lo trattiene.',
  ],
  'foul.lost.danger': [
    '{name} perde palla e stende {other} vicino all’area: punizione per {opp}.', 'Punizione da buona posizione per {opp}: {name} perde palla e fa fallo su {other}.',
    '{other} porta via palla a {name}, che lo stende vicino all’area: punizione per {opp}.',
  ],
  'foul.lost.penalty': [
    '{name} perde palla e stende {other} in area: rigore per {opp}!', 'Rigore! {name} perde palla e fa fallo su {other} in area.',
    '{other} porta via palla a {name}, che lo stende in area: rigore per {opp}!',
  ],
  yellow: ['{name} finisce tra gli ammoniti.', 'Cartellino giallo per {name}.', 'L’arbitro mostra il giallo a {name}.'],
  'second-yellow': ['Secondo giallo per {name}: {team} resta con un uomo in meno.', '{name} prende il secondo giallo e lascia il campo.', 'Secondo giallo, quindi rosso, per {name}.'],
  red: ['Rosso diretto per {name}! {team} resta con un uomo in meno.', 'Espulsione per {name}: rosso diretto.', 'Cartellino rosso! {name} è fuori.'],

  'wide.near': [
    '{name} tira da dentro l’area: fuori.', '{name} la spara alta.', 'Il tiro di {name} {from} finisce fuori.', '{name} calcia di prima: alto.', 'Occasione per {name}: sprecata.',
    '{name} da due passi, a lato del palo.', '{name} strozza il tiro da buona posizione: a lato.', 'Rasoterra di {name}: fuori di poco.', '{name} non trova la porta.',
  ],
  'wide.far': [
    '{name} ci prova da lontano: alto.', 'Tiro da fuori di {name}, nessun pericolo.', '{name} calcia dal limite: a lato.', '{name} lascia partire il tiro da lontano: fuori.',
    '{name} tenta la conclusione da fuori area: a lato.', '{name} tenta la fortuna dalla distanza: molto lontano dalla porta.', '{name} da lontano: sopra la traversa.', '{name} tira: in curva.',
  ],
  'wide.header': ['{name} colpisce di testa: a lato.', '{name} salta più in alto di tutti, ma la manda alta.', 'Colpo di testa di {name}: fuori.'],
  'wide.free-kick': ['{name} batte la punizione: sopra la barriera e sopra la traversa.', '{name} calcia la punizione a giro: a lato.', '{name} tira in porta su punizione: fuori.'],
  'wide.penalty': ['{name} sbaglia il rigore!', '{name} calcia il rigore a lato.', '{name} manda il rigore sopra la traversa!'],
  // a shot that wins a corner is told as deflected, never as wide, over or no danger
  'deflected.near': [
    '{name} tira da dentro l’area: deviato in angolo.', 'Il tiro di {name} {from} viene deviato e finisce sul fondo.',
    '{name} calcia di prima, un avversario devia sul fondo.', 'Rasoterra di {name}: un avversario la tocca in angolo.',
  ],
  'deflected.far': [
    '{name} ci prova da lontano: deviato in angolo.', 'Tiro da fuori di {name}: un avversario lo devia sul fondo.',
    '{name} calcia da fuori area, un tocco la manda in angolo.',
  ],
  'deflected.header': [
    '{name} colpisce di testa verso la porta: deviato in angolo.', 'Colpo di testa di {name}: un avversario lo devia sul fondo.',
    '{name} ci arriva di testa, un avversario la manda in angolo.',
  ],
  'deflected.free-kick': [
    '{name} tira in porta su punizione: deviato in angolo.', '{name} calcia la punizione a giro, un avversario la devia sul fondo.',
    'La punizione di {name} viene toccata e finisce in angolo.',
  ],
  'deflected.penalty': [
    '{gk} tocca il rigore di {name} e lo manda in angolo!', '{name} calcia il rigore, {gk} lo respinge sul fondo!',
    'Il rigore di {name} finisce in angolo, deviato da {gk}!',
  ],
  'woodwork.near': ['Palo di {name}!', '{name} da due passi: traversa!', '{name} tira in porta e colpisce il legno!', 'Rasoterra di {name}: palo!'],
  'woodwork.far': ['{name} ci prova da lontano: traversa!', 'Tiro da fuori di {name}, il palo gli dice no!', '{name} dalla distanza: colpisce il legno!'],
  'woodwork.header': ['{name} di testa: traversa!', 'Colpo di testa di {name}: palo!', '{name} stacca di testa e colpisce il legno!'],
  'woodwork.free-kick': ['{name} batte la punizione: palo!', '{name} scavalca la barriera a giro e colpisce la traversa!', 'La punizione di {name} si stampa sul legno!'],
  'woodwork.penalty': ['{name} colpisce il palo dal dischetto!', '{name} spara il rigore sulla traversa!', 'Il rigore di {name} si stampa sul legno!'],
  'woodwork.corner': [
    'Palo di {name}, poi il portiere la tocca in angolo!', 'Traversa di {name}, poi il portiere la tocca in angolo!',
    'Il tiro di {name} colpisce il legno e finisce in angolo dopo un tocco del portiere!',
  ],
  'save.near': [
    'Grande parata di {gk} su {name}.', '{name} a tu per tu con {gk}: parato.', '{gk} respinge il tiro di {name}.', '{name} calcia forte: {gk} risponde.',
    'Gran riflesso di {gk} su {name}.', '{gk} esce e ferma {name}.',
  ],
  'save.far': [
    'Tiro di {name} dal limite: {gk} blocca.', '{gk} para comodamente il tiro di {name}.', '{name} da lontano, {gk} la raccoglie in due tempi.',
    'Tiro debole di {name}, {gk} raccoglie.', '{gk} blocca il tiro da fuori di {name}.', '{name} calcia addosso a {gk}.',
  ],
  'save.header': ['{name} di testa, {gk} blocca.', '{gk} respinge il colpo di testa di {name}.', 'Il colpo di testa di {name} finisce addosso a {gk}.'],
  'save.free-kick': ['{name} batte la punizione: {gk} devia.', 'La punizione di {name} viene parata da {gk}.', '{gk} si distende e para la punizione di {name}.'],
  'save.penalty': ['{gk} para il rigore di {name}!', 'Il rigore di {name} viene parato da {gk}!', '{gk} intuisce e ferma {name} dal dischetto!'],
  'blocked.free-kick': ['{name} batte la punizione: sulla barriera.', 'La punizione di {name} viene respinta dalla barriera.', 'La barriera ferma la punizione di {name}.'],
  'one-on-one.save': ['{name} è solo davanti alla porta, ma {gk} para.', '{gk} resta in piedi e ferma {name} nell’uno contro uno.', 'A tu per tu con {gk}, {name} si fa parare il tiro.'],
  'one-on-one.wide': ['{name} va a tu per tu con {gk} e calcia a lato.', 'Solo davanti a {gk}, {name} la mette fuori.', '{name} supera {gk} con il tiro, ma la palla va fuori.'],
  'one-on-one.blocked': ['{name} è solo davanti alla porta, ma {gk} respinge il tiro.', '{gk} si butta sul tiro di {name} nell’uno contro uno.', 'A tu per tu con {gk}, {name} si fa respingere il tiro.'],
  'one-on-one.woodwork': ['Solo davanti alla porta, {name} batte {gk} ma colpisce il legno.', '{name} è a tu per tu con {gk} e centra il legno.', '{name} supera {gk} con il tiro: legno.'],
  // a shot that wins a corner is told as deflected, never as wide, over or no danger
  'one-on-one.deflected': [
    '{name} è solo davanti alla porta, ma {gk} la tocca in angolo.', 'A tu per tu con {gk}, {name} tira, e il portiere devia sul fondo.',
    '{gk} esce e tocca il tiro di {name}, che finisce in angolo.',
  ],
  'rounded.shot': ['{name} salta {gk}, ma l’angolo è troppo stretto.', '{name} salta {gk} e tira da posizione defilata, ma non entra.', 'Saltato {gk}, {name} si allarga troppo e l’occasione sfuma.'],
  // a shot that wins a corner is told as deflected, never as wide, over or no danger
  'rounded.deflected': [
    '{name} salta {gk} e tira: deviato in angolo.', '{name} salta {gk}, e un avversario devia il tiro sul fondo.',
    'Saltato {gk}, {name} tira, ma un avversario la manda in angolo.',
  ],
  'rounded.keeper': ['{name} salta {gk}, ma il pallone finisce al portiere.', '{name} salta {gk}, che recupera e raccoglie il pallone.', '{name} supera {gk}, ma si allunga il pallone e il portiere lo raccoglie.'],
  'rounded.box-foul': ['{name} salta {gk} e viene steso in area: rigore!', '{name} salta {gk}, che lo sgambetta in area: rigore!', 'Rigore! {gk} stende {name} che lo aveva saltato.'],
  'rounded.foul': ['{name} salta {gk} e viene steso: punizione.', '{name} salta {gk}, che lo colpisce fuori area: punizione.', 'Punizione: {gk} sgambetta {name} che lo aveva superato.'],
  'rounded.goal-kick': ['{name} salta {gk}, ma il pallone finisce sul fondo.', '{name} salta {gk} e tira a lato; rimessa dal fondo per {opp}.', '{name} supera {gk} e l’azione finisce con una rimessa dal fondo per {opp}.'],
  'rounded.corner': ['{name} salta {gk} e il pallone finisce in angolo per {team}.', '{name} salta {gk}, e {team} conquista un angolo.', '{name} supera {gk} e il tiro viene deviato in angolo per {team}.'],
  'rounded.throw-in': ['{name} salta {gk} e manda il pallone in fallo laterale: rimessa per {opp}.', '{name} salta {gk} e il pallone esce: rimessa laterale per {opp}.', '{name} supera {gk} e l’azione finisce con una rimessa laterale per {opp}.'],
  'rounded.recovered': ['{name} salta {gk}, ma {opp} recupera.', '{name} salta {gk}, ma si allunga il pallone e {opp} lo recupera.', 'Saltato {gk}, {name} non riesce a tenere palla e {opp} la recupera.'],
  'rounded.attacker-foul': ['{name} salta {gk} e gli fa fallo: punizione per {opp}.', '{name} salta {gk} e lo spinge a terra: punizione per {opp}.', 'Punizione per {opp}: {name} colpisce {gk} dopo averlo saltato.'],
  'rounded.keep': ['{name} salta {gk} e {team} resta in possesso.', '{name} salta {gk}, e {team} tiene palla.', '{name} supera {gk} e conserva il pallone per {team}.'],
  error: ['Errore di {name}.', '{name} sbaglia il rinvio e la regala.', '{name} regala il pallone.'],
  'mistake.back': [
    '{name} si gira davanti alla porta e la gioca fino alla propria difesa: un errore.', 'Errore di {name}, che ha la porta davanti e la gioca indietro verso la propria area.',
    '{name} ha compagni davanti a sé, ma la rigioca nella propria metà campo: scelta sbagliata.',
  ],
  'mistake.box': [
    'Errore di {name}, che dalla fascia la gioca in mezzo alla propria area.', '{name} dalla fascia la fa passare davanti alla propria porta: un errore.',
    '{name} dalla fascia la mette in mezzo alla propria area: scelta rischiosa.',
  ],

  'goal.opener': ['GOL! {team} passa in vantaggio: segna {name}.', 'GOL! {name} sblocca la partita.', 'GOL! Il primo della partita è di {name}.'],
  'goal.lead': ['GOL! {name} riporta avanti {team}.', 'GOL! {team} torna in vantaggio con {name}.', 'GOL! {name} ridà il vantaggio a {team}.'],
  'goal.equaliser': ['GOL! Pareggia {name}.', 'GOL! {name} rimette tutto in parità.', 'GOL! {team} pareggia con {name}.'],
  'goal.late': ['GOL! {name} porta avanti {team} nel finale.', 'GOL! {name} segna a tempo quasi scaduto.', 'GOL! Nel finale {name} dà il vantaggio a {team}.'],
  'goal.more': ['GOL! {name} allunga per {team}.', 'GOL! {team} aumenta il vantaggio con {name}.', 'GOL! Ancora {team}: {name}.'],
  'goal.pullback': ['GOL! {name} accorcia le distanze.', 'GOL! {team} torna in partita con {name}.', 'GOL! {name} riduce lo svantaggio per {team}.'],
  'how.penalty': ['Dal dischetto.', 'Spiazza {gk} dal dischetto.', 'Segna su rigore.'],
  'how.free-kick': ['Punizione diretta sopra la barriera.', 'Direttamente su punizione.', 'Punizione a giro in rete.'],
  'how.header': ['Di testa.', 'La mette dentro di testa.', 'Ci arriva con la testa.'],
  'how.long': ['Da fuori area.', 'Un tiro dalla distanza.', 'Segna da lontano.'],
  'how.one-on-one': ['Solo davanti alla porta, batte {gk}.', 'Tutto solo, la infila alle spalle di {gk}.', 'È a tu per tu con {gk} e segna.'],
  'how.rounded': ['Salta {gk} ed entra in porta con il pallone.', 'Salta {gk} e la appoggia nella porta vuota.', 'Superato {gk}, la passa in rete a porta vuota.'],
  assist: ['Assist di {other}.', 'Il passaggio è di {other}.', 'Lo ha lanciato {other}.'],
  'assist.cross': ['Su cross di {other}.', '{other} gliela mette sulla testa.', 'Il cross è di {other}.'],
  'own-goal': ['GOL! Il tiro di {name} entra dopo il tocco di un difensore di {opp}.', 'GOL! Autogol: il tiro di {name} viene deviato nella porta di {opp}.', 'GOL! {opp} devia il tiro di {name} nella propria porta.'],
  counter: ['{name} la recupera e {team} riparte subito.', '{name} conquista palla; {team} è in contropiede.', 'Palla recuperata: {name} la conquista e {team} lancia il contropiede.'],
  // an own goal naming its author ({other}) and the clone who played the ball in ({name}), a cross or a pass
  'own-goal.cross': ['GOL! {other} devia il cross di {name} nella propria porta.', 'GOL! Autogol: {name} crossa e {other} batte il suo portiere.', 'GOL! Il cross di {name} entra deviato da {other}.'],
  'own-goal.pass': ['GOL! {other} devia il passaggio di {name} nella propria porta.', 'GOL! Autogol: {other} infila nella propria porta il pallone di {name}.', 'GOL! {name} la mette in mezzo e {other} fa autogol.'],

  injury: ['{name} è a terra e deve uscire.', 'Problema per {name}: chiede il cambio.', '{name} si ferma, sembra un problema muscolare.'],
  stop: ['STOP: infortunio per {name}.', 'STOP: {name} non può continuare.', 'STOP: {name} si è fatto male e la partita aspetta la tua scelta.'],
  'stop.red': ['STOP: espulso {name}.', 'STOP: {team} resta con un uomo in meno, {name} è fuori.', 'STOP: rosso per {name}.'],
  'stop.half-time': ['STOP: intervallo. Ora puoi fare i cambi e regolare la tattica.', 'STOP: intervallo. Fai ora i tuoi cambi.', 'STOP: la pausa. Puoi cambiare uomini e tattica.'],
  'stop.user': ['STOP: la partita aspetta i tuoi cambi.', 'STOP: è il momento di cambiare.', 'STOP: fermi la partita qui.'],
  'stop.extra': ['STOP: prima dei supplementari. Ora puoi fare i cambi e regolare la tattica.', 'STOP: arrivano i supplementari. Fai ora i tuoi cambi.', 'STOP: una pausa prima dei supplementari.'],
  sub: ['Cambio per {team}: entra {name}, esce {other}.', '{team} cambia: {name} per {other}.', '{name} entra al posto di {other}.'],
  // the ball put out at an injury while play runs; {team} is the side that puts it out, {name} the injured clone
  'put-out': ['{team} mette fuori il pallone per far sostituire {name}, infortunato.', '{team} calcia in fallo laterale: {name} si è fatto male e va sostituito.', 'Pallone fuori di proposito: {team} permette di sostituire {name}, infortunato.'],
  'put-out.short': ['{team} mette fuori il pallone per far uscire {name}, infortunato.', '{team} calcia in fallo laterale: {name} si è fatto male e deve uscire.', 'Pallone fuori di proposito: {team} permette a {name}, infortunato, di uscire.'],
  // WM-256: an outfield clone goes in goal for the keeper who left; {name} the clone in goal, {other} the keeper
  'in-goal': ['{name} indossa la maglia da portiere: {team} non ha altri da mettere in porta.', '{team} resta senza portiere, e in porta va {name}.', 'Uscito {other}, i guanti di {team} li prende {name}.'],
  'injury-sub': ['Cambio forzato per {team}: {name} sostituisce {other}.', '{name} entra al posto di {other}, infortunato.', '{team} sostituisce {other} con {name}.'],
  // a change still called at full time, naming the clone who stays on
  lapsed: ['La partita finisce prima del cambio di {team}: {name} resta in campo.', 'Il cambio di {name} per {team} non si fa: la partita finisce prima che il gioco si fermi.', '{name} resta in campo fino alla fine: il cambio di {team} aspettava un’interruzione che non è arrivata.'],
  short: ['{team} continua con un uomo in meno: {name} non può proseguire.', '{name} esce e {team} gioca con uno in meno.', '{team} ha un uomo in meno: {name} è fuori.'],
}
