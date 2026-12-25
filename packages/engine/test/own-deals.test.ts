// the user's club's deals since the last league matchday played (NWS-036) and all its deals of the season (NWS-037),
// the rows of own-deals-rows.ts.
import { test } from 'node:test'

import { nws036, nws037 } from './own-deals-rows.ts'

test('NWS-036: ownDeals lists the user\'s club\'s deals since the last league matchday played, newest first, each with the clone\'s role', nws036)
test('NWS-037: negotiations.completed lists all the user\'s club\'s deals of the season, newest first, a superset of ownDeals', nws037)
