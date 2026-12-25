// the language key (runtime-design §12.4): the flag of the language in force with no plate, 44 × 44 px to the touch, its label the
// language's own name ("Language: English"). A tap opens a sheet of the languages (the ConfirmDialog pattern: a portal, Escape and
// a tap outside close it, the current row takes the focus and the key gets it back when it closes), each row its flag, its own name
// and a tick on the current one. Tapping another language loads its texts, closes the sheet, takes the screen's text before the
// re-render, which runs at once (flushSync), and morphs each changed text from the old to the new, as the name switch does
// (`app/names-switch.ts`), with no story row.
import { useEffect, useRef, useState } from 'react'
import { createPortal, flushSync } from 'react-dom'

import { begin, morphChanged, snapshot } from '../app/names-switch.ts'
import { LANGS, loadTexts, type Lang } from '../i18n/lang.ts'
import { t } from '../i18n/t.ts'
import { useLang } from '../stores/lang.ts'
import { Flag } from './Flag.tsx'
import { Icon } from './Icon.tsx'

export function LanguageKey() {
  const lang = useLang((s) => s.lang)
  const [open, setOpen] = useState(false)
  const key = useRef<HTMLButtonElement>(null)
  const currentRow = useRef<HTMLButtonElement>(null)
  const current = LANGS.find((l) => l.id === lang) ?? LANGS[0]
  useEffect(() => { if (open) currentRow.current?.focus() }, [open])
  const close = () => {
    setOpen(false)
    key.current?.focus()
  }
  const choose = async (next: Lang) => {
    if (next === lang) { close(); return }
    try {
      await loadTexts(next)
    } catch {
      return   // a chunk that cannot be loaded leaves the language as it is
    }
    flushSync(() => setOpen(false))
    key.current?.focus()
    const before = snapshot()
    begin()
    flushSync(() => { void useLang.getState().setLang(next) })
    morphChanged(before)
  }
  return (
    <>
      <button
        ref={key} type="button" data-testid="btn-language" aria-haspopup="dialog"
        className="lang-key"
        aria-label={t('lang.key-label', { language: current.name })}
        onClick={() => setOpen(true)}
      >
        <Flag lang={current.id} />
      </button>
      {open && createPortal(
        <div
          className="sheet-backdrop" onClick={close}
          onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); close() } }}
        >
          <div
            role="dialog" aria-modal="true" aria-labelledby="lang-title" className="sheet lang-sheet"
            data-testid="dialog-language" onClick={(e) => e.stopPropagation()}
          >
            <h2 id="lang-title" className="t-heading m-0 mb-3">{t('lang.title')}</h2>
            <div className="lang-list">
              {LANGS.map((l) => (
                <button
                  key={l.id} ref={l.id === lang ? currentRow : undefined} type="button" lang={l.id}
                  data-testid={`btn-lang-${l.id}`} aria-current={l.id === lang ? 'true' : undefined}
                  className="btn lang-row w-full" onClick={() => void choose(l.id)}
                >
                  <span className="flex items-center gap-2">
                    <Flag lang={l.id} />
                    <span>{l.name}</span>
                  </span>
                  {l.id === lang && <Icon name="tick" size={16} />}
                </button>
              ))}
            </div>
            <div className="sheet-foot mt-4 flex justify-end">
              <button type="button" className="btn btn-back" data-testid="btn-language-cancel" onClick={close}>{t('app.cancel')}</button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  )
}
