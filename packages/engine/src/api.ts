// The command entry point (runtime-design §8.1, §8.3, §8.4): validate first, so a rejection returns
// before any write; an accepted command is applied whole, journaled as a copy and bumps the version.
// WM-259: a command marked autopilot runs with Session.autopilot set, opens the run's report on `start`,
// and an unmarked window day, match or followed match of the user's deletes it; WM-259: not while a simulation is open.
import { keepUserLineup, validateCommand } from './commands.ts'
import { openReport } from './manager-report.ts'
import { afterCommand } from './press.ts'
import type { AutopilotMark, Command, CommandResult, Session } from './types.ts'

export { SQUAD_SORT_KEYS, runQuery, type MarketFilter, type Query, type QueryResult, type QueryView, type SquadFilter, type SquadSort, type SquadSortKey } from './queries.ts'

/** WM-259: the unmarked commands the user plays himself, which end the manager's report. */
const USER_PLAYS = new Set<Command['type']>(['advance-window-day', 'play-matchday', 'play-cup-day', 'open-match', 'play-friendly'])

export function applyCommand(session: Session, cmd: Command): CommandResult {
  const mark = cmd && typeof cmd === 'object' ? (cmd as { autopilot?: AutopilotMark }).autopilot : undefined
  const marked = mark !== undefined
  const had = session.autopilot === true
  if (marked) session.autopilot = true
  try {
    const v = validateCommand(session, cmd)
    if ('code' in v) return { ok: false, rejection: v }
    if (mark === 'start') openReport(session.world)
    else if (!marked && USER_PLAYS.has(cmd.type) && !session.world.simulation) delete session.world.managerReport
    const before = { ...session.world.phase }
    const events = v.plan()
    keepUserLineup(session)   // WM-24: the user's eleven, bench, captains and takers always full
    afterCommand(session, before, events)   // the newspaper's facts and the issue the command publishes
    session.journal.push(JSON.parse(JSON.stringify(cmd)) as Command)
    session.version++
    return { ok: true, events }
  } finally {
    if (marked && !had) delete session.autopilot
  }
}
