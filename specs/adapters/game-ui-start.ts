// Executor for specs/game-ui-start.tsv: Start's footer (the publisher, Privacy, Cookies, Licences and Privacy
// settings, the version and build), the consent notice and its switches, the Licences page, the builds' no analytics address and
// the local almanac's copy it leaves out, each row a Playwright test of game/e2e/start-footer.spec.ts read from the same
// report as specs/game-ui.tsv; UI-642, UI-3415 and UI-3417 run once a screen size.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passed, passedEach } from './game-ui.ts'

export const rows: RowExecutors = { 'UI-640': passed, 'UI-641': passed, 'UI-642': passedEach, 'UI-643': passed, 'UI-644': passed, 'UI-645': passed, 'UI-651': passed, 'UI-3410': passed, 'UI-3415': passedEach, 'UI-3416': passed, 'UI-3417': passedEach, 'UI-3418': passed,
  // Start's footer at the screen's bottom on a short page, after the last career on a long one; one test a size and a case
  'UI-810': passedEach, 'UI-811': passedEach,
  // a career's Continue and Delete keys, Home's Careers key, the empty Start, New career's one colour (start-g286.spec.ts)
  'UI-2970': passedEach, 'UI-2971': passedEach, 'UI-2972': passedEach, 'UI-2973': passedEach,
  // the game's language: the device's language, the key's sheet and scramble, reduced motion and the layout (language.spec.ts)
  'UI-3419': passed, 'UI-3420': passed, 'UI-3421': passed, 'UI-3422': passed,
  // the match page and the intro in the game's language (language.spec.ts)
  'UI-3423': passed, 'UI-3424': passed,
  // Start's footer on one row on the phone, and the intro's language keys (start-footer.spec.ts, language.spec.ts)
  'UI-3425': passed, 'UI-3426': passed, 'UI-3427': passed,
  // the language's cookie, shared with the website (start-footer.spec.ts)
  'UI-3428': passed, 'UI-3433': passedEach,
  // a build with none of the build settings of game/README.md (start-footer.spec.ts)
  'UI-3434': passed,
  // Quick start under New career: the pre-match in one tap, the drafted squad and Result only (quick-start.spec.ts)
  'UI-3482': passed, 'UI-3483': passed,
  // How to play: the page from Start and from Home's foot, its sections, pictures and focus (how-to.spec.ts)
  'UI-3484': passed, 'UI-3485': passed, 'UI-3486': passed,
}
