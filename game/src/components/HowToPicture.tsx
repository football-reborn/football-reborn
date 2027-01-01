// The six pictures of the How to play page: the game's own bar, pitch, radar, slider, league table and market row, drawn
// from made-up clubs and clones and held inert, so a picture is a still illustration and never a control the user can press.
import type { ReactNode } from 'react'

import { HOW_TO_PICTURES, type HowToPictureId } from '../app/how-to.ts'
import { t } from '../i18n/t.ts'
import type { CategoryView, CloneNameView, CloneRowView, Level, LineupStarterView, Slot, StandingRowView } from '../worker/protocol.ts'
import { LeagueTable } from './LeagueTable.tsx'
import { Pitch, type PitchSlot } from './Pitch.tsx'
import { Radar } from './Radar.tsx'
import { SliderControl } from './SliderControl.tsx'
import { TableRow } from './TableRow.tsx'
import { TabBarView, GoTabButton } from './TabBar.tsx'

const CLUBS: Record<number, string> = {
  1: 'Fennwick Rovers',
  2: 'Galeport Athletic',
  3: 'Cindermoor Town',
  4: 'Brackenfield FC',
  5: 'Oakhurst City',
}

const name = (firstName: string, dnaCode: string, generation = 1): CloneNameView => ({ firstName, dnaCode, generation, dnaName: null, dnaPrimeYear: null })

const categories = (technical: number, physical: number, mental: number, tactical: number, goalkeeping = 0.5): CategoryView[] => [
  { category: 'technical', stars: technical },
  { category: 'physical', stars: physical },
  { category: 'mental', stars: mental },
  { category: 'tactical', stars: tactical },
  { category: 'goalkeeping', stars: goalkeeping },
]

const SQUAD_433: readonly Slot[] = ['GK', 'LDF', 'CDF', 'CDF', 'RDF', 'CDM', 'CMF', 'CMF', 'LFW', 'CFW', 'RFW']
const SQUAD_PLAYERS: readonly [string, string, number, Level, number][] = [
  ['Qaro', 'QZK', 1, 4, 96],
  ['Vexa', 'XUV', 2, 3, 88],
  ['Zilo', 'VLP', 4, 4, 91],
  ['Nubo', 'TQR', 5, 3, 84],
  ['Pexo', 'KXJ', 3, 3, 90],
  ['Rilo', 'WNZ', 6, 4, 86],
  ['Tovo', 'PXF', 8, 3, 80],
  ['Wexa', 'HQU', 10, 3, 82],
  ['Yaro', 'ZBV', 7, 3, 78],
  ['Daxo', 'MJX', 9, 4, 94],
  ['Fexi', 'GQW', 11, 2, 85],
]

function squadSlots(): PitchSlot[] {
  return SQUAD_433.map((slot, i) => {
    const [firstName, dnaCode, shirt, level, condition] = SQUAD_PLAYERS[i]!
    const starter: LineupStarterView = {
      slotIndex: i, slot, cloneId: 100 + i, name: name(firstName, dnaCode), shirt, level, learned: null, condition, injuredFor: 0,
    }
    return { slotIndex: i, slot, starter, problem: false }
  })
}

const SQUAD_PITCH = squadSlots()

const TACTICS_4231: readonly Slot[] = ['GK', 'LDF', 'CDF', 'CDF', 'RDF', 'CDM', 'CDM', 'LAM', 'CAM', 'RAM', 'CFW']
const TACTICS_PITCH: PitchSlot[] = TACTICS_4231.map((slot, i) => ({ slotIndex: i, slot, starter: null, problem: false }))

const CARD_CATEGORIES = categories(5.5, 4.5, 5.0, 4.0)

const LEAGUE_ROWS: StandingRowView[] = [
  { position: 1, clubId: 1, played: 10, won: 8, drawn: 1, lost: 1, goalsFor: 24, goalsAgainst: 8, points: 25 },
  { position: 2, clubId: 2, played: 10, won: 7, drawn: 2, lost: 1, goalsFor: 21, goalsAgainst: 9, points: 23 },
  { position: 3, clubId: 3, played: 10, won: 6, drawn: 2, lost: 2, goalsFor: 18, goalsAgainst: 11, points: 20 },
  { position: 4, clubId: 4, played: 10, won: 5, drawn: 3, lost: 2, goalsFor: 16, goalsAgainst: 12, points: 18 },
  { position: 5, clubId: 5, played: 10, won: 4, drawn: 4, lost: 2, goalsFor: 14, goalsAgainst: 11, points: 16 },
]

const MARKET_ROW: CloneRowView = {
  kind: 'clone-row', cloneId: 9001, name: name('Tavo', 'XQV', 2), shirt: 9, role: 'F', age: 24, mainPosition: 'CFW',
  categories: categories(5.0, 4.5, 4.0, 4.5), injuredFor: 0, academy: false, clubId: 1, marketValueK: 42500,
  wageK: 380, contractEnd: 4, listed: false, askingK: null, condition: 92, suspendedFor: 0,
}

const PICTURES: Record<HowToPictureId, () => ReactNode> = {
  bar: () => (
    <TabBarView
      current="home"
      go={<GoTabButton action={t('tab.next-day')} title={t('tab.next-day')} actionId="advance-window-day" />}
    />
  ),
  squad: () => <Pitch slots={SQUAD_PITCH} captain={null} formation="4-3-3" label={t('how.pic.squad')} half />,
  card: () => <Radar categories={CARD_CATEGORIES} keeper={false} />,
  tactics: () => (
    <>
      <Pitch slots={TACTICS_PITCH} captain={null} formation="4-2-3-1" label={t('how.pic.tactics')} half />
      <SliderControl id="tempo" value={4} onChange={() => {}} />
    </>
  ),
  league: () => (
    <LeagueTable
      rows={LEAGUE_ROWS} names={(id) => (id == null ? '' : CLUBS[id] ?? '')} userClubId={2} links={false}
      prefix="how-league-row-" listTestId="how-league-table"
    />
  ),
  market: () => (
    <ul className="rows m-0 list-none p-0">
      <TableRow row={MARKET_ROW} club={CLUBS[1]!} onOpen={() => {}} action="offer" onAction={() => {}} shirt={false} />
    </ul>
  ),
}

export function HowToPicture({ id }: { id: HowToPictureId }) {
  return (
    <div className={`how-pic how-pic-${id}`} role="img" aria-label={t(HOW_TO_PICTURES[id])} data-testid={`how-pic-${id}`}>
      <div inert aria-hidden="true">{PICTURES[id]()}</div>
    </div>
  )
}
