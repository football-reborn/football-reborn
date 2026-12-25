# Football Reborn in French: glossary and rules

The words every French text of the game uses, in French as written in France. The English copy is `game/src/i18n/en.ts`; the French is `game/src/i18n/fr.ts`.

## Voice

- The game speaks to the player as *tu*. Keys: infinitive for an action (`Accepter`, `Annuler`, `Proposer`), a noun for a place (`Mercato`, `Tactique`). Instructions in a sentence: imperative (`Touche un clone`).
- Short, plain sentences, as on a French sports page. The sentence is rewritten when the English order sounds translated.
- Sentence case: only the first word and names take a capital. Capitals keep their accents (É, À). Months and weekdays are lower case.
- The apostrophe is ’ (U+2019), quotes are « », the dash of a range is –. A no-break space (U+00A0) stands before `:` `;` `!` `?` `%` and inside « ».
- Decimal comma; ordinals `1er`, `2e`. `.one` serves 0 and 1, `.other` from 2 on.

## Names

- Clubs, leagues, cups, sponsors, clones, legends, Made-Up Legends and All-Time Legends stay as they are.
- A club's name takes no article: `de {club}`, `à {club}`, `chez {club}`, `contre {club}`, `avec {club}`. A club is a singular subject. No participle or adjective agrees with it: `{club} descend`, never `{club} est relégué`.
- `de` is never elided before a placeholder. Where a player's name would follow `de`, the sentence turns when it can: `{name} tire le penalty`, `le tir signé {name}`. A player with his club: `{name}, de {club},`.
- A player is masculine. A coach or referee may be anyone: prefer forms without gender, masculine where there is none.
- A placeholder that holds a word from another key must fit the sentence around it: `{window}` is `d’été` or `d’hiver`, `{pick}` is `le choix 3 du tour 2`, `{when}` is `en janvier`.

## Terms

| English | French |
|---|---|
| clone, legend, DNA, DNA bank | clone, légende, ADN, banque d’ADN |
| career; almanac; newspaper issue; archive | carrière; almanach; numéro; archives |
| manager, coach | entraîneur |
| board; confidence; objective; sacked | direction; confiance; objectif; limogé (le limogeage) |
| objective met / beaten / missed | atteint / dépassé / manqué |
| squad; the tab | effectif; Équipe |
| line-up; starters; bench; stands; unavailable | composition (short: compo); titulaires; banc; tribune; indisponibles |
| academy; youth draft; draft; pick; round (draft) | centre de formation (short: centre); draft des jeunes; draft (feminine); choix; tour |
| captain; set pieces; taker | capitaine; coups de pied arrêtés; tireur |
| penalty, penalties; free kick; corner; throw-in; goal kick | penalty, penalties; coup franc; corner; touche; six mètres |
| tactics; formation; sliders; rotation | tactique; schéma; réglages; rotation |
| tempo; width; pressing; defensive line; passing; mentality | rythme; largeur; pressing; ligne défensive; passes; mentalité |
| goalkeeper, defender, midfielder, forward | gardien, défenseur, milieu, attaquant |
| full-back, centre-back, defensive / central / attacking mid, winger, striker, sweeper | latéral, défenseur central, milieu défensif / central / offensif, ailier, avant-centre, libéro |
| rating (of a match); ratings (of a clone); stars | note; niveaux; étoiles |
| form; condition; fatigue; prime | forme; condition; fatigue; apogée |
| injured; suspended; booked; sent off | blessé; suspendu; averti; expulsé |
| fixtures; results; table; scorers; matchday | calendrier; résultats; classement; buteurs; journée |
| P W D L GD Pts (table); W D L (results) | J G N P Diff Pts; V N D |
| draw (match); draw (cup, world); new draw | match nul; tirage; refaire |
| last 32; last 16; quarter-finals; semi-finals; final | seizièmes; huitièmes; quarts de finale; demi-finales; finale |
| group stage; preliminary round | phase de groupes; tour préliminaire |
| home / away / neutral ground | à domicile / à l’extérieur / terrain neutre (short: dom., ext., neutre) |
| Home (the first tab); Tables; Market | Accueil; Tournois; Mercato |
| friendly | match amical (short, plural: amicaux) |
| kick-off; half-time; full-time; added time; extra time; shoot-out | coup d’envoi; mi-temps; fin du match; temps additionnel; prolongation; tirs au but |
| season review; summer / winter window; deadline day | bilan de la saison; mercato d’été / d’hiver; dernier jour du mercato |
| transfer; deal; negotiation, talks; agreed; falls through | transfert; affaire; négociation; accord conclu; capote |
| offer, bid; counter; asking price; fee; value | offre; contre-offre; prix demandé; indemnité, prix; valeur |
| keys: Offer; Counter; Accept; Decline; Withdraw; End talks | Proposer; Relancer; Accepter; Refuser; Retirer; Rompre |
| for sale; for loan; not for sale | à vendre; à prêter; intransférable |
| loan; on loan; share of his wage | prêt; en prêt, prêté; part de son salaire |
| free agent; sign; release; renew; pre-contract | joueur libre; recruter, engager; libérer; prolonger; précontrat |
| wage; wage bill; wage room; the board's room | salaire; masse salariale; marge salariale; plafond de la direction |
| budget; below zero; ticket income; prize money; media rights; release costs | budget; sous zéro; billetterie; primes; droits TV; ruptures |
| shirt sponsor | sponsor maillot |
| league; division; bloc; the Accord | championnat; division; bloc; l’Accord |
| promotion; relegation | promotion, montée; relégation |
| heritage; popularity; seats | héritage; popularité; places |
| simulate; stop; play short; take back | simuler; arrêter; un de moins; annuler |
| save; foul; offside; own goal; woodwork | arrêt; faute; hors-jeu; but contre son camp; poteau, barre, montants |
| match report; commentary; statistics | feuille de match; récit; statistiques |
| counter-attack; long ball | contre-attaque; long ballon |
| natural; accomplished; competent; awkward (a position) | naturel; bon; correct; mal à l’aise |
| retire, retirement; honours | prendre sa retraite, retraite; palmarès |
| credits (₵) | crédits |
| privacy; privacy policy; data controller; GDPR | vie privée; politique de confidentialité; responsable du traitement; RGPD |

## Short forms

- `(s.p.)` penalty, `(csc)` own goal, `a.p.` after extra time, `t.a.b.` shoot-out, `p. déc.` assist.
- Categories: TEC, PHY, MEN, TAC, GAR. Roles: GAR, DEF, MIL, ATT.
- Position codes: GB, LIB, DG, DC, DD, MDG, MDC, MDD, MG, MC, MD, MOG, MOC, MOD, AG, BU, AD.
- Player card: Tit (starts), Moy (average rating).

## Room

The phone is 360 px wide and the newspaper pages are 40 characters. Keys, tabs, table heads, tags and short labels stay within the longer of the English and the Italian or two characters over; where French is longer, take a shorter word before an abbreviation. Sentences may run about a fifth longer than the English.
