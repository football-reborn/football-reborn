// WM-313; UMG-034…UMG-040: the four lineup policies, from lineup-policy-rows.ts.
import { test } from 'node:test'

import * as rows from './lineup-policy-rows.ts'

test('UMG-034: a tired better clone plays under best and balanced and rests under turnover', { timeout: 120_000 }, rows.umg034)
test('UMG-035: a clone with no start displaces an equal one with many starts under turnover', { timeout: 120_000 }, rows.umg035)
test('UMG-036: a younger clone a little weaker starts under youth alone, a much weaker one does not', { timeout: 120_000 }, rows.umg036)
test('UMG-037: rotation without a policy reads as best or balanced, a policy decides over it, and four names are policies', { timeout: 120_000 }, rows.umg037)
test('UMG-038: delegate stores the policy, the save and the next kick-off keep it, and switching off leaves it', { timeout: 120_000 }, rows.umg038)
test('UMG-039: a simulation\'s policy holds for the run only, and auto-pick stores the policy it uses', { timeout: 120_000 }, rows.umg039)
test('UMG-040: an unknown policy, or one on another part or a switch off, is refused, and a save holds the four alone', { timeout: 120_000 }, rows.umg040)
