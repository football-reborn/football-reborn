// The Almanac's legends (specs/game-ui-people.tsv UI-950…UI-955): the Legends tab's Players and Coaches filters, the one search
// kept across them, and a legend's page in two parts for a person who played and coached. A coach's part shows the bank's spells by
// start year (undated last), the honours its trophies give him, and the coach clones of his DNA in the career, each a key to his
// manager's or retired coach's page or plain text without a club; no star, stature, rating or attribute shows. The persons are
// chosen by rule from the runtime pack, never by name. UI-953 runs a community bank built in memory from the official build with
// three invented trophies under the two-role person. UI-955 checks the layouts and screenshots at the phone and MatePad.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'

import { expect, test, type Locator, type Page } from '@playwright/test'

import { openAlmanacGame, type RuntimeCoach, type RuntimePack, type RuntimePerson, type RuntimePlayer } from '@football-reborn/contract'
import { countryName } from '../src/i18n/countries.ts'
import { en } from '../src/i18n/en.ts'
import { formatCount } from '../src/i18n/t.ts'
import { expectNoSideways, expectNoTextOutside, expectWhole, fill, openCoaches, screenshot, toHome, toSeason2Summer } from './almanac-help.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { bootReady, pastSize } from './flow.ts'
import { github } from './github.ts'
import { partOfName } from './pack-people.ts'
import { newChosenContext } from './context.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const PACK = new URL('../../build/runtime-pack.json.gz', import.meta.url)
const OFFICIAL_BUILD = path.join(ROOT, 'build/official-almanac.json')
const COMMUNITY_REPO = 'pitchside-archive/amateur-league-almanac'
const SEED_OFFICIAL = 'g219-b'
const SEED_COMMUNITY = 'g219-c'
const SIZES = [['phone', PHONE.viewport], ['matepad-landscape', MATEPAD_LANDSCAPE.viewport]] as const
const INVENTED_TROPHIES = [
  { competition: 'Reborn Shield', season: '2001/02' },
  { competition: 'Reborn League', season: '2002/03' },
  { competition: 'Reborn Shield', season: '2003/04' },
]

const pack = JSON.parse(gunzipSync(fs.readFileSync(PACK)).toString('utf8')) as RuntimePack
const personById = new Map<number, RuntimePerson>(pack.people.map((p) => [p.id, p]))
const playerByPerson = new Map<number, RuntimePlayer>(pack.players.map((p) => [p.person, p]))
const coachByPerson = new Map<number, RuntimeCoach>(pack.coaches.map((c) => [c.person, c]))
const personByCode = new Map<string, RuntimePerson>(pack.people.map((p) => [p.dnaCode, p]))
const clubById = new Map<number, string>(pack.clubs.map((c) => [c.id, c.name]))
const fictionalById = new Map<number, string>(pack.fictionalClubs.map((c) => [c.id, c.name]))

function personOf(id: number): RuntimePerson {
  const p = personById.get(id)
  if (!p) throw new Error(`the runtime pack holds no person ${id}`)
  return p
}
function clubOf(id: number): string {
  const name = clubById.get(id)
  if (!name) throw new Error(`the runtime pack holds no club ${id}`)
  return name
}
function fictionalOf(id: number): string {
  const name = fictionalById.get(id)
  if (!name) throw new Error(`the runtime pack holds no fictional club ${id}`)
  return name
}

/** the count the Almanac shows for `noun`, with commas between thousands, as the app writes it. */
function countText(noun: 'players' | 'coaches', shown: number, total: number): string {
  const one = noun === 'players' ? 'player' : 'coach'
  return shown >= total
    ? (total === 1 ? `1 ${one}` : `${formatCount(total)} ${noun}`)
    : `Showing ${formatCount(shown)} of ${formatCount(total)} ${noun}`
}

interface Picked {
  twoRole: { coach: RuntimeCoach; person: RuntimePerson; player: RuntimePlayer }
  coachOnly: { coach: RuntimeCoach; person: RuntimePerson }
  playerOnly: { player: RuntimePlayer; person: RuntimePerson }
}

/** The persons the file tests, chosen by rule from the pack: a coach who also played with at least three spells, one of a nation;
 * a coach alone with a spell that has no year; and a player alone. */
function pickPersons(): Picked {
  const coaches = [...pack.coaches].sort((a, b) => a.id - b.id)
  const two = coaches.find((c) => playerByPerson.has(c.person) && (c.spells?.length ?? 0) >= 3 && (c.spells ?? []).some((s) => s.nation !== undefined))
  if (!two) throw new Error('no coach by id with a player profile and at least three spells, one of them of a nation')
  const onlyCoach = coaches.find((c) => !playerByPerson.has(c.person) && (c.spells ?? []).some((s) => s.from === undefined && s.to === undefined))
  if (!onlyCoach) throw new Error('no coach by id without a player profile with a spell that has no year')
  const players = [...pack.players].sort((a, b) => a.id - b.id)
  const onlyPlayer = players.find((p) => !coachByPerson.has(p.person))
  if (!onlyPlayer) throw new Error('no player by id without a coach profile')
  return {
    twoRole: { coach: two, person: personOf(two.person), player: playerByPerson.get(two.person)! },
    coachOnly: { coach: onlyCoach, person: personOf(onlyCoach.person) },
    playerOnly: { player: onlyPlayer, person: personOf(onlyPlayer.person) },
  }
}

interface ExpectedSpell { team: string; years: string | null }

/** The coach's spells in the page's order: by start year, the undated last, otherwise the pack's order. */
function expectedSpells(coach: RuntimeCoach): ExpectedSpell[] {
  const start = (s: { from?: number }): number => s.from ?? Number.MAX_SAFE_INTEGER
  return [...(coach.spells ?? [])].sort((a, b) => start(a) - start(b)).map((s) => {
    let team: string
    if (s.club !== undefined) team = clubOf(s.club)
    else if (s.teamName !== undefined) team = s.teamName
    else if (s.nation !== undefined) team = countryName(s.nation)
    else throw new Error('a spell names no team')
    if (s.caretaker) team = `${team} · caretaker`
    const years = s.from !== undefined
      ? s.to === undefined ? `${s.from}–` : s.from === s.to ? `${s.from}` : `${s.from}–${s.to}`
      : s.to !== undefined ? `–${s.to}` : null
    return { team, years }
  })
}

const roleLabel = (role: string): string => en[`squad.role.${role}` as keyof typeof en]

/** No star glyph, star rating or stature on the screen (P3, DEC-36). */
async function noStars(page: Page): Promise<void> {
  await expect(page.locator('[data-stars], [data-testid*="stature"], [data-testid*="stars"]')).toHaveCount(0)
  expect(await page.locator('main, [data-testid^="screen-"]').first().innerText()).not.toMatch(/★|stature/i)
}

/** Home from any screen: a tab when the screen has them, else Back until one does. */
async function toHomeScreen(page: Page): Promise<void> {
  for (let n = 0; n < 4 && !(await page.getByTestId('screen-home').isVisible()); n++) {
    if (await page.getByTestId('tab-home').isVisible()) {
      await page.getByTestId('tab-home').tap()
      await expect(page.getByTestId('screen-home')).toBeVisible()
    } else {
      await page.getByTestId('btn-back').tap()
    }
  }
  await expect(page.getByTestId('screen-home')).toBeVisible()
}

/** Start on the community bank `repo` → the first coach → his first name → Draw all → the suggested club → Auto-complete → Home. */
async function toCommunityHome(page: Page, seed: string, repo: string): Promise<void> {
  await page.goto(`/?seed=${seed}&pace=40`)
  await bootReady(page)
  await page.getByTestId('btn-new-career').tap()
  await page.getByTestId(`row-almanac-github-${repo}`).tap()
  await page.getByTestId('btn-almanac-continue').tap()
  await pastSize(page, 'tap', 180_000)
  await expect(page.getByTestId('screen-coach')).toBeVisible({ timeout: 180_000 })
  await page.locator('[data-testid^="row-coach-"]').first().tap()
  await page.getByTestId('btn-choose-coach').tap()
  await expect(page.getByTestId('input-first-name')).not.toHaveValue('')
  await page.getByTestId('btn-draw-world').tap()
  await page.getByTestId('btn-tt-continue').tap()
  await page.getByTestId('btn-draw-all').tap()
  const selected = page.locator('[data-testid^="row-club-"][aria-pressed="true"]')
  await expect(selected).toHaveCount(1)
  await page.getByTestId('btn-start-career').tap()
  await expect(page.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 60_000 })
  await page.getByTestId('btn-auto-complete').tap()
  await expect(page.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
}

/** The official build with three invented trophies under person `personId`, checked by the contract's reader before serving. */
function honoursBuild(personId: number): string {
  const b = JSON.parse(fs.readFileSync(OFFICIAL_BUILD, 'utf8'))
  const keys = Object.keys(b.people).sort()
  const person = b.people[keys[personId - 1]]
  if (!person?.coach || !person?.player) throw new Error(`the official build's person ${personId} has no player and coach profile`)
  const clubRef = person.player.mainClub
  const club = b.clubs[clubRef]
  if (!club) throw new Error(`the official build holds no club ${clubRef}`)
  person.coach.honours = [...(person.coach.honours ?? []), ...INVENTED_TROPHIES.map((t) => ({ team: clubRef, competition: t.competition, season: t.season }))]
  club.trophies = [...(club.trophies ?? []), ...INVENTED_TROPHIES.map((t) => ({ competition: t.competition, season: t.season }))]
  const checked = openAlmanacGame(b)
  if (!checked.ok) throw new Error(`the invented community bank is refused: ${checked.message}`)
  return JSON.stringify(b)
}

/** The expected spell rows on the coach's part, with a no-year spell having no years element. */
async function expectSpells(page: Page, coach: RuntimeCoach, tag: string): Promise<void> {
  const expected = expectedSpells(coach)
  const panel = page.getByTestId('legend-spells')
  await expect(panel, `${tag}: the spells panel`).toBeVisible()
  await expect(panel.getByRole('heading')).toHaveText('Teams coached')
  const rows = panel.getByTestId('legend-spell')
  await expect(rows).toHaveCount(expected.length)
  for (let i = 0; i < expected.length; i++) {
    const row = rows.nth(i), want = expected[i]
    await expect(row.getByTestId('legend-spell-team'), `${tag}: spell ${i}'s team`).toHaveText(want.team)
    if (want.years === null) await expect(row.getByTestId('legend-spell-years'), `${tag}: spell ${i}'s years`).toHaveCount(0)
    else await expect(row.getByTestId('legend-spell-years'), `${tag}: spell ${i}'s years`).toHaveText(want.years)
  }
}

async function expectCoachSub(page: Page, person: RuntimePerson): Promise<void> {
  await expect(page.getByTestId('legend-sub')).toHaveText(`${person.nationality} · born ${person.birthYear}`)
}

/** The Coach part is the one shown: a two-role person's Coach key is selected, a coach-only person has no keys. */
async function expectCoachShown(page: Page, person: RuntimePerson): Promise<void> {
  if (playerByPerson.has(person.id)) await expect(page.getByTestId('legend-part-coach')).toHaveAttribute('aria-selected', 'true')
  else await expect(page.getByTestId('legend-part-coach')).toHaveCount(0)
  await expect(page.getByTestId('legend-coach')).toBeVisible()
  await expect(page.getByTestId('legend-player')).toHaveCount(0)
}

async function expectPlayerSub(page: Page, person: RuntimePerson, player: RuntimePlayer): Promise<void> {
  await expect(page.getByTestId('legend-sub').locator('[aria-hidden="true"]')).toHaveText(fill(en['almanac.legend-facts'], {
    position: player.mainPosition, nationality: person.nationality, born: person.birthYear, prime: player.primeYear,
  }))
  await expect(page.getByTestId('legend-club')).toHaveText(fill(en['almanac.legend-club'], { club: clubOf(player.club) }))
}

async function expectCoachClonesPanel(page: Page, tag: string): Promise<void> {
  const panel = page.getByTestId('legend-coach-clones')
  await expect(panel, `${tag}: the coach clones panel`).toBeVisible()
  await expect(panel.getByRole('heading')).toHaveText('Clones in this career')
  if (await panel.locator('[data-testid^="legend-coach-clone-"]').count() === 0) {
    await expect(panel).toContainText('No clone of this legend has coached in this career yet.')
  } else {
    const text = await panel.innerText()
    for (const head of ['Gen.', 'Clone', 'Seas.', 'Clubs', 'Troph.']) expect(text, `${tag}: the coach clones head`).toContain(head)
  }
}

/** The three layout checks of UI-949 on a screen, and the keys and tabs at least 44 px high. */
async function expectKeysTall(scope: Locator, tag: string): Promise<void> {
  const keys = scope.locator([
    'button[data-testid^="legend-row-"]', '[role="button"][data-testid^="legend-row-"]',
    'button[data-testid^="legend-coach-clone-"]', '[role="button"][data-testid^="legend-coach-clone-"]',
    'button[data-testid^="legend-clone-"]', '[role="button"][data-testid^="legend-clone-"]',
  ].join(', '))
  const heights = await keys.evaluateAll((els) => els.map((e) => ({ id: e.getAttribute('data-testid'), h: e.getBoundingClientRect().height })))
  for (const { id, h } of heights) expect(h, `${tag}: ${id} is 44 px tall`).toBeGreaterThanOrEqual(44)
  const tabs = scope.locator('[role="tab"]')
  const tabHeights = await tabs.evaluateAll((els) => els.map((e) => ({ id: e.getAttribute('data-testid'), h: e.getBoundingClientRect().height })))
  for (const { id, h } of tabHeights) expect(h, `${tag}: tab ${id} is 44 px tall`).toBeGreaterThanOrEqual(44)
}

/** Each spell's team and years boxes do not meet. */
async function expectSpellsApart(scope: Locator, tag: string): Promise<void> {
  const rows = scope.getByTestId('legend-spell')
  for (let i = 0; i < await rows.count(); i++) {
    const row = rows.nth(i)
    const years = row.getByTestId('legend-spell-years')
    if (await years.count() === 0) continue
    const a = await row.getByTestId('legend-spell-team').boundingBox()
    const b = await years.boundingBox()
    if (!a || !b) continue
    const meet = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
    expect(meet, `${tag}: spell ${i}'s team meets its years`).toBe(false)
  }
}

const WHOLE_TEXT = [
  '[data-testid="legend-name"]', '[data-testid="legend-full-name"]', '[data-testid="legend-sub"]', '[data-testid="legend-club"]',
  '[data-testid="legend-list-name"]', '[data-testid="legend-spell-team"]', '[data-testid="legend-spell-years"]',
  '[data-testid="legend-coach-honour"]', '[data-testid="legend-honour-seasons"]', '[data-testid="legend-honour"]',
  '[data-testid="clone-name-cell"]', '[data-testid="clone-line"]', '[data-testid^="legend-row-"]',
].join(', ')

/** The three layout checks of UI-949 on the Coaches list, its keys and tabs, with its screenshot. */
async function checkCoachesLayout(page: Page, tag: string): Promise<void> {
  const screen = page.getByTestId('screen-almanac')
  const section = page.getByTestId('almanac-legends')
  await expect(section).toBeVisible()
  await expectNoSideways(page, `${tag}: the Coaches list`)
  await expectNoTextOutside(page, section, `${tag}: the Coaches list`)
  await expectWhole(section.locator(WHOLE_TEXT), `${tag}: the Coaches list`)
  await expectKeysTall(screen, tag)
}

/** The three layout checks of UI-949 on the shown part of a legend's page, its keys and tabs and spells. */
async function checkLegendLayout(page: Page, tag: string): Promise<void> {
  const screen = page.getByTestId('screen-almanac-legend')
  await expect(screen).toBeVisible()
  await expectNoSideways(page, `${tag}: the legend's page`)
  await expectNoTextOutside(page, screen, `${tag}: the legend's page`)
  await expectWhole(screen.locator(WHOLE_TEXT), `${tag}: the legend's page`)
  await expectKeysTall(screen, tag)
  await expectSpellsApart(screen, tag)
}

test.describe('the Almanac\'s legends on the official bank', () => {
  test.describe.configure({ mode: 'serial' })
  let page: Page
  let picked: Picked

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    picked = pickPersons()
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    page = await context.newPage()
    await toHome(page, SEED_OFFICIAL)
  })
  test.afterAll(async () => { await page.context().close() })

  test('UI-950: Legends opens on Players with every player profile counted, Coaches counts every coach profile with "Nation · Born" and no position, the search finds the coach and Back returns to Coaches with the search kept, and Players lists players for the same search', async () => {
    test.setTimeout(120_000)
    await page.getByTestId('btn-open-almanac').tap()
    await expect(page.getByTestId('screen-almanac')).toBeVisible()
    await page.getByTestId('legends-filter-players').tap()
    await expect(page.getByTestId('almanac-legends')).toBeVisible()
    await expect(page.getByTestId('almanac-source')).toBeVisible()
    const playersTab = page.getByTestId('legends-filter-players')
    const coachesTab = page.getByTestId('legends-filter-coaches')
    await expect(page.getByTestId('screen-almanac').locator('[role="tablist"]')).toHaveCount(1)
    await expect(playersTab).toHaveAttribute('role', 'tab')
    await expect(coachesTab).toHaveAttribute('role', 'tab')
    await expect(playersTab).toHaveText(en['almanac.filter.players'])
    await expect(coachesTab).toHaveText(en['almanac.filter.coaches'])
    await expect(playersTab).toHaveAttribute('aria-selected', 'true')
    await expect(coachesTab).toHaveAttribute('aria-selected', 'false')
    const count = page.getByTestId('almanac-count')
    const rows = page.locator('[data-testid^="legend-row-"]')
    const totalPlayers = pack.players.length
    await expect(count).toHaveAttribute('data-total', String(totalPlayers))
    const shownPlayers = await rows.count()
    expect(shownPlayers).toBe(Math.min(50, totalPlayers))
    await expect(count).toHaveText(countText('players', shownPlayers, totalPlayers))
    await expect(page.getByTestId('almanac-legends-head')).toHaveText(en['almanac.legends-head'])
    const playerIds = await rows.evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-testid')!.replace('legend-row-', ''))))
    const playerTexts = await rows.allInnerTexts()
    for (let i = 0; i < playerIds.length; i++) {
      const person = personOf(playerIds[i])
      const player = playerByPerson.get(playerIds[i])
      if (!player) throw new Error(`the Players list holds ${playerIds[i]} with no player profile`)
      expect(playerTexts[i], `player row ${playerIds[i]}`).toContain(person.knownAs)
      expect(playerTexts[i], `player row ${playerIds[i]}`).toContain(fill(en['almanac.legend-sub'], {
        role: roleLabel(player.role), nationality: person.nationality, born: person.birthYear,
      }))
    }

    await coachesTab.tap()
    await expect(coachesTab).toHaveAttribute('aria-selected', 'true')
    await expect(playersTab).toHaveAttribute('aria-selected', 'false')
    const totalCoaches = pack.coaches.length
    await expect(count).toHaveAttribute('data-total', String(totalCoaches))
    const shownCoaches = await rows.count()
    expect(shownCoaches).toBe(Math.min(50, totalCoaches))
    await expect(count).toHaveText(countText('coaches', shownCoaches, totalCoaches))
    await expect(page.getByTestId('almanac-legends-head')).toHaveText('Nation · Born')
    const coachIds = await rows.evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-testid')!.replace('legend-row-', ''))))
    const coachTexts = await rows.allInnerTexts()
    for (let i = 0; i < coachIds.length; i++) {
      const person = personOf(coachIds[i])
      if (!coachByPerson.has(coachIds[i])) throw new Error(`the Coaches list holds ${coachIds[i]} with no coach profile`)
      expect(coachTexts[i], `coach row ${coachIds[i]}`).toContain(person.knownAs)
      expect(coachTexts[i], `coach row ${coachIds[i]}`).toContain(`${person.nationality} · ${person.birthYear}`)
      for (const role of ['GK', 'DEF', 'MID', 'FWD']) expect(coachTexts[i], `coach row ${coachIds[i]} names no position`).not.toMatch(new RegExp(`\\b${role}\\b`))
    }

    const search = partOfName(picked.twoRole.person)
    const input = page.getByTestId('input-almanac-legends')
    await input.fill(search)
    const row = page.getByTestId(`legend-row-${picked.twoRole.person.id}`)
    // his row may be among the first 50 already: the search has run once the count is the search's
    await expect(count).not.toHaveAttribute('data-total', String(totalCoaches))
    await expect(row).toBeVisible()
    await row.tap()
    await expect(page.getByTestId('screen-almanac-legend')).toBeVisible()
    await expect(page.getByTestId('legend-name')).toHaveText(picked.twoRole.person.knownAs)
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-almanac')).toBeVisible()
    await expect(page.getByTestId('almanac-legends')).toBeVisible()
    await expect(coachesTab).toHaveAttribute('aria-selected', 'true')
    await expect(input).toHaveValue(search)
    await expect(row).toBeVisible()

    await playersTab.tap()
    await expect(playersTab).toHaveAttribute('aria-selected', 'true')
    await expect(coachesTab).toHaveAttribute('aria-selected', 'false')
    await expect(page.getByTestId('almanac-legends-head')).toHaveText(en['almanac.legends-head'])
    await expect(input).toHaveValue(search)
    await expect(row).toBeVisible()
  })

  test('UI-951: the two-role person\'s page has the keys Player and Coach, opens on Coach from Coaches with the bank\'s teams and years and none of the player\'s panels, Player shows his position, club, seasons and no spell, and from Players it opens on Player, with no star or stature', async () => {
    test.setTimeout(120_000)
    const { person, player, coach } = picked.twoRole
    const search = partOfName(person)
    await page.getByTestId('legends-filter-coaches').tap()
    const row = page.getByTestId(`legend-row-${person.id}`)
    await expect(row).toBeVisible()
    await row.tap()
    await expect(page.getByTestId('screen-almanac-legend')).toBeVisible()
    await expect(page.getByTestId('legend-name')).toHaveText(person.knownAs)
    if (person.fullName) await expect(page.getByTestId('legend-full-name')).toHaveText(person.fullName)
    else await expect(page.getByTestId('legend-full-name')).toHaveCount(0)
    const tablist = page.getByRole('tablist', { name: 'His two careers' })
    await expect(tablist).toBeVisible()
    const playerKey = page.getByTestId('legend-part-player')
    const coachKey = page.getByTestId('legend-part-coach')
    await expect(playerKey).toHaveText('Player')
    await expect(coachKey).toHaveText('Coach')
    await expect(playerKey).toHaveAttribute('role', 'tab')
    await expect(coachKey).toHaveAttribute('role', 'tab')
    await expect(coachKey).toHaveAttribute('aria-selected', 'true')
    await expect(playerKey).toHaveAttribute('aria-selected', 'false')
    await expect(page.getByTestId('legend-coach')).toBeVisible()
    await expect(page.getByTestId('legend-player')).toHaveCount(0)
    await expectCoachSub(page, person)
    await expectSpells(page, coach, 'UI-951 coach')
    await expectCoachClonesPanel(page, 'UI-951 coach')
    for (const id of ['legend-club', 'legend-prose', 'legend-palmares', 'legend-career', 'legend-national', 'legend-awards', 'legend-clones']) {
      await expect(page.getByTestId(id), `UI-951 coach has no ${id}`).toHaveCount(0)
    }
    await noStars(page)

    await playerKey.tap()
    await expect(playerKey).toHaveAttribute('aria-selected', 'true')
    await expect(coachKey).toHaveAttribute('aria-selected', 'false')
    await expect(page.getByTestId('legend-player')).toBeVisible()
    await expect(page.getByTestId('legend-coach')).toHaveCount(0)
    await expectPlayerSub(page, person, player)
    await expect(page.getByTestId('legend-career')).toBeVisible()
    expect(await page.getByTestId('legend-career-row').count()).toBeGreaterThan(0)
    const playerClones = page.getByTestId('legend-clones')
    await expect(playerClones).toBeVisible()
    if (await playerClones.locator('[data-testid^="legend-clone-"]').count() === 0) {
      await expect(playerClones).toContainText('No clone of this legend has played in this career yet.')
    }
    await expect(page.getByTestId('legend-spells')).toHaveCount(0)
    await expect(page.getByTestId('legend-spell')).toHaveCount(0)
    await expect(page.getByTestId('legend-coach-honours')).toHaveCount(0)
    await noStars(page)

    await coachKey.tap()
    await expect(coachKey).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByTestId('legend-coach')).toBeVisible()
    await expect(page.getByTestId('legend-spells')).toBeVisible()

    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-almanac')).toBeVisible()
    await expect(page.getByTestId('legends-filter-coaches')).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByTestId('input-almanac-legends')).toHaveValue(search)
    await page.getByTestId('legends-filter-players').tap()
    await expect(row).toBeVisible()
    await row.tap()
    await expect(page.getByTestId('screen-almanac-legend')).toBeVisible()
    await expect(playerKey).toHaveAttribute('aria-selected', 'true')
    await expect(coachKey).toHaveAttribute('aria-selected', 'false')
    await expect(page.getByTestId('legend-player')).toBeVisible()
    await expect(page.getByTestId('legend-coach')).toHaveCount(0)
    await expectPlayerSub(page, person, player)
    await noStars(page)
  })

  test('UI-952: a coach-only page and a player-only page have no Player and Coach keys; the coach shows his nation and birth year, his teams and years with an undated spell showing none, and no honours panel or text; the player shows his player part', async () => {
    test.setTimeout(120_000)
    const { coachOnly, playerOnly } = picked
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-almanac')).toBeVisible()
    await page.getByTestId('legends-filter-coaches').tap()
    const input = page.getByTestId('input-almanac-legends')
    await input.fill(partOfName(coachOnly.person))
    const coachRow = page.getByTestId(`legend-row-${coachOnly.person.id}`)
    await expect(coachRow).toBeVisible()
    await coachRow.tap()
    await expect(page.getByTestId('screen-almanac-legend')).toBeVisible()
    await expect(page.getByTestId('legend-part-player')).toHaveCount(0)
    await expect(page.getByTestId('legend-part-coach')).toHaveCount(0)
    await expect(page.getByRole('tablist', { name: 'His two careers' })).toHaveCount(0)
    await expect(page.getByTestId('legend-player')).toHaveCount(0)
    await expect(page.getByTestId('legend-coach')).toBeVisible()
    await expectCoachSub(page, coachOnly.person)
    const expected = expectedSpells(coachOnly.coach)
    expect(expected.some((s) => s.years === null), 'the coach-only person has a spell with no year').toBe(true)
    await expectSpells(page, coachOnly.coach, 'UI-952 coach')
    await expect(page.getByTestId('legend-coach-honours')).toHaveCount(0)
    await expect(page.getByTestId('legend-coach-honour')).toHaveCount(0)
    expect(await page.getByTestId('screen-almanac-legend').innerText()).not.toMatch(/honours?/i)
    await expectCoachClonesPanel(page, 'UI-952 coach')
    await noStars(page)

    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-almanac')).toBeVisible()
    await page.getByTestId('legends-filter-players').tap()
    await input.fill(partOfName(playerOnly.person))
    const playerRow = page.getByTestId(`legend-row-${playerOnly.person.id}`)
    await expect(playerRow).toBeVisible()
    await playerRow.tap()
    await expect(page.getByTestId('screen-almanac-legend')).toBeVisible()
    await expect(page.getByTestId('legend-part-player')).toHaveCount(0)
    await expect(page.getByTestId('legend-part-coach')).toHaveCount(0)
    await expect(page.getByRole('tablist', { name: 'His two careers' })).toHaveCount(0)
    await expect(page.getByTestId('legend-player')).toBeVisible()
    await expect(page.getByTestId('legend-coach')).toHaveCount(0)
    await expectPlayerSub(page, playerOnly.person, playerOnly.player)
    await expect(page.getByTestId('legend-clones')).toBeVisible()
    const cloneRows = page.getByTestId('legend-clones').locator('[data-testid^="legend-clone-"]')
    if (await cloneRows.count() === 0) await expect(page.getByTestId('legend-clones')).toContainText(en['almanac.no-clones'])
    await expect(page.getByTestId('legend-spells')).toHaveCount(0)
    await expect(page.getByTestId('legend-spell')).toHaveCount(0)
    await noStars(page)
  })

  test('UI-954: the user\'s manager\'s and another manager\'s legend pages list their clones among the clones with the row\'s generation, club, seasons, clubs and trophies, the user\'s as "Your manager", each row opens his page and Back returns to the Coach part; in season 2 a retired coach\'s clone row reads Retired and opens his record', async () => {
    test.setTimeout(1_500_000)
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-almanac')).toBeVisible()
    await page.getByTestId('world-filter-coaches').tap()
    await expect(page.getByTestId('almanac-coaches')).toBeVisible()
    const managerRows = page.locator('[data-testid^="manager-row-"]')
    await expect(managerRows.first()).toBeVisible()
    // another manager whose legend also played, so Back has the two parts of his page to choose between
    const names = await managerRows.getByTestId('manager-list-name').allInnerTexts()
    const otherIndex = names.findIndex((name, i) => i > 0 && playerByPerson.has(personByCode.get(/\b([A-Z]{3})-\d+\b/.exec(name)?.[1] ?? '')?.id ?? -1))
    expect(otherIndex, 'another manager at work whose legend played').toBeGreaterThan(0)
    const targets: { testId: string; user: boolean; clubId: number; seasons: number; clubs: number; trophies: number }[] = []
    for (const index of [0, otherIndex]) {
      const row = managerRows.nth(index)
      const testId = (await row.getAttribute('data-testid'))!
      targets.push({
        testId,
        user: (await row.getAttribute('data-user')) === 'true',
        clubId: Number(await row.getAttribute('data-club')),
        seasons: Number(await row.getAttribute('data-seasons')),
        clubs: Number(await row.getAttribute('data-clubs')),
        trophies: Number(await row.getAttribute('data-trophies')),
      })
    }
    expect(targets[0].user, 'the user\'s manager is first').toBe(true)

    for (const target of targets) {
      await expect(page.getByTestId('almanac-coaches')).toBeVisible()
      await page.getByTestId(target.testId).tap()
      await expect(page.getByTestId('screen-almanac-manager')).toBeVisible()
      const sub = await page.getByTestId('coach-record-sub').innerText()
      const codeMatch = /\b([A-Z]{3})-(\d+)\b/.exec(sub)
      expect(codeMatch, 'the manager page names his DNA code').not.toBeNull()
      const code = codeMatch![1]
      const generation = Number(codeMatch![2])
      const person = personByCode.get(code)
      expect(person, `the pack holds the person of ${code}`).toBeDefined()
      const totals = page.getByTestId('coach-record-totals-text')
      await expect(totals).toHaveAttribute('data-seasons', String(target.seasons))
      await expect(totals).toHaveAttribute('data-clubs', String(target.clubs))
      await expect(totals).toHaveAttribute('data-trophies', String(target.trophies))
      await page.getByTestId('btn-back').tap()
      await expect(page.getByTestId('almanac-coaches')).toBeVisible()

      await page.getByTestId('legends-filter-coaches').tap()
      await page.getByTestId('input-almanac-legends').fill(partOfName(person!))
      const legendRow = page.getByTestId(`legend-row-${person!.id}`)
      await expect(legendRow).toBeVisible()
      await legendRow.tap()
      await expect(page.getByTestId('screen-almanac-legend')).toBeVisible()
      await expectCoachShown(page, person!)
      const clone = page.getByTestId(`legend-coach-clone-${generation}`)
      await expect(clone).toBeVisible()
      await expect(clone).toHaveAttribute('data-generation', String(generation))
      await expect(clone).toHaveAttribute('data-user', String(target.user))
      await expect(clone).toHaveAttribute('data-club', String(target.clubId))
      await expect(clone).toHaveAttribute('data-record', '')
      await expect(clone).toHaveAttribute('data-seasons', String(target.seasons))
      await expect(clone).toHaveAttribute('data-clubs', String(target.clubs))
      await expect(clone).toHaveAttribute('data-trophies', String(target.trophies))
      await expect(clone.getByTestId('clone-name-cell')).not.toBeEmpty()
      const clubName = fictionalOf(target.clubId)
      await expect(clone.getByTestId('clone-line')).toHaveText(`${target.user ? 'Your manager · ' : ''}${clubName}`)
      await clone.tap()
      await expect(page.getByTestId('screen-almanac-manager')).toBeVisible()
      await expect(page.getByTestId('coach-record-sub')).toContainText(`${code}-${generation}`)
      await page.getByTestId('btn-back').tap()
      await expect(page.getByTestId('screen-almanac-legend')).toBeVisible()
      await expectCoachShown(page, person!)
      await page.getByTestId('btn-back').tap()
      await expect(page.getByTestId('screen-almanac')).toBeVisible()
      await expect(page.getByTestId('almanac-legends')).toBeVisible()
      await page.getByTestId('world-filter-coaches').tap()
      await expect(page.getByTestId('almanac-coaches')).toBeVisible()
    }

    await toHomeScreen(page)
    await toSeason2Summer(page)
    await openCoaches(page)
    const retiredRows = page.locator('[data-testid^="coach-row-"]')
    await expect(retiredRows.first()).toBeVisible()
    let retired: {
      person: RuntimePerson; code: string; generation: number; record: number
      seasons: number; clubs: number; trophies: number
    } | null = null
    const retiredCount = await retiredRows.count()
    for (let i = 0; i < retiredCount; i++) {
      const row = retiredRows.nth(i)
      const record = Number((await row.getAttribute('data-testid'))!.replace('coach-row-', ''))
      const seasons = Number(await row.getAttribute('data-seasons'))
      const clubs = Number(await row.getAttribute('data-clubs'))
      const trophies = Number(await row.getAttribute('data-trophies'))
      await row.tap()
      await expect(page.getByTestId('screen-almanac-coach')).toBeVisible()
      const sub = await page.getByTestId('coach-record-sub').innerText()
      const m = /\b([A-Z]{3})-(\d+)\b/.exec(sub)
      const person = m ? personByCode.get(m[1]) : undefined
      if (m && person) {
        retired = { person, code: m[1], generation: Number(m[2]), record, seasons, clubs, trophies }
        break
      }
      await page.getByTestId('btn-back').tap()
      await expect(page.getByTestId('almanac-coaches')).toBeVisible()
    }
    if (!retired) throw new Error('no retired coach of the list has a dnaCode in the pack')
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('almanac-coaches')).toBeVisible()
    await page.getByTestId('legends-filter-coaches').tap()
    await page.getByTestId('input-almanac-legends').fill(partOfName(retired.person))
    const retiredLegendRow = page.getByTestId(`legend-row-${retired.person.id}`)
    await expect(retiredLegendRow).toBeVisible()
    await retiredLegendRow.tap()
    await expect(page.getByTestId('screen-almanac-legend')).toBeVisible()
    await expectCoachShown(page, retired.person)
    const retiredClone = page.locator(`[data-testid^="legend-coach-clone-"][data-record="${retired.record}"]`)
    await expect(retiredClone).toHaveCount(1)
    await expect(retiredClone).toHaveAttribute('data-generation', String(retired.generation))
    await expect(retiredClone).toHaveAttribute('data-user', 'false')
    await expect(retiredClone).toHaveAttribute('data-club', '')
    await expect(retiredClone).toHaveAttribute('data-record', String(retired.record))
    await expect(retiredClone).toHaveAttribute('data-seasons', String(retired.seasons))
    await expect(retiredClone).toHaveAttribute('data-clubs', String(retired.clubs))
    await expect(retiredClone).toHaveAttribute('data-trophies', String(retired.trophies))
    await expect(retiredClone.getByTestId('clone-name-cell')).not.toBeEmpty()
    await expect(retiredClone.getByTestId('clone-line')).toHaveText('Retired')
    await retiredClone.tap()
    await expect(page.getByTestId('screen-almanac-coach')).toBeVisible()
    await expect(page.getByTestId('coach-record-sub')).toContainText(`${retired.code}-${retired.generation}`)
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-almanac-legend')).toBeVisible()
    await expectCoachShown(page, retired.person)
  })

  test('UI-955: the Coaches list, both parts of the two-role page and the coach-only page fit the phone and the MatePad in landscape with no sideways scroll, no cut text, keys and tabs 44 px high and spells\' teams apart from their years; screenshots at both sizes', async ({}, info) => {
    test.setTimeout(300_000)
    const { twoRole, coachOnly } = picked
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-almanac')).toBeVisible()
    await expect(page.getByTestId('almanac-legends')).toBeVisible()
    await page.getByTestId('legends-filter-coaches').tap()
    const input = page.getByTestId('input-almanac-legends')
    await input.fill('')
    await expect(page.locator('[data-testid^="legend-row-"]').first()).toBeVisible()
    for (const [tag, viewport] of SIZES) {
      await page.setViewportSize(viewport)
      await page.waitForTimeout(150)
      await page.evaluate(() => window.scrollTo(0, 0))
      await checkCoachesLayout(page, tag)
      await screenshot(page, info, 'g219-legends-coaches', tag)
    }
    await page.setViewportSize(PHONE.viewport)

    await input.fill(partOfName(twoRole.person))
    const twoRoleRow = page.getByTestId(`legend-row-${twoRole.person.id}`)
    await expect(twoRoleRow).toBeVisible()
    await twoRoleRow.tap()
    await expect(page.getByTestId('screen-almanac-legend')).toBeVisible()
    await expect(page.getByTestId('legend-part-coach')).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByTestId('legend-coach')).toBeVisible()
    for (const [tag, viewport] of SIZES) {
      await page.setViewportSize(viewport)
      await page.waitForTimeout(150)
      await page.evaluate(() => window.scrollTo(0, 0))
      await checkLegendLayout(page, tag)
      await screenshot(page, info, 'g219-legends-two-role-coach', tag)
    }
    await page.setViewportSize(PHONE.viewport)
    await page.getByTestId('legend-part-player').tap()
    await expect(page.getByTestId('legend-part-player')).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByTestId('legend-player')).toBeVisible()
    for (const [tag, viewport] of SIZES) {
      await page.setViewportSize(viewport)
      await page.waitForTimeout(150)
      await page.evaluate(() => window.scrollTo(0, 0))
      await checkLegendLayout(page, tag)
      await screenshot(page, info, 'g219-legends-two-role-player', tag)
    }
    await page.setViewportSize(PHONE.viewport)
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-almanac')).toBeVisible()
    await input.fill(partOfName(coachOnly.person))
    const coachRow = page.getByTestId(`legend-row-${coachOnly.person.id}`)
    await expect(coachRow).toBeVisible()
    await coachRow.tap()
    await expect(page.getByTestId('screen-almanac-legend')).toBeVisible()
    await expect(page.getByTestId('legend-coach')).toBeVisible()
    for (const [tag, viewport] of SIZES) {
      await page.setViewportSize(viewport)
      await page.waitForTimeout(150)
      await page.evaluate(() => window.scrollTo(0, 0))
      await checkLegendLayout(page, tag)
      await screenshot(page, info, 'g219-legends-coach-only', tag)
    }
    await page.setViewportSize(PHONE.viewport)
  })
})

test.describe('the Almanac\'s legends on an invented community bank', () => {
  test.describe.configure({ mode: 'serial' })
  let page: Page
  let picked: Picked

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(360_000)
    picked = pickPersons()
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    page = await context.newPage()
    await github(page, 'recorded', { [COMMUNITY_REPO]: { body: honoursBuild(picked.twoRole.person.id) } })
    await toCommunityHome(page, SEED_COMMUNITY, COMMUNITY_REPO)
  })
  test.afterAll(async () => { await page.context().close() })

  test('UI-953: the two-role person\'s Coach part lists the two invented competitions with "2 times" and "1 time" and their seasons, his Player part shows none of them, a coach with no trophy in that bank has no honours panel, and the honours fit both sizes with screenshots', async ({}, info) => {
    test.setTimeout(300_000)
    const { twoRole, coachOnly } = picked
    await page.getByTestId('btn-open-almanac').tap()
    await expect(page.getByTestId('screen-almanac')).toBeVisible()
    await page.getByTestId('legends-filter-players').tap()
    await expect(page.getByTestId('almanac-legends')).toBeVisible()
    await page.getByTestId('legends-filter-coaches').tap()
    const input = page.getByTestId('input-almanac-legends')
    await input.fill(partOfName(twoRole.person))
    const row = page.getByTestId(`legend-row-${twoRole.person.id}`)
    await expect(row).toBeVisible()
    await row.tap()
    await expect(page.getByTestId('screen-almanac-legend')).toBeVisible()
    await expect(page.getByTestId('legend-part-coach')).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByTestId('legend-coach')).toBeVisible()
    const honours = page.getByTestId('legend-coach-honours')
    await expect(honours).toBeVisible()
    await expect(honours.getByRole('heading')).toHaveText('Honours')
    const honourRows = honours.getByTestId('legend-coach-honour')
    await expect(honourRows).toHaveCount(2)
    const expected = [
      { competition: 'Reborn Shield', times: '2 times', seasons: '2001/02, 2003/04' },
      { competition: 'Reborn League', times: '1 time', seasons: '2002/03' },
    ]
    for (let i = 0; i < expected.length; i++) {
      const h = honourRows.nth(i)
      await expect(h).toContainText(expected[i].competition)
      await expect(h).toContainText(expected[i].times)
      await expect(h.getByTestId('legend-honour-seasons')).toHaveText(expected[i].seasons)
    }

    await page.getByTestId('legend-part-player').tap()
    await expect(page.getByTestId('legend-part-player')).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByTestId('legend-player')).toBeVisible()
    await expect(page.getByTestId('legend-coach')).toHaveCount(0)
    expect(await page.getByTestId('legend-player').innerText()).not.toMatch(/Reborn Shield|Reborn League/)
    await expect(page.getByTestId('legend-honour')).toHaveCount(0)

    await page.getByTestId('legend-part-coach').tap()
    await expect(page.getByTestId('legend-part-coach')).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByTestId('legend-coach-honours')).toBeVisible()
    for (const [tag, viewport] of SIZES) {
      await page.setViewportSize(viewport)
      await page.waitForTimeout(150)
      await page.evaluate(() => window.scrollTo(0, 0))
      await checkLegendLayout(page, tag)
      await screenshot(page, info, 'g219-legends-honours', tag)
    }
    await page.setViewportSize(PHONE.viewport)

    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-almanac')).toBeVisible()
    await expect(page.getByTestId('almanac-legends')).toBeVisible()
    await input.fill(partOfName(coachOnly.person))
    const coachRow = page.getByTestId(`legend-row-${coachOnly.person.id}`)
    await expect(coachRow).toBeVisible()
    await coachRow.tap()
    await expect(page.getByTestId('screen-almanac-legend')).toBeVisible()
    await expect(page.getByTestId('legend-coach')).toBeVisible()
    await expect(page.getByTestId('legend-coach-honours')).toHaveCount(0)
    await expect(page.getByTestId('legend-coach-honour')).toHaveCount(0)
    expect(await page.getByTestId('screen-almanac-legend').innerText()).not.toMatch(/honours?/i)
  })
})
