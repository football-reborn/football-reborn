# Football Reborn in Brazilian Portuguese: glossary and rules

The words every Portuguese text of the game uses, in the Portuguese of Brazil. The English copy is `game/src/i18n/en.ts`; the Portuguese is `game/src/i18n/pt.ts`.

## Voice

- The game speaks to the player as *você*. Keys: infinitive for an action (`Salvar`, `Propor`, `Recusar`), a noun for a place (`Elenco`, `Mercado`). An instruction in a sentence is an imperative (`Toque em um jogador`).
- Short, plain sentences, as on a Brazilian sports page. The sentence is rewritten when the English order sounds translated.
- Brazil's words, never Portugal's: goleiro, zagueiro, escanteio, gramado, time, gol, torcida.
- Sentence case. Apostrophe ’, quotes “ ”, the dash of a range –. The decimal mark is a comma, thousands take a point, ordinals are `1º`.

## Names

- Clubs, leagues, cups, sponsors, clones and legends stay as they are.
- A club's name takes no article and no contraction: `de {club}`, `a {club}`, `em {club}`, `por {club}`, `para {club}`; never `do`, `ao`, `no`, `pelo`. A club is a singular subject and nothing agrees with its gender: `{club} vence`, `o campeão é {club}`, never `{club} foi rebaixado`.
- A division takes its article: `da {division}`.
- A player is masculine. A coach or a referee may be anyone: prefer a form without gender (`{name} deixa o cargo`, `nasc. {born}`), with `o técnico` as the name of the job.
- A placeholder that holds a word from another key must fit the sentence with its own article: look up what fills it in `game/src` when unsure.

## Terms

| English | Portuguese |
|---|---|
| clone, legend, DNA, DNA bank | clone, lenda, DNA, banco de DNA |
| career; manager, coach | carreira; técnico |
| board; board's trust | diretoria; confiança da diretoria |
| objective; met / beaten / missed | meta; cumprida / superada / falhou |
| sacked; the sacking | demitido; demissão |
| squad; line-up; starters; bench; stands; unavailable | elenco; escalação; titulares; banco; Tribuna; desfalques |
| Tactics; formation (4-4-2) | Tática; esquema |
| tempo; pressing; width; mentality; line | ritmo; pressão; amplitude; mentalidade; linha defensiva |
| long passes; counter-attacks | lançamentos; contra-ataques |
| goalkeeper, defender, midfielder, forward | goleiro, defensor, meio-campista, atacante |
| centre-back, full-back, defensive mid, striker, winger, sweeper | zagueiro, lateral, volante, centroavante, ponta, líbero |
| rating (of a match); ability; average rating | nota; avaliação; nota média (Méd) |
| form; condition; injury; suspended; sent off | forma; condição (Cond.); lesão, lesionado; suspenso; expulso |
| fixtures; tables; top scorers; matchday | Jogos; Classificação (short: Tabela); Artilheiros; rodada |
| P W D L GF GA GD Pts | J V E D GP GC SG Pts |
| draw (match); draw (of a cup, the world); redraw | empate; sorteio; Refazer |
| youth draft; pick; round (draft) | draft de jovens; escolha; rodada |
| auto-complete; auto-pick | Completar; Automático |
| cup; preliminary round; last 32; last 16; quarter-final; semi-final; group stage | copa; fase preliminar; 16 avos; oitavas; quartas de final; semifinal; fase de grupos |
| home / away / neutral | em casa / fora / campo neutro |
| Home (the first tab); Tables (the tab); Continue | Início; Tabelas; Avançar |
| friendly; half-time; extra time; added time; shoot-out | amistoso; intervalo; prorrogação (prorr.); acréscimos; pênaltis |
| corner; free kick, foul; throw-in; goal kick; offside; own goal; wall | escanteio; falta; lateral; tiro de meta; impedimento; gol contra; barreira |
| post; bar | trave; travessão |
| season; season review | temporada; balanço da temporada |
| summer / winter window; deadline day | janela de verão / de inverno; último dia da janela |
| offer, bid; counter; asking price; fee; value | proposta; contraproposta (key: Contrapor); preço pedido; preço; valor |
| Offer (key); accept; refuse; withdraw; sign | Propor; Aceitar; Recusar; Retirar; Contratar |
| Buy / Loan (the two tabs of an offer) | Compra / Empréstimo |
| for sale; for loan; not for sale | à venda; p/ empréstimo; inegociável |
| free agent; on a free; pre-contract; release; release costs | jogador sem clube; de graça; pré-contrato; dispensar; rescisões |
| deal; agreed; falls through; personal terms | negócio; fechado; cai; contrato |
| wage; wage bill; wage room | salário; folha salarial; margem na folha |
| budget; money (the board's objective) | caixa; Contas |
| shirt sponsor; tickets; prize money; media income | patrocínio máster; bilheteria; premiação; TV, direitos de TV |
| merit share; popularity share | cota mérito; cota popularidade |
| academy; retire; retirement | base; aposentar-se; aposentadoria |
| newspaper issue; headline; almanac | edição; manchete; almanaque |
| match report; commentary; analytics | ficha do jogo; narração; estatísticas |
| league; division; bloc; the Accord | campeonato; divisão; bloco; o Acordo |
| up; down; promotion; relegation | sobe; cai; acesso; rebaixamento |
| heritage; popularity; seats | tradição; popularidade; lugares |
| caretaker; prime; honours, trophies; starts | interino; auge; títulos; titular (Tit) |
| natural; accomplished; competent; out of position | Natural; Bom; Regular; Improvisado |
| (pen); (o.g.); v | (pên.); (g.c.); x |
| rumours; rotation; familiarity; taker | rumores; rodízio; entrosamento; cobrador |
| play short; undo; take back | Um a menos; Desfazer; Retomar |
| waiting; device; cookies "Coaches only" / "Accept all" | à espera; aparelho; Só técnicos / Aceitar todos |

## Short forms

- Category tags: TÉC, FÍS, MEN, TÁT, GOL. Roles: GOL, DEF, MEIO, ATA. Weekdays and months are lower case (`segunda`, `terça`).
- Positions: GOL, LIB, LE, ZAG, LD, VLE, VOL, VLD, ME, MC, MD, MOE, MEI, MOD, PE, CA, PD.
- `por ano` stands for “a season” where `por temporada` does not fit.
- Attributes: Controle de bola, Drible, Finalização, Chutes de longe, Passe curto, Passe longo, Cruzamento, Cabeceio, Desarme, Carrinho, Velocidade, Aceleração, Agilidade, Equilíbrio, Força, Resistência, Impulsão, Reação, Flexibilidade, Robustez, Frieza, Empenho, Liderança, Improviso (flair), Determinação, Agressividade, Coragem, Estabilidade, Concentração, Raciocínio rápido, Posicionamento, Marcação, Jogo sem bola, Antecipação, Visão de jogo, Decisões, Comunicação, Leitura de jogo, Disciplina tática, Gestão do jogo, Reflexos, Defesas, Encaixe (handling), Espalmar (parrying), Saídas pelo alto, Cara a cara, Posição no gol, Reposição, Saídas do gol, Pegar pênaltis.

## Room

The phone is 360 px wide and the newspaper pages are 40 characters. Keys, tabs, table heads, tags and short labels stay within the English length or two characters over; where Portuguese is longer, take a shorter word before an abbreviation. Sentences may run about a fifth longer than the English.
