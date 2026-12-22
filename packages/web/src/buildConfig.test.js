/*
 * The delivery of the application bundle.
 *
 * The bundle file has a fixed name (`dist/jscad-web.min.js`), so it MUST
 * be loaded with the build version in its URL and it must never be served
 * from the shared HTTP cache for a day: otherwise phones keep running the
 * old application (missing buttons, missing features) long after a deploy,
 * even with a network-first service worker.
 */
const fs = require('fs')
const path = require('path')
const test = require('ava')

const read = (relative) => fs.readFileSync(path.join(__dirname, relative), 'utf8')

test('the bundle is revalidated on every load', (t) => {
  const config = JSON.parse(read('../../../vercel.json'))
  const rule = (config.headers || []).find((entry) => entry.source === '/dist/(.*)')
  t.truthy(rule)
  const header = rule.headers.find((entry) => entry.key === 'Cache-Control')
  t.truthy(header)
  t.regex(header.value, /max-age=0/)
  t.regex(header.value, /must-revalidate/)
})

test('the page loads the bundle with its build version', (t) => {
  const html = read('../demo.html')
  t.true(html.indexOf('./dist/jscad-web.min.js?v=__BUILD_HASH__') > -1)
})

test('the service worker precaches the versioned bundle url', (t) => {
  const sw = read('../sw.js')
  t.true(sw.indexOf('./dist/jscad-web.min.js?v=$' + '{BUILD_HASH}') > -1)
})
