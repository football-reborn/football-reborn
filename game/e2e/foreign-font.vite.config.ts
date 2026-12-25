// UI-644: the game's own Vite config with one page loading Google Fonts' stylesheet, a build that must fail.
import { defineConfig, mergeConfig, type UserConfigFnObject } from 'vite'

import base from '../vite.config.ts'

export default defineConfig((env) => mergeConfig((base as UserConfigFnObject)(env), {
  plugins: [{
    name: 'e2e-foreign-font',
    transformIndexHtml: (html: string) => html.replace('</head>', '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Saira">\n</head>'),
  }],
}))
