import assert from 'node:assert/strict'
import test from 'node:test'

import { NATIONAL_SUPERCUPS, awardSeason, breaksSeasonRule, isCalendarYear, nationalSupercupOf, seasonOfEvidence, settleAwards, settleSeasons, supercupOf, supercupSeason, yearLabelHolds } from '../src/index.ts'

const ITA = () => 'ITA'
const row = (season: string, club: number, apps?: number, goals?: number, source = 'table') => ({ season, club, ...(apps === undefined ? {} : { apps }), ...(goals === undefined ? {} : { goals }), source })
const labels = (rows: { season: string }[]) => rows.map((r) => r.season)

test('a country is read the same by its ISO code and by the code the pack gives it', () => {
  for (const [iso, pack, year] of [['URY', 'URU', 2000], ['DNK', 'DEN', 1980], ['BGR', 'BUL', 1950], ['CHL', 'CHI', 2000], ['PRY', 'PAR', 2000], ['HRV', 'CRO', 1950], ['LVA', 'LAT', 2000]] as const) {
    assert.equal(isCalendarYear(iso, year), true)
    assert.equal(isCalendarYear(pack, year), true, `${pack} reads as ${iso}`)
  }
  assert.equal(isCalendarYear('GER', 2000), false)
})

test('a one-year label stands in a calendar-year league and in a short league between two calendars', () => {
  assert.equal(yearLabelHolds('BRA', 2010), true)
  assert.equal(yearLabelHolds('ARG', 2016), true, 'the short Argentine league of 2016')
  assert.equal(yearLabelHolds('CHI', 2013), true, 'the Transición of 2013, by the pack code')
  assert.equal(yearLabelHolds('ITA', 2010), false)
  assert.equal(yearLabelHolds('ARG', 2010), false)
  assert.equal(yearLabelHolds(undefined, 2010), false)
})

test('the rule binds a linked row labelled by one year in an autumn-to-spring league, and no other', () => {
  assert.equal(breaksSeasonRule(row('2010', 1), 'ITA'), true)
  assert.equal(breaksSeasonRule(row('2009/10', 1), 'ITA'), false)
  assert.equal(breaksSeasonRule(row('2010', 1), 'BRA'), false)
  assert.equal(breaksSeasonRule({ season: '2010', clubName: 'Lucento', source: 'table' }, 'ITA'), false, 'a row with no linked club keeps its year')
  assert.equal(breaksSeasonRule(row('2010', 1, 5, 0, 'editor'), 'ITA'), false, 'a row corrected by hand is the owner\'s')
})

test('the months of the cell decide: spring closes the season, autumn opens it', () => {
  const rows = [row('2010', 1, 12, 1), row('2010', 2, 8, 0)]
  const halves = new Map<object, 'spring' | 'autumn'>([[rows[0], 'spring'], [rows[1], 'autumn']])
  const { rows: settled, moves } = settleSeasons(rows, [], ITA, (r) => ({ half: halves.get(r) }))
  assert.deepEqual(labels(settled), ['2009/10', '2010/11'])
  assert.deepEqual(moves.map((m) => m.how), ['months', 'months'])
})

test('a full season the table stated stands over its neighbours', () => {
  const { rows } = settleSeasons([row('2005', 1, 27, 0)], [], ITA, () => ({ season: '2005/06' }))
  assert.deepEqual(labels(rows), ['2005/06'])
})

test('no season closes in the first autumn-to-spring year, so the row opens the next one', () => {
  const rows = [row('2011', 1, 12, 1)]
  assert.deepEqual(labels(settleSeasons(rows, [], () => 'RUS', () => ({ half: 'spring' })).rows), ['2011/12'])
  const { rows: settled, moves } = settleSeasons(rows, [], () => 'RUS')
  assert.deepEqual(labels(settled), ['2011/12'])
  assert.equal(moves[0].how, 'no-season-before')
})

test('with no months a club holding the season that closes takes the one that opens', () => {
  const { rows, moves } = settleSeasons([row('2008/09', 1, 30, 2), row('2009', 1, 11, 0)], [], ITA)
  assert.deepEqual(labels(rows), ['2008/09', '2009/10'])
  assert.equal(moves[0].how, 'club-holds-before')
})

test('with no months a club holding the season that opens takes the one that closes', () => {
  const { rows, moves } = settleSeasons([row('2009', 1, 11, 0), row('2009/10', 1, 30, 2)], [], ITA)
  assert.deepEqual(labels(rows), ['2008/09', '2009/10'])
  assert.equal(moves[0].how, 'club-holds-after')
})

test('with no months and both seasons held elsewhere, a stay starting that year opens the season', () => {
  const rows = [row('2009/10', 2, 20, 1), row('2010', 1, 11, 0), row('2010/11', 3, 25, 2)]
  const { rows: settled, moves } = settleSeasons(rows, [{ club: 1, from: 2010 }], ITA)
  assert.deepEqual(labels(settled), ['2009/10', '2010/11', '2010/11'])
  assert.equal(moves[0].how, 'stay-starts')
})

test('with nothing else to go on the year closes the season', () => {
  const rows = [row('2009/10', 2, 20, 1), row('2010', 1, 11, 0), row('2010/11', 3, 25, 2)]
  const { rows: settled, moves } = settleSeasons(rows, [], ITA)
  assert.deepEqual(labels(settled), ['2009/10', '2009/10', '2010/11'])
  assert.equal(moves[0].how, 'closes-the-season')
})

test('a run of years at one club settles as a run of seasons', () => {
  const rows = [row('1981/82', 1, 20, 1), row('1982', 1, 1), row('1983', 1, 3), row('1984', 1, 7), row('1985', 1, 2), row('1986/87', 1, 5)]
  assert.deepEqual(labels(settleSeasons(rows, [], ITA).rows), ['1981/82', '1982/83', '1983/84', '1984/85', '1985/86', '1986/87'])
})

test('a row that repeats a season at its club merges and the figures add up', () => {
  const rows = [row('2009/10', 1, 18, 4), row('2010', 1, 7, 2)]
  const { rows: settled, moves } = settleSeasons(rows, [], ITA, (r) => (r.season === '2010' ? { half: 'spring' } : undefined))
  assert.deepEqual(settled, [{ season: '2009/10', club: 1, apps: 25, goals: 6, source: 'table' }])
  assert.equal(moves[0].merged, true)
})

test('a merge keeps goals conceded, and a figure on one row only', () => {
  const rows = [{ season: '2009/10', club: 1, apps: 10, conceded: 9, source: 'table' }, { season: '2010', club: 1, apps: 4, goals: 1, conceded: 2, source: 'table' }]
  const { rows: settled } = settleSeasons(rows, [], ITA, (r) => (r.season === '2010' ? { half: 'spring' } : undefined))
  assert.deepEqual(settled, [{ season: '2009/10', club: 1, apps: 14, conceded: 11, source: 'table', goals: 1 }])
})

test('a period row merging with a counted row takes its source and adds nothing', () => {
  const rows = [row('2009/10', 1, undefined, undefined, 'period'), row('2010', 1, 7, 2)]
  const { rows: settled } = settleSeasons(rows, [], ITA, (r) => (r.season === '2010' ? { half: 'spring' } : undefined))
  assert.deepEqual(settled, [{ season: '2009/10', club: 1, source: 'table', apps: 7, goals: 2 }])
})

test('two rows of one club and season with the same figures are one season counted twice, and one stays', () => {
  const rows = [row('2009/10', 1, 11, 0), row('2010', 1, 11, 0)]
  const { rows: settled, moves } = settleSeasons(rows, [], ITA, (r) => (r.season === '2010' ? { half: 'spring' } : undefined))
  assert.deepEqual(settled, [row('2009/10', 1, 11, 0)])
  assert.equal(moves[0].merged, true)
})

test('two rows that differ in one figure still add up', () => {
  const rows = [row('2009/10', 1, 11, 0), row('2010', 1, 11, 1)]
  const { rows: settled } = settleSeasons(rows, [], ITA, (r) => (r.season === '2010' ? { half: 'spring' } : undefined))
  assert.deepEqual(settled, [row('2009/10', 1, 22, 1)])
})

test('rows that already repeated a season stay apart when no label moved', () => {
  const rows = [row('2009/10', 1, 18, 4), row('2009/10', 1, 7, 2)]
  const result = settleSeasons(rows, [], ITA)
  assert.deepEqual(result.rows, rows)
  assert.deepEqual(result.moves, [])
})

test('a row corrected by hand is not moved and takes no merge', () => {
  const rows = [row('2009/10', 1, 18, 4, 'editor'), row('2010', 1, 7, 2), row('2011', 2, 3, 0, 'editor')]
  const { rows: settled } = settleSeasons(rows, [], ITA, (r) => (r.season === '2010' ? { half: 'spring' } : undefined))
  assert.deepEqual(settled, [row('2009/10', 1, 18, 4, 'editor'), row('2009/10', 1, 7, 2), row('2011', 2, 3, 0, 'editor')])
})

test('rows of a calendar league, of a short league and with no linked club keep their year', () => {
  const rows = [row('2016', 1, 12), row('2016', 2, 9), { season: '2016', clubName: 'Lupa Ostiana', apps: 3, source: 'table' }]
  const country = (r: { season: string; club?: number }) => (r.club === 1 ? 'BRA' : 'ARG')
  assert.deepEqual(settleSeasons(rows, [], country, () => ({ half: 'spring' })), { rows, moves: [] })
})

test('the rows come back in season order once labels move', () => {
  const rows = [row('2009/10', 1, 5), row('2010/11', 2, 5), row('2011', 3, 5)]
  const { rows: settled } = settleSeasons(rows, [], ITA, (r) => (r.season === '2011' ? { half: 'spring' } : undefined))
  assert.deepEqual(labels(settled), ['2009/10', '2010/11', '2010/11'])
})

test('the rows given are left as they are', () => {
  const rows = [row('2010', 1, 7, 2)]
  settleSeasons(rows, [], ITA)
  assert.equal(rows[0].season, '2010')
})

test('a cell\'s months name the season of a row, and a stated season stands', () => {
  assert.equal(seasonOfEvidence(2010, { half: 'spring' }, 'ITA'), '2009/10')
  assert.equal(seasonOfEvidence(2010, { half: 'autumn' }, 'ITA'), '2010/11')
  assert.equal(seasonOfEvidence(2011, { half: 'spring' }, 'RUS'), '2011/12')
  assert.equal(seasonOfEvidence(2005, { season: '2005/06' }, 'ITA'), '2005/06')
  assert.equal(seasonOfEvidence(2010, {}, 'ITA'), undefined)
})

test('the names of the five supercups read as their competition, and no other name does', () => {
  assert.equal(supercupOf('UEFA Super Cup'), 'UEFA Super Cup')
  assert.equal(supercupOf('European Super Cup'), 'UEFA Super Cup')
  assert.equal(supercupOf('Italian Super Cup'), 'Supercoppa Italiana')
  assert.equal(supercupOf('Spanish Supercup'), 'Supercopa de España')
  assert.equal(supercupOf('DFB-Supercup'), 'DFL-Supercup')
  assert.equal(supercupOf('FA Charity Shield'), 'Community Shield')
  assert.equal(supercupOf('2 Community Shield winner'), 'Community Shield')
  assert.equal(supercupOf('DFB-Ligapokal'), null)
  assert.equal(supercupOf('Trophée des Champions'), null)
  assert.equal(supercupOf('Intercontinental Cup'), null)
})

test('a supercup is the season it opens', () => {
  assert.equal(supercupSeason('UEFA Super Cup', '1995'), '1995/96')
  assert.equal(supercupSeason('Community Shield', '1999'), '1999/00')
  assert.equal(supercupSeason('Supercoppa Italiana', '2023'), '2023/24')
  assert.equal(supercupSeason('DFL-Supercup', '1987'), '1987/88')
  assert.equal(supercupSeason('UEFA Super Cup', '1995/96'), '1995/96', 'a season stays')
})

test('the Supercopa de España from 2020 sits inside the season already running', () => {
  assert.equal(supercupSeason('Supercopa de España', '2018'), '2018/19', 'the last edition played in August')
  assert.equal(supercupSeason('Supercopa de España', '2019'), '2018/19', 'no edition was played in 2019, so that label closes the season of the one before')
  assert.equal(supercupSeason('Supercopa de España', '2020'), '2019/20')
  assert.equal(supercupSeason('Supercopa de España', '2024'), '2023/24')
})

test('supercup honours move to their season, one row per name and season', () => {
  const awards = [
    { name: 'UEFA Super Cup', season: '1995', team: 'Veldhaven', source: 'wikipedia' },
    { name: 'UEFA Super Cup', season: '1995/96', team: 'Veldhaven', source: 'wikipedia' },
    { name: 'Serie A', season: '1995/96', source: 'wikipedia' },
    { name: 'Supercoppa Italiana', season: '2000', source: 'sonar' },
    { name: 'Community Shield', season: '2010', source: 'editor' },
    { name: "Ballon d'Or", season: '2001', source: 'wikidata' },
  ]
  const { awards: settled, moves } = settleAwards(awards)
  assert.deepEqual(settled.map((a) => `${a.name} ${a.season} ${a.source}`), [
    'UEFA Super Cup 1995/96 wikipedia', 'Serie A 1995/96 wikipedia', 'Supercoppa Italiana 2000/01 sonar', "Ballon d'Or 2001 wikidata", 'Community Shield 2010 editor',
  ])
  assert.deepEqual(moves.map((m) => [m.from, m.to, m.dropped]), [['1995', '1995/96', true], ['2000', '2000/01', false]])
})

test('a national supercup is the season it opens where its league runs autumn to spring that year', () => {
  assert.equal(awardSeason('Trophée des Champions', '2010'), '2010/11')
  assert.equal(awardSeason('Supertaça Cândido de Oliveira', '1999'), '1999/00')
  assert.equal(awardSeason('Johan Cruyff Shield', '2005'), '2005/06')
  assert.equal(awardSeason('Russian Super Cup', '2011'), '2011/12', 'the first Russian autumn-to-spring season')
  assert.equal(awardSeason('Trophée des Champions', '2010/11'), '2010/11', 'a season stays')
})

test('a national supercup keeps its year where its league ran inside the calendar year', () => {
  assert.equal(awardSeason('Russian Super Cup', '2008'), '2008')
  assert.equal(awardSeason('Japanese Super Cup', '2010'), '2010')
  assert.equal(awardSeason('Supercopa do Brasil', '2020'), '2020')
  assert.equal(awardSeason('Soviet Super Cup', '1985'), '1985')
  assert.equal(awardSeason('Supercopa de Chile', '2018'), '2018')
})

test('in a short league year a national supercup opens the autumn-to-spring season that follows', () => {
  assert.equal(awardSeason('Supercopa de Chile', '2013'), '2013/14')
  assert.equal(awardSeason('Supercopa Argentina', '2016'), '2016/17')
  assert.equal(awardSeason('Supercopa Argentina', '2015'), '2015', 'a calendar year of the same league')
})

test('the other names of a national supercup read as it', () => {
  assert.equal(nationalSupercupOf('Johan Cruijff Shield'), 'Johan Cruyff Shield')
  assert.equal(nationalSupercupOf('Dutch Super Cup (in 1996 rebranded as Johan Cruyff Shield)'), 'Johan Cruyff Shield')
  assert.equal(nationalSupercupOf('Süper Kupa'), 'Turkish Super Cup')
  assert.equal(nationalSupercupOf('Belgian Supercup'), 'Belgian Super Cup')
  assert.equal(nationalSupercupOf('Trophée Des Champions'), 'Trophée des Champions')
  assert.equal(nationalSupercupOf('Russian Super Cup winner (, ) with Lokomotiv Moscow'), 'Russian Super Cup')
  assert.equal(nationalSupercupOf('Bulgarian Supercup (1)'), 'Bulgarian Supercup')
  assert.equal(awardSeason('Challenge des champions', '1972'), '1972/73', 'the Trophée des Champions under its old name')
})

test('continental supercups, competitions named super that are not supercups, and other sports keep their labels', () => {
  for (const name of ['CAF Super Cup', 'Recopa Sudamericana', 'Saudi-Egyptian Super Cup', "Supporters' Shield", 'DFB-Ligapokal', 'Football League Super Cup', 'Supercoppa di Serie C', 'DHB-Supercup', 'LEN Super Cup', 'Russian Beach Soccer Super Cup', 'Super Cup']) {
    assert.equal(nationalSupercupOf(name), null, name)
    assert.equal(awardSeason(name, '2001'), '2001', name)
  }
})

test('the five supercups of the honour list read as before through the same rule', () => {
  assert.equal(awardSeason('UEFA Super Cup', '1995'), '1995/96')
  assert.equal(awardSeason('FA Charity Shield', '1999'), '1999/00')
  assert.equal(awardSeason('Supercopa de España', '2020'), '2019/20')
  assert.equal(awardSeason('Serie A', '2001'), '2001', 'any other honour keeps its label')
})

test('no national supercup takes a name of the five, and no name reads as two of them', () => {
  const names = Object.entries(NATIONAL_SUPERCUPS).flatMap(([competition, { names = [] }]) => [competition, ...names].map((name) => [name, competition]))
  for (const [name, competition] of names) {
    assert.equal(supercupOf(name), null, name)
    assert.equal(nationalSupercupOf(name), competition, name)
  }
})

test('national supercups move to their season with the rest, and a row corrected by hand stays', () => {
  const awards = [
    { name: 'Trophée des Champions', season: '2010', source: 'wikipedia' },
    { name: 'Russian Super Cup', season: '2008', source: 'wikipedia' },
    { name: 'Belgian Supercup', season: '2010', source: 'editor' },
    { name: 'CAF Super Cup', season: '1995', source: 'wikipedia' },
  ]
  const { awards: settled, moves } = settleAwards(awards)
  assert.deepEqual(settled.map((a) => `${a.name} ${a.season}`), ['CAF Super Cup 1995', 'Russian Super Cup 2008', 'Trophée des Champions 2010/11', 'Belgian Supercup 2010'])
  assert.deepEqual(moves.map((m) => [m.name, m.from, m.to]), [['Trophée des Champions', '2010', '2010/11']])
})

// Singapore, Vietnam, Nigeria, Ghana and Angola, with the periods their leagues ran inside the calendar year.
test('the five leagues added later read as years in their calendar periods and as seasons outside them', () => {
  const years: [string, number, boolean][] = [
    ['SGP', 1996, true], ['SGP', 2023, true], ['SGP', 2024, false],
    ['VNM', 1980, true], ['VNM', 1981, false], ['VNM', 1984, true], ['VNM', 1993, false], ['VNM', 1995, true], ['VNM', 2000, false], ['VNM', 2003, true], ['VNM', 2022, true], ['VNM', 2024, false],
    ['NGA', 1972, true], ['NGA', 2006, true], ['NGA', 2008, false], ['NGA', 2012, true], ['NGA', 2018, true], ['NGA', 2020, false],
    ['GHA', 1960, true], ['GHA', 1962, false], ['GHA', 1966, true], ['GHA', 1987, true], ['GHA', 1990, false], ['GHA', 1999, true], ['GHA', 2005, true], ['GHA', 2008, false], ['GHA', 2015, true], ['GHA', 2018, true], ['GHA', 2020, false],
    ['AGO', 1979, true], ['AGO', 2018, true], ['AGO', 2019, false],
  ]
  for (const [country, year, calendar] of years) assert.equal(isCalendarYear(country, year), calendar, `${country} ${year}`)
  assert.equal(isCalendarYear('NGR', 2000), true, 'Nigeria by the pack code')
  assert.equal(isCalendarYear('ANG', 2000), true, 'Angola by the pack code')
  for (const [country, year] of [['NGR', 2007], ['NGR', 2019], ['GHA', 2019], ['VNM', 2023]] as const) {
    assert.equal(isCalendarYear(country, year), false, `${country} ${year} is a short league`)
    assert.equal(yearLabelHolds(country, year), true, `${country} ${year} keeps its year`)
  }
  assert.equal(yearLabelHolds('NGR', 2006), true, 'the 2006 Nigerian league ran in the calendar year')
})

test('a row with no figures, or with figures filled from Sonar, labelled by season in a calendar year breaks the rule; a table row keeps its label', () => {
  assert.equal(breaksSeasonRule(row('1970/71', 1, undefined, undefined, 'period'), 'GHA'), true)
  assert.equal(breaksSeasonRule(row('2005/06', 1, 32, undefined, 'sonar'), 'GHA'), true)
  assert.equal(breaksSeasonRule(row('2005/06', 1, 32, 3, 'table'), 'GHA'), false, 'the table states the season with its figures')
  assert.equal(breaksSeasonRule(row('2008/09', 1, undefined, undefined, 'period'), 'GHA'), false, 'Ghana ran autumn to spring in 2008')
  assert.equal(breaksSeasonRule(row('1970/71', 1, undefined, undefined, 'editor'), 'GHA'), false, 'a row corrected by hand is the owner\'s')
  assert.equal(breaksSeasonRule({ season: '1970/71', clubName: 'Akuma', source: 'period' }, 'GHA'), false, 'a row with no linked club keeps its label')
})

test('a run of period rows labelled by season in a calendar league reads as its years, and a year the club holds takes the row', () => {
  const GHA = () => 'GHA'
  const period = (season: string) => row(season, 1, undefined, undefined, 'period')
  const { rows, moves } = settleSeasons([period('1966/67'), period('1967/68'), row('1968', 1, 20, 4), period('1968/69')], [], GHA)
  assert.deepEqual(rows, [period('1966'), period('1967'), row('1968', 1, 20, 4)])
  assert.deepEqual(moves.map((m) => [m.from, m.to, m.how, m.merged]), [['1966/67', '1966', 'calendar', false], ['1967/68', '1967', 'calendar', false], ['1968/69', '1968', 'calendar', true]])
  const sonar = settleSeasons([row('2005/06', 1, 32, undefined, 'sonar')], [], GHA)
  assert.deepEqual(sonar.rows, [row('2005', 1, 32, undefined, 'sonar')], 'a Sonar row keeps its figures')
  const autumnSpring = [period('1963/64'), period('2009/10')]
  assert.equal(settleSeasons(autumnSpring, [], GHA).rows, autumnSpring, 'rows of autumn-to-spring years are left as they are')
})

test('a national supercup labelled by season reads as its year where its league ran inside the calendar year', () => {
  assert.equal(awardSeason('Ghana Super Cup', '2017/18'), '2017')
  assert.equal(awardSeason('Ghana Super Cup', '2012/13'), '2012/13', 'Ghana ran autumn to spring in 2012')
  assert.equal(awardSeason('Singapore Community Shield', '2022/23'), '2022')
  assert.equal(awardSeason('Singapore Community Shield', '2024'), '2024/25', 'the 2024-25 season opened the cross-year calendar')
  assert.equal(awardSeason('Nigerian Super Cup', '2003/04'), '2003')
  assert.equal(awardSeason('Supertaça de Angola', '2014/15'), '2014')
  assert.equal(awardSeason('Supertaça de Angola', '2026'), '2026/27')
  assert.equal(awardSeason('Vietnamese Super Cup', '2026'), '2026/27')
  assert.equal(awardSeason('UEFA Super Cup', '2017/18'), '2017/18', 'a supercup of the honour list keeps its season')
  const { awards, moves } = settleAwards([{ name: 'Ghana Super Cup', season: '2017/18', source: 'wikipedia' }, { name: 'Singapore Community Shield', season: '2022/23', source: 'editor' }])
  assert.deepEqual(awards.map((a) => a.season), ['2017', '2022/23'], 'a row corrected by hand stays')
  assert.deepEqual(moves, [{ name: 'Ghana Super Cup', from: '2017/18', to: '2017', dropped: false }])
})
