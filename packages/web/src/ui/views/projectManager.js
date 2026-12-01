const { createSheet } = require('./sheet')
const projectActions = require('../flow/projects')
const projects = require('../../storage/projects')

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

const pickFile = (accept, onFile) => {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = accept
  input.style.display = 'none'
  input.onchange = () => {
    if (input.files && input.files.length) onFile(input.files[0])
    if (input.parentNode) input.parentNode.removeChild(input)
  }
  document.body.appendChild(input)
  input.click()
}

/*
 * The project manager: a bottom sheet with all projects and their actions.
 */
const createProjectManager = () => {
  const sheet = createSheet({
    id: 'projectManager',
    title: 'Projects'
  })

  const refresh = async () => {
    const content = sheet.content
    content.innerHTML = ''
    const list = await projects.listProjects()
    const currentId = projects.getCurrentId()

    const actions = document.createElement('div')
    actions.className = 'sheetActions'
    actions.appendChild(button('New', 'primaryButton', async () => {
      const project = await projectActions.createProject('Untitled')
      await refresh()
      await projectActions.openProject(project.id)
    }))
    actions.appendChild(button('Import .js', '', () => {
      pickFile('.js,text/javascript', async (file) => {
        await projectActions.importProjectFile(file)
        await refresh()
      })
    }))
    actions.appendChild(button('Import backup', '', () => {
      pickFile('.json,application/json', async (file) => {
        await projectActions.importBackupFile(file)
        await refresh()
      })
    }))
    actions.appendChild(button('Export all', '', () => {
      projectActions.exportAll()
    }))
    content.appendChild(actions)

    if (!list.length) {
      const empty = document.createElement('p')
      empty.textContent = 'No projects yet.'
      content.appendChild(empty)
      return
    }

    list.forEach((project) => {
      const item = document.createElement('div')
      item.className = project.id === currentId ? 'projectItem current' : 'projectItem'

      const title = document.createElement('div')
      title.className = 'projectTitle'
      title.textContent = project.name
      item.appendChild(title)

      const info = document.createElement('div')
      info.className = 'projectInfo'
      info.textContent = `updated ${formatDate(project.updatedAt)}`
      item.appendChild(info)

      const row = document.createElement('div')
      row.className = 'projectButtons'
      row.appendChild(button('Open', 'primaryButton', async () => {
        await projectActions.openProject(project.id)
        sheet.close()
      }))
      row.appendChild(button('Rename', '', () => {
        renameProject(project, title, refresh)
      }))
      row.appendChild(button('Duplicate', '', async () => {
        await projectActions.duplicateProject(project.id)
        await refresh()
      }))
      row.appendChild(button('Export', '', () => {
        projectActions.exportProject(project.id)
      }))
      row.appendChild(button('Versions', '', async () => {
        const { openVersionHistory } = require('./versionHistory')
        await openVersionHistory(project.id)
      }))
      row.appendChild(button('Delete', 'dangerButton', async () => {
        await projectActions.deleteProject(project.id)
        await refresh()
      }))
      item.appendChild(row)

      content.appendChild(item)
    })
  }

  const renameProject = (project, titleElement, done) => {
    const input = document.createElement('input')
    input.type = 'text'
    input.value = project.name
    input.className = 'projectRenameInput'
    const save = async () => {
      const name = input.value.trim()
      if (name) await projectActions.renameProject(project.id, name)
      await done()
    }
    input.onkeydown = (event) => {
      if (event.key === 'Enter') save()
    }
    titleElement.innerHTML = ''
    titleElement.appendChild(input)
    input.focus()
  }

  const open = async () => {
    await refresh()
    sheet.open()
  }

  return { sheet, open, refresh }
}

let manager

const openProjectManager = () => {
  if (!manager) manager = createProjectManager()
  manager.open()
  return manager
}

module.exports = { createProjectManager, openProjectManager }
