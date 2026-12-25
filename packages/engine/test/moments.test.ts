// the season's moments of the user's club (specs/moments.tsv); the rows are in moments-rows.ts.
import { test } from 'node:test'

import { mom001, mom002, mom003, mom004, mom005, mom006, mom007, mom008, mom009, mom010 } from './moments-rows.ts'

test('MOM-001: the title once no other club can reach the user\'s points, before the last matchday', mom001)
test('MOM-002: no title while the second can still tie on points; the real table gives it at matchday 38', mom002)
test('MOM-003: promotion from a Liga Secunda once the worst place is within WM127.moves', mom003)
test('MOM-004: relegation from a Liga Prima once the best place is among the last WM127.moves', mom004)
test('MOM-005: leaving the world from a Liga Secunda; no promotion or relegation without Liga Secunda, no place in a one-league world', mom005)
test('MOM-006: a continental place with its cup open, then Calix Victorum', mom006)
test('MOM-007: Calix Bellatorum when Calix Victorum is out of reach', mom007)
test('MOM-008: a cup won on its final\'s date, not before; a final lost is none', mom008)
test('MOM-009: no moment without a club, and none before matchday 1', mom009)
test('MOM-010: over a played season, one moment event on the matchday that decides it, and the career\'s moments equal to them', mom010)
