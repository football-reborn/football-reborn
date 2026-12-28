// the device's saves and the desktop close (game/src/app/device-save.ts): persistStorage asks the browser to keep the game's
// storage, closeHandler saves and closes unless a followed match is open and not ended, when it returns the question's words, and
// startClose puts window.frClose on the desktop shells only.
import assert from 'node:assert/strict'
import test from 'node:test'

import { closeHandler, persistStorage, startClose, type CloseQuestion } from '../src/app/device-save.ts'
import { t } from '../src/i18n/t.ts'
import { useMatch } from '../src/stores/match.ts'

test('persistStorage asks the browser and answers null where it cannot be asked', async () => {
  let called = 0
  assert.equal(await persistStorage(undefined), null)
  assert.equal(await persistStorage({} as Pick<Navigator, 'storage'>), null)
  assert.equal(await persistStorage({ storage: {} as StorageManager }), null)
  assert.equal(await persistStorage({
    storage: { persist: async () => { called++; return true } } as unknown as StorageManager,
  }), true)
  assert.equal(called, 1)
  assert.equal(await persistStorage({
    storage: { persisted: async () => true, persist: async () => false } as unknown as StorageManager,
  }), true)
  assert.equal(await persistStorage({
    storage: { persisted: async () => false, persist: async () => true } as unknown as StorageManager,
  }), true)
  assert.equal(await persistStorage({
    storage: { persisted: async () => { throw new Error('no') } } as unknown as StorageManager,
  }), null)
})

test('closeHandler asks the question with a followed match open and not ended, and saves nothing then', async () => {
  let saves = 0
  const ask = closeHandler({ matchOpen: () => true, save: async () => { saves++ } })
  assert.deepEqual(await ask(), {
    title: t('close.title'), text: t('close.text'), stay: t('close.stay'), leave: t('close.leave'),
  })
  assert.equal(saves, 0)
})

test('closeHandler saves and lets the window close when no match is open, even if the save fails', async () => {
  let saves = 0
  const save = closeHandler({ matchOpen: () => false, save: async () => { saves++ } })
  assert.equal(await save(), null)
  assert.equal(saves, 1)
  const failing = closeHandler({ matchOpen: () => false, save: async () => { saves++; throw new Error('no worker') } })
  assert.equal(await failing(), null)
  assert.equal(saves, 2)
})

test('the match store counts a followed match open only while it has a view and has not ended', async () => {
  const before = useMatch.getState()
  let saves = 0
  try {
    useMatch.setState({ view: null, ended: null })
    assert.equal(await closeHandler({ save: async () => { saves++ } })(), null)
    useMatch.setState({ view: { minute: 10 } as never, ended: null })
    assert.deepEqual(await closeHandler({ save: async () => { saves++ } })(), {
      title: t('close.title'), text: t('close.text'), stay: t('close.stay'), leave: t('close.leave'),
    })
    useMatch.setState({ view: { minute: 90 } as never, ended: { kind: 'league', matchday: 1 } })
    assert.equal(await closeHandler({ save: async () => { saves++ } })(), null)
  } finally {
    useMatch.setState({ view: before.view, ended: before.ended })
  }
  assert.equal(saves, 2)
})

test('startClose sets window.frClose on the desktop shells only', async () => {
  for (const file of ['windows', 'deb', 'appimage'] as const) {
    const win: { frClose?: () => Promise<CloseQuestion | null> } = {}
    let saves = 0
    startClose({ file: () => file, window: win, matchOpen: () => false, save: async () => { saves++ } })
    assert.equal(typeof win.frClose, 'function', file)
    assert.equal(await win.frClose!(), null)
    assert.equal(saves, 1, file)
  }
  for (const file of ['android', null] as const) {
    const win: { frClose?: () => Promise<CloseQuestion | null> } = {}
    startClose({ file: () => file, window: win, matchOpen: () => false, save: async () => {} })
    assert.equal(win.frClose, undefined, String(file))
  }
})
