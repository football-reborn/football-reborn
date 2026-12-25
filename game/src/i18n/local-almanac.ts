// the copy of the local almanac, one a developer serves from a folder of their own (LOCAL_ALMANAC_DIR): its name on page 140, its
// label and note, and the refusal when a build serves none. Every build bundles this module but the one that goes online
// (isOnlineBuild, game/build-tools/origins.ts), which bundles local-almanac.online.ts in its place (vite.config.ts), so it holds none
// of these texts and none of their keys; scripts/check-public-build.sh fails on any of them in that build.
export const LOCAL_COPY: boolean = true

export const LOCAL_EN = {
  'almanacs.local-name': 'Local DNA bank',
  'almanacs.label.local': 'Local',
  'almanacs.local-note': 'Served by this computer from a folder.',
  'almanac.local': 'this build serves no local DNA bank.',
} as const
