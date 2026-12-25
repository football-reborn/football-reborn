// whether the consent notice is open. It is drawn once at the app's root and stays over every screen until one of its keys is
// pressed; Start's Privacy settings opens it again, and gets the focus back when the dialog closes. A device with no choice opens
// it; a refusal, an acceptance or an old fr-count off true keeps it closed.
import { create } from 'zustand'

import { consent, type Consent } from '../app/count.ts'
import { ASKS_CONSENT } from '../app/publisher.ts'

interface NoticeState {
  open: boolean
  returnTo: HTMLElement | null
  /** the choice when the dialog opened; a different choice stored outside the game closes an open dialog on visibilitychange. */
  choiceAtOpen: Consent | null
  setOpen(open: boolean): void
  openNotice(returnTo?: HTMLElement | null): void
}

export const useNotice = create<NoticeState>((set) => ({
  open: ASKS_CONSENT && consent() === null,
  returnTo: null,
  choiceAtOpen: ASKS_CONSENT ? consent() : null,
  setOpen: (open) => set(open ? { open: true } : { open: false, returnTo: null, choiceAtOpen: null }),
  openNotice: (returnTo = null) => { if (ASKS_CONSENT) set({ open: true, returnTo, choiceAtOpen: consent() }) },
}))
