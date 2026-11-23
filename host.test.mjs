import assert from 'node:assert/strict'
import test from 'node:test'
import * as host from './index.js'

test('activation leaves the native routes, index and authentication unchanged', () => {
  assert.deepEqual(host.inject ?? [], [])
  host.apply(new Proxy({}, { get(_, key) { assert.fail(`Unexpected host access: ${String(key)}`) } }))
})

// Opt in with the DSH entry directory, e.g. https://example.org/harness/.
// No profile activation, login, redirects, session identifier or cookie needed.
const base = process.env.DSH_MOBILE_TEST_BASE

test('the target DSH serves native install assets without login or a session URL', { skip: !base }, async () => {
  const entry = new URL(base)
  assert.ok(!entry.username && !entry.password && !entry.search && !entry.hash)
  assert.ok(entry.pathname.endsWith('/'))
  const manifestUrl = new URL('manifest.webmanifest', entry)
  const get = url => fetch(url, { credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(5000) })
  const response = await get(manifestUrl)
  assert.equal(response.status, 200)
  assert.match(response.headers.get('content-type'), /application\/manifest\+json/i)
  const manifest = await response.json()
  assert.equal(manifest.display, 'standalone')
  for (const field of ['start_url', 'scope']) {
    assert.equal(new URL(manifest[field], manifestUrl).href, entry.href)
  }
  const icons = new Map(manifest.icons.filter(icon => icon.type === 'image/png').map(icon => [icon.src, icon]))
  for (const size of ['192x192', '512x512']) assert.ok([...icons.values()].some(icon => icon.sizes === size))
  for (const [path, icon] of [...icons, ['apple-touch-icon.png', { sizes: '180x180' }]]) {
    const url = new URL(path, manifestUrl)
    assert.equal(url.origin, entry.origin)
    assert.ok(url.pathname.startsWith(entry.pathname) && !url.search && !url.hash)
    const image = await get(url)
    assert.equal(image.status, 200)
    assert.match(image.headers.get('content-type'), /^image\/png/i)
    const data = Buffer.from(await image.arrayBuffer())
    assert.equal(data.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
    assert.equal(`${data.readUInt32BE(16)}x${data.readUInt32BE(20)}`, icon.sizes)
  }
})
