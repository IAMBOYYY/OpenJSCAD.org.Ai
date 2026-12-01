const { createSheet } = require('./sheet')
const commands = require('../../utils/commands')
const studio = require('../flow/actions').studio
const { showToast } = require('./toast')

/*
 * The export sheet: the list of the formats, the download and the share
 * buttons.
 */

const button = (label, className, onClick) => {
  const element = document.createElement('button')
  element.type = 'button'
  element.textContent = label
  if (className) element.className = className
  element.onclick = onClick
  return element
}

const createExportSheet = () => {
  const sheet = createSheet({
    id: 'exportSheet',
    title: 'Export'
  })

  const refresh = () => {
    const content = sheet.content
    content.innerHTML = ''
    const state = studio.getState()
    const io = (state && state.io) || {}
    const formats = io.availableExportFormats || []

    if (!formats.length) {
      const empty = document.createElement('p')
      empty.textContent = 'There is nothing to export yet.'
      content.appendChild(empty)
      return
    }

    const list = document.createElement('div')
    list.className = 'exportFormatList'
    formats.forEach((format) => {
      const item = document.createElement('button')
      item.type = 'button'
      item.className = format.name === io.exportFormat ? 'exportFormat current' : 'exportFormat'
      item.textContent = format.displayName
      item.onclick = () => {
        commands.send({ type: 'setExportFormat', data: format.name })
        commands.send({ type: 'export', data: { format: format.name } })
        sheet.close()
      }
      list.appendChild(item)
    })
    content.appendChild(list)

    const actions = document.createElement('div')
    actions.className = 'sheetActions'
    actions.appendChild(button('Export', 'primaryButton', () => {
      commands.send({ type: 'export', data: { format: io.exportFormat } })
      sheet.close()
    }))
    if (typeof navigator !== 'undefined' && navigator.share && navigator.canShare) {
      actions.appendChild(button('Share', '', () => {
        commands.send({ type: 'export', data: { format: io.exportFormat, share: true } })
        sheet.close()
      }))
    }
    content.appendChild(actions)

    const note = document.createElement('p')
    note.className = 'exportNote'
    note.textContent = 'The geometry is re-evaluated at full quality before the export.'
    content.appendChild(note)
  }

  const open = () => {
    refresh()
    sheet.open()
  }

  return { sheet, open, refresh }
}

let exportSheet

const openExportSheet = () => {
  if (!exportSheet) exportSheet = createExportSheet()
  exportSheet.open()
  return exportSheet
}

module.exports = { createExportSheet, openExportSheet }
