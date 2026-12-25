# Football Reborn in Spanish: glossary and rules

The words every Spanish text of the game uses. The English copy is `game/src/i18n/en.ts`; the Spanish is `game/src/i18n/es.ts`. The Spanish is that of Spain; where there is a choice, the word a Latin American reader also understands.

## Voice

- The game speaks to the player as *tú*. Keys and menu entries: infinitive for an action (`Guardar`, `Cancelar`, `Ofrecer`, `Rechazar`), a noun for a place (`Mercado`, `Torneos`).
- Short, plain sentences, as on a Spanish sports page. The sentence is rewritten when the English order sounds translated.
- Sentence case: only the first word and names take a capital. Months and weekdays are lower case.
- The apostrophe is ’ (U+2019), quotes are « », the dash of a range is –. Questions and exclamations open with ¿ and ¡. A number and its unit are kept together with U+00A0.
- Decimal comma, thousands with a point, ordinals `1.º`: the code writes them, so no text adds `.º` after a `{position}` that already holds it.

## Names

- Clubs, leagues, cups, sponsors, clones, legends, Made-Up Legends and All-Time Legends stay as they are.
- A club's name takes no article: `de {club}`, `a {club}`, `contra {club}`; never `del`, `al`, `el {club}`. A club is a singular subject: `{club} gana`. No participle or adjective agrees with it (`{club} desciende`, not `{club} ha sido descendido`).
- A player is masculine (`el clon`, `cedido`, `lesionado`) and takes the personal `a`: `fichar a {name}`. A manager or referee may be anyone: prefer forms without gender (`{name} deja el banquillo`), masculine where there is none.
- `.one` is for exactly 1, `.other` for every other number, 0 included. The verb agrees with it.
- `{until}` is a full date with its weekday: `antes del {until}`, `Plazo: {until}`. `{window}` is `de verano` or `de invierno`: `el mercado {window}`. `{role}` is singular in the waits (`un {role}`) and plural in the squad's empty lists.

## Terms

| English | Spanish |
|---|---|
| clone, legend, DNA, DNA bank | clon, leyenda, ADN, banco de ADN |
| Clones / Legends (the name switch) | Clones / Leyendas |
| career; save | carrera; partida guardada |
| manager, coach; bench (the job) | entrenador; banquillo |
| board; confidence; objective | directiva; confianza; objetivo |
| objective met / beaten / missed; money objective | cumplido / superado / incumplido; cuentas |
| sacked; the sacking | destituido; destitución (title: Cese) |
| squad (sentence / tab and key) | plantilla / Equipo |
| line-up; the eleven; starters; bench; stands; unavailable | alineación; el once; titulares; banquillo; Grada; Bajas |
| academy; joining | cantera; Llegadas |
| captain; set pieces; penalties; free kicks; corners; taker | capitán; balón parado; penaltis; tiros libres; córneres; lanzador |
| throw-in; goal kick | saque de banda; saque de puerta |
| Tactics; formation; familiarity; rotation | Táctica; sistema; familiaridad; rotación |
| tempo; width; pressing; defensive line; passing; mentality | ritmo; amplitud; presión; línea defensiva; pases; mentalidad |
| goalkeeper, defender, midfielder, forward | portero, defensa, centrocampista, delantero |
| full-back, centre-back, defensive mid, central mid, attacking mid, winger, striker | lateral, defensa central, mediocentro defensivo (side: pivote), mediocentro (side: interior), mediapunta, extremo, delantero centro |
| rating (match); ratings; average | nota; valoraciones; nota media |
| form; condition; injury; suspended; booked; sent off | forma; condición; lesión; sancionado; amonestado; expulsado |
| natural; accomplished; competent; awkward (a position) | natural; bueno; aceptable; incómodo |
| fixtures; table; scorers; matchday; match report; commentary | calendario; tabla; goleadores; jornada; crónica; narración |
| P W D L GD Pts; form letters | PJ G E P DG Pts; G E P |
| draw (match); draw (cup, world); new draw; draw all | empate; sorteo; Repetir; Completar |
| preliminary round; last 32; last 16; quarter-final; semi-final; group stage | ronda previa; 1/16 final; octavos; cuartos de final; semifinal; fase de grupos |
| Tables (tab); Competitions; league; division; bloc; the Accord | Torneos; Competiciones; liga; división; bloque; el Acuerdo |
| Home (tab); at home / away | Inicio; en casa / fuera |
| Next day; Play; Continue; simulate | Avanzar; Jugar; Continuar; simular |
| friendly; kick-off; half-time; extra time; added time | amistoso; saque inicial; descanso; prórroga; añadido |
| in goal; woodwork; save; own goal; assist | en la portería; palo, larguero, madera; parada; en propia puerta (short: en propia); asistencia |
| counter-attacks; long passes; dribbles | contraataques; pases largos; regates |
| season; season review | temporada; balance de la temporada |
| window; summer / winter window; deadline day | mercado; mercado de verano / de invierno (heads: estival / invernal); último día de mercado (in a sentence: antes del cierre) |
| Market; Transfers; negotiation, talks; end talks | Mercado; Fichajes; negociación; romper la negociación (key: Abandonar) |
| offer, bid; counter; asking price; fee; market value | oferta; contraoferta (key: Responder); precio pedido; traspaso, precio; valor de mercado |
| deal; agreed; falls through; personal terms | operación, acuerdo; acuerdo cerrado; se cae; contrato |
| for sale; for loan; not for sale (tag) | en venta; cedible; no se vende |
| loan; on loan; wage share | cesión; cedido; parte del sueldo |
| free agent; on a free; release; renew; pre-contract; replacement | jugador libre (short: libre); libre; rescindir el contrato, quedar libre; renovar; precontrato; sustituto |
| wage; wage bill; wage room; the board's room | sueldo; masa salarial; margen salarial; tope de la directiva |
| budget; opening budget; media rights; running costs; release costs | presupuesto; saldo inicial; derechos de TV; gastos de gestión; rescisiones |
| merit share; popularity share | cuota mérito; cuota popularidad |
| sponsor; shirt sponsor | patrocinador; patrocinador de la camiseta |
| heritage; popularity; seats | tradición; popularidad; aforo |
| youth draft; round; pick; prospect; auto-pick; auto-complete | draft juvenil; ronda; elección; juvenil; Automática; Completar |
| retire; retirement; honours; caretaker; prime | retirarse; retirada; palmarés; interino; apogeo |
| start (a match in the eleven) | vez titular / veces titular (heads: Titular, Tit.) |
| newspaper issue; archive; almanac | número; archivo; almanaque |
| (pen); (o.g.); v; aet | (pen.); (p.p.); –; prórr. |
| credits | créditos |
| Off / On | No / Sí in a setting row; `apagado` / `activado` for the sound |
| analytics; privacy settings; only technical; accept all | analítica; Ajustes de privacidad; Solo técnicas; Aceptar todo |
| GDPR; controller; legal bases; legitimate interest | RGPD; responsable del tratamiento; bases jurídicas; interés legítimo |

## Short forms

- Category tags: TÉC, FÍS, MEN, TÁC, POR. Role filters: POR, DEF, MED, DEL.
- Position codes: GK POR, LIB LIB, LDF LI, CDF DFC, RDF LD, LDM MDI, CDM MCD, RDM MDD, LMF MI, CMF MC, RMF MD, LAM MPI, CAM MCO, RAM MPD, LFW EI, CFW DC, RFW ED.

## Room

The phone is 360 px wide and the newspaper pages are 40 characters. Keys, tabs, table heads, tags and short labels stay within the longer of the English and the Italian or two characters over; take a shorter word before an abbreviation. Sentences may run about a fifth longer than the English.
