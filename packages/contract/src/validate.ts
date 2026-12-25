import {
  COACH_FORMATIONS, COLOURS, CREST_CHARGES, CREST_PARTITIONS, DNA_CODE_PATTERN, LEAGUE_SIZE, LOOK_CHOICES, LOOK_PAGE_PATTERN, LOOK_PHOTO_DATE_PATTERN, LOOK_SOURCE_PATTERN, MIN_FOUNDED,
  PERSON_REQUIRED, PLAYER_REQUIRED, RATING_FIELDS, SCHEMA_VERSION,
  type ContractError, type ContractErrorCode,
} from './schema.ts'
import { characteristicsError } from './coach-characteristics.ts'
import { sourceError } from './sources.ts'

type Doc = Record<string, unknown>
const KIT_COLOUR = /^#[0-9a-f]{6}$/
const isDoc = (v: unknown): v is Doc => typeof v === 'object' && v !== null && !Array.isArray(v)
const absent = (v: unknown) => v === undefined || v === null || v === ''
// a coach's stored formation is one of WM-18's 22 (DEC-86), names its source (a web page or `editor`), and a page carries its sentence;
// a source or a sentence needs a formation.
function formationError(c: Doc): string | null {
  const { formation, formationSource: source, formationQuote: quote } = c
  if (absent(formation)) return absent(source) && absent(quote) ? null : 'a source or a sentence needs a formation'
  if (!(COACH_FORMATIONS as readonly unknown[]).includes(formation)) return `${String(formation)} is not one of WM-18's formations (${COACH_FORMATIONS.join(', ')})`
  if (absent(source)) return 'no source: the page that states it, or editor'
  if (source === 'editor') return null
  if (typeof source !== 'string' || !/^https?:\/\/\S+$/.test(source)) return `the source ${String(source)} is neither a web page nor editor`
  return absent(quote) ? 'a page source with no sentence' : null
}
// a coach's other formations, each a row { formation, source, quote } held to the same rule, none repeated nor his preferred one.
function otherFormationsError(c: Doc): string | null {
  const rows = c.otherFormations
  if (absent(rows)) return null
  if (!Array.isArray(rows)) return 'otherFormations is a list'
  const seen = new Set<unknown>([c.formation])
  for (const r of rows) {
    if (!isDoc(r)) return 'an other formation is a row { formation, source, quote }'
    const error = formationError({ formation: r.formation, formationSource: r.source, formationQuote: r.quote })
    if (error || absent(r.formation)) return `other formation ${String(r.formation)}: ${error ?? 'no formation'}`
    if (seen.has(r.formation)) return `other formation ${String(r.formation)} repeats his preferred or another`
    seen.add(r.formation)
  }
  return null
}

// The exporter writes the ISO code of a resolved country and leaves the numeric row id otherwise.
const isCountryCode = (v: unknown) => typeof v === 'string' && /^[A-Z]{3}$/.test(v)
const onList = (list: readonly string[], v: unknown) => typeof v === 'string' && list.includes(v)

/**
 * Why a person's look cannot ship: a value off its list, a look with no source or an odd one, a photo date in another
 * form or on a look set in the editor, a beard colour with no beard, or the free hair text v12 dropped.
 */
function lookErrors(appearance: Doc): string[] {
  const out: string[] = []
  if (appearance.hair !== undefined) out.push('carries the free hair text that v12 dropped')
  let chosen = false
  for (const [field, values] of Object.entries(LOOK_CHOICES)) {
    const v = appearance[field]
    if (absent(v)) continue
    chosen = true
    if (!onList(values, v)) out.push(`${field} ${String(v)} is not one of ${values.join(', ')}`)
  }
  if (!absent(appearance.beardColour) && (absent(appearance.beardStyle) || appearance.beardStyle === 'none')) out.push('has a beard colour and no beard')
  const source = appearance.lookSource
  if (absent(source)) {
    if (chosen) out.push('has a look with no source')
  } else if (source !== 'editor' && !(typeof source === 'string' && (LOOK_SOURCE_PATTERN.test(source) || LOOK_PAGE_PATTERN.test(source)))) out.push(`look source ${String(source)} is neither a Commons file page, a Wikipedia revision nor editor`)
  const date = appearance.lookPhotoDate
  if (!absent(date)) {
    if (typeof date !== 'string' || !LOOK_PHOTO_DATE_PATTERN.test(date)) out.push(`photo date ${String(date)} is not YYYY, YYYY-MM or YYYY-MM-DD`)
    else if (absent(source) || source === 'editor' || !LOOK_SOURCE_PATTERN.test(String(source))) out.push('has a photo date and no photo')
  }
  // the tone `make pack` drew from his nation's legends, on the list, only where no tone is sourced.
  if (!absent(appearance.skinToneDrawn)) {
    if (!onList(LOOK_CHOICES.skinTone, appearance.skinToneDrawn)) out.push(`drawn skinTone ${String(appearance.skinToneDrawn)} is not one of ${LOOK_CHOICES.skinTone.join(', ')}`)
    if (!absent(appearance.skinTone)) out.push('has a drawn skin tone beside a sourced one')
  }
  return out
}

/**
 * The QID of each holder whose sources ship: each row on its list, one Wikidata row at most, and no QID that another
 * holder of the same kind holds. A person's `provenance` and a club's `wikidataQid`, which v13 replaced, are refused. A coach's
 * sources follow the same rules.
 */
function sourcesErrors(holders: Doc[], kind: 'person' | 'club' | 'coach', fail: (code: ContractErrorCode, message: string) => void) {
  const holderOf = new Map<string, unknown>()
  const legacy = { person: 'provenance', club: 'wikidataQid', coach: undefined }[kind]
  for (const h of holders) {
    const who = `${kind} ${String(h.id)}`
    if (legacy !== undefined && h[legacy] !== undefined) fail('source', `${who} carries ${legacy}, which v13 replaced with sources`)
    if (absent(h.sources)) continue
    if (!Array.isArray(h.sources)) {
      fail('source', `${who} sources is not a list`)
      continue
    }
    h.sources.forEach((row: unknown, i: number) => {
      const error = sourceError(row)
      if (error) fail('source', `${who} source ${i + 1} ${error}`)
    })
    const qids = (h.sources as Doc[]).filter((row) => isDoc(row) && row.type === 'wikidata').map((row) => String(row.reference))
    if (qids.length > 1) fail('source', `${who} holds ${qids.length} Wikidata rows: ${qids.join(', ')}`)
    const qid = qids[0]
    if (qid === undefined) continue
    if (holderOf.has(qid)) fail('duplicate-qid', `${who} repeats the Wikidata QID ${qid} of ${kind} ${String(holderOf.get(qid))}`)
    else holderOf.set(qid, h.id)
  }
}

/** Every reason the content pack cannot feed the runtime; an empty list means it is valid. */
export function validateContentPack(input: unknown): ContractError[] {
  const errors: ContractError[] = []
  const fail = (code: ContractErrorCode, message: string) => errors.push({ code, message })

  if (!isDoc(input)) return [{ code: 'shape', message: 'content pack is not a JSON object' }]
  const { schemaVersion, counts, competitions, clubs, fictionalClubs, people, players, coaches, referees, trophies, areas } = input
  if (schemaVersion !== SCHEMA_VERSION) fail('schema-version', `schemaVersion ${String(schemaVersion)}, expected ${SCHEMA_VERSION}`)
  if (!isDoc(counts) || ![competitions, clubs, fictionalClubs, people, players, coaches ?? [], referees ?? [], trophies ?? []].every((a) => Array.isArray(a) && a.every(isDoc))) {
    fail('shape', 'content pack needs counts and competitions, clubs, fictionalClubs, people, players arrays of objects, and coaches, referees and trophies, when given, too')
    return errors
  }
  const lists = {
    competitions, clubs, fictionalClubs, people, players, ...(coaches == null ? {} : { coaches }), ...(referees == null ? {} : { referees }), ...(trophies == null ? {} : { trophies }),
  } as Record<'competitions' | 'clubs' | 'fictionalClubs' | 'people' | 'players', Doc[]> & { coaches?: Doc[]; referees?: Doc[]; trophies?: Doc[] }
  for (const [name, list] of Object.entries(lists)) {
    if (counts[name] !== list.length) fail('counts', `counts.${name}=${String(counts[name])}, array has ${list.length}`)
  }

  const competitionIds = new Set(lists.competitions.map((c) => c.id))
  const clubIds = new Set(lists.clubs.map((c) => c.id))
  // no club is founded before 1800 or after the pack was made.
  const madeIn = Number(String(input.generatedAt).slice(0, 4))
  for (const club of lists.clubs) {
    if (!isCountryCode(club.country)) fail('dangling-ref', `club ${String(club.id)} country ${String(club.country)} is not a resolved country code`)
    const y = club.founded
    if (!absent(y) && (!Number.isInteger(y) || (y as number) < MIN_FOUNDED || (y as number) > madeIn)) {
      fail('founded', `club ${String(club.id)} founded ${String(y)} is not a year from ${MIN_FOUNDED} to ${madeIn}`)
    }
    // the runtime pack carries a home kit's colours to the crests, so every colour of a kit is #rrggbb.
    for (const name of ['homeKit', 'awayKit'] as const) {
      const kit = club[name]
      if (absent(kit)) continue
      const k = kit as Record<string, unknown>
      const off = ['shirt', 'trim', 'shorts', 'socks', 'patternColour'].filter((f) => (f !== 'patternColour' || !absent(k[f])) && !KIT_COLOUR.test(String(k[f])))
      if (typeof kit !== 'object' || off.length) fail('kit', `club ${String(club.id)} ${name} has ${off.join(', ') || 'no object'} off #rrggbb`)
    }
  }

  // format 1.2: the areas are 2 to 4 entries with distinct ids and names of 1 to 40 code points.
  const hasAreas = areas !== undefined && areas !== null
  const areaList = hasAreas && Array.isArray(areas) ? areas : []
  if (hasAreas) {
    if (!Array.isArray(areas) || areas.length < 2 || areas.length > 4) {
      fail('area', `areas must be a list of 2 to 4 entries, found ${Array.isArray(areas) ? areas.length : 'none'}`)
    }
    const areaIds = new Set<unknown>(), areaNames = new Set<unknown>()
    for (const [i, a] of areaList.entries()) {
      if (!isDoc(a)) {
        fail('area', `area ${i + 1} is not an object { id, name }`)
        continue
      }
      if (typeof a.id !== 'string' || a.id === '') fail('area', `area ${i + 1} id is not a non-empty string`)
      else if (areaIds.has(a.id)) fail('area', `area ${i + 1} repeats the id ${a.id}`)
      else areaIds.add(a.id)
      const length = typeof a.name === 'string' ? [...a.name].length : 0
      if (typeof a.name !== 'string' || length < 1 || length > 40) fail('area', `area ${i + 1} name is not a string of 1 to 40 characters`)
      else if (areaNames.has(a.name)) fail('area', `area ${i + 1} repeats the name ${a.name}`)
      else areaNames.add(a.name)
    }
  }

  const playerClubs = new Set(lists.players.map((p) => p.club))
  const ids = new Set<unknown>(), names = new Set<unknown>(), shortNames = new Set<unknown>(), ownerOf = new Map<unknown, unknown>()
  for (const f of lists.fictionalClubs) {
    const who = `fictional club ${String(f.id)}`
    for (const field of ['name', 'shortName', 'latinCity']) if (absent(f[field])) fail('missing-field', `${who} has no ${field}`)
    if (!isCountryCode(f.country)) fail('dangling-ref', `${who} country ${String(f.country)} is not a resolved country code`)
    if (!absent(f.competition) && !competitionIds.has(f.competition)) fail('dangling-ref', `${who} references missing competition ${String(f.competition)}`)
    if (f.playable !== undefined && f.playable !== false) fail('fictional-club', `${who} playable ${String(f.playable)} is not false`)
    if (f.area !== undefined) {
      if (!hasAreas) fail('area', `${who} has an area but the pack has no areas`)
      else if (!Number.isInteger(f.area) || (f.area as number) < 0 || (f.area as number) >= areaList.length) {
        fail('area', `${who} area ${String(f.area)} is not an integer index into areas`)
      }
    }
    if (ids.has(f.id)) fail('fictional-club', `${who} repeats the id`)
    ids.add(f.id)
    if (names.has(f.name)) fail('fictional-club', `${who} repeats the name ${String(f.name)}`)
    if (shortNames.has(f.shortName)) fail('fictional-club', `${who} repeats the short name ${String(f.shortName)}`)
    names.add(f.name)
    shortNames.add(f.shortName)
    if (!onList(COLOURS, f.primaryColour) || !onList(COLOURS, f.secondaryColour)) fail('fictional-club', `${who} has a colour off the list`)
    if (!onList(CREST_PARTITIONS, f.crestPartition) || !onList(CREST_CHARGES, f.crestCharge)) fail('fictional-club', `${who} has a crest value off the list`)
    if (!Array.isArray(f.originals) || f.originals.length === 0) {
      fail('fictional-club', `${who} has no originals`)
      continue
    }
    for (const original of f.originals) {
      if (!clubIds.has(original)) fail('dangling-ref', `${who} names missing original ${String(original)}`)
      else if (ownerOf.has(original)) fail('fictional-club', `${who} shares original ${String(original)} with fictional club ${String(ownerOf.get(original))}`)
      ownerOf.set(original, f.id)
    }
    if (hasAreas && f.playable !== false && f.area === undefined && f.originals.some((o) => playerClubs.has(o))) {
      fail('area', `${who} has no area`)
    }
  }

  for (const club of lists.clubs) if (!ownerOf.has(club.id)) fail('fictional-club', `club ${String(club.id)} has no fictional counterpart`)

  // a person holds the identity, so the DNA code and the Wikidata id are unique across every person, a person
  // with no player profile included. The Wikidata id is the Wikidata row of the sources, of people and of clubs.
  sourcesErrors(lists.clubs, 'club', fail)
  sourcesErrors(lists.people, 'person', fail)
  // v14: a person needs a height only when a player profile references it; a person who is only a coach may have none.
  const playerPeople = new Set(lists.players.map((p) => p.person))
  const dnaCodes = new Set<unknown>()
  for (const p of lists.people) {
    const who = `person ${String(p.id)}`
    for (const f of PERSON_REQUIRED) if (absent(p[f])) fail('missing-field', `${who} missing "${f}"`)
    if (!absent(p.dnaCode)) {
      if (typeof p.dnaCode !== 'string' || !DNA_CODE_PATTERN.test(p.dnaCode)) fail('dna-code', `${who} has the malformed DNA code ${String(p.dnaCode)}`)
      if (dnaCodes.has(p.dnaCode)) fail('dna-code', `${who} repeats the DNA code ${String(p.dnaCode)}`)
      dnaCodes.add(p.dnaCode)
    }
    if (playerPeople.has(p.id) && (!isDoc(p.appearance) || absent(p.appearance.heightCm))) fail('missing-field', `${who} missing "heightCm"`)
    if (isDoc(p.appearance)) for (const message of lookErrors(p.appearance)) fail('look', `${who} ${message}`)
    if (!absent(p.nationality) && !isCountryCode(p.nationality)) fail('dangling-ref', `${who} nationality ${String(p.nationality)} is not a resolved country code`)
  }

  const personIds = new Set(lists.people.map((p) => p.id)), profileOf = new Map<unknown, unknown>()
  for (const p of lists.players) {
    const who = `player ${String(p.id)}`
    for (const f of PLAYER_REQUIRED) if (absent(p[f])) fail('missing-field', `${who} missing "${f}"`)
    if (!absent(p.person)) {
      if (!personIds.has(p.person)) fail('dangling-person', `${who} references missing person ${String(p.person)}`)
      else if (profileOf.has(p.person)) fail('shared-person', `${who} shares person ${String(p.person)} with player ${String(profileOf.get(p.person))}`)
      profileOf.set(p.person, p.id)
    }
    for (const f of RATING_FIELDS) {
      const v = p[f]
      if (absent(v)) fail('missing-field', `${who} missing "${f}"`)
      else if (!Number.isInteger(v) || (v as number) < 0 || (v as number) > 255) fail('rating-range', `${who} ${f}=${String(v)} is not an integer 0–255`)
    }
    for (const pos of Array.isArray(p.otherPositions) ? p.otherPositions : []) {
      const level = Number(isDoc(pos) ? pos.proficiency : NaN)
      if (!isDoc(pos) || absent(pos.slot) || !Number.isInteger(level) || level < 1 || level > 4) {
        fail('proficiency', `${who} has an other position without a slot and a proficiency 1–4`)
      }
    }
    if (!absent(p.club) && !clubIds.has(p.club)) fail('dangling-ref', `${who} references missing club ${String(p.club)}`)
  }

  // v14: a coach is a second profile of an existing person, one per person, with stars on the legends' grid.
  sourcesErrors(lists.coaches ?? [], 'coach', fail)
  const coachOf = new Map<unknown, unknown>()
  for (const c of lists.coaches ?? []) {
    const who = `coach ${String(c.id)}`
    if (absent(c.person) || !personIds.has(c.person)) fail('dangling-coach-person', `${who} references missing person ${String(c.person)}`)
    else if (coachOf.has(c.person)) fail('shared-coach-person', `${who} shares person ${String(c.person)} with coach ${String(coachOf.get(c.person))}`)
    else coachOf.set(c.person, c.id)
    const stars = c.stars
    if (typeof stars !== 'number' || stars < 0.5 || stars > 7 || !Number.isInteger(stars * 2)) fail('coach-stars', `${who} stars ${String(stars)} are not 0.5 to 7.0 in half-steps`)
    const formation = formationError(c) ?? otherFormationsError(c)
    if (formation) fail('coach-formation', `${who} formation: ${formation}`)
    const traits = characteristicsError(c)
    if (traits) fail('coach-characteristics', `${who} characteristics: ${traits}`)
  }

  // v15: a referee is a profile of an existing person, one per person.
  const refereeOf = new Map<unknown, unknown>()
  for (const r of lists.referees ?? []) {
    const who = `referee ${String(r.id)}`
    if (absent(r.person) || !personIds.has(r.person)) fail('dangling-referee-person', `${who} references missing person ${String(r.person)}`)
    else if (refereeOf.has(r.person)) fail('shared-referee-person', `${who} shares person ${String(r.person)} with referee ${String(refereeOf.get(r.person))}`)
    else refereeOf.set(r.person, r.id)
  }

  // DEC-27: the test fixture is the pack's single competition, with exactly LEAGUE_SIZE fictional
  // clubs; DEC-20: a real club never plays in it.
  if (lists.competitions.length !== 1) {
    fail('league', `expected exactly 1 competition, found ${lists.competitions.length}`)
  } else {
    const league = lists.competitions[0]
    const members = lists.fictionalClubs.filter((c) => c.competition === league.id).length
    if (members !== LEAGUE_SIZE) fail('league', `league ${String(league.name)} has ${members} fictional clubs, expected ${LEAGUE_SIZE}`)
  }
  for (const club of lists.clubs) if (!absent(club.competition)) fail('league', `real club ${String(club.id)} is linked to a competition`)

  // DEC-59: one team's title of one season, held once; its winners are the pack's players.
  const playerIds = new Set(lists.players.map((p) => p.id)), coachIds = new Set((lists.coaches ?? []).map((c) => c.id)), titles = new Set<string>()
  for (const t of lists.trophies ?? []) {
    const who = `trophy ${String(t.id)}`
    if (absent(t.competition) || typeof t.season !== 'string' || !/^\d{4}(\/\d{2})?$/.test(t.season)) fail('trophy', `${who} needs a competition and a season`)
    if (absent(t.club) === absent(t.nation)) fail('trophy', `${who} names ${absent(t.club) ? 'no team' : 'a club and a nation'}`)
    if (!absent(t.club) && !clubIds.has(t.club)) fail('dangling-ref', `${who} references missing club ${String(t.club)}`)
    if (!absent(t.nation) && !isCountryCode(t.nation)) fail('dangling-ref', `${who} nation ${String(t.nation)} is not a resolved country code`)
    for (const id of Array.isArray(t.players) ? t.players : []) if (!playerIds.has(id)) fail('dangling-ref', `${who} references missing player ${String(id)}`)
    for (const id of Array.isArray(t.coaches) ? t.coaches : []) if (!coachIds.has(id)) fail('dangling-ref', `${who} references missing coach ${String(id)}`)
    const key = [t.competition, t.season, t.club ?? '', t.nation ?? ''].map(String).join('\t')
    if (titles.has(key)) fail('trophy', `${who} repeats ${String(t.competition)} ${String(t.season)}`)
    titles.add(key)
  }
  return errors
}
