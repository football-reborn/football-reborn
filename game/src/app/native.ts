// the Android app's native glue, loaded by a dynamic import only when the app build (APP) runs, so the web bundles carry no
// Capacitor code. The system Back button closes a history entry first (popups and the match use history entries), then goes back in
// the navigation stack, and otherwise minimizes the app.
import { App } from '@capacitor/app'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'

import { useNav } from './screens.ts'
import { useNotice } from '../stores/notice.ts'

/** what the system Back button does: history, the navigation stack, or minimize the app. While the consent dialog blocks the game,
 *  Back does nothing to the screens under it and leaves the app, as it does from Start. */
export function backStep(canGoBack: boolean, stackLength: number, noticeOpen = false): 'history' | 'screen' | 'minimize' {
  if (noticeOpen) return 'minimize'
  if (canGoBack) return 'history'
  if (stackLength > 1) return 'screen'
  return 'minimize'
}

/** listens to the system Back button and applies backStep. */
export function initNative(listener: Pick<typeof App, 'addListener'> = App): void {
  void listener.addListener('backButton', ({ canGoBack }) => {
    const step = backStep(canGoBack, useNav.getState().stack.length, useNotice.getState().open)
    if (step === 'history') history.back()
    else if (step === 'screen') useNav.getState().back()
    else void App.minimizeApp()
  })
}

/** bytes as base64, in chunks, since a call takes only so many arguments. */
export function toBase64(bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

/** a career's file through Android's share sheet, from the app's cache, since a WebView downloads no blob. Closing the sheet without
 *  choosing is no failure. */
export async function shareFile(name: string, bytes: Uint8Array): Promise<void> {
  const { uri } = await Filesystem.writeFile({ path: name, data: toBase64(bytes), directory: Directory.Cache })
  try {
    await Share.share({ title: name, files: [uri] })
  } catch (e) {
    if (!(e instanceof Error && /cancel/i.test(e.message))) throw e
  }
}
