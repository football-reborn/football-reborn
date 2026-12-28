// G374: the accessible name of a clone's row holds every text it shows, starts with the clone's name, and names its figures;
// a control's name starts with the text it shows.
import assert from 'node:assert/strict'
import test from 'node:test'

import { cloneRowLabel, withShown } from '../src/i18n/row-label.ts'

test('withShown keeps a label that starts with the text shown and prefixes one that does not', () => {
  assert.equal(withShown('Pick', 'Pick Éric LNI'), 'Pick Éric LNI')
  assert.equal(withShown('Next season', 'Next season, make an offer'), 'Next season, make an offer')
  assert.equal(withShown('Clones', 'Showing the clones’ names; switch to the legends’ names'), 'Clones, Showing the clones’ names; switch to the legends’ names')
  assert.equal(withShown('Off', 'Let your manager pick before every match'), 'Off, Let your manager pick before every match')
  assert.equal(withShown('  GK  ', 'gk, Goalkeeping'), 'gk, Goalkeeping')
  assert.equal(withShown('', 'Anything'), 'Anything')
})

test('cloneRowLabel names every figure and mark of a clone row, after his name', () => {
  assert.equal(cloneRowLabel({
    names: ['Éric LNI-1'], shirt: 10, position: 'CDM', age: 25,
    categories: [
      { category: 'technical', value: '5.0' }, { category: 'physical', value: '4.5' }, { category: 'mental', value: '5.5' },
      { category: 'tactical', value: '5.0' }, { category: 'goalkeeping', value: '0.5' },
    ],
    condition: 97, club: 'Arvaria Luporum', value: '15.8M', marks: ['For sale'],
  }), 'Éric LNI-1, 10, CDM, Age 25, Technical 5.0, Physical 4.5, Mental 5.5, Tactical 5.0, Goalkeeping 0.5, Condition 97, Arvaria Luporum, Value 15.8M, For sale')
})

test('cloneRowLabel keeps both names of the draft and names a contract row\'s figures', () => {
  assert.equal(cloneRowLabel({
    names: ['Dosseva ’93', 'Kofi DSV-1', 'Goalkeepers full: 3 of 3 picked'], position: 'GK', age: 21,
    categories: [{ category: 'goalkeeping', value: '5.5' }],
  }), 'Dosseva ’93, Kofi DSV-1, Goalkeepers full: 3 of 3 picked, GK, Age 21, Goalkeeping 5.5')
  assert.equal(cloneRowLabel({
    names: ['Kofi DSV-1'], shirt: 1, position: 'GK', age: 21,
    contract: [{ label: 'Value', value: '4.2M' }, { label: 'Wage', value: '1.0M' }, { label: 'Contract ends', value: '30 June 7865 · season 2' }],
    marks: ['Academy'],
  }), 'Kofi DSV-1, 1, GK, Age 21, Value 4.2M, Wage 1.0M, Contract ends 30 June 7865 · season 2, Academy')
})

test('cloneRowLabel leads with the place in a match changes row, then the name, fit, rating, condition and form', () => {
  assert.equal(cloneRowLabel({
    names: ['Éric LNI-1'], position: 'CDM', lead: 'position', fit: 'Natural', rating: '7.0', condition: 88,
    form: 'Form 7.0, rising', marks: ['×2', 'Yellow cards'],
  }), 'CDM, Éric LNI-1, Natural, Rating 7.0, Condition 88, Form 7.0, rising, ×2, Yellow cards')
})
