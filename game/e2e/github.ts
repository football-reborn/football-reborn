// GitHub as the game's e2e rows see it: the recorded search of game/test/fixtures/github-search.json, or no network, or a refused
// search; each community almanac's latest release and its manifest at the release's tag, from
// game/test/fixtures/github-releases.json (GitHub's 404 for a repository with none); the commit of the tag and the build at that
// commit for the almanacs the row names, served from the test's own files. Nothing reaches GitHub. The blocklist served is the
// rows' own, so a change of game/almanac-blocklist.json moves no row.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import type { BrowserContext, Page, Route } from '@playwright/test'

import { EDITOR_ORIGIN } from '../build-tools/origins.ts'
import { gitHubRouted } from './flow.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const SEARCH_ANSWER = fs.readFileSync(path.join(ROOT, 'game/test/fixtures/github-search.json'), 'utf8')
const RELEASES = JSON.parse(fs.readFileSync(path.join(ROOT, 'game/test/fixtures/github-releases.json'), 'utf8')) as {
  latest: Record<string, { tag_name: string }>; notFound: unknown; manifests: Record<string, unknown>
}
export const COMMIT = 'c0ffee5e1ec7ed0f0123456789abcdef01234567'
const CORS = { 'access-control-allow-origin': '*' }
const API = 'https://api.github.com/repos/'

/** A community almanac's build at the commit of its latest release's tag: a body, or a file served as it is. */
export type Build = { body: string | { path: string } }
/** The tag of `repo`'s recorded latest release. */
export const tagOf = (repo: string): string => RELEASES.latest[repo]!.tag_name

/**
 * Routes GitHub for `target`: the search (recorded, offline or refused), each repo's latest release, its tag's commit and build.
 * `hidden` takes repositories out of the recorded search, as GitHub answers once they have gone.
 */
export async function github(target: Page | BrowserContext, search: 'recorded' | 'offline' | 'refused', builds: Record<string, Build> = {}, hidden: string[] = []) {
  const seen = { searches: 0, releases: [] as string[], heads: [] as string[], manifests: [] as string[], builds: [] as string[] }
  gitHubRouted.add(target)
  await target.route(`${EDITOR_ORIGIN}/**`, (route: Route) => route.abort('internetdisconnected'))
  const answer = hidden.length ? (() => {
    const a = JSON.parse(SEARCH_ANSWER) as { total_count: number; items: { full_name: string }[] }
    a.items = a.items.filter((i) => !hidden.includes(i.full_name))
    a.total_count = a.items.length
    return JSON.stringify(a)
  })() : SEARCH_ANSWER
  await target.route('https://api.github.com/search/repositories**', async (route: Route) => {
    seen.searches++
    if (search === 'offline') return route.abort('internetdisconnected')
    if (search === 'refused') return route.fulfill({ status: 403, headers: { ...CORS, 'x-ratelimit-remaining': '0' }, contentType: 'application/json', body: '{"message":"API rate limit exceeded"}' })
    return route.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: answer })
  })
  await target.route('**/data/almanac-blocklist.json', (route: Route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ blocked: ['blocked-author', 'doodle-fc/old-almanac'] }) }))
  await target.route(`${API}**`, async (route: Route) => {
    const url = route.request().url()
    const notFound = () => route.fulfill({ status: 404, headers: CORS, contentType: 'application/json', body: JSON.stringify(RELEASES.notFound) })
    const release = /^https:\/\/api\.github\.com\/repos\/([^/]+\/[^/]+)\/releases\/latest$/.exec(url)
    if (release) {
      seen.releases.push(url)
      const answer = RELEASES.latest[release[1]!]
      return answer ? route.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: JSON.stringify(answer) }) : notFound()
    }
    seen.heads.push(url)
    const hit = Object.keys(builds).find((repo) => RELEASES.latest[repo] && url === `${API}${repo}/commits/${tagOf(repo)}`)
    return hit ? route.fulfill({ status: 200, headers: CORS, contentType: 'text/plain', body: COMMIT }) : notFound()
  })
  await target.route('https://raw.githubusercontent.com/**', async (route: Route) => {
    const url = route.request().url()
    if (url.endsWith('/manifest.json')) {
      seen.manifests.push(url)
      const at = Object.keys(RELEASES.manifests).find((k) => { const [repo, tag] = k.split('@'); return url === `https://raw.githubusercontent.com/${repo}/${tag}/manifest.json` })
      return at
        ? route.fulfill({ status: 200, headers: CORS, contentType: 'text/plain', body: JSON.stringify(RELEASES.manifests[at]) })
        : route.fulfill({ status: 404, headers: CORS, body: '404: Not Found' })
    }
    seen.builds.push(url)
    const hit = Object.entries(builds).find(([repo]) => url === `https://raw.githubusercontent.com/${repo}/${COMMIT}/build/almanac.json`)
    if (!hit) return route.fulfill({ status: 404, headers: CORS, body: '404: Not Found' })
    const body = hit[1].body
    return typeof body === 'string'
      ? route.fulfill({ status: 200, headers: CORS, contentType: 'text/plain', body })
      : route.fulfill({ status: 200, headers: CORS, contentType: 'text/plain', path: body.path })
  })
  return seen
}
