// the pages the build emits carry no comment (game/build-tools/public-pages.ts): HTML comments dropped, inline styles and classic
// or module scripts printed again with no comment, strings, regular expressions and the pages' global names kept, and a script of
// another type or with no body left as it is.
import assert from 'node:assert/strict'
import test from 'node:test'

import { withoutComments } from '../build-tools/public-pages.ts'

const PAGE = `<!doctype html>
<html>
<head>
<!-- G49: the frame's notes, WM-197 -->
<style>
/* DEC-62: the grey clones */
.pitch { color: red; } /* trailing note */
</style>
<script type="application/json" id="seed">{"note": "/* kept */"}</script>
<script src="/x.js"></script>
</head>
<body>
<script>
// G16ac: how far the page may play
var frGlobal = { /** Where the page stands */ step: 1, path: "a/*b*/c", url: "https://example.org//x", re: /\\/\\*/ }
function frPlay(n) { return n + 1 } // the next step
</script>
<script type="module">
/* G45 */ export const done = true
</script>
</body>
</html>
`

test('a page leaves its HTML, style and script comments behind and keeps its strings, expressions and names', async () => {
  const out = await withoutComments(PAGE, 'page.html')
  for (const note of ['G49', 'WM-197', 'DEC-62', 'trailing note', 'G16ac', 'Where the page stands', 'the next step', 'G45', '<!--']) {
    assert.ok(!out.includes(note), `${note} is left in ${out}`)
  }
  for (const kept of ['"a/*b*/c"', '"https://example.org//x"', '/\\/\\*/', 'frGlobal', 'function frPlay(n)', 'export const done', '.pitch{color:red}']) {
    assert.ok(out.includes(kept), `${kept} is missing from ${out}`)
  }
  assert.ok(out.includes('<script type="application/json" id="seed">{"note": "/* kept */"}</script>'), 'the JSON script is kept as it is')
  assert.ok(out.includes('<script src="/x.js"></script>'), 'a script with no body is kept as it is')
  assert.ok(out.startsWith('<!doctype html>'), 'the doctype is kept')
})

test('the page that comes out runs as the one that went in', async () => {
  const script = await withoutComments('<script>\n// a note\nvar n = 2 /* two */ * 3\n</script>', 'run.html')
  const body = /<script>([\s\S]*)<\/script>/.exec(script)![1]
  assert.equal(new Function(`${body}; return n`)(), 6)
})
