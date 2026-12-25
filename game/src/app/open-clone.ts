// a clone's name on a screen opens his card, or his record when he has retired. The card's query answers only for a clone still at
// work, so the read is awaited first; a navigation move meanwhile means the tap was for another screen.
import { useCard, useNav } from './screens.ts'
import { useCareer } from '../stores/career.ts'
import { useSquad } from '../stores/squad.ts'
import { EngineError } from '../worker/client.ts'

export async function openClone(cloneId: number): Promise<boolean> {
  const move = useNav.getState().move.n
  const version = useCareer.getState().career?.version ?? 0
  try {
    await useSquad.getState().refresh(cloneId, version)
    if (useNav.getState().move.n !== move) return false
    useCard.getState().open(cloneId)
    return true
  } catch (e) {
    if (useNav.getState().move.n !== move) return false
    if (e instanceof EngineError && e.error.reason === 'unknown-clone') {
      useNav.getState().push({ name: 'almanac-clone', cloneId })
    }
    return false
  }
}
