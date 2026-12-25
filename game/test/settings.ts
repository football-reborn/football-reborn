// The e2e suite's build settings (game/test/settings.env), parsed as a process environment. Importing this module first also
// gives the game's modules (src/app/settings.ts) the settings as __GAME_SETTINGS__.
import fs from 'node:fs'
import { parseEnv } from 'node:util'

import { readSettings } from '../build-tools/settings.ts'

export const TEST_ENV: NodeJS.ProcessEnv = parseEnv(fs.readFileSync(new URL('./settings.env', import.meta.url), 'utf8'))

const globals = globalThis as Record<string, unknown>
globals.__GAME_SETTINGS__ = readSettings(TEST_ENV)
