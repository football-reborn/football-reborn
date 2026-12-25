// The Spanish commentary of the chronicle, read beside COMMENTARY_EN: the same keys, each with as many lines in the same order,
// since the pitch reads a line's move from its key and its place in the list. A club's name takes no article (docs/glossary-es.md).
// Placeholders as in commentary.en.ts.
export const COMMENTARY_ES: Record<string, readonly string[]> = {
  lane: ['por la izquierda', 'por el centro', 'por la derecha'],
  from: ['desde la izquierda', 'desde el centro', 'desde la derecha'],

  'kick-off': ['Rueda el balón: saca {team}.', 'Saque inicial. Mueve {team}.', '{team} pone el balón en juego.'],
  'second-half': ['Empieza la segunda parte.', 'Volvemos para la segunda parte.', 'Los equipos están de nuevo en el campo para la segunda parte.'],
  'extra-time': ['Prórroga.', 'Noventa minutos no bastan: hay prórroga.', 'Empieza la prórroga.'],
  'extra-second': ['Segunda parte de la prórroga.', 'Cambio de campo para los últimos quince minutos.', 'Empiezan los últimos quince minutos de la prórroga.'],
  'added-time': ['{n} minutos de añadido.', 'El cartelón señala {n} minutos de añadido.', 'El cuarto árbitro indica {n} minutos de añadido.'],
  'added-time.one': ['Un minuto de añadido.', 'El cartelón señala un minuto de añadido.', 'Solo un minuto de añadido.'],
  'added-time.none': ['Sin tiempo añadido.', 'El cartelón no señala tiempo añadido.', 'No se añade nada.'],
  'half-time': ['Descanso: {score}.', 'El árbitro señala el descanso: {score}.', 'Hasta aquí la primera parte: {score}.'],
  'full-time': ['Final: {score}.', 'El árbitro pita el final: {score}.', 'El partido acaba {score}.'],
  'regular-end': ['Final del tiempo reglamentario: {score}.', 'Se han jugado los noventa minutos: {score}.', 'El tiempo reglamentario acaba {score}.'],
  'extra-half-time': ['Final de la primera parte de la prórroga: {score}.', 'Quince minutos de prórroga jugados: {score}.', 'Mitad de la prórroga: {score}.'],
  'extra-end': ['Final de la prórroga: {score}.', 'Se acabó la prórroga: {score}.', 'El árbitro da por terminada la prórroga: {score}.'],

  'quiet.back': [
    '{name} la mueve en defensa.', '{team} la guarda atrás con {name}.', '{name} levanta la cabeza y no encuentra a nadie.', '{name} se toma su tiempo {lane}.',
    'Balón para {name}, sin prisa.', '{name} toca en corto.', '{name} protege el balón ante {other}.', '{name} se zafa de {other} y se queda atrás.',
    'Salida pausada de {team}: ahora la tiene {name}.', '{name} vuelve a empezar desde atrás.', '{name} hace una pared en corto.', '{name} espera a que suba el equipo.',
  ],
  'quiet.mid': [
    '{name} la recibe en el centro del campo.', '{name} intenta marcar el ritmo.', '{name} se va de {other} y mira hacia delante.', '{team} la toca en el centro del campo con {name}.',
    '{name} abre el juego.', '{name} cambia el juego de lado.', '{name} conserva el balón {lane}.', '{name} se gira bien ante {other}.', 'Baja el ritmo: {name} la guarda.',
    '{name} toca en corto y pide la devolución.', '{name} se ofrece en el centro del campo.', '{name} aguanta a {other} y conserva el balón.',
  ],
  'quiet.front': [
    '{name} avanza {lane}.', '{name} encara a {other}.', '{name} busca el pase en tres cuartos.', '{team} empuja con {name}.',
    '{name} la aguanta en la frontal.', '{name} gana metros {lane}.', '{name} frena y espera apoyo.', 'Buen control de {name} entre líneas.',
    '{name} supera a {other} en velocidad.', '{name} la deja atrás y arranca al espacio.', '{team} intenta ganar terreno: la tiene {name}.', '{name} se va hacia dentro.',
  ],
  'quiet.box': [
    '{name} entra en el área.', '{name} está cerca de la portería.', 'Barullo en el área, {name} se la queda.', '{name} se escapa de {other}.',
    '{team} encierra a {opp} en su área.', '{name} controla en el área y busca hueco.', '{name} se gira en el área, {other} le cierra.',
    '{name} aguanta el balón de espaldas a portería.', '{name} espera a un compañero en el área.',
  ],
  'quiet.flank': [
    '{name} llega a la línea de fondo {lane}.', '{name} entra en el área {from}.', '{name} supera a {other} en la línea de fondo.', '{name} la mete al área, la defensa despeja en corto.',
    '{name} centra {from}, no llega nadie.', '{name} busca a un compañero desde la línea de fondo.', '{name} recorta hacia su pierna buena y mira al área.',
    '{name} rodea a {other} {lane}.', '{team} abre a la banda para {name}.',
  ],
  'quiet.keeper': [
    'Atrás para {name}.', 'El balón vuelve a {name}.', '{name} la recibe de sus defensas.', '{team} vuelve atrás con {name}.', '{name} controla la cesión.',
    '{name} la tiene en los pies.', '{name} espera a que se ofrezca un compañero.', '{team} vuelve a empezar con {name}.',
  ],
  'lost.back': [
    '{name} le cierra el paso a {other}.', '{name} llega antes que {other}.', '{name} la recupera.', '{name} corta la jugada de {opp}.', '{name} gana el duelo con {other}.',
    '{name} lee el pase y lo corta.', 'Buen cierre de {name}.', '{other} mide mal, {name} lo aprovecha.', '{name} despeja de cabeza.', 'Entrada limpia de {name} a {other}.',
  ],
  'lost.mid': [
    '{name} se la roba a {other}.', '{other} la pierde, {name} la recoge.', '{name} gana el duelo en el centro del campo.', 'Pase impreciso de {other}: se la queda {name}.',
    '{name} intercepta en el centro del campo.', '{other} controla mal, {team} sale con {name}.', '{name} la recupera {lane}.', 'A {other} le cierra {name}.',
  ],
  'lost.front': [
    '{name} la roba muy arriba, {other} se queda atrás.', 'Presión de {name}: {other} la pierde.', 'A {other} lo sorprenden con el balón, {name} ya está encima.',
    '{team} la recupera arriba con {name}.', '{name} se lanza a por el balón que ha perdido {other}.', '{other} duda y {name} se la quita.',
    '{name} persigue a {other} y se la gana.', '{opp} la pierde en su campo: la tiene {name}.',
  ],
  'lost.keeper': [
    '{name} sale y se hace con ella.', '{name} atrapa el balón.', '{name} sale de la portería y llega primero.', 'Fácil para {name}.',
    '{name} la recoge antes de que llegue {other}.', '{name} se lanza a los pies de {other} y la atrapa.', 'El balón se va largo hasta {name}.', '{name} la recoge sin problemas.',
  ],
  'lost.loose': [
    '{team} gana el balón {lane}.', 'El balón suelto cae en {team} {lane}.', '{opp} la regala {lane}.', 'Cambia la posesión {lane}: la tiene {team}.',
    '{team} recoge el balón suelto {lane}.', 'Un pase perdido, y {team} se lo queda {lane}.', '{opp} pierde el hilo {lane}.', '{team} recupera el balón {lane}.',
  ],
  distribute: [
    '{name} saca en largo.', '{name} la lanza hacia el centro del campo.', '{name} juega en corto.', '{name} se toma su tiempo.', '{name} se la da a un defensa.',
    'Saque largo de {name}.', '{name} saca con la mano hacia la banda.', '{name} la rueda para un lateral.',
  ],
  'throw-in': ['Saque de banda para {team} {lane}.', '{team} saca de banda {lane}, la tiene {name}.', '{name} saca rápido de banda {lane}.'],
  'goal-kick': ['Saque de puerta para {team}.', '{name} saca de puerta.', '{opp} la echa fuera: saque de puerta para {team}.'],
  corner: ['Córner para {team} {from}.', '{team} gana un córner {from}.', '{team} fuerza un córner {from}.'],
  recycled: ['El envío de {name} sale rechazado, {team} la conserva.', '{name} la pone, el balón vuelve a {team}.', '{opp} despeja a medias el envío de {name}.'],
  cleared: ['La defensa despeja el envío de {name}.', '{name} la pone, {opp} la aleja.', '{opp} despeja de cabeza el envío de {name}.'],
  offside: ['{name} cae en fuera de juego.', 'Se levanta el banderín: fuera de juego de {name}.', 'Fuera de juego de {name}.'],
  foul: ['Falta de {name} a {other}.', '{name} derriba a {other}.', 'Tiro libre: {name} zancadillea a {other}.', '{name} llega tarde ante {other}.'],
  'foul.danger': [
    '{name} derriba a {other} cerca del área: tiro libre para {opp}.', 'Tiro libre peligroso para {opp}: falta de {name} a {other}.', '{name} frena a {other} en la frontal: tiro libre.',
  ],
  'foul.penalty': ['{name} derriba a {other} en el área: ¡penalti para {opp}!', '¡Penalti! Falta de {name} a {other} dentro del área.', '{name} tumba a {other} en el área: ¡el árbitro señala el punto de penalti!'],
  'foul.lost': [
    '{name} pierde el balón y hace falta a {other}.', '{name} pierde el balón y derriba a {other}.', 'Tiro libre: {name} pierde el balón y zancadillea a {other}.',
    '{name} pierde el balón y llega tarde ante {other}.', '{name} pierde el balón con {other} y lo agarra.',
  ],
  'foul.lost.danger': [
    '{name} pierde el balón y derriba a {other} cerca del área: tiro libre para {opp}.', 'Tiro libre peligroso para {opp}: {name} pierde el balón y hace falta a {other}.',
    '{other} le quita el balón a {name}, que lo derriba cerca del área: tiro libre para {opp}.',
  ],
  'foul.lost.penalty': [
    '{name} pierde el balón y derriba a {other} en el área: ¡penalti para {opp}!', '¡Penalti! {name} pierde el balón y hace falta a {other} dentro del área.',
    '{other} le quita el balón a {name}, que lo derriba en el área: ¡penalti para {opp}!',
  ],
  yellow: ['{name} ve la amarilla.', 'Tarjeta amarilla para {name}.', 'El árbitro le enseña la amarilla a {name}.'],
  'second-yellow': ['Segunda amarilla para {name}: {team} se queda con uno menos.', '{name} ve la segunda amarilla y se va expulsado.', 'Segunda amarilla, y roja, para {name}.'],
  red: ['¡Roja directa para {name}! {team} se queda con uno menos.', '{name}, expulsado con roja directa.', '¡Tarjeta roja! {name} se va a la calle.'],

  'wide.near': [
    '{name} dispara dentro del área: fuera.', '{name} la manda por encima.', 'El tiro de {name} {from} se va fuera.', '{name} le pega de primeras: alta.', 'Ocasión de {name}: desperdiciada.',
    '{name} de cerca, junto al palo por fuera.', '{name} la cruza demasiado desde buena posición.', 'Tiro raso de {name}: fuera por poco.', '{name} no encuentra portería.',
  ],
  'wide.far': [
    '{name} prueba de lejos: alta.', 'Tiro lejano de {name}, sin peligro.', '{name} dispara desde la frontal: fuera.', '{name} suelta el disparo de lejos: fuera.',
    '{name} lo intenta desde fuera del área: desviado.', '{name} prueba suerte de lejos: muy desviado.', '{name} desde lejos: por encima del larguero.', '{name} dispara: a la grada.',
  ],
  'wide.header': ['{name} cabecea fuera.', '{name} salta más que nadie, pero cabecea alto.', 'Cabezazo de {name}: desviado.'],
  'wide.free-kick': ['{name} lanza la falta: por encima de la barrera y del larguero.', '{name} lanza la falta con rosca, fuera.', '{name} busca portería de falta: fuera.'],
  'wide.penalty': ['¡{name} falla el penalti!', '{name} tira el penalti fuera.', '¡{name} manda el penalti por encima del larguero!'],
  // a shot that wins a corner is told as deflected, never as wide, over or no danger
  'deflected.near': [
    '{name} dispara dentro del área: desviado a córner.', 'El tiro de {name} {from} toca en un rival y se va por la línea de fondo.',
    '{name} le pega de primeras y un rival la desvía a córner.', 'Tiro raso de {name}: sale por la línea de fondo tras tocar en un rival.',
  ],
  'deflected.far': [
    '{name} prueba de lejos: desviado a córner.', 'Tiro lejano de {name}: sale por la línea de fondo tras tocar en un rival.',
    '{name} dispara desde fuera del área y un toque la manda a córner.',
  ],
  'deflected.header': [
    '{name} cabecea a portería: desviado a córner.', 'Cabezazo de {name}: sale por la línea de fondo tras tocar en un rival.',
    '{name} gana por arriba y un rival la desvía a córner.',
  ],
  'deflected.free-kick': [
    '{name} busca portería de falta: desviado a córner.', '{name} lanza la falta con rosca y sale por la línea de fondo tras tocar en un rival.',
    'La falta de {name} toca en alguien y se va a córner.',
  ],
  'deflected.penalty': [
    '¡{gk} toca el penalti de {name} y lo desvía a córner!', '{name} lanza el penalti, ¡y {gk} lo manda a córner!',
    '¡El penalti de {name} sale por la línea de fondo tras tocar en {gk}!',
  ],
  'woodwork.near': ['¡{name} la estrella en el poste!', '{name} de cerca: ¡al larguero!', '¡{name} busca el gol y da en la madera!', 'Tiro raso de {name}: ¡al poste!'],
  'woodwork.far': ['{name} prueba de lejos: ¡al larguero!', 'Tiro lejano de {name}, ¡y el poste le niega el gol!', '{name} desde lejos: ¡da en la madera!'],
  'woodwork.header': ['¡{name} cabecea al larguero!', 'Cabezazo de {name}: ¡al poste!', '¡{name} se eleva y la cabecea a la madera!'],
  'woodwork.free-kick': ['{name} lanza la falta: ¡al poste!', '¡{name} supera la barrera con rosca y da en el larguero!', '¡La falta de {name} da en la madera!'],
  'woodwork.penalty': ['¡{name} estrella el penalti en el poste!', '¡{name} revienta el larguero desde el punto de penalti!', '¡El penalti de {name} lo devuelve la madera!'],
  'woodwork.corner': [
    '¡{name} da en el poste y el balón sale por la línea de fondo tras tocar en el portero!', '¡{name} da en el larguero y el balón sale por la línea de fondo tras tocar en el portero!',
    '¡El tiro de {name} da en la madera y sale por la línea de fondo tras tocar en el portero!',
  ],
  'save.near': [
    'Paradón de {gk} a {name}.', '{name}, mano a mano con {gk}: parada.', '{gk} rechaza el tiro de {name}.', '{name} le pega fuerte: {gk} responde.',
    'Reflejos de {gk} ante {name}.', '{gk} sale y tapa a {name}.',
  ],
  'save.far': [
    'Tiro de {name} desde la frontal: {gk} la bloca.', '{gk} para sin apuros el tiro de {name}.', '{name} desde lejos, {gk} la atrapa en dos tiempos.',
    'Tiro flojo de {name}, lo recoge {gk}.', '{gk} bloca el tiro lejano de {name}.', '{name} dispara directo a {gk}.',
  ],
  'save.header': ['{name} cabecea, {gk} la bloca.', '{gk} saca el cabezazo de {name}.', 'El cabezazo de {name} va directo a {gk}.'],
  'save.free-kick': ['{name} lanza la falta: {gk} la desvía.', '{gk} para la falta de {name}.', '{gk} se tira abajo y para la falta de {name}.'],
  'save.penalty': ['¡{gk} para el penalti de {name}!', '¡El penalti de {name} lo detiene {gk}!', '¡{gk} adivina el lado y para el penalti de {name}!'],
  'blocked.free-kick': ['{name} lanza la falta: da en la barrera.', 'La barrera rechaza la falta de {name}.', 'La barrera frena el lanzamiento de {name}.'],
  'one-on-one.save': ['{name} se planta solo, pero {gk} la para.', '{gk} aguanta y le gana el mano a mano a {name}.', 'Mano a mano con {gk}, {name} se queda sin gol.'],
  'one-on-one.wide': ['{name} se queda mano a mano con {gk} y la cruza demasiado.', 'Solo ante la portería, {name} la tira fuera ante {gk}.', '{name} supera a {gk}, pero la manda fuera.'],
  'one-on-one.blocked': ['{name} se planta solo, pero {gk} tapa el tiro.', '{gk} se lanza y tapa a {name} en el mano a mano.', 'Mano a mano con {gk}, a {name} le tapan el tiro.'],
  'one-on-one.woodwork': ['Solo ante la portería, {name} supera a {gk} y da en la madera.', '{name}, mano a mano con {gk}, la estrella en la madera.', '{name} busca el gol ante {gk}: a la madera.'],
  // a shot that wins a corner is told as deflected, never as wide, over or no danger
  'one-on-one.deflected': [
    '{name} se planta solo, pero {gk} la toca y la desvía a córner.', 'Mano a mano con {gk}, {name} dispara y sale por la línea de fondo tras tocar en el portero.',
    '{gk} sale y toca el tiro de {name}, que se va a córner.',
  ],
  'rounded.shot': ['{name} regatea a {gk}, pero se queda sin ángulo.', '{name} regatea a {gk} y dispara escorado, pero no entra.', 'Tras superar a {gk}, {name} se va muy abierto y la ocasión se pierde.'],
  // a shot that wins a corner is told as deflected, never as wide, over or no danger
  'rounded.deflected': [
    '{name} regatea a {gk} y dispara: desviado a córner.', '{name} regatea a {gk} y el tiro sale por la línea de fondo tras tocar en un rival.',
    'Tras superar a {gk}, {name} dispara y un rival la desvía a córner.',
  ],
  'rounded.keeper': ['{name} regatea a {gk}, pero el balón se le va largo y lo recoge el portero.', '{name} regatea a {gk}, y {gk} se rehace para atrapar el balón.', '{name} supera a {gk}, pero el balón se le escapa y lo recoge el portero.'],
  'rounded.box-foul': ['{name} regatea a {gk} y lo derriban en el área: ¡penalti!', '{name} regatea a {gk}, que lo zancadillea en el área: ¡penalti!', '¡Penalti! {gk} derriba a {name} después del regate.'],
  'rounded.foul': ['{name} regatea a {gk} y lo derriban: tiro libre.', '{name} regatea a {gk}, que lo toca fuera del área: tiro libre.', 'Tiro libre: {gk} zancadillea a {name} cuando ya lo había superado.'],
  'rounded.goal-kick': ['{name} regatea a {gk} y el balón se va: saque de puerta.', '{name} regatea a {gk} y dispara fuera; saque de puerta para {opp}.', '{name} supera a {gk} y la jugada acaba en saque de puerta para {opp}.'],
  'rounded.corner': ['{name} regatea a {gk} y el balón sale a córner para {team}.', '{name} regatea a {gk}, y {team} gana un córner.', '{name} supera a {gk} y desvían el tiro a córner para {team}.'],
  'rounded.throw-in': ['{name} regatea a {gk} y echa el balón fuera: saque de banda para {opp}.', '{name} regatea a {gk} y el balón sale: saque de banda para {opp}.', '{name} supera a {gk} y la jugada acaba en saque de banda para {opp}.'],
  'rounded.recovered': ['{name} regatea a {gk}, pero {opp} recupera.', '{name} regatea a {gk}, pero el balón se le escapa y {opp} llega a recuperarlo.', 'Tras superar a {gk}, {name} no conserva el balón y lo recupera {opp}.'],
  'rounded.attacker-foul': ['{name} regatea a {gk} y le hace falta: tiro libre para {opp}.', '{name} regatea a {gk} y lo empuja al suelo: tiro libre para {opp}.', 'Tiro libre para {opp}: {name} golpea a {gk} después del regate.'],
  'rounded.keep': ['{name} regatea a {gk} y conserva el balón para {team}.', '{name} regatea a {gk}, y {team} mantiene la posesión.', '{name} supera a {gk} y se queda el balón para {team}.'],
  error: ['Error de {name}.', '{name} la pierde con un mal despeje.', '{name} regala el balón.'],
  'mistake.back': [
    '{name} se gira delante de la portería y la devuelve hasta su propia defensa, un error.', 'Error de {name}, que tiene la portería delante y la juega hacia su propia área.',
    '{name} tiene compañeros por delante, pero la devuelve a su propio campo, una mala decisión.',
  ],
  'mistake.box': [
    'Error de {name}, que cruza el balón por su propia área desde la banda.', '{name} la pasa por delante de su propia portería desde la banda, un error.',
    '{name} la cruza por su propia área desde la banda, una decisión arriesgada.',
  ],

  'goal.opener': ['¡GOL! Se adelanta {team}: marca {name}.', '¡GOL! {name} abre el marcador.', '¡GOL! El primer tanto del partido es de {name}.'],
  'goal.lead': ['¡GOL! {name} vuelve a poner por delante a {team}.', '¡GOL! {team} manda otra vez en el marcador con el tanto de {name}.', '¡GOL! {name} le devuelve la ventaja a {team}.'],
  'goal.equaliser': ['¡GOL! Empata {name}.', '¡GOL! {name} iguala el partido.', '¡GOL! {team} logra el empate con {name}.'],
  'goal.late': ['¡GOL! {name} adelanta a {team} en el tramo final.', '¡GOL! {name} marca con el tiempo casi agotado.', '¡GOL! Un tanto de {name} en los últimos minutos adelanta a {team}.'],
  'goal.more': ['¡GOL! {name} amplía la ventaja de {team}.', '¡GOL! {team} se distancia con el tanto de {name}.', '¡GOL! Otra vez {team}: {name}.'],
  'goal.pullback': ['¡GOL! {name} recorta distancias.', '¡GOL! {team} se mete en el partido con el tanto de {name}.', '¡GOL! {name} reduce la desventaja de {team}.'],
  'how.penalty': ['Desde el punto de penalti.', 'Engaña a {gk} desde los once metros.', 'Marca de penalti.'],
  'how.free-kick': ['De falta directa, por encima de la barrera.', 'Directo de falta.', 'La falta entra con rosca.'],
  'how.header': ['De cabeza.', 'La cabecea a la red.', 'Llega a rematar de cabeza.'],
  'how.long': ['Desde fuera del área.', 'Con un disparo lejano.', 'Marca desde lejos.'],
  'how.one-on-one': ['Solo ante la portería, bate a {gk}.', 'Se escapa solo y la cuela ante {gk}.', 'Se queda mano a mano con {gk} y marca.'],
  'how.rounded': ['Regatea a {gk} y entra con el balón en la portería vacía.', 'Regatea a {gk} y la empuja a puerta vacía.', 'Tras superar a {gk}, la toca a la red vacía.'],
  assist: ['Asistencia de {other}.', 'El pase es de {other}.', '{other} le dio el balón.'],
  'assist.cross': ['A centro de {other}.', '{other} se la pone en la cabeza.', 'El centro es de {other}.'],
  'own-goal': ['¡GOL! El tiro de {name} entra tras tocar en un defensa de {opp}.', '¡GOL! En propia puerta: el tiro de {name} acaba desviado en la red de {opp}.', '¡GOL! {opp} mete en su propia portería el tiro de {name}.'],
  counter: ['{name} la gana y {team} sale a la contra de inmediato.', '{name} gana el balón; {team} se lanza al contraataque.', 'Robo de balón: {name} la gana y {team} monta la contra.'],
  // an own goal naming its author ({other}) and the clone who played the ball in ({name}), a cross or a pass
  'own-goal.cross': ['¡GOL! {other} mete en su propia portería el centro de {name}.', '¡GOL! En propia puerta: centra {name} y {other} bate a su portero.', '¡GOL! El centro de {name} entra tras tocar en {other}.'],
  'own-goal.pass': ['¡GOL! {other} mete en su propia portería el pase de {name}.', '¡GOL! En propia puerta: {other} desliza a su red el balón de {name}.', '¡GOL! {name} la cruza y {other} la mete en su propia portería.'],

  injury: ['{name} está en el suelo y tiene que salir.', 'Problemas para {name}: pide el cambio.', '{name} se para, parece algo muscular.'],
  stop: ['STOP: {name} se ha lesionado.', 'STOP: {name} no puede seguir.', 'STOP: {name} está lesionado y el partido espera tu decisión.'],
  'stop.red': ['STOP: {name}, expulsado.', 'STOP: {team} se queda con uno menos, {name} se va.', 'STOP: han expulsado a {name}.'],
  'stop.half-time': ['STOP: descanso. Ahora puedes hacer cambios y tocar la táctica.', 'STOP: descanso. Haz ahora tus cambios.', 'STOP: el descanso. Puedes hacer sustituciones y ajustes.'],
  'stop.user': ['STOP: el partido espera tus cambios.', 'STOP: momento de cambios.', 'STOP: paras aquí el partido.'],
  'stop.extra': ['STOP: antes de la prórroga. Ahora puedes hacer cambios y tocar la táctica.', 'STOP: ahora viene la prórroga. Haz ahora tus cambios.', 'STOP: una pausa antes de la prórroga.'],
  sub: ['Cambio en {team}: entra {name}, sale {other}.', '{team} hace un cambio: {name} por {other}.', '{name} entra por {other}.'],
  // the ball put out at an injury while play runs; {team} is the side that puts it out, {name} the injured clone
  'put-out': ['{team} echa el balón fuera para que puedan sustituir a {name}, lesionado.', '{team} la manda a la banda: {name} está lesionado y hay que sustituirlo.', 'El balón sale a propósito: {team} permite sustituir a {name}, lesionado.'],
  'put-out.short': ['{team} echa el balón fuera para que {name}, lesionado, pueda salir.', '{team} la manda a la banda: {name} está lesionado y tiene que salir.', 'El balón sale a propósito: {team} deja que {name}, lesionado, se retire.'],
  // an outfield clone goes in goal for the keeper who left; {name} the clone in goal, {other} the keeper
  'in-goal': ['{name} se pone la camiseta de portero: {team} no tiene a nadie más para la portería.', '{team} se ha quedado sin portero, y {name} se pone bajo los palos.', 'Sin {other}, {name} se pone los guantes en {team}.'],
  'injury-sub': ['Cambio obligado en {team}: {name} sustituye a {other}.', '{name} entra por {other}, lesionado.', '{team} sustituye a {other} por {name}.'],
  // a change still called at full time, naming the clone who stays on
  lapsed: ['El final llega antes de que {team} pueda hacer su cambio: {name} sigue en el campo.', 'El cambio de {team} por {name} no llega a hacerse: el partido acaba antes de que se pare el juego.', '{name} sigue hasta el final: el cambio de {team} esperaba una interrupción que no llegó.'],
  short: ['{team} sigue con uno menos: {name} no puede continuar.', '{name} se va y {team} juega con uno menos.', '{team} se queda con uno menos: {name} está fuera.'],
}
