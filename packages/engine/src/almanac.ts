// The two Almanacs (DEC-25, DEC-29, WM-148): the legends of the pack, the people with a player or a coach profile,
// searched by name, each with its prose, real club and palmarès and the clones of its DNA in this career, and a page with a part
// for each profile its person holds; the career's retired clones and retired coaches (WM-238), searched by name, each with the
// record it left; the managers at work beside the retired coaches, each with his record.
// A legend's career comes from the bank's almanac through the worker (§4.5); legendCareerView projects one entry without its
// provenance. No view here carries stars or stature (P3), and none a rating but a retired clone's record, which carries the average
// match rating of each season and of the career; every list is capped at ALMANAC_ROWS rows with the total.
import type { AlmanacLegend, RuntimeCoach, RuntimePlayer } from '@football-reborn/contract'

import { coachStyle } from './coach.ts'
import { divisionTier } from './fixtures.ts'
import type { ClubId, CloneId, DnaId } from './ids.ts'
import type { PackIndex } from './pack-index.ts'
import type { CloneName, CloneRecord, CoachRecord, CoachSeasonRow, Role, SeasonRow, TrophyRow, World } from './types.ts'
import {
  byName, cardSeason, careerAverage, coachNameView, nameView, type CoachAlmanacView, type CoachSeasonView, type LegendCareerView, type LegendCloneView, type LegendCoachCloneView, type LegendCoachView,
  type LegendListView, type LegendPageView, type LegendPlayerView, type LegendSpellView, type LegendView, type LegendWho,
  type ManagerRecordView, type RetiredCloneView, type RetiredCoachView, type UserSeasonsView, type ViewContext, type WorldAlmanacView,
} from './views.ts'

/** The rows a search of either Almanac lists. */
export const ALMANAC_ROWS = 50
/** The longest search text a query takes; the worker's decoder refuses a longer one. */
export const ALMANAC_TEXT_MAX = 60

const LETTERS: Record<string, string> = { ø: 'o', ł: 'l', đ: 'd', ð: 'd', ß: 'ss', æ: 'ae', œ: 'oe', ı: 'i', þ: 'th' }
/** A name folded for search: lower case, no accents, the letters NFD leaves whole spelled in Latin, every other mark a space. */
export function foldName(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[øłđðßæœıþ]/g, (c) => LETTERS[c])
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

interface LegendEntry { dnaId: DnaId; knownAs: string; role: Role | null; nationality: string; birthYear: number; folded: string }
const legendIndex = new WeakMap<PackIndex, Record<LegendWho, LegendEntry[]>>()
/** Every legend of the pack (a person with a player profile or a coach profile), by knownAs, with its folded names; built once per pack. */
function legends(pack: PackIndex, who: LegendWho): LegendEntry[] {
  let all = legendIndex.get(pack)
  if (!all) {
    const entry = (dnaId: DnaId, role: Role | null): LegendEntry | null => {
      const p = pack.personById.get(dnaId)
      if (!p) return null
      return {
        dnaId, knownAs: p.knownAs, role, nationality: p.nationality, birthYear: p.birthYear,
        folded: ` ${foldName(p.knownAs)} ${foldName(`${p.firstName} ${p.lastName}`)} ${foldName(p.fullName ?? '')} `,
      }
    }
    const sort = (list: LegendEntry[]) => {
      const key = new Map(list.map((e) => [e, foldName(e.knownAs)]))
      list.sort((a, b) => (key.get(a)! < key.get(b)! ? -1 : key.get(a)! > key.get(b)! ? 1 : a.dnaId - b.dnaId))
    }
    const players: LegendEntry[] = []
    for (const [dnaId, player] of pack.dnaById) {
      const e = entry(dnaId, player.role as Role)
      if (e) players.push(e)
    }
    const coaches: LegendEntry[] = []
    for (const dnaId of pack.coachByPerson.keys()) {
      const e = entry(dnaId, null)
      if (e) coaches.push(e)
    }
    sort(players); sort(coaches)
    all = { players, coaches }
    legendIndex.set(pack, all)
  }
  return all[who]
}

/** The fragment as a list of folded words; every word must start a word of the name. */
const wordsOf = (text: string): string[] => foldName(text.slice(0, ALMANAC_TEXT_MAX)).split(' ').filter(Boolean)
const matches = (folded: string, words: string[]): boolean => words.every((w) => folded.includes(` ${w}`))

export function legendListView(pack: PackIndex, text: string, who: LegendWho): LegendListView {
  const words = wordsOf(text)
  const rows: LegendListView['rows'] = []
  let total = 0
  for (const e of legends(pack, who)) {
    if (!matches(e.folded, words)) continue
    if (total++ < ALMANAC_ROWS) rows.push({ dnaId: e.dnaId, knownAs: e.knownAs, role: e.role, nationality: e.nationality, birthYear: e.birthYear })
  }
  return { kind: 'legend-list', who, text, total, rows }
}

function legendView(pack: PackIndex, dnaId: DnaId): LegendView | null {
  const person = pack.personById.get(dnaId)
  if (!person || (!pack.dnaById.has(dnaId) && !pack.coachByPerson.has(dnaId))) return null
  return {
    dnaId, knownAs: person.knownAs, firstName: person.firstName, lastName: person.lastName, fullName: person.fullName ?? null, nationality: person.nationality, birthYear: person.birthYear,
    look: dnaId,
  }
}

const sum = (rows: readonly SeasonRow[], key: 'starts' | 'goals'): number => rows.reduce((s, r) => s + r[key], 0)
const lastClub = (rows: readonly SeasonRow[]): number | null => rows.length ? rows[rows.length - 1].clubId : null

/** the player part of a legend's page: the clones of the DNA, living and retired, by generation, and its real club. */
function legendPlayerView(ctx: ViewContext, dnaId: DnaId, player: RuntimePlayer): LegendPlayerView {
  const { world, pack } = ctx
  const clones: LegendCloneView[] = []
  for (const c of Object.values(world.clones)) {
    if (c.dnaId !== dnaId) continue
    clones.push({
      cloneId: c.id, name: nameView(pack, c.name, c.dnaId), living: true, clubId: c.clubId, seasons: c.seasons.length,
      starts: c.careerStats.starts, goals: c.careerStats.goals, trophies: c.trophies.length,
    })
  }
  for (const r of Object.values(world.history.retired)) {
    if (r.dnaId !== dnaId) continue
    clones.push({
      cloneId: r.cloneId, name: nameView(pack, r.name, r.dnaId), living: false, clubId: lastClub(r.seasons), seasons: r.seasons.length,
      starts: sum(r.seasons, 'starts'), goals: sum(r.seasons, 'goals'), trophies: r.trophies.length,
    })
  }
  clones.sort((a, b) => a.name.generation - b.name.generation || a.cloneId - b.cloneId)
  const club = pack.pack.clubs.find((c) => c.id === player.club)
  return {
    primeYear: player.primeYear, role: player.role as Role, mainPosition: player.mainPosition, playingStyle: player.playingStyle ?? null, career: player.career ?? null,
    palmares: player.palmares.map((h) => ({ competition: h.competition, count: h.count })), noHonours: player.noHonours ?? false, clubName: club?.name ?? null, clones,
  }
}

/** the pack coach's spells by start year, the undated last; a club or a named team in `team`, a national team's country in `nation`. */
function legendCoachSpells(pack: PackIndex, coach: RuntimeCoach): LegendSpellView[] {
  const clubs = new Map(pack.pack.clubs.map((c) => [c.id, c.name]))
  const start = (s: { from?: number }): number => s.from ?? Number.MAX_SAFE_INTEGER
  return [...(coach.spells ?? [])].sort((a, b) => start(a) - start(b)).map((s) => ({
    team: s.club !== undefined ? clubs.get(s.club) ?? null : s.teamName ?? null, nation: s.nation ?? null, from: s.from ?? null, to: s.to ?? null, caretaker: s.caretaker === true,
  }))
}

/** every coach clone of the DNA in this career by generation: at work, without a club, and retired with his record's index. */
function legendCoachClones(ctx: ViewContext, dnaId: DnaId): LegendCoachCloneView[] {
  const { world } = ctx, manager = world.userManager
  const clones: LegendCoachCloneView[] = []
  const add = (c: Omit<AtWork, 'clubId'>, clubId: ClubId | null, record: number | null) => {
    if (c.dnaId !== dnaId) return
    clones.push({
      name: coachNameView(ctx.pack, c.name, c.dnaId), user: c.user, clubId, record, seasons: c.seasons.length, clubs: clubsCount(c.seasons), trophies: c.trophies.length,
    })
  }
  for (const m of managersAtWork(world)) add(m, m.clubId, null)
  if (manager && world.userClubId === null) add({ ...manager, user: true }, null, null)
  for (const c of Object.values(world.coaches ?? {})) if (c.clubId === null || c.clubId === world.userClubId) add({ ...c, user: false }, null, null)
  world.history.retiredCoaches.forEach((r, record) => add(r, null, record))
  return clones.sort((a, b) => a.name.generation - b.name.generation)
}

/** the coach part of a legend's page: his real spells and honours, his mentality and the coach clones of the DNA by generation. */
function legendCoachView(ctx: ViewContext, dnaId: DnaId, coach: RuntimeCoach): LegendCoachView {
  return {
    spells: legendCoachSpells(ctx.pack, coach),
    honours: (coach.honours ?? []).map((h) => ({ competition: h.competition, seasons: [...h.seasons] })),
    mentality: coachStyle(coach).style?.mentality ?? 3,
    clones: legendCoachClones(ctx, dnaId),
  }
}

/** The legend's page: null for a DNA the pack lacks, a person with a player or a coach profile; a part for each profile he holds. */
export function legendPageView(ctx: ViewContext, dnaId: DnaId): LegendPageView | null {
  const legend = legendView(ctx.pack, dnaId)
  if (!legend) return null
  const player = ctx.pack.dnaById.get(dnaId), coach = ctx.pack.coachByPerson.get(dnaId)
  return {
    kind: 'legend-page', legend,
    player: player ? legendPlayerView(ctx, dnaId, player) : null,
    coach: coach ? legendCoachView(ctx, dnaId, coach) : null,
  }
}

const retiredFolded = new WeakMap<CloneRecord, string>()
/** The Almanac of the world: retired clones whose name, code or legend matches, the last retired first, then by name. */
export function worldAlmanacView(ctx: ViewContext, text: string): WorldAlmanacView {
  const words = wordsOf(text)
  const found = Object.values(ctx.world.history.retired).filter((r) => {
    let folded = retiredFolded.get(r)
    if (folded === undefined) {
      const dna = ctx.pack.personById.get(r.dnaId)?.knownAs ?? ''
      retiredFolded.set(r, folded = ` ${foldName(`${r.name.firstName} ${r.name.dnaCode} ${r.name.dnaCode}-${r.name.generation} ${dna}`)} `)
    }
    return matches(folded, words)
  })
  found.sort((a, b) => b.retiredSeason - a.retiredSeason || byName(a.name, b.name))
  return {
    kind: 'world-almanac', text, total: found.length,
    rows: found.slice(0, ALMANAC_ROWS).map((r) => ({
      cloneId: r.cloneId, name: nameView(ctx.pack, r.name, r.dnaId), retiredSeason: r.retiredSeason, seasons: r.seasons.length,
      starts: sum(r.seasons, 'starts'), goals: sum(r.seasons, 'goals'), trophies: r.trophies.length,
    })),
  }
}

/** WM-148: a retired clone's record and what it derives: its clubs in the order it joined them, totals, the best season, top-scorer seasons. */
export function retiredCloneView(ctx: ViewContext, cloneId: CloneId): RetiredCloneView | null {
  const r = ctx.world.history.retired[cloneId]
  if (!r) return null
  const clubs = clubsOf(r.seasons)
  // the best season: most goals, then most starts, then the earliest
  let best: SeasonRow | null = null
  for (const row of r.seasons) if (!best || row.goals > best.goals || (row.goals === best.goals && row.starts > best.starts)) best = row
  return {
    kind: 'retired-clone', cloneId: r.cloneId, dnaId: r.dnaId, name: nameView(ctx.pack, r.name, r.dnaId), birthSeason: r.birthSeason, retiredSeason: r.retiredSeason,
    clubs, seasons: r.seasons.map(cardSeason),
    trophies: r.trophies.map((x) => ({ season: x.season, competition: x.competition })),
    totals: { starts: sum(r.seasons, 'starts'), goals: sum(r.seasons, 'goals'), averageRating: careerAverage(r.seasons, null) },
    best: best && best.starts + best.goals > 0 ? { season: best.season, starts: best.starts, goals: best.goals } : null,
    topScorerSeasons: topScorerSeasons(ctx.world, r.cloneId),
  }
}

const coachFolded = new WeakMap<CoachRecord, string>()
/** The folded text a coach is searched by: his first name, code, code-generation and person's known name. */
const foldedCoach = (pack: PackIndex, name: CloneName, dnaId: DnaId): string => {
  const person = pack.personById.get(dnaId)?.knownAs ?? ''
  return ` ${foldName(`${name.firstName} ${name.dnaCode} ${name.dnaCode}-${name.generation} ${person}`)} `
}

interface AtWork { user: boolean; clubId: ClubId; dnaId: DnaId; name: CloneName; birthSeason: number; seasons: CoachSeasonRow[]; trophies: readonly TrophyRow[] }
/**
 * the managers at work of a world: the user's manager at his club, then every coach clone on another club's bench, each with
 * his season rows and the season in play last at his club, unless its row is already stored (the season's summary).
 */
function managersAtWork(world: World): AtWork[] {
  const held: AtWork[] = []
  if (world.userClubId !== null && world.userManager) {
    const um = world.userManager
    held.push({ user: true, clubId: world.userClubId, dnaId: um.dnaId, name: um.name, birthSeason: um.birthSeason, seasons: um.seasons, trophies: um.trophies })
  }
  for (const c of Object.values(world.coaches ?? {})) {
    if (c.clubId === null || c.clubId === world.userClubId) continue
    held.push({ user: false, clubId: c.clubId, dnaId: c.dnaId, name: c.name, birthSeason: c.birthSeason, seasons: c.seasons, trophies: c.trophies })
  }
  return held.map((m) => ({
    ...m, seasons: m.seasons.some((r) => r.season === world.season) ? m.seasons : [...m.seasons, { season: world.season, clubId: m.clubId }],
  }))
}
/** The clubs a record's rows name, the null club left out: he managed none then. */
const clubsCount = (rows: readonly { clubId: number | null }[]): number => new Set(rows.flatMap((r) => (r.clubId === null ? [] : [r.clubId]))).size

/** WM-238: the career's retired coaches and the managers at work whose name, code or person matches; the user first, then most trophies, most seasons, by name, lower club id. */
export function coachAlmanacView(ctx: ViewContext, text: string): CoachAlmanacView {
  const words = wordsOf(text)
  const found = ctx.world.history.retiredCoaches.map((r, record) => ({ r, record })).filter(({ r }) => {
    let folded = coachFolded.get(r)
    if (folded === undefined) coachFolded.set(r, folded = foldedCoach(ctx.pack, r.name, r.dnaId))
    return matches(folded, words)
  })
  found.sort((a, b) => b.r.retiredSeason - a.r.retiredSeason || byName(a.r.name, b.r.name) || a.record - b.record)
  const working = managersAtWork(ctx.world).filter((m) => matches(foldedCoach(ctx.pack, m.name, m.dnaId), words))
  working.sort((a, b) => Number(b.user) - Number(a.user) || b.trophies.length - a.trophies.length || b.seasons.length - a.seasons.length
    || byName(a.name, b.name) || a.clubId - b.clubId)
  return {
    kind: 'coach-almanac', text, total: found.length + working.length,
    working: working.slice(0, ALMANAC_ROWS).map((m) => ({
      clubId: m.clubId, name: coachNameView(ctx.pack, m.name, m.dnaId), user: m.user, seasons: m.seasons.length,
      clubs: clubsCount(m.seasons), trophies: m.trophies.length,
    })),
    rows: found.slice(0, ALMANAC_ROWS).map(({ r, record }) => ({
      record, name: coachNameView(ctx.pack, r.name, r.dnaId), user: r.user, retiredSeason: r.retiredSeason, seasons: r.seasons.length,
      clubs: clubsCount(r.seasons), trophies: r.trophies.length,
    })),
  }
}

/** A record's clubs in the order it joined them, with the seasons at each. */
function clubsOf(rows: readonly { clubId: number | null }[]): { clubId: number | null; seasons: number }[] {
  const clubs: { clubId: number | null; seasons: number }[] = []
  for (const row of rows) {
    const held = clubs.find((c) => c.clubId === row.clubId)
    if (held) held.seasons++
    else clubs.push({ clubId: row.clubId, seasons: 1 })
  }
  return clubs
}

/**
 * G366: a coach's season rows with their final place, division and trophies. Rows written by an older version carry no
 * place or division: the history's final table and champions supply them when they name the club; the season in play has
 * neither and no trophy.
 */
function coachSeasonViews(world: World, seasons: readonly CoachSeasonRow[], trophies: readonly TrophyRow[]): CoachSeasonView[] {
  return seasons.map((r) => {
    const rec = r.clubId === null ? undefined : world.history.seasons.find((s) => s.season === r.season)
    let place = r.place ?? null
    let division = r.division ?? null
    if (place === null && rec && r.clubId !== null) {
      const i = rec.table.findIndex((row) => row.clubId === r.clubId)
      if (i >= 0) place = i + 1
    }
    if (division === null && rec && r.clubId !== null && place !== null && rec.champions?.length) {
      // rec.table is the user's division alone, so the division is known only when the club is in it
      const champion = rec.table[0]?.clubId
      const d = champion === undefined ? -1 : rec.champions.indexOf(champion)
      if (d >= 0) division = d
    }
    return {
      season: r.season, clubId: r.clubId, place, division,
      trophies: trophies.filter((t) => t.season === r.season).map((t) => t.competition),
    }
  })
}

/** WM-238: a retired coach's record, by its place in history.retiredCoaches; null past the list. */
export function retiredCoachView(ctx: ViewContext, record: number): RetiredCoachView | null {
  const r = ctx.world.history.retiredCoaches[record]
  if (!r) return null
  return {
    kind: 'retired-coach', record, dnaId: r.dnaId, name: coachNameView(ctx.pack, r.name, r.dnaId), user: r.user, birthSeason: r.birthSeason, retiredSeason: r.retiredSeason,
    clubs: clubsOf(r.seasons), seasons: coachSeasonViews(ctx.world, r.seasons, r.trophies),
    trophies: r.trophies.map((x) => ({ season: x.season, competition: x.competition })),
  }
}

/** WM-238: a manager at work's record, by his club; null when the club has no manager. */
export function managerRecordView(ctx: ViewContext, clubId: ClubId): ManagerRecordView | null {
  const m = managersAtWork(ctx.world).find((x) => x.clubId === clubId)
  if (!m) return null
  return {
    kind: 'manager-record', clubId, name: coachNameView(ctx.pack, m.name, m.dnaId), user: m.user, birthSeason: m.birthSeason,
    clubs: clubsOf(m.seasons), seasons: coachSeasonViews(ctx.world, m.seasons, m.trophies),
    trophies: m.trophies.map((t) => ({ season: t.season, competition: t.competition })),
  }
}

/**
 * G418: the user's seasons by the managers he had, the manager at work first (retiredSeason null), then his retired managers
 * newest first; a manager's stored seasons are the finished ones, newest first; a manager with none is left out. `best` is
 * the best finish: the lowest division tier first, then the lowest place.
 */
export function userSeasonsView(ctx: ViewContext): UserSeasonsView {
  const { world, pack } = ctx
  const managers: UserSeasonsView['managers'] = []
  const add = (m: { dnaId: DnaId; name: CloneName; seasons: readonly CoachSeasonRow[]; trophies: readonly TrophyRow[] }, retiredSeason: number | null) => {
    const seasons = coachSeasonViews(world, m.seasons, m.trophies).sort((a, b) => b.season - a.season)
    if (seasons.length === 0) return
    let best: { place: number; division: number } | null = null
    for (const s of seasons) {
      if (s.place === null || s.division === null) continue
      if (best === null || divisionTier(world, s.division) < divisionTier(world, best.division)
        || (divisionTier(world, s.division) === divisionTier(world, best.division) && s.place < best.place)) {
        best = { place: s.place, division: s.division }
      }
    }
    managers.push({ name: coachNameView(pack, m.name, m.dnaId), retiredSeason, trophies: m.trophies.length, best, seasons })
  }
  if (world.userManager) add(world.userManager, null)
  for (const r of world.history.retiredCoaches.filter((x) => x.user).reverse()) add(r, r.retiredSeason)
  return { kind: 'user-seasons', managers }
}

const topScorerSeasons = (world: World, cloneId: CloneId): number[] =>
  world.history.seasons.filter((s) => s.topScorers.some((t) => t.cloneId === cloneId)).map((s) => s.season)

/**
 * §4.5: one legend's real career as it reaches the UI, the pack's club ids named and every provenance key left out; `career`
 * null when the block was missing or invalid, or the legend is not in it. `legend` is the block's entry for the DNA's player.
 */
export function legendCareerView(pack: PackIndex, dnaId: number, legend: AlmanacLegend | null): LegendCareerView {
  if (!legend) return { kind: 'legend-career', dnaId, career: null }
  const clubName = (x: { club?: number; clubName?: string }): string | null =>
    x.clubName ?? (x.club === undefined ? null : pack.pack.clubs.find((c) => c.id === x.club)?.name ?? null)
  return {
    kind: 'legend-career', dnaId,
    career: {
      seasons: legend.seasons.map((s) => ({ season: s.season, clubName: clubName(s), apps: s.apps ?? null, goals: s.goals ?? null, conceded: s.conceded ?? null })),
      national: legend.national.map((n) => ({ team: n.team, from: n.from ?? null, to: n.to ?? null, apps: n.apps ?? null, goals: n.goals ?? null })),
      awards: legend.awards.map((a) => ({ name: a.name, season: a.season, team: a.team ?? null })),
    },
  }
}
