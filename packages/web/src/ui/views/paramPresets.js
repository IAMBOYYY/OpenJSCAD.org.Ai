const { createSheet } = require('./sheet')
const projects = require('../../storage/projects')
const projectActions = require('../flow/projects')
const { showToast } = require('./toast')

/*
 * The parameter presets: named sets of slider values, saved with the
 * project.
 */

const button = (label, className, onClick) => {
  const element = document.createElement('button')
  element.type = 'button'
  element.textContent = label
  if (className) element.className = className
  element.onclick = onClick
  return element
}

const createParamPresets = () => {
  const sheet = createSheet({
    id: 'paramPresets',
    title: 'Parameter presets'
  })

  const refresh = async () => {
    const content = sheet.content
    content.innerHTML = ''
    const projectId = projects.getCurrentId()
    if (!projectId) {
      const empty = document.createElement('p')
      empty.textContent = 'There is no project.'
      content.appendChild(empty)
      return
    }

    const presets = await projects.getPresets(projectId)

    const actions = document.createElement('div')
    actions.className = 'sheetActions'

    const name = document.createElement('input')
    name.type = 'text'
    name.className = 'presetName'
    name.placeholder = 'name of the preset'
    actions.appendChild(name)

    actions.appendChild(button('Save current', 'primaryButton', async () => {
      const presetName = name.value.trim()
      if (!presetName) {
        showToast('A name is required', 'error')
        return
      }
      const state = require('../flow/actions').studio.getState()
      const values = (state && state.design && state.design.parameterValues) || {}
      await projects.savePreset(projectId, presetName, values)
      showToast(`Preset ${presetName} saved`, 'success')
      await refresh()
    }))
    content.appendChild(actions)

    if (!presets.length) {
      const empty = document.createElement('p')
      empty.textContent = 'No preset yet. Save the current values to create one.'
      content.appendChild(empty)
      return
    }

    presets.forEach((preset) => {
      const item = document.createElement('div')
      item.className = 'presetItem'

      const title = document.createElement('div')
      title.className = 'presetTitle'
      title.textContent = preset.name
      item.appendChild(title)

      const row = document.createElement('div')
      row.className = 'projectButtons'
      row.appendChild(button('Load', 'primaryButton', () => {
        const applied = projectActions.applyParamValuesToControls(preset.values)
        if (applied) showToast(`Preset ${preset.name} loaded`, 'success')
        else showToast('The parameters do not match this design', 'error')
        sheet.close()
      }))
      row.appendChild(button('Delete', 'dangerButton', async () => {
        await projects.deletePreset(projectId, preset.name)
        await refresh()
      }))
      item.appendChild(row)

      content.appendChild(item)
    })
  }

  const open = async () => {
    await refresh()
    sheet.open()
  }

  return { sheet, open, refresh }
}

let presetsSheet

const openParamPresets = async () => {
  if (!presetsSheet) presetsSheet = createParamPresets()
  await presetsSheet.open()
  return presetsSheet
}

module.exports = { createParamPresets, openParamPresets }
