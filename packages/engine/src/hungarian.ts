// Optimal assignment by the Hungarian method (O(rows² × cols)), maximising the total value. Rows are
// slots, columns candidates; rows ≤ cols. The result depends only on the matrix, so equal values
// resolve the same way on every run (WM-24).
export function solveAssignment(value: Float64Array, rows: number, cols: number): Int32Array {
  if (rows > cols) throw new Error(`solveAssignment needs rows ≤ cols, got ${rows} × ${cols}`)
  const u = new Float64Array(rows + 1), v = new Float64Array(cols + 1)
  const p = new Int32Array(cols + 1), way = new Int32Array(cols + 1)
  const minv = new Float64Array(cols + 1), used = new Uint8Array(cols + 1)
  for (let i = 1; i <= rows; i++) {
    p[0] = i
    let j0 = 0
    minv.fill(Infinity)
    used.fill(0)
    do {
      used[j0] = 1
      const i0 = p[j0]
      let delta = Infinity, j1 = 0
      for (let j = 1; j <= cols; j++) {
        if (used[j]) continue
        const cur = -value[(i0 - 1) * cols + (j - 1)] - u[i0] - v[j]
        if (cur < minv[j]) { minv[j] = cur; way[j] = j0 }
        if (minv[j] < delta) { delta = minv[j]; j1 = j }
      }
      for (let j = 0; j <= cols; j++) {
        if (used[j]) { u[p[j]] += delta; v[j] -= delta } else minv[j] -= delta
      }
      j0 = j1
    } while (p[j0] !== 0)
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1 } while (j0)
  }
  const out = new Int32Array(rows).fill(-1)
  for (let j = 1; j <= cols; j++) if (p[j]) out[p[j] - 1] = j - 1
  return out
}
