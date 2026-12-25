// the consent notice, a blocking dialog centred over a dark layer on every screen from Start on. All accepts analytics and counts
// today's open; Only technical declines and stops counting. Opened again from Privacy settings it says whether analytics are on or
// off and gives the focus back there when it closes. The intro before Start does not show it.
import { useEffect, useRef } from 'react'

import wordmark from '../assets/marks/game-wordmark.svg'
import { accept, consent, decline } from '../app/count.ts'
import { COOKIES_URL, PRIVACY_URL } from '../app/publisher.ts'
import { t } from '../i18n/t.ts'
import { useNotice } from '../stores/notice.ts'
import { APP, ONLINE } from '../worker/release.ts'
import { OutLink } from './OutLink.tsx'

export function ConsentNotice() {
  const open = useNotice((s) => s.open)
  const returnTo = useNotice((s) => s.returnTo)
  const plate = useRef<HTMLDivElement>(null)

  // block the page under the dialog, keep its scroll where it was, focus the plate and keep the focus inside it.
  useEffect(() => {
    if (!open) return
    const root = plate.current
    if (!root) return
    const html = document.documentElement
    const body = document.body
    const prevHtmlOverflow = html.style.overflow
    const prevBodyOverflow = body.style.overflow
    const prevBodyPadding = body.style.paddingRight
    const scrollbar = window.innerWidth - html.clientWidth
    html.style.overflow = 'hidden'
    body.style.overflow = 'hidden'
    if (scrollbar > 0) body.style.paddingRight = `${scrollbar}px`
    root.focus()
    const focusables = (): HTMLElement[] => [...root.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])')]
      .filter((el) => el.tabIndex >= 0 && el.getClientRects().length > 0)
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return
      const list = focusables()
      if (list.length === 0) { e.preventDefault(); root.focus(); return }
      const first = list[0]!, last = list[list.length - 1]!
      const active = document.activeElement
      if (e.shiftKey) {
        if (active === root || active === first || !root.contains(active)) { e.preventDefault(); last.focus() }
      } else if (active === root || active === last || !root.contains(active)) {
        e.preventDefault(); first.focus()
      }
    }
    const onFocusIn = (e: FocusEvent) => { if (!root.contains(e.target as Node)) root.focus() }
    document.addEventListener('keydown', onKey, true)
    document.addEventListener('focusin', onFocusIn)
    return () => {
      document.removeEventListener('keydown', onKey, true)
      document.removeEventListener('focusin', onFocusIn)
      html.style.overflow = prevHtmlOverflow
      body.style.overflow = prevBodyOverflow
      body.style.paddingRight = prevBodyPadding
      if (returnTo?.isConnected) returnTo.focus()
    }
  }, [open, returnTo])

  // a choice made outside the game (the website on the same cookie) closes a dialog that was open without one, or whose choice
  // changed, when the page becomes visible again.
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return
      const now = consent()
      // an All chosen on the website turns the beacon on too, for a page already open
      if (now === 'accepted' && ONLINE) void import('../app/analytics.ts').then((m) => m.startAnalytics())
      const state = useNotice.getState()
      if (!state.open) return
      if (now !== null && now !== state.choiceAtOpen) state.setOpen(false)
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

  if (!open) return null
  const choice = consent()
  const close = () => useNotice.getState().setOpen(false)
  const onAccept = () => {
    close()
    void accept()
    // the analytics script loads only in the online web build on its origin, and startAnalytics checks the accepted choice
    if (ONLINE) void import('../app/analytics.ts').then((m) => m.startAnalytics())
  }
  const onDecline = () => {
    close()
    decline()
  }
  return (
    <div className="notice-layer" data-testid="notice-layer">
      <div
        ref={plate} role="dialog" aria-modal="true" aria-labelledby="notice-title" aria-describedby="notice-text"
        className="notice-plate" data-testid="notice" tabIndex={-1}
      >
        <div className="notice-head">
          <img src={wordmark} alt={t('app.title')} className="notice-wordmark" data-testid="notice-wordmark" />
        </div>
        <div className="notice-body" data-testid="notice-body">
          <h2 id="notice-title" className="notice-title" data-testid="notice-title">{t('notice.title')}</h2>
          <p id="notice-text" data-testid="notice-text">{t(APP ? 'notice.text.app' : 'notice.text')}</p>
          {choice !== null && <p className="notice-state" data-testid="notice-state">{t(choice === 'accepted' ? 'notice.on' : 'notice.off')}</p>}
          <ul className="notice-kinds">
            <li data-testid="notice-technical">
              <b>{t('notice.technical')}</b>
              <span className="notice-tag notice-tag-on" data-testid="notice-technical-tag">{t('notice.technical.tag')}</span>
              <p data-testid="notice-technical-desc">{t('notice.technical.desc')}</p>
            </li>
            <li data-testid="notice-analytics">
              <b>{t('notice.analytics')}</b>
              <span className="notice-tag" data-testid="notice-analytics-tag">{t('notice.analytics.tag')}</span>
              <p data-testid="notice-analytics-desc">{t('notice.analytics.desc')}</p>
            </li>
          </ul>
          {(PRIVACY_URL !== '' || COOKIES_URL !== '') && (
            <p className="notice-links">
              {PRIVACY_URL !== '' && <OutLink href={PRIVACY_URL} id="notice-privacy">{t('notice.privacy')}</OutLink>}
              {COOKIES_URL !== '' && <OutLink href={COOKIES_URL} id="notice-cookies">{t('notice.cookies')}</OutLink>}
            </p>
          )}
        </div>
        <div className="notice-keys">
          <button type="button" className="btn notice-key" data-testid="btn-notice-decline" onClick={onDecline}>{t('notice.decline')}</button>
          <button type="button" className="btn btn-primary notice-key" data-testid="btn-notice-accept" onClick={onAccept}>{t('notice.accept')}</button>
        </div>
      </div>
    </div>
  )
}
