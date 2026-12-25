# Football Reborn in Polish: glossary and rules

The words every Polish text of the game uses. The English copy is `game/src/i18n/en.ts`; the Polish is `game/src/i18n/pl.ts`.

## Voice

- The game speaks to the player as *ty*, with `twój`, `ci` in lower case. Keys take the imperative (`Zapisz`, `Anuluj`, `Odrzuć`), places a noun (`Kadra`, `Rynek`). A past tense that would give the player a gender (`zapłaciłeś`) is turned to the present or to a noun (`Płacisz {amount}`, `twoja odmowa`).
- Short, plain sentences, as on a Polish sports page. The sentence is rewritten when the English order sounds translated.
- Sentence case. The apostrophe is ’ (U+2019), quotes are „ ”, the dash of a range is –, a break that must not happen is U+00A0.
- Decimal mark: comma. Thousands: no-break space. Ordinals: `1.`. The code formats them.
- "AI" stays AI.

## Names

- Clubs, leagues, cups, sponsors, clones, legends and Made-Up Legends stay as they are and are never declined. A name is the subject, or a declined noun stands before it: `klub {club}`, `z klubu {club}`, `zawodnik {name}`, `zawodnika {name}`; in short labels a colon or brackets: `Transfer: {name}`, `{name} ({club})`, `mija bramkarza ({gk})`.
- No past tense or participle agrees with a club's name: present tense (`{club} wygrywa`) or `klub {club} wygrał`. A club is singular.
- A player is masculine. A manager or referee may be anyone: a form without gender where there is one, masculine otherwise.
- Plurals: `.one` for 1 alone, `.few` for 2–4, 22–24, 32–34 (not 12–14), `.other` for 0, 5–21, 25–31 and decimals. Every `.other` has its `.few`.
- Months stand in the genitive (`30 sierpnia 7863`). A date with its weekday is in the nominative, so it follows a colon, a comma or brackets.

## Terms

| English | Polish |
|---|---|
| clone, legend, DNA bank | klon, legenda, bank DNA |
| Clones / Legends (the name switch) | Klony / Legendy |
| career; season; season review | kariera; sezon; bilans sezonu |
| manager, coach | trener |
| board; board's trust; sacked | zarząd; zaufanie; zwolniony (the sacking: zwolnienie) |
| objective met / beaten / missed | cel osiągnięty / z nawiązką / chybiony |
| squad; line-up; starters; bench; stands; academy | kadra; skład; jedenastka, pierwszy skład; ławka; trybuny; akademia |
| starts (a count) | od początku |
| captain; set pieces; taker | kapitan; stałe fragmenty; wykonawca |
| penalty; free kick; corner; throw-in; goal kick | rzut karny; rzut wolny; rzut rożny; aut; od bramki |
| tactics; formation; mentality | taktyka; ustawienie; nastawienie |
| rating (of a match); form; condition | ocena; forma; kondycja |
| injury; suspended; booked; sent off | kontuzja; zawieszony; żółta kartka; wykluczony, czerwona kartka |
| play on short | graj w osłabieniu (key: Graj bez zmiany) |
| matchday; fixtures; tables; scorers | kolejka; terminarz; tabele; strzelcy |
| draw (match); draw (cup, world) | remis; losowanie |
| draft; pick; round (draft) | draft; wybór; runda |
| last 16; quarter-final; semi-final; final | 1/8 finału; ćwierćfinał; półfinał; finał |
| home / away; friendly | u siebie / na wyjeździe; sparing |
| half-time; extra time; added time; shoot-out | przerwa; dogrywka; doliczony czas; rzuty karne |
| league; division; bloc; the Accord | liga; poziom; blok; Porozumienie |
| heritage; popularity | tradycja; popularność |
| Market; Transfers; window; deadline day | Rynek; Transfery; okno; ostatni dzień okna |
| talks; offer, bid; counter; asking price; fee | rozmowy; oferta; kontroferta; cena wywoławcza; kwota (transferu) |
| asks (a club, a player) | żąda |
| accept; refuse; walk away | przyjmij; odrzuć; zakończ rozmowy |
| for sale; for loan; on loan | na sprzedaż; do wypożyczenia (tag: do wypoż.); wypożyczony (tag: wypoż.) |
| free agent; contract; renew; release | wolny zawodnik (short: wolny gracz); kontrakt; przedłuż; zwolnij |
| pre-contract; replacement; ordered sale | prekontrakt; zastępca; nakaz sprzedaży |
| wage; wage bill; budget | pensja; fundusz płac; budżet |
| retire; honours; prime; born (a clone's year) | kończyć karierę; trofea; szczyt; rocznik |
| newspaper issue; rumours | numer; plotki |
| Home (the first tab) | Start |
| save; foul; offside; own goal; woodwork | obrona; faul; spalony; samobój; słupek, poprzeczka, obramowanie bramki |
| counter-attack; long passes | kontratak; długie podania |
| (pen); (o.g.) | (k.); (sam.) |
| Technical; necessary cookies; Accept all | Techniczne; Tylko techniczne; Akceptuj wszystkie |

## Short forms

- Category tags: TEC, FIZ, PSY, TAK, BR. Roles of a list: BR, OBR, POM, NAP.
- Positions: BR, LIB, LO, ŚO, PO, LPD, ŚPD, PPD, LP, ŚP, PP, LPO, ŚPO, PPO, LS, N, PS. The first letter is the side (L, Ś, P), then O obrońca, P pomocnik, S skrzydłowy; a last D or O means defensywny or ofensywny.
- `gracz` replaces `zawodnik` in labels, never in sentences of the newspaper.

## Privacy texts

RODO terms: administrator danych, podstawa prawna, zgoda, prawnie uzasadniony interes, odbiorcy, okres przechowywania, dostęp, sprostowanie, usunięcie, ograniczenie przetwarzania, przenoszenie, sprzeciw, skarga; `art. 6 ust. 1 lit. f RODO`.

## Room

The phone is 360 px wide and the newspaper pages are 40 characters. Keys, tabs, table heads and tags stay within the longer of the English and the Italian; a shorter word comes before an abbreviation. Sentences may run about a fifth longer than the English.
