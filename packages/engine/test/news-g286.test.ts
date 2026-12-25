// the newspaper's table before the season's first matchday and its issue numbers (NWS-038, NWS-039),
// the rows of news-g286-rows.ts.
import { test } from 'node:test'

import { nws038, nws039 } from './news-g286-rows.ts'

test('NWS-038: the newspaper table is the standings after the last matchday played, season 1\'s final table before season 2\'s first matchday, with tableSeason', nws038)
test('NWS-039: the season\'s stored issues are numbered from 1 in the order they came out, season 1\'s draft issue being issue 1', nws039)
