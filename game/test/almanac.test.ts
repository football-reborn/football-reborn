// New Career's almanacs (specs/protocol.tsv PRT-021…PRT-028 and PRT-034, PRT-035; PRT-041): the list, its labels and the blocklist,
// the download at the latest release's commit, each refusal with its reason, the career's record, each almanac's version and
// description, the release checks asked at every opening; GitHub's answers recorded, no network.
import { test } from 'node:test'

import { prt021, prt022, prt023, prt024, prt025, prt026, prt027, prt028, prt034, prt035, prt041 } from './almanac-rows.ts'

test('PRT-021: the list holds the official almanac first, then GitHub\'s search by stars less the blocklist, the official repository and those with no release, one search per opening', prt021)
test('PRT-022: with no network or a refused search the list holds the official almanac alone and says why', prt022)
test('PRT-023: a build with a local almanac lists it second; a build without neither lists nor fetches it', prt023)
test('PRT-024: a community almanac is downloaded at its latest release\'s commit, checked, and a career on it records repo, commit, fingerprint and version', { timeout: 600_000 }, prt024)
test('PRT-025: a broken or unreachable almanac is refused with its reason and first problem, and the official almanac stays in force', { timeout: 300_000 }, prt025)
test('PRT-026: a career on the official almanac records the pin\'s repo, commit, fingerprint, version and description', prt026)
test('PRT-027: each listed almanac shows its latest release\'s name or tag and its manifest\'s description, else GitHub\'s; asked at every opening', prt027)
test('PRT-028: the choice asks the latest release fresh, refuses one gone since the list as no-release, and downloads at its tag\'s commit', prt028)
test('PRT-034: a release published after the kept check shows at the next opening, the kept ETag is sent and a 304 reuses the kept release', prt034)
test('PRT-035: with no network, a refusal or the limit spent, the kept check shows', prt035)
test('PRT-041: the local almanac kept as the last choice reads as the official almanac in the build that goes online', prt041)
