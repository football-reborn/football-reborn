// The How to play page, opened from Start and from Home's foot: the introduction and the two groups of closed sections. A tap
// on a section's summary opens it; its text, points and picture stay inside the screen's column. The page reads no career, so it
// opens the same before a career exists and during one.
import { useNav } from '../app/screens.ts'
import { HOW_TO_BOLD, HOW_TO_GROUPS, howToText } from '../app/how-to.ts'
import { HowToPicture } from '../components/HowToPicture.tsx'
import { ScreenFrame } from '../components/ScreenFrame.tsx'
import { t } from '../i18n/t.ts'

/** A how.* text with the terms howToText wraps drawn bold. */
function Rich({ text }: { text: string }) {
  const parts = text.split(HOW_TO_BOLD)
  return <>{parts.map((part, i) => (i % 2 === 1 ? <strong key={i}>{part}</strong> : part))}</>
}

export function HowTo() {
  const back = useNav((n) => n.back)
  return (
    <ScreenFrame name="how-to" title={t('how.title')} names={false} onBack={back}>
      <div className="how-to flex flex-col gap-4">
        <p className="how-intro m-0">{t('how.intro')}</p>
        {HOW_TO_GROUPS.map((group) => (
          <section key={group.id} className="how-group" aria-labelledby={`how-group-${group.id}`}>
            <h2 id={`how-group-${group.id}`} className="how-group-title t-label">{t(group.title)}</h2>
            {group.sections.map((section) => (
              <details key={section.id} className="how-section" data-testid={`how-${section.id}`}>
                <summary className="how-summary" data-testid={`how-${section.id}-summary`}>
                  <h3 className="how-summary-title m-0">{t(section.title)}</h3>
                  <span className="how-mark" aria-hidden="true" />
                </summary>
                <div className="how-body">
                  {section.text && <p className="how-text m-0"><Rich text={howToText(section.text)} /></p>}
                  {section.points && (
                    <ul className="how-points">
                      {section.points.map((key) => <li key={key}><Rich text={howToText(key)} /></li>)}
                    </ul>
                  )}
                  {section.picture && <HowToPicture id={section.picture} />}
                </div>
              </details>
            ))}
          </section>
        ))}
      </div>
    </ScreenFrame>
  )
}
