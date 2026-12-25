// local-almanac.ts in the build that goes online (vite.config.ts): no copy of the local almanac and no flag to reach it.
import type { LOCAL_EN as COPY } from './local-almanac.ts'

export const LOCAL_COPY: boolean = false

export const LOCAL_EN: Partial<typeof COPY> = {}
