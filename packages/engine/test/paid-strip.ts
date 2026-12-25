// the world without what a loan's early end cost (`paidK` on its news item), which no draw or result reads, so golden.json
// still pins the results of the world without the amount; LOAN-038 pins the amount itself.
import type { World } from '../src/index.ts'

export function withoutLoanPaid(w: World): World {
  if (!w.news) return w
  return { ...w, news: w.news.map(({ paidK: _, ...item }) => item) }
}
