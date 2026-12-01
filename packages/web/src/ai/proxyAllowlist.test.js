const test = require('ava')

const allowlist = require('../../../../api/allowlist.cjs')

test('the hosts of the providers are allowed', (t) => {
  const hosts = allowlist.allowedHosts()
  t.true(hosts.indexOf('generativelanguage.googleapis.com') > -1)
  t.true(hosts.indexOf('api.openai.com') > -1)
})

test('the extra hosts are added', (t) => {
  const hosts = allowlist.allowedHosts('my-provider.example.com, other.example.org')
  t.true(hosts.indexOf('my-provider.example.com') > -1)
  t.true(hosts.indexOf('other.example.org') > -1)
})

test('a provider url is allowed', (t) => {
  const check = allowlist.checkUrl('https://generativelanguage.googleapis.com/v1beta/models')
  t.true(check.allowed)
  t.is(check.reason, '')
})

test('an unknown host is refused', (t) => {
  const check = allowlist.checkUrl('https://example.com/v1/chat')
  t.false(check.allowed)
  t.is(check.reason, 'host is not allowed')
})

test('an extra host is allowed', (t) => {
  const check = allowlist.checkUrl('https://my-provider.example.com/v1/chat', 'my-provider.example.com')
  t.true(check.allowed)
})

test('http is refused', (t) => {
  const check = allowlist.checkUrl('http://generativelanguage.googleapis.com/v1beta/models')
  t.false(check.allowed)
  t.is(check.reason, 'only https is allowed')
})

test('a private address is refused', (t) => {
  const hosts = ['127.0.0.1', 'localhost', '10.0.0.1', '192.168.1.1', '169.254.1.1', '172.16.0.1', 'foo.local']
  hosts.forEach((host) => {
    t.true(allowlist.isPrivateHost(host), `${host} is private`)
  })
  t.false(allowlist.isPrivateHost('generativelanguage.googleapis.com'))
})

test('an invalid url is refused', (t) => {
  const check = allowlist.checkUrl('not an url')
  t.false(check.allowed)
  t.is(check.reason, 'invalid url')
})
