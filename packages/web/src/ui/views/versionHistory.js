const { createSheet } = require('./sheet')
const { renderDiff } = require('./diff')
const projects = require('../../storage/projects')
const projectActions = require('../flow/projects')
const { editorApi } = require('./editor')

const formatDate = (value) => {
  if (!value) return ''
  const date = new Date(value)
  if (isNaN(date.getTime())) return ''
  return date.toLocaleString()
}

const button = (label, className, onClick) => {
  const element = document.createElement('button')
  element.type = 'button'
  element.textContent = label
  if (className) element.className = className
  element.onclick = onClick
  return element
}

/*
 * The version history of a project: a list of snapshots, which can be
 * restored or compared with the current code.
 */
const createVersionHistory = () => {
  let projectId

  const sheet = createSheet({
    id: 'versionHistory',
    title: 'Version history',
    onOpen: () => refresh()
  })

  const refresh = async () => {
    const content = sheet.content
    content.innerHTML = ''
    const versions = await projects.getVersions(projectId)
    if (!versions.length) {
      const empty = document.createElement('p')
      empty.textContent = 'No versions yet. Save the project to create one.'
      content.appendChild(empty)
      return
    }

    versions.slice().reverse().forEach((version) => {
      const item = document.createElement('div')
      item.className = 'versionItem'

      const title = document.createElement('div')
      title.className = 'versionTitle'
      title.textContent = version.label
      item.appendChild(title)

      const info = document.createElement('div')
      info.className = 'versionInfo'
      info.textContent = formatDate(version.createdAt)
      item.appendChild(info)

      const row = document.createElement('div')
      row.className = 'versionButtons'
      row.appendChild(button('Restore', 'primaryButton', async () => {
        await projects.restoreVersion(projectId, version.id)
        await projectActions.openProject(projectId)
        sheet.close()
      }))
      row.appendChild(button('Diff', '', () => {
        const diff = document.createElement('div')
        diff.className = 'diffContainer'
        item.appendChild(diff)
        renderDiff(version.code, editorApi.getCode(), diff)
      }))
      item.appendChild(row)

      content.appendChild(item)
    })
  }

  const open = async (id) => {
    if (id) projectId = id
    if (!projectId) projectId = projects.getCurrentId()
    await refresh()
    sheet.open()
  }

  return { sheet, open, refresh }
}

let history

const openVersionHistory = async (projectId) => {
  if (!history) history = createVersionHistory()
  await history.open(projectId)
  return history
}

module.exports = { createVersionHistory, openVersionHistory }
