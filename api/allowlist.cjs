/*
 * The allowlist of the proxy.
 * CommonJS, so that it can be used by the edge function and unit tested.
 */

const providers = require('../packages/web/src/ai/providers.json')

/**
 * The hosts which may be called through the proxy.
 * @param {String} extraHosts a comma separated list of extra hosts
 * @returns {Array} the list of hosts
 */
const allowedHosts = (extraHosts) => {
  const hosts = new Set()
  providers.forEach((provider) => {
    if (!provider.baseUrl) return
    try {
      hosts.add(new URL(provider.baseUrl).hostname.toLowerCase())
    } catch (e) {
      // ignore
    }
  })
  if (extraHosts) {
    extraHosts.split(',').forEach((host) => {
      const value = host.trim().toLowerCase()
      if (value) hosts.add(value)
    })
  }
  return Array.from(hosts)
}

/**
 * Block private and local addresses, to prevent SSRF.
 * @param {String} hostname the host of the url
 * @returns {Boolean} true when the host is private
 */
const isPrivateHost = (hostname) => {
  if (!hostname) return true
  const host = hostname.toLowerCase()
  if (host === 'localhost' || host === '::1' || host === '0.0.0.0') return true
  if (host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return true
  if (/^127\./.test(host)) return true
  if (/^10\./.test(host)) return true
  if (/^192\.168\./.test(host)) return true
  if (/^169\.254\./.test(host)) return true
  if (/^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(host)) return true
  if (/^fc00:/.test(host) || /^fd00:/.test(host)) return true
  if (/^\[?::1\]?$/.test(host)) return true
  return false
}

/**
 * May this url be called through the proxy?
 * @param {String} url the target url
 * @param {String} extraHosts a comma separated list of extra hosts
 * @returns {Object} { allowed, reason }
 */
const checkUrl = (url, extraHosts) => {
  let parsed
  try {
    parsed = new URL(url)
  } catch (e) {
    return { allowed: false, reason: 'invalid url' }
  }
  if (parsed.protocol !== 'https:') return { allowed: false, reason: 'only https is allowed' }
  if (isPrivateHost(parsed.hostname)) return { allowed: false, reason: 'private addresses are not allowed' }
  const hosts = allowedHosts(extraHosts)
  if (hosts.indexOf(parsed.hostname.toLowerCase()) === -1) return { allowed: false, reason: 'host is not allowed' }
  return { allowed: true, reason: '' }
}

module.exports = { allowedHosts, isPrivateHost, checkUrl }
