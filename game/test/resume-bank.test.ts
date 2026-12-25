// a career resumes on its own DNA bank (specs/protocol.tsv PRT-029…PRT-033), through resume-bank-rows.ts; PRT-040; PRT-042.
import { test } from 'node:test'

import { localAlmanacCareer, prt029, prt030, prt031, prt032, prt033, prt040, prt042 } from './resume-bank-rows.ts'

test('PRT-029: a career on a community bank, the page reloaded, is listed with its bank and resumes on it from the device with no download', { timeout: 600_000 }, prt029)
test('PRT-030: a career on the official bank resumes on it after a community bank was chosen for another career', { timeout: 600_000 }, prt030)
test('PRT-031: a bank missing on the device is asked for and downloaded, or refused with the reason; the career stays listed and can be deleted', { timeout: 600_000 }, prt031)
test('PRT-033: a career on a community bank too small for the four-league world resumes from the device on the world it was played on', { timeout: 600_000 }, prt033)
test('PRT-032: no text about the bank a career is grown from says almanac, and the texts on another bank are gone', prt032)
test('PRT-040: a career resumes on its own release when its bank has published a newer one, from the device or downloaded at its commit', { timeout: 600_000 }, prt040)
test('PRT-042: a career begun on any earlier official release resumes on the shipped one, with nothing asked of GitHub', { timeout: 600_000 }, prt042)
test('a career saved on the local almanac resumes where it is served and is refused almanac/local where it is not', { timeout: 600_000 }, localAlmanacCareer)
