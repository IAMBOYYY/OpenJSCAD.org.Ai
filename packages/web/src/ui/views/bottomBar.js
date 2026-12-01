const html = require('nanohtml')

/*
 * The bottom tab bar of the mobile interface.
 * The viewer is always the base layer, only one panel is open at a time.
 */

const tabs = [
  { id: 'tabView', tool: undefined, label: 'View' },
  { id: 'tabCode', tool: 'editor', label: 'Code' },
  { id: 'tabParams', tool: 'params', label: 'Params' },
  { id: 'tabAi', tool: 'ai', label: 'AI' },
  { id: 'tabMore', tool: 'more', label: 'More' }
]

const bottomBar = (state, i18n) => {
  const active = state.activeTool
  const buttons = tabs.map((tab) => {
    const isActive = tab.tool === undefined ? active === undefined : active === tab.tool
    return html`
    <button id='${tab.id}' class='bottomTab ${isActive ? 'active' : ''}' aria-label='${tab.label}' aria-pressed=${isActive}>
      <span class='bottomTabLabel'>${i18n.translate(tab.label)}</span>
    </button>`
  })

  return html`
  <nav id='bottomBar' aria-label='main panels'>
    ${buttons}
  </nav>`
}

module.exports = bottomBar
