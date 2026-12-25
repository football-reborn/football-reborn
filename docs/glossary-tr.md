# Football Reborn in Turkish: glossary and rules

The words every Turkish text of the game uses. The English copy is `game/src/i18n/en.ts`; the Turkish is `game/src/i18n/tr.ts`.

## Voice

- The game speaks to the player as *sen*. Keys and menu entries: the plain imperative for an action (`Kaydet`, `Sil`, `Reddet`), a noun for a place (`Kadro`, `Transfer`).
- Short, plain sentences, as on a Turkish sports page. The sentence is rewritten when the English order sounds translated.
- Sentence case: only the first word and names take a capital. Months and weekdays are lower case unless they stand in a date.
- `ı` (U+0131) and `İ` (U+0130) are written as such; the code upper-cases by Turkish rules. Circumflex where the meaning or the norm asks for it: `resmî`, `millî`, `hâlâ`, `şikâyet`.
- The apostrophe is ’ (U+2019), quotes are “ ”, the dash of a range is –. The percent sign stands before the number: `%{share}`.

## Names

- Clubs, leagues, cups, sponsors, clones, legends and Made-Up Legends stay as they are.
- No case suffix, with or without an apostrophe, is attached to a placeholder that holds a name or a value: its vowels are not known. The sentence turns so that the name is the subject, or a noun carries the suffix: `{club} kulübünden`, `{club} kulübüne`, `{club} kadrosu`, `{club} yönetimi`, `{name} için`, `{club} ile`, `{name} adlı klon`, `{name} oyuncusunu`, `{fee} karşılığında`, `{until} tarihine kadar`.
- Fixed names in a text take their suffix after an apostrophe: `Uzlaşma’nın`, `Liga Secunda’yı`, `Kadro’da`.
- After a number the noun stays singular, so `.one` and `.other` are often alike.
- An ordinal is the number with a point: `{matchday}. hafta`, `{season}. sezon`, `{position}. sıra`.
- Turkish has no grammatical gender; `o` and the possessive serve for everyone.

## Terms

| English | Turkish |
|---|---|
| clone, legend, DNA, DNA bank | klon, efsane, DNA, DNA bankası |
| Clones / Legends (the name switch) | Klonlar / Efsaneler |
| career; Careers; New career | kariyer; Kariyerler; Yeni kariyer |
| manager, coach | teknik direktör (short: hoca) |
| board; confidence; room | yönetim; güven; sınır |
| objective met / beaten / missed | hedef tuttu / aşıldı / tutmadı |
| sacked | görevden alındı (title: Kovuldun) |
| squad; line-up, starters; bench; stands; unavailable | kadro; ilk 11; yedekler; tribün; oynayamayanlar |
| captain; set pieces; takers; penalties; free kicks; corners; throw-in | kaptan; duran toplar; duran topçular; penaltılar; frikikler (in a sentence: serbest vuruş); kornerler; taç |
| Tactics; formation; Style | Taktik; diziliş; Tarz |
| tempo; width; pressing; defensive line; passing; mentality | tempo; genişlik; pres; savunma hattı; pas; anlayış |
| goalkeeper, defender, midfielder, forward | kaleci, defans oyuncusu, orta saha oyuncusu, forvet |
| role; position; slot | bölge; mevki; yer |
| rating (match); ratings (of a clone); stars; form; condition | puan; değerler; yıldız; form; kondisyon |
| injured; suspended; booked; sent off | sakat; cezalı; sarı kart gördü; oyundan atıldı |
| matchday; fixtures; table; top scorers | hafta; fikstür; puan durumu; gol krallığı |
| P W D L GD Pts | O G B M AV P |
| draw (match); draw (of a cup, the world) | beraberlik; kura |
| league; division; bloc; the Accord | lig; küme; blok; Uzlaşma |
| promotion; relegation | yükselme; küme düşme |
| preliminary round; last 32; last 16; quarter-final; semi-final; group stage | ön eleme; son 32; son 16; çeyrek final; yarı final; grup aşaması |
| home / away / neutral ground | iç saha / deplasman / tarafsız saha |
| Home (the first tab) | Ana (title: Ana sayfa) |
| Tables (the tab); Competitions | Ligler; Turnuvalar |
| friendly | hazırlık maçı (short: hazırlık) |
| kick-off; half-time; full time; extra time and added time; shoot-out | başlama vuruşu; devre arası; maç sonu; uzatmalar and uzatma; penaltılar |
| summer / winter window; window day; deadline day | yaz / kış transfer dönemi; transfer dönemi, gün; transferde son gün |
| Market (the tab); Transfers; negotiation, talks; Negotiate (the key) | Transfer; Transferler; görüşme; Pazarlık et |
| offer, bid; counter; asking price; fee; value | teklif; karşı teklif; istenen bedel; bonservis; değer |
| accept; decline; withdraw; end talks | kabul et; reddet; çek; bitir |
| deal agreed; falls through; personal terms | anlaşma tamam; bozulur, suya düşer; sözleşme şartları |
| loan; on loan; lent; back from loan | kiralama; kiralık; kirada; kiradan döndü |
| free agent; on a free; release; renew | boşta oyuncu; bedelsiz; serbest bırak (key: Boşa çıkar); sözleşme yenile |
| pre-contract; replacement; squad minimum | ön sözleşme; yerine alınan oyuncu; alt sınır |
| wage; wage bill; budget; finances | maaş; maaş yükü; bütçe; finans |
| media rights; merit share; popularity share | yayın hakları; başarı payı; popülerlik payı |
| running costs; release costs; shirt sponsor | işletme giderleri; fesih giderleri; forma sponsoru |
| heritage; popularity; seats | miras; popülerlik; koltuk |
| youth draft; draft; pick; round (draft) | genç draftı; draft; seçim; tur |
| auto-pick; auto-complete; new draw; redraw | Otomatik; Tamamla; Yeni kura; Yeniden |
| academy; prospect; generation | altyapı; genç aday; nesil |
| retire; retirement | emekli olmak; emeklilik |
| simulate; next day; play; continue | simüle et; ertesi gün; oyna; devam |
| issue; archive; almanac | sayı; arşiv; almanak |
| starts; honours; caretaker; prime | kez ilk 11; başarılar; geçici; zirve |
| play short; take back; withdraw (a change) | eksik oyna; geri al; vazgeç |
| match report; commentary; statistics | maç raporu; anlatım; istatistik |
| save; offside; own goal; woodwork; counter-attack; one-on-one | kurtarış; ofsayt; kendi kalesine; direk; kontratak; karşı karşıya |
| natural; accomplished; competent; awkward (a position) | doğal; iyi; yeterli; yabancı |
| (pen); (o.g.); v | (pen.); (k.k.); – |
| controller; legitimate interest; consent; adequacy decision (privacy) | veri sorumlusu; meşru menfaat; rıza; yeterlilik kararı |

## Short forms

- Category tags: TEK, FİZ, ZİH, TAK, KL. Role filters: KL, DEF, ORT, FOR. Results: G, B, M.
- Positions: GK KL, LIB LİB, LDF SLB, CDF STP, RDF SĞB, LDM SLD, CDM MDO, RDM SĞD, LMF SLO, CMF MO, RMF SĞO, LAM SLA, CAM MOO, RAM SĞA, LFW SLK, CFW SNT, RFW SĞK.
- Money: `M` for millions, `B` (bin) for thousands.
- The first three letters of Pazar and Pazartesi, and of Cuma and Cumartesi, are the same (PAZ, CUM); a stamp that cuts the weekday at three letters cannot tell them apart.

## Room

The phone is 360 px wide and the newspaper pages are 40 characters. Keys, tabs, table heads, tags and short labels stay within the longer of English and Italian, or two characters over; where Turkish is longer, take a shorter word before an abbreviation. Sentences may run about a fifth longer than the English.
