// WM-124: an almanac's own area names reach every league name, division and cup in every language; without them the four areas'
// names stand, and a hostile name is text the game interpolates and never markup.
import assert from 'node:assert/strict'
import test, { afterEach } from 'node:test'

import { cupName, divisionName, divisionText, leagueDivision, leagueGenitive, leagueName } from '../src/components/competition-names.ts'
import { applyTexts, loadTexts } from '../src/i18n/lang.ts'
import { t } from '../src/i18n/t.ts'
import { useCareer } from '../src/stores/career.ts'
import { useSession } from '../src/stores/session.ts'
import type { CareerView, WorldDrawView } from '../src/worker/protocol.ts'

afterEach(async () => {
  useCareer.setState({ career: null })
  useSession.setState({ draw: null })
  applyTexts('en', await loadTexts('en'))
})

/** Puts a career view with `areaNames` in the store, as the worker's career view gives it. */
const careerWith = (areaNames: string[]): void => {
  useCareer.setState({ career: { areas: areaNames.map((_, i) => i), areaNames } as unknown as CareerView })
}

test('an almanac names its leagues, divisions and cups in every language, the own name unchanged', async () => {
  careerWith(['Northern League', 'Southern League'])
  assert.equal(leagueName(0), 'Northern League')
  assert.equal(leagueName(1), 'Southern League')
  assert.equal(leagueGenitive(0), 'Northern League')
  assert.equal(divisionName(0, 0), 'Liga Prima Northern League')
  assert.equal(divisionName(1, 1), 'Liga Secunda Southern League')
  assert.equal(leagueDivision(0, 0), 'Liga Prima Northern League')
  assert.equal(divisionText(0), 'Liga Prima Northern League')
  assert.equal(cupName({ kind: 'league', league: 0 }), 'Calix Northern League')
  assert.equal(cupName({ kind: 'continental', cup: 0 }), t('news.cup.continental-0'))
  applyTexts('it', await loadTexts('it'))
  assert.equal(leagueName(0), 'Northern League')
  assert.equal(leagueGenitive(1), 'Southern League')
  assert.equal(divisionName(0, 0), 'Liga Prima Northern League')
  assert.equal(cupName({ kind: 'league', league: 1 }), 'Calix Southern League')
})

test('a hostile own name is literal text in the league name, the division and the cup', () => {
  const hostile = 'A $& {league} <b>x</b> name'
  careerWith([hostile])
  assert.equal(leagueName(0), hostile)
  assert.equal(leagueGenitive(0), hostile)
  assert.equal(divisionName(0, 0), `Liga Prima ${hostile}`)
  assert.equal(cupName({ kind: 'league', league: 0 }), `Calix ${hostile}`)
})

test('an empty own name falls back to the area name in every language', async () => {
  careerWith(['', ''])
  for (const lang of ['en', 'it'] as const) {
    applyTexts(lang, await loadTexts(lang))
    assert.equal(leagueName(0), t('league.0'))
    assert.equal(leagueGenitive(0), t('league.genitive.0'))
    assert.equal(divisionName(0, 0), t('division.0', { league: t('league.genitive.0') }))
    assert.equal(leagueDivision(0, 0), `${t('league.0')}, ${divisionName(0, 0)}`)
    assert.equal(cupName({ kind: 'league', league: 0 }), t('news.cup.league', { league: t('league.genitive.0') }))
  }
})

test('a drawn world names its leagues before the career exists, and a league without an own name falls back to its area', async () => {
  useCareer.setState({ career: null })
  useSession.setState({
    draw: {
      kind: 'world-draw', seed: 'draw-names', redraws: [], suggested: 0,
      leagues: [
        { league: 0, area: 0, name: 'Drawn North', divisions: [] },
        { league: 1, area: 1, name: null, divisions: [] },
      ],
    } as WorldDrawView,
  })
  assert.equal(leagueName(0), 'Drawn North')
  assert.equal(leagueName(1), t('league.1'))
  assert.equal(divisionName(0, 0), 'Liga Prima Drawn North')
  assert.equal(cupName({ kind: 'league', league: 0 }), 'Calix Drawn North')
})
