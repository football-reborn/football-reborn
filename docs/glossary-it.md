# Football Reborn in Italian: glossary and rules

The words every Italian text of the game uses. The English copy is `game/src/i18n/en.ts`; the Italian is `game/src/i18n/it.ts`.

## Voice

- The game speaks to the player as *tu*. Keys and menu entries: infinitive for an action (`Salva`, `Annulla`, `Offri`, `Rifiuta`: the short imperative-looking form of Italian apps), a noun for a place (`Rosa`, `Mercato`).
- Short, plain sentences, as on an Italian sports page. The sentence is rewritten when the English order sounds translated.
- Sentence case: only the first word and names take a capital. Never Title Case.
- The apostrophe in Italian text is ’ (U+2019), quotes are « », the dash of a range is –. Accents are proper letters: è, é, à, ù, È.
- "AI" stays AI. No English word where Italian football has its own.

## Names

- Clubs, leagues, cups, sponsors, clones, legends and Made-Up Legends' almanac names stay as they are.
- A club's name takes no article and no joined preposition: `di {club}`, `a {club}`, `contro {club}`, `da {club}`, `per {club}`; never `del`, `alla`, `il {club}`. When it reads badly the sentence turns so that the name is the subject. A club is a singular subject: `{club} vince`, `{club} pareggia`. No participle or adjective agrees with a club's name (`{club} è retrocesso`): use the active verb (`{club} retrocede`) or name the noun (`la squadra è retrocessa`).
- A player's name can start with any letter: `a {name}`, `di {name}`, never an elision. A player is masculine (`il clone`, `ceduto`, `infortunato`). A manager (coach) or referee may be anyone: prefer forms without gender (`{name} lascia la panchina`), masculine where there is none.
- `{count}`, `{n}` and other numbers: `.one` and `.other` texts both exist; each reads right for its number. The verb agrees with it.
- A placeholder that holds a word from another key (a deadline, a window, a stage, `{deals}`, `{role}`) must fit the sentence around it with its own article: look up what fills it in `game/src` when unsure.

## Terms

| English | Italian |
|---|---|
| clone, legend, DNA, DNA bank | clone, leggenda, DNA, banca del DNA |
| Clones / Legends (the name switch) | Cloni / Leggende |
| career; Careers; New career | carriera; Carriere; Nuova carriera |
| manager, coach | allenatore |
| board; board's trust | dirigenza; fiducia della dirigenza |
| objective | obiettivo |
| sacked | esonerato; the sacking: l’esonero |
| squad; line-up; starters; bench; reserves | rosa; formazione; titolari; panchina; riserve |
| captain; set pieces; penalties; free kicks; corners; throw-in | capitano; calci piazzati; rigori; punizioni; calci d’angolo (short: angoli); rimessa laterale |
| Tactics; formation (4-4-2) | Tattica; modulo |
| tempo; pressing; width; mentality; line (defensive) | ritmo; pressing; ampiezza; mentalità; linea difensiva |
| goalkeeper, defender, midfielder, forward | portiere, difensore, centrocampista, attaccante |
| full-back, centre-back, wing-back, defensive mid, central mid, attacking mid, winger, striker, sweeper | terzino, difensore centrale, esterno a tutta fascia, mediano, centrocampista centrale, trequartista, ala, punta, libero |
| rating; overall; stars | voto (of a match), valutazione; valore complessivo; stelle |
| form; condition; fatigue; morale | forma; condizione; stanchezza; morale |
| injury; suspended; booked; sent off | infortunio; squalificato; ammonito; espulso |
| fixtures; results; tables; scorers; matchday | calendario; risultati; classifiche; marcatori; giornata |
| P W D L GF GA GD Pts | G V N P GF GS DR Pt |
| draw (match); draw (of a cup, the world) | pareggio; sorteggio |
| cup; last 32; last 16; quarter-final; semi-final; group stage; preliminary round | coppa; sedicesimi; ottavi; quarti di finale; semifinale; fase a gironi; turno preliminare |
| home / away (match) | in casa / in trasferta |
| Home (the first tab) | Home |
| friendly | amichevole |
| kick-off; half-time; full-time; extra time; added time; shoot-out | calcio d’inizio; intervallo; fischio finale; supplementari; recupero; rigori |
| season; season review; summer / winter window | stagione; bilancio della stagione; mercato estivo / invernale |
| window (transfer); deadline day | finestra di mercato (short: mercato); ultimo giorno di mercato |
| Market; Transfers; negotiation; talks | Mercato; Trasferimenti; trattativa; trattative |
| offer; bid; counter; asking price; fee; value | offerta; offerta; controproposta (key: Rilancia); prezzo richiesto; costo del cartellino (short: prezzo); valore |
| accept; refuse, reject; withdraw; walk away | accetta; rifiuta; ritira; abbandona la trattativa |
| Buy / Loan (the two tabs of an offer) | Acquisto / Prestito |
| for sale; for loan; not for sale (untouchable) | in vendita; in prestito; incedibile |
| on loan (at us / at another club); loan back; wage share | in prestito; rientro dal prestito; parte dell’ingaggio |
| free agent; contract; renew; release; release (end a contract) | svincolato; contratto; rinnova; svincola; rescinde il contratto |
| wage; signing-on; agent; budget; balance; finances | ingaggio; premio alla firma; procuratore; budget; saldo; finanze |
| sponsor; ticket income; prize money | sponsor; incassi dello stadio; premi |
| watch / watchlist | osserva / osservati |
| scout | osservatore |
| youth draft; draft; pick; round (draft) | draft dei giovani; draft; scelta; giro |
| retire; retirement | ritirarsi; ritiro |
| simulate; next day; play; continue | simula; giorno dopo; gioca; continua |
| newspaper; issue; headline | giornale; numero; titolo |
| almanac | almanacco |
| save, foul, offside, own goal, woodwork | parata, fallo, fuorigioco, autogol, legno (palo, traversa) |
| play short; take back; withdraw (a change) | Uno in meno; Annulla; Ritira |
| Tables (the tab); Competitions | Tornei; Competizioni |
| league; division; bloc; the Accord | campionato; divisione; blocco; l’Accordo |
| heritage; popularity; seats | blasone; popolarità; posti |
| new draw, redraw; draw all, auto-complete; auto-pick | Rifai; Completa; Automatica |
| generation (of a clone) | numero |
| objective met / beaten / missed; money objective | centrato / superato / mancato; conti |
| match report; commentary; analytics | tabellino; cronaca; statistiche |
| long passes; counter-attacks | lanci; contropiedi |
| deal; agreed; falls through; personal terms | affare; affare concluso, accordo raggiunto; salta; contratto |
| wage bill; wage room; the board's room | monte ingaggi; margine sugli ingaggi; tetto |
| below zero (budget); media income; release costs | in rosso; diritti TV; rescissioni |
| pre-contract; on a free; academy; replacement | precontratto; a parametro zero; vivaio; sostituto |
| transfer status; on loan elsewhere (row tag); next season (tag, key) | stato sul mercato; prestato; anno prossimo |
| average rating; starts; honours; caretaker; prime | media voto (MV); da titolare (Tit); palmarès; ad interim; al top nel |
| natural; good; fair (a position) | naturale; buono; discreto |
| (pen); (o.g.); v | (rig.); (aut.); – |
| credits (₵) | crediti |
| set-piece taker; rotation; familiarity | tiratore; turnover; familiarità |
| stands; unavailable (line-up sections) | Tribuna; Indisponibili |
| merit share; popularity share (media income) | quota merito; quota popolarità |
| after extra time; rumours | d.t.s.; voci di mercato |
| out of position | a disagio |
| Off / On | No / Sì in a setting row; `spento` / `acceso` for the sound |

## Short forms

- Category tags: TEC, FIS, MEN, TAT, POR. Months and weekdays are lower case in a sentence (`domenica 30 agosto 7863`).
- Roles of a list: Portieri, Difensori, Centrocampisti, Attaccanti. A one- or three-letter position code shown on shirts and tables follows the Italian word (GK → POR, DEF → DIF, MID → CEN, FWD → ATT) where the catalogue holds it.
- Attributes: Controllo palla, Dribbling, Finalizzazione, Tiri da lontano, Passaggi corti, Passaggi lunghi, Cross, Colpo di testa, Contrasti, Scivolata, Velocità, Accelerazione, Agilità, Equilibrio, Forza, Resistenza, Elevazione, Riflessi pronti (reactions), Flessibilità, Robustezza, Freddezza, Impegno, Carisma, Estro, Determinazione, Aggressività, Coraggio, Stabilità, Concentrazione, Rapidità di pensiero, Posizionamento, Marcatura, Movimento senza palla, Anticipo, Visione di gioco, Decisioni, Comunicazione, Lettura del gioco, Disciplina tattica, Gestione della gara, Riflessi, Parate, Presa, Respinte, Uscite alte, Uno contro uno, Posizione in porta, Rinvii, Uscite basse, Rigori parati.

## Room

The phone is 360 px wide and the newspaper pages are 40 characters. Keys, tabs, table heads, tags and short labels stay within the English length or two characters over; where Italian is longer, take a shorter word before an abbreviation. Sentences may run about a fifth longer than the English.
