// SliderControl (WM-53): one of the five sliders as five steps, 1 to 5 with 3 neutral, the ends named, and the effect of the step
// chosen in a sentence from the catalogue (WM-55, WM-207). The sentence shows on the slider last tapped alone.
import type { Key } from '../i18n/en.ts'
import { t } from '../i18n/t.ts'
import type { SliderLevel, Tactics } from '../worker/protocol.ts'

const LEVELS: readonly SliderLevel[] = [1, 2, 3, 4, 5]
/** The catalogue's effect band of a step: below neutral, neutral, above. */
export const bandOf = (level: number): 'low' | 'mid' | 'high' => (level < 3 ? 'low' : level > 3 ? 'high' : 'mid')
export const effectKey = (key: keyof Tactics, level: number): Key => `tactics.effect.${key}.${bandOf(level)}` as Key

export function SliderControl({ id, value, onChange, effect = true, onTap, disabled = false }: {
  id: keyof Tactics; value: SliderLevel; onChange: (level: SliderLevel) => void; effect?: boolean; onTap?: () => void; disabled?: boolean
}) {
  const name = t(`tactics.slider.${id}` as Key)
  return (
    <div className="flex flex-col gap-1" data-testid={`slider-${id}`} data-value={value}>
      <span className="t-label text-muted" id={`slider-${id}-name`}>{name}</span>
      <div className="slider" role="group" aria-labelledby={`slider-${id}-name`}>
        {LEVELS.map((l) => (
          <button
            key={l} type="button" className="btn chip slider-step" data-testid={`btn-slider-${id}-${l}`} aria-pressed={value === l} disabled={disabled}
            aria-label={t('tactics.slider-step', { slider: name, level: l })} onClick={() => { onTap?.(); if (l !== value) onChange(l) }}
          >{l}</button>
        ))}
      </div>
      <span className="flex justify-between t-label text-muted slider-end" aria-hidden="true">
        <span>{t(`tactics.low.${id}` as Key)}</span><span>{t(`tactics.high.${id}` as Key)}</span>
      </span>
      {effect && <p className="m-0 t-label slider-effect" data-testid={`slider-effect-${id}`}>{t(effectKey(id, value))}</p>}
    </div>
  )
}
