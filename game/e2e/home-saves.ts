// a career on seed e2e-1, the suggested club of a Liga Prima side in a continental cup, played by the engine in Node under the AI
// rule (WM-114) to the matchday before a cup match is drawn with an opponent (matchday 2, before the winter window), and saved as
// the game saves it. The Home's browser tests (UI-2961…UI-2964) resume it to check the next match named once, the summary panel's
// place, the manager card's values and the Simulate sheet's lines. One play serves every spec of a run: Playwright's single worker
// keeps the module, and so the promise.
import {
  applyCommand, harnessAnswer, nextStep, passDeadline, runQuery, todaysFriendly,
  type CareerView, type Command, type Session,
} from '../../packages/engine/src/index.ts'
import { careerOn } from './boards-saves.ts'
import { save, type Saved } from './season-saves.ts'

/** A save on a matchday whose career view holds the user's next cup match with its opponent drawn. */
export interface CupSave extends Saved {
  matchday: number
  userClubId: number
}

function apply(s: Session, cmd: Command): void {
  const r = applyCommand(s, cmd)
  if (!r.ok) throw new Error(`${cmd.type} rejected: ${r.rejection.code}`)
}

async function play(): Promise<CupSave> {
  const { s, start, fingerprint } = careerOn('e2e-1')
  s.harness = { userAi: true }   // WM-114: the user's club under the AI rule
  apply(s, { type: 'auto-complete-draft' })
  const w = s.world
  for (;;) {
    const phase = w.phase
    if (phase.kind === 'season-end') throw new Error('season 1 ended before a matchday with a cup match waiting')
    if (phase.kind === 'matchday' && phase.next >= 2) {
      const view = runQuery(s, { type: 'career' }) as CareerView
      if (view.nextCup !== null && view.nextCup.opponentId !== null) break
    }
    const step = nextStep(s, 'season-end')
    if ('stop' in step && step.stop !== 'decision') { if ((w.phase.kind as string) === 'season-end') continue; throw new Error(`stopped: ${step.stop}`) }
    if ('stop' in step && passDeadline(s)) continue
    const cmd = 'stop' in step ? harnessAnswer(s) : step
    if (cmd.type === 'advance-window-day' && todaysFriendly(w)) apply(s, { type: 'play-friendly' })
    apply(s, cmd)
  }
  const phase = s.world.phase
  if (phase.kind !== 'matchday') throw new Error('not on a matchday')
  delete s.harness
  const saved = await save(s, 'career-1101', start, fingerprint)
  return { ...saved, matchday: phase.next, userClubId: s.world.userClubId! }
}

let played: Promise<CupSave> | null = null
/** The career's cup save, played once a run. */
export const cupSave = (): Promise<CupSave> => (played ??= play())
