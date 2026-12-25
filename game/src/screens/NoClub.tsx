// The club tabs of a user without a club (WM-135): Squad, Tactics and Market have no club to show, so each says so and sends the
// user to the job offers on the Home; the tab bar stays.
import { useNav } from '../app/screens.ts'
import type { Key } from '../i18n/en.ts'
import { t } from '../i18n/t.ts'
import { ScreenFrame } from '../components/ScreenFrame.tsx'
import { TabBar } from '../components/TabBar.tsx'

export function NoClub({ tab }: { tab: 'squad' | 'tactics' | 'market' }) {
  const reset = useNav((n) => n.reset)
  return (
    <ScreenFrame name={tab} title={t(`${tab}.title` as Key)} tabs={<TabBar current={tab} />} wide>
      <section className="panel flex flex-col items-start gap-3" data-testid="no-club">
        <p className="m-0">{t('no-club.text')}</p>
        <button type="button" className="btn btn-primary" data-testid="btn-no-club-offers" onClick={() => reset({ name: 'home' })}>{t('no-club.offers')}</button>
      </section>
    </ScreenFrame>
  )
}
