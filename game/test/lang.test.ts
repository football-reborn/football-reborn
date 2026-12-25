// the language mechanism (runtime-design §12.4): pickLang's order, the fallback to English of a missing key and of a plural's both
// forms, the commentary's and the country names' fallback, and the number and star formats in English and Italian. The Italian copy
// holds what the English one holds, the position codes, the contract's month and the official description. Each test returns to
// English. Nine languages, each new language's formats and plural rules, and the Turkish and German case rules.
import assert from 'node:assert/strict'
import test, { afterEach } from 'node:test'

import { en } from '../src/i18n/en.ts'
import { applyTexts, LANGS, loadTexts, pickLang } from '../src/i18n/lang.ts'
import { countryName } from '../src/i18n/countries.ts'
import { createCommentary } from '../src/i18n/commentary.ts'
import { almanacDescription, capital, contractEnd, loanEnd, formatCount, formatDate, formatDecimal, formatFixed, formatMoney, formatOrdinal, formatStamp, formatStars, lower, lowerNoun, positionCode, t, upper } from '../src/i18n/t.ts'

afterEach(async () => { applyTexts('en', await loadTexts('en')) })
const italian = async () => { applyTexts('it', await loadTexts('it')) }

test('pickLang: the kept language wins, else the first device language whose primary subtag is one of LANGS, else English', () => {
  assert.deepEqual(LANGS, [
    { id: 'en', name: 'English' },
    { id: 'it', name: 'Italiano' },
    { id: 'es', name: 'Español' },
    { id: 'pt', name: 'Português' },
    { id: 'fr', name: 'Français' },
    { id: 'de', name: 'Deutsch' },
    { id: 'tr', name: 'Türkçe' },
    { id: 'pl', name: 'Polski' },
    { id: 'nl', name: 'Nederlands' },
  ])
  assert.equal(pickLang('it', ['en-US']), 'it')
  assert.equal(pickLang('en', ['it-IT']), 'en')
  assert.equal(pickLang(null, ['it-IT']), 'it')
  assert.equal(pickLang(null, ['es-ES']), 'es')
  assert.equal(pickLang(null, ['ja-JP', 'it']), 'it')
  assert.equal(pickLang(null, ['sv-SE']), 'en')
  assert.equal(pickLang('ja', ['it-IT']), 'it')
  assert.equal(pickLang('ja', ['sv']), 'en')
  assert.equal(pickLang(null, []), 'en')
})

test('a missing key falls back to English, a plural falls back with both its forms, and the commentary and countries fall back too', () => {
  applyTexts('it', { table: { 'start.new-career': 'Nuova carriera' }, commentary: {}, countries: {} })
  assert.equal(t('start.new-career'), 'Nuova carriera')
  assert.equal(t('app.cancel'), 'Cancel')
  assert.equal(t('home.decisions-count', { count: 1 }), '1 waiting')
  assert.equal(t('home.decisions-count', { count: 3 }), '3 waiting')
  assert.equal(countryName('ITA'), 'Italy')
  const commentary = createCommentary('g336')
  const ctx = { teams: ['Roma Nova', 'Lugdunum'] as [string, string], name: () => null }
  assert.equal(commentary.line([], ctx), '')
  assert.match(commentary.say('kick-off', ctx), /Roma Nova/)
})

test('formats in English', () => {
  assert.equal(formatMoney(4200), '4.2M')
  assert.equal(formatCount(38500), '38,500')
  assert.equal(formatOrdinal(1), '1st')
  assert.equal(formatOrdinal(2), '2nd')
  assert.equal(formatStars(3.5).label, '3.5 of 7 stars')
  assert.equal(formatFixed(3.5, 1), '3.5')
  assert.equal(formatDecimal(3.5), '3.5')
})

test('formats in Italian: a comma for decimals, a point for thousands, 1º and the stars label', async () => {
  await italian()
  assert.equal(formatMoney(4200), '4,2M')
  assert.equal(formatCount(38500), '38.500')
  assert.equal(formatOrdinal(1), '1º')
  assert.equal(formatOrdinal(11), '11º')
  assert.equal(formatStars(3.5).label, '3,5 stelle su 7')
  assert.equal(formatFixed(3.5, 1), '3,5')
  assert.equal(formatDecimal(3.5), '3,5')
})

const NEW_FORMATS = [
  { lang: 'es', thousands: '.', ordinal1: '1.º', ordinal2: '2.º' },
  { lang: 'pt', thousands: '.', ordinal1: '1º', ordinal2: '2º' },
  { lang: 'fr', thousands: '\u00a0', ordinal1: '1er', ordinal2: '2e' },
  { lang: 'de', thousands: '.', ordinal1: '1.', ordinal2: '2.' },
  { lang: 'tr', thousands: '.', ordinal1: '1.', ordinal2: '2.' },
  { lang: 'pl', thousands: '\u00a0', ordinal1: '1.', ordinal2: '2.' },
  { lang: 'nl', thousands: '.', ordinal1: '1e', ordinal2: '2e' },
] as const

test('formats in each new language: comma decimal, thousands mark and ordinals', async () => {
  for (const f of NEW_FORMATS) {
    applyTexts(f.lang, await loadTexts(f.lang))
    assert.equal(formatMoney(4200), '4,2M', f.lang)
    assert.equal(formatCount(38500), `38${f.thousands}500`, f.lang)
    assert.equal(formatOrdinal(1), f.ordinal1, `${f.lang} 1`)
    assert.equal(formatOrdinal(2), f.ordinal2, `${f.lang} 2`)
    assert.equal(formatFixed(3.5, 1), '3,5', f.lang)
    assert.equal(formatDecimal(3.5), '3,5', f.lang)
  }
})

test('Polish has one, few and other forms and falls back to other with no few form, and French counts zero as one', () => {
  const base = 'home.decisions-count'
  applyTexts('pl', { table: { [`${base}.one`]: 'one', [`${base}.few`]: 'few', [`${base}.other`]: 'other' }, commentary: {}, countries: {} })
  for (const [count, form] of [[1, 'one'], [2, 'few'], [5, 'other'], [12, 'other'], [22, 'few'], [25, 'other']] as const) {
    assert.equal(t(base, { count }), form, `Polish ${count}`)
  }
  applyTexts('pl', { table: { [`${base}.one`]: 'one', [`${base}.other`]: 'other' }, commentary: {}, countries: {} })
  assert.equal(t(base, { count: 2 }), 'other', 'Polish falls back to other with no few form')
  applyTexts('fr', { table: { [`${base}.one`]: 'one', [`${base}.other`]: 'other' }, commentary: {}, countries: {} })
  assert.equal(t(base, { count: 0 }), 'one', 'French zero is singular')
  assert.equal(t(base, { count: 1 }), 'one')
  assert.equal(t(base, { count: 2 }), 'other')
})

test('Turkish upper and lower, and lowerNoun leaves German nouns in their capital', async () => {
  applyTexts('tr', await loadTexts('tr'))
  assert.equal(upper('i'), 'İ')
  assert.equal(lower('I'), 'ı')
  assert.equal(capital('istanbul'), 'İstanbul')
  applyTexts('de', await loadTexts('de'))
  assert.equal(lowerNoun('Torhüter'), 'Torhüter')
  assert.equal(lower('Torhüter'), 'torhüter')
  applyTexts('en', await loadTexts('en'))
  assert.equal(lowerNoun('Goalkeepers'), 'goalkeepers')
})

/** the engine's position and slot ids. */
const POSITIONS = ['GK', 'LIB', 'LDF', 'CDF', 'RDF', 'LDM', 'CDM', 'RDM', 'LMF', 'CMF', 'RMF', 'LAM', 'CAM', 'RAM', 'LFW', 'CFW', 'RFW'] as const

test('every English position id is its own code, all different, and an unknown id comes back as it is', () => {
  const enTexts = POSITIONS.map((id) => en[`position.${id}` as keyof typeof en])
  for (const [i, id] of POSITIONS.entries()) assert.equal(enTexts[i], id, `en position.${id}`)
  assert.ok(enTexts.every((x) => x.length > 0 && x.length <= 3))
  assert.equal(new Set(enTexts).size, POSITIONS.length)
  assert.equal(positionCode('XYZ'), 'XYZ')
})

test('a contract ends on 30 June in English and 30 giu in Italian', async () => {
  assert.equal(contractEnd(2), '30 June 7865 · season 2')
  assert.equal(contractEnd(2, 1), '30 June 7865 · season 2')
  assert.equal(contractEnd(2, 2), 'June 7865 · expiring')
  assert.equal(loanEnd(2), 'June 7865 · loan ends')
  await italian()
  assert.equal(contractEnd(2), '30 giu 7865 · stag. 2')
  assert.equal(contractEnd(2, 2), 'giu 7865 · in scadenza')
  assert.equal(loanEnd(2), 'giu 7865 · fine prestito')
})

test('the official bank\'s description shows the catalogue text when it equals the pin\'s English text, else as it is', async () => {
  const official = 'A realistic world we created, with parameters that recall real football from the 1920s to the 2020s.'
  assert.equal(en['almanacs.official-description'], official)
  assert.equal(almanacDescription(official), official)
  await italian()
  assert.equal(almanacDescription(official), 'Un mondo realistico creato da noi, con parametri che ricordano il calcio vero dagli anni 1920 agli anni 2020.')
  assert.equal(almanacDescription('Another bank.'), 'Another bank.')
})

test('the stamp tells the seven weekdays and the twelve months apart in every language, and French writes 1er août', async () => {
  const day = (month: number, d: number): Date => new Date(Date.UTC(2001, month, d))
  for (const { id } of LANGS) {
    applyTexts(id, await loadTexts(id))
    // a year holds every weekday in every month: 84 pairs of words once the numbers are off
    const words = Array.from({ length: 365 }, (_, i) => formatStamp(day(0, 1 + i)).replace(/\d+/g, ''))
    assert.equal(new Set(words).size, 84, id)
  }
  applyTexts('fr', await loadTexts('fr'))
  assert.match(formatDate(day(7, 1)), / 1er août 2001$/)
})
