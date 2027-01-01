// Loading (runtime-design §12.1): the pack's progress by stage while it loads, then "Creating the world" while new-career runs,
// or the quick start's line while it prepares the first match. Announced through the polite live region.
import { Spinner } from '../components/Spinner.tsx'
import { ScreenFrame } from '../components/ScreenFrame.tsx'
import type { Key } from '../i18n/en.ts'
import { t } from '../i18n/t.ts'
import { useSession } from '../stores/session.ts'

const STAGES = ['fetch', 'decompress', 'parse', 'index'] as const

export function Loading({ task, quick = false }: { task: 'pack' | 'world'; quick?: boolean }) {
  const stage = useSession((s) => s.stage)
  const ready = useSession((s) => s.boot === 'ready')
  const label = quick ? t('loading.quick') : task === 'world' ? t('loading.world') : t('loading.pack')
  const done = task === 'world' || ready ? STAGES.length : stage ? STAGES.indexOf(stage) : 0
  return (
    <ScreenFrame name="loading" title={t('loading.title')} names={false}>
      <div className="flex flex-col gap-4 py-8" role="status" aria-live="polite">
        <div className="flex items-center gap-4">
          <Spinner label={label} />
          <p className="m-0" data-testid="loading-task">{label}</p>
        </div>
        {task === 'pack' && (
          <>
            <div className="progress" aria-hidden="true"><div style={{ width: `${(100 * done) / STAGES.length}%` }} /></div>
            <p className="t-label m-0 text-muted" data-testid="loading-stage">{t(`loading.stage.${stage ?? 'fetch'}` as Key)}</p>
          </>
        )}
      </div>
    </ScreenFrame>
  )
}
