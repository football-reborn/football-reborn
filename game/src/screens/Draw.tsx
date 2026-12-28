// Pages 200–204, the world draw (DEC-61; the start mockup): page 200 says what the draw is and lists the four blocs; Continue goes
// to each bloc's page, which shows its Liga Prima's 20 clubs one every 0.3 s, numbered, most heritage first, then its Liga
// Secunda's, each waiting for Continue. A tap anywhere on the panel fills the page at once, as reduced motion does. While a
// division plays and after it, the red key "Redraw <bloc>" draws that bloc again on the same seed, the other three kept (WM-125),
// and its page plays again from the Liga Prima. Draw all goes to New career with the same world. The screen does not scroll: the
// panel fills the viewport under the head on every page of the draw, the rows come in inside it, scroll inside it and follow the
// newest row until the user scrolls up, and the keys stay on its last row. The world is careerWorld for the seed and the Redraws.
// New draw (page 200) takes a new seed and plays the four blocs again. Back from page 300 returns here with the draw already made:
// it opens on the bloc page of the league being read, every page shows its 20 clubs at once, and a Redraw plays its bloc again.
// Page 200 lists each region's page and one row a key in the key's colour saying what it does.
import { useEffect, useState } from 'react'

import { useNav } from '../app/screens.ts'
import { ScreenFrame } from '../components/ScreenFrame.tsx'
import { Terminal, type TtKey } from '../components/Terminal.tsx'
import { bar, cut, facts, gap, header, line, story, title, type TtRow } from '../components/terminal.ts'
import { clubNameText } from '../i18n/names.ts'
import { formatDecimal, formatStamp, summerDayDate, t, upper } from '../i18n/t.ts'
import { useNames } from '../stores/names.ts'
import { useSession } from '../stores/session.ts'
import { Loading } from './Loading.tsx'
import { divisionName, leagueName } from '../components/competition-names.ts'
import { leagueOwnName } from '../app/world-shape.ts'

const PACE_MS = 300
type Step = { bloc: null } | { bloc: number; part: 0 | 1 }

const reducedMotion = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches } catch { return false } }
export function Draw() {
  const { draw, loadDraw, redrawLeague, newDraw, markDrawn, seed, redraws, drawn, league: reading } = useSession()
  const mode = useNames((s) => s.mode)
  const nav = useNav()
  // a draw already made (Back from page 300) opens on the bloc being read with every list in, and plays again only after a Redraw
  const [instant, setInstant] = useState(drawn)
  const [step, setStep] = useState<Step>(drawn ? { bloc: reading, part: 0 } : { bloc: null })
  const [shown, setShown] = useState(drawn ? 20 : 0)
  useEffect(() => { void loadDraw() }, [loadDraw])
  const ready = !!draw && draw.seed === seed && draw.redraws.every((n, l) => n === (redraws[l] ?? 0))
  const filling = step.bloc !== null
  useEffect(() => {
    if (!filling || !ready) return
    if (instant || reducedMotion()) { setShown(20); return }
    setShown(1)
    const timer = setInterval(() => setShown((n) => { if (n >= 20) clearInterval(timer); return Math.min(20, n + 1) }), PACE_MS)
    return () => clearInterval(timer)
  }, [filling, ready, step, instant])
  if (!draw) return <Loading task="pack" />

  // a page's list starts empty in the same render as the step, so the last page's 20 never show before the draw plays
  const go = (s: Step) => { setShown(instant ? 20 : 0); setStep(s) }
  const stamp = formatStamp(summerDayDate(1, 1))
  const toClubs = () => { if (ready) { markDrawn(); nav.push({ name: 'new-career' }) } }
  const again = () => { setInstant(false); setShown(0); setStep({ bloc: null }); void newDraw() }
  const next = () => {
    if (!ready) return
    if (step.bloc === null) return go({ bloc: 0, part: 0 })
    // WM-248: a league without Liga Secunda is one page, and the world may hold 2 or 3 leagues
    if (step.part === 0 && draw.leagues[step.bloc].divisions.length > 1) return go({ bloc: step.bloc, part: 1 })
    if (step.bloc < draw.leagues.length - 1) return go({ bloc: step.bloc + 1, part: 0 })
    toClubs()
  }
  const keys: TtKey[] = [
    { id: 'draw-all', label: t('tt.draw-all'), colour: 'yellow', quarter: 0, onPress: toClubs },
    { id: 'tt-continue', label: t('tt.continue'), colour: 'cyan', quarter: 3, onPress: next },
  ]
  if (step.bloc === null) keys.push({ id: 'new-draw', label: t('tt.new-draw'), colour: 'green', quarter: 1, span: 2, onPress: again })
  let no = 200, rows: TtRow[]
  if (step.bloc === null) {
    rows = [header(200, stamp), title(t('draw.title')), gap(), ...story(t('draw.story')), gap(),
      ...facts(t('draw.fact.heritage'), t('draw.fact.heritage-text')), gap(),
      ...draw.leagues.map((l) => line(upper(leagueName(l.league)), t('draw.page', { no: 201 + l.league }), 'text')), gap(),
      ...facts(upper(t('tt.draw-all')), t('draw.key.draw-all'), 10, 'accent'), ...facts(upper(t('tt.new-draw')), t('draw.key.new-draw'), 10, 'green'),
      ...facts(upper(t('tt.continue')), t('draw.key.continue'), 10, 'own')]
  } else {
    const bloc = step.bloc
    no = 201 + bloc
    const league = draw.leagues[bloc]
    const division = league.divisions[step.part]
    rows = [header(no, stamp), title(leagueName(league.league)), bar(divisionName(league.league, step.part))]
    if (ready) division.clubs.slice(0, shown).forEach((c, i) => rows.push(line(`${String(i + 1).padStart(2)} ${clubNameText(c, mode)}`, formatDecimal(c.heritage), i % 2 ? 'own' : 'text', `club-${c.clubId}`)))
    if (ready) {
      // the key holds 19 characters; a longer name of the almanac's own is cut, whole in the page's title
      const label = t('tt.redraw', { bloc: leagueName(league.league) })
      keys.push({
        id: 'redraw', label: leagueOwnName(league.league) === null ? label : cut(label, 19), colour: 'red', quarter: 1, span: 2,
        onPress: () => { setInstant(false); setShown(0); setStep({ bloc, part: 0 }); void redrawLeague(bloc) },
      })
    }
  }
  return (
    <ScreenFrame name="draw" heading={t('draw.title')} onBack={nav.back} fit>
      <div data-testid={`draw-page-${no}`} className="flex min-h-0 flex-1 flex-col">
        <Terminal page={no} rows={rows} keys={keys} animate={!filling} fill onTap={() => { if (ready) setShown(20) }} />
      </div>
    </ScreenFrame>
  )
}
