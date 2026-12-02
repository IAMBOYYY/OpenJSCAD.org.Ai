const most = require('most')

const { holdUntil, withLatestFrom } = require('../../most-utils')

const { merge } = require('../../utils/utils')

/*
 * The default theme : dark on a small screen, when the system asks for it.
 */
const defaultTheme = () => {
  try {
    if (typeof window === 'undefined') return 'light'
    const prefersDark = !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches)
    const mobile = window.innerWidth < 900
    if (prefersDark && mobile) return 'dark'
  } catch (e) {
    return 'light'
  }
  return 'light'
}

const reducers = {
  initialize: (state) => {
    const available = require('../../../data/themes')
    const current = state.themes || {}
    // keep the active theme : the settings may have been loaded already
    const active = current.active || defaultTheme()
    const themeData = available[active] ? available[active] : available.light
    const themes = Object.assign({}, current, {
      available,
      active,
      themeSettings: Object.assign({}, themeData)
    })
    return { themes }
  },
  setTheme: (state, active) => {
    const available = require('../../../data/themes')
    const themeData = available[active] ? available[active] : available.light
    const viewer = state.viewer ? merge({}, state.viewer, themeData.viewer) : themeData.viewer
    const themes = Object.assign({}, state.themes, { available, active, themeSettings: themeData })
    return { viewer, themes }
  },
  requestSaveSettings: (themes) => ({ active: themes.active })
}

const actions = ({ sources }) => {
  const initialize$ = most.just({})
    .thru(withLatestFrom(reducers.initialize, sources.state))
    .map((payload) => Object.assign({}, { type: 'initializeThemes', sink: 'state' }, { state: payload }))

  const setTheme$ = most.mergeArray([
    sources.dom.select('#themeSwitcher').events('change')
      .map((e) => e.target.value),
    sources.store
      .filter((reply) => reply.key === 'themes' && reply.type === 'read' && reply.data && reply.data.active)
      .map((reply) => reply.data.active)
  ])
    .startWith(defaultTheme())
    .thru(withLatestFrom(reducers.setTheme, sources.state))
    // .thru(holdUntil(initialize$))
    .map((payload) => Object.assign({}, { type: 'setTheme', sink: 'state' }, { state: payload }))

  const requestLoadSettings$ = initialize$
    .map((_) => ({ sink: 'store', key: 'themes', type: 'read' }))

  // starts emmiting to storage only AFTER initial settings have been loaded
  const requestSaveSettings$ = sources.state
    .filter((state) => state.themes)
    .map((state) => state.themes)
    .thru(holdUntil(sources.store.filter((reply) => reply.key === 'themes' && reply.type === 'read')))
    .map(reducers.requestSaveSettings)
    .map((data) => Object.assign({}, { data }, { sink: 'store', key: 'themes', type: 'write' }))
    .multicast()

  return {
    initialize$,
    setTheme$,

    requestLoadSettings$,
    requestSaveSettings$
  }
}

module.exports = actions
