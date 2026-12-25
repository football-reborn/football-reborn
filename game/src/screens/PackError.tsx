// PackError (runtime-design §12.1, UI-002): a missing or invalid runtime pack, reachable from boot, naming `make runtime-pack`.
import { ScreenFrame } from '../components/ScreenFrame.tsx'
import type { Key } from '../i18n/en.ts'
import { t } from '../i18n/t.ts'
import { useSession } from '../stores/session.ts'

export function PackError() {
  const error = useSession((s) => s.packError)
  const reason = t(`pack.${error?.reason === 'invalid' ? 'invalid' : 'unreadable'}` as Key)
  const [before, after] = t('pack-error.body', { reason, command: '\u0000' }).split('\u0000')
  return (
    <ScreenFrame name="pack-error" title={t('pack-error.title')} names={false}>
      <div className="panel panel-need flex flex-col gap-4">
        <p className="m-0" data-testid="pack-error-body">{before}<code className="t-data text-accent">{t('pack-error.command')}</code>{after}</p>
        <div className="flex justify-end"><button type="button" className="btn btn-primary" data-testid="btn-reload" onClick={() => location.reload()}>{t('pack-error.reload')}</button></div>
      </div>
    </ScreenFrame>
  )
}
