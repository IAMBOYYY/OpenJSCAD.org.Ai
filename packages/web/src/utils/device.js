/*
 * Small helpers to detect the device and the preferences of the user.
 */

const isTouchDevice = () => {
  try {
    if (typeof window === 'undefined') return false
    if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return true
    return 'ontouchstart' in window
  } catch (e) {
    return false
  }
}

const prefersDark = () => {
  try {
    if (typeof window === 'undefined') return false
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) return true
  } catch (e) {
    // ignore
  }
  return false
}

const isSmallScreen = () => {
  try {
    if (typeof window === 'undefined') return false
    return window.innerWidth < 900
  } catch (e) {
    return false
  }
}

module.exports = { isTouchDevice, prefersDark, isSmallScreen }
