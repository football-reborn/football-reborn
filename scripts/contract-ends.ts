// Runs the contract-end audit of packages/engine/test/contract-ends-rows.ts (every clone's contract end after every
// command, the Contracts view, the Home's contracts-ending list and the published issue) on a bigger world and more seasons
// than the 20-club rows. It prints per mode the command and clone-check counts, renewals, early renewals, releases, contracts
// ended and renewed at a rollover, and the seconds, one line per season played, and each failure kind with its first
// examples; exits 1 on any failure. The checks themselves live in contract-ends-rows.ts (auditCareer).
//
// Usage: node scripts/contract-ends.ts [--world four|two|secunda] [--seed S] [--seasons N] [--mode ai|user|both] [--out FILE]
//   --world    four (default): the official almanac's four-league world; two: the generated 40-club world; secunda: the generated
//              80-club world with a Liga Secunda
//   --seed S   the career seed (1)
//   --seasons  N (5): plays from New Career to summer-window day 3 of season N + 1, so N rollovers are checked
//   --mode     ai, user or both (default): one career per mode on the same seed
//   --out FILE writes the audits as JSON
//
// Under a memory cap: nice -n 5 bash scripts/capped.sh node --disable-warning=ExperimentalWarning scripts/contract-ends.ts --world four --seed 1 --seasons 5
import fs from 'node:fs'

import { type AlmanacClubs, type RuntimePack } from '@football-reborn/contract'
import {
  buildPackIndex, careerWorld, coachListView, createCareer, generateWorld, harnessCareer, harnessUserClub, managerNameView,
  type Session, type WorldSize,
} from '@football-reborn/engine'

import { ensureGameData } from './official-almanac.ts'
import { auditCareer, type Audit } from '../packages/engine/test/contract-ends-rows.ts'
import { CLUBS, OFFICIAL, OFFICIAL_CLUBS, SMALL, TWO, officialClubs, officialPack } from '../packages/engine/test/generate-packs.ts'

const args = process.argv.slice(2)
const flag = (name: string): string | undefined => { const i = args.indexOf(name); return i < 0 ? undefined : args.splice(i, 2)[1] }
const WORLD = flag('--world') ?? 'four'
const SEED = flag('--seed') ?? '1'
const SEASONS = Number(flag('--seasons') ?? 5)
const MODE = flag('--mode') ?? 'both'
const OUT = flag('--out')
if (args.length) throw new Error(`unknown arguments: ${args.join(' ')}`)
if (WORLD !== 'four' && WORLD !== 'two' && WORLD !== 'secunda') throw new Error('--world is four, two or secunda')
if (!Number.isInteger(SEASONS) || SEASONS < 1) throw new Error('--seasons must be a positive integer')
if (MODE !== 'ai' && MODE !== 'user' && MODE !== 'both') throw new Error('--mode is ai, user or both')

interface Four { pack: ReturnType<typeof buildPackIndex>; clubs: AlmanacClubs }
let four: Four | null = null
function fourWorld(): Four {
  if (four) return four
  const data = ensureGameData()
  const pack = buildPackIndex(JSON.parse(fs.readFileSync(data.runtime, 'utf8')) as RuntimePack, 'official')
  const clubs = JSON.parse(fs.readFileSync(data.clubs, 'utf8')) as AlmanacClubs
  four = { pack, clubs }
  return four
}

interface Generated { pack: ReturnType<typeof buildPackIndex>; clubs: AlmanacClubs; size: WorldSize }
let generated: Generated | null = null
function generatedWorld(): Generated {
  if (generated) return generated
  const size: WorldSize = WORLD === 'two' ? TWO : { areas: [0, 2], secunda: true }
  const official = WORLD === 'two' ? OFFICIAL : officialPack({ P: 400, D: 1060, M: 1060, F: 790 }, 3)
  const clubs = WORLD === 'two' ? OFFICIAL_CLUBS : officialClubs(official)
  const g = generateWorld({ almanac: SMALL, almanacClubs: CLUBS, official, officialClubs: clubs, size, seed: SEED })
  const pack = buildPackIndex(g.pack, `${SEED}-small`)
  generated = { pack, clubs: g.clubs, size }
  return generated
}

function makeSession(): Session {
  if (WORLD === 'four') {
    const { pack, clubs } = fourWorld()
    const shape = careerWorld(pack, SEED)
    const coachId = coachListView(pack, SEED).coaches[0].coachId
    const firstName = managerNameView(pack, SEED, coachId, 0)!.firstName
    const userClubId = harnessUserClub(pack, shape)
    const r = createCareer(pack, { seed: SEED, league: 0, userClubId, clubs, coach: coachId, firstName, redraws: [0, 0, 0, 0] })
    if ('error' in r) throw new Error(`createCareer: ${r.error}`)
    return r as Session
  }
  const { pack, clubs, size } = generatedWorld()
  return harnessCareer(pack, SEED, clubs, size)
}

const modes: ('ai' | 'user')[] = MODE === 'both' ? ['ai', 'user'] : [MODE]
const audits: Partial<Record<'ai' | 'user', Audit>> = {}
let failed = false
for (const mode of modes) {
  const t0 = Date.now()
  const session = makeSession()
  console.log(`${mode}: world ${WORLD} seed ${SEED} seasons ${SEASONS}`)
  const audit = auditCareer(
    session, mode,
    (s) => s.world.season === SEASONS + 1 && s.world.phase.kind === 'summer-window' && s.world.phase.day === 3,
    (s, a) => console.log(`  season ${s.world.season} commands ${a.commands} ${((Date.now() - t0) / 1000).toFixed(1)}s`),
  )
  const secs = ((Date.now() - t0) / 1000).toFixed(1)
  console.log(
    `${mode}: commands ${audit.commands}, checks ${audit.checks}, renewals ${audit.renewals}, early ${audit.early}, ` +
    `releases ${audit.releases}, ended ${audit.ended}, renewedAtEnd ${audit.renewedAtEnd}, ${secs}s`,
  )
  for (const [kind, count] of Object.entries(audit.counts)) {
    console.log(`  ${kind}: ${count} ${JSON.stringify(audit.failures[kind] ?? [])}`)
  }
  audits[mode] = audit
  if (Object.keys(audit.counts).length) failed = true
}
if (OUT) fs.writeFileSync(OUT, JSON.stringify({ world: WORLD, seed: SEED, seasons: SEASONS, audits }, null, 2) + '\n')
if (failed) process.exitCode = 1
