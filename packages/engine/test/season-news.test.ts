// WM-113: the ended season's news out of the world at the rollover, its moves kept in World.transfers; the rows of
// season-news-rows.ts, which specs/adapters/news.ts and specs/adapters/save.ts run too.
import { test } from 'node:test'

import { nws030, nws031, nws032, nws033, nws034, sav018 } from './season-news-rows.ts'

test('NWS-030: after every command the world holds no news item of an earlier season', nws030)
test('NWS-031: the transfers hold every move of the ended seasons, oldest first, and nothing else', nws031)
test('NWS-032: each issue\'s record fees are those of every purchase of the career before them', nws032)
test('NWS-033: every transfer item of an issue names the clone it was published for, before and after a trim', nws033)
test('NWS-034: the card lists every move of a clone, oldest first', nws034)
test('SAV-018: the validator refuses a broken transfers record with its code', sav018)
