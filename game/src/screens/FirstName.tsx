// Page 151, Choose your name (WM-233; the start mockup): the clone of the chosen coach carries his code; the First name field holds
// the drawn first name, Another name draws the next, a typed one replaces it. An invalid name shows its reason on one line and
// disables Draw the world, which opens the draw. For the next manager after the user's retired (`next`), the clone takes the next
// generation of his DNA (WM-146), the names are drawn in the season of the pick, and Appoint sends choose-coach and returns to
// Home, the season moving again.
import { useNav } from '../app/screens.ts'
import { firstNameProblem } from '../app/first-name.ts'
import { ScreenFrame } from '../components/ScreenFrame.tsx'
import { Terminal } from '../components/Terminal.tsx'
import { fact, facts, gap, header, story } from '../components/terminal.ts'
import type { Key } from '../i18n/en.ts'
import { formatStamp, summerDayDate, t } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import { nextFirstNameOf, useNextManager } from '../stores/next-manager.ts'
import { firstNameOf, useSession } from '../stores/session.ts'
import { phaseDate } from '../app/phase.ts'

export function FirstName({ next = false }: { next?: boolean }) {
  const session = useSession()
  const picking = useNextManager()
  const career = useCareer((c) => c.career)
  const busy = useCareer((c) => c.busy)
  const nav = useNav()
  const s = next
    ? { coaches: picking.coaches, coachId: picking.coachId, nameDraw: picking.nameDraw, name: nextFirstNameOf(picking), typeName: picking.typeName, anotherName: picking.anotherName }
    : { coaches: session.coaches, coachId: session.coachId, nameDraw: session.nameDraw, name: firstNameOf(session), typeName: session.typeName, anotherName: session.anotherName }
  const coach = s.coaches?.coaches.find((c) => c.coachId === s.coachId) ?? null
  if (!coach) return null
  const code = coach.dnaCode, name = s.name
  const generation = next ? s.nameDraw?.generation ?? null : 1
  const tag = `${code}-${generation ?? ''}`
  const problem = s.nameDraw ? firstNameProblem(name) : 'length'
  const date = next && career ? phaseDate(career) ?? summerDayDate(career.season, 1) : summerDayDate(1, 1)
  const page = [header(151, formatStamp(date)),
    ...story(t('name.story', { coach: coach.knownAs, code })), gap(),
    ...facts(t('name.fact.code'), t('name.fact.code-text', { code, coach: coach.knownAs }), 12),
    fact(t('name.fact.generation'), next ? t('name.fact.generation-next', { generation: generation ?? '' }) : t('name.fact.generation-text'), 12)]
  // Appoint sends choose-coach; once the engine takes it Home opens, the decision gone
  const appoint = async () => { if (await picking.appoint()) nav.reset({ name: 'home' }) }
  const foot = (
    <>
      <p className="m-0 flex-1" data-testid="name-foot">{t('name.foot', { name: `${name} ${tag}`, coach: coach.knownAs })}</p>
      {next
        ? <button type="button" className="btn btn-primary" data-testid="btn-appoint" disabled={problem !== null || busy || generation === null} onClick={() => void appoint()}>{t('name.appoint')}</button>
        : <button type="button" className="btn btn-primary" data-testid="btn-draw-world" disabled={problem !== null} onClick={() => nav.push({ name: 'draw' })}>{t('name.draw-world')}</button>}
    </>
  )
  return (
    <ScreenFrame name="first-name" title={t('name.title')} onBack={nav.back} foot={foot}>
      <Terminal page={151} rows={page} />
      <label className="mt-4 flex flex-col gap-1">
        <span className="t-label text-muted">{t('name.field')}</span>
        <span className="flex items-center gap-3">
          <input
            className="field flex-1" data-testid="input-first-name" value={name} maxLength={40} aria-invalid={problem !== null}
            aria-describedby="first-name-problem" onChange={(e) => s.typeName(e.target.value)}
          />
          <span className="t-data" data-testid="name-tag">{tag}</span>
        </span>
      </label>
      <p id="first-name-problem" className="m-0 min-h-6 text-danger" data-testid="msg-first-name">{problem && s.nameDraw ? t(`name.error.${problem}` as Key) : ''}</p>
      <button type="button" className="btn-text" data-testid="btn-another-name" onClick={() => void s.anotherName()}>{t('name.another')}</button>
    </ScreenFrame>
  )
}
