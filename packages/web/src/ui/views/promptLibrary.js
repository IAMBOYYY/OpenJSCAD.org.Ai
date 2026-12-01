const { createSheet } = require('./sheet')
const { showToast } = require('./toast')

/*
 * The prompt library: the built-in prompts and the saved ones.
 */

const STORAGE_KEY = 'jscad-studio:prompts'

const BUILT_IN = [
  {
    id: 'system',
    title: 'The system prompt (Appendix B)',
    text: 'You are an expert in JSCAD v2 (@jscad/modeling). Write one complete, runnable script, with every dimension as a parameter.'
  },
  {
    id: 'drone',
    title: 'Parametric drone',
    text: 'Make a parametric drone: a fuselage, 4 arms, 4 motor pods and 4 propellers. Every dimension is a parameter (length, width, arm length, propeller diameter). Use colorize for the body and the motors. Return one js code block with the complete script.'
  },
  {
    id: 'photo',
    title: 'Model this photo',
    text: 'Analyse the attached photo, then write the JSCAD script which models the object. State your assumptions for the parts which are hidden.'
  },
  {
    id: 'faster',
    title: 'Make it faster',
    text: 'Keep the same shape, but reduce the number of segments so that the design renders in less than one second on a phone. Keep every parameter.'
  },
  {
    id: 'parameters',
    title: 'Add a parameter',
    text: 'Add one new parameter to the design, with a sensible range and a caption, and use it in the geometry. Keep everything else unchanged.'
  },
  {
    id: 'review',
    title: 'Review my design',
    text: 'Review the current script: check the parameters, the units, the orientation (long axis along X, Z up) and the performance. List the problems, then give the corrected script.'
  }
]

const readStorage = () => {
  try {
    if (typeof window === 'undefined') return []
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch (e) {
    return []
  }
}

const writeStorage = (prompts) => {
  try {
    if (typeof window === 'undefined') return false
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prompts))
    return true
  } catch (e) {
    return false
  }
}

const getPrompts = () => BUILT_IN.concat(readStorage())

const savePrompt = (title, text) => {
  const prompts = readStorage()
  const id = `saved-${Date.now()}`
  prompts.push({ id, title, text })
  writeStorage(prompts)
  return id
}

const deletePrompt = (id) => {
  const prompts = readStorage().filter((prompt) => prompt.id !== id)
  writeStorage(prompts)
}

const createPromptLibrary = (options) => {
  const opts = options || {}
  const onInsert = opts.onInsert

  const sheet = createSheet({
    id: 'promptLibrary',
    title: 'Prompt library'
  })

  const refresh = () => {
    const content = sheet.content
    content.innerHTML = ''

    const actions = document.createElement('div')
    actions.className = 'sheetActions'

    const title = document.createElement('input')
    title.type = 'text'
    title.className = 'presetName'
    title.placeholder = 'title of the prompt'
    actions.appendChild(title)

    const text = document.createElement('textarea')
    text.className = 'aiInput aiTextarea'
    text.rows = 3
    text.placeholder = 'the text of the prompt'
    actions.appendChild(text)

    const save = document.createElement('button')
    save.type = 'button'
    save.className = 'primaryButton'
    save.textContent = 'Save'
    save.onclick = () => {
      if (!title.value.trim() || !text.value.trim()) {
        showToast('A title and a text are required', 'error')
        return
      }
      savePrompt(title.value.trim(), text.value.trim())
      showToast('Prompt saved', 'success')
      refresh()
    }
    actions.appendChild(save)
    content.appendChild(actions)

    getPrompts().forEach((prompt) => {
      const item = document.createElement('div')
      item.className = 'presetItem'

      const titleElement = document.createElement('div')
      titleElement.className = 'presetTitle'
      titleElement.textContent = prompt.title
      item.appendChild(titleElement)

      const preview = document.createElement('div')
      preview.className = 'presetPreview'
      preview.textContent = prompt.text
      item.appendChild(preview)

      const row = document.createElement('div')
      row.className = 'projectButtons'

      const insert = document.createElement('button')
      insert.type = 'button'
      insert.className = 'primaryButton'
      insert.textContent = 'Insert'
      insert.onclick = () => {
        if (typeof onInsert === 'function') onInsert(prompt.text)
        sheet.close()
      }
      row.appendChild(insert)

      if (prompt.id && prompt.id.startsWith('saved-')) {
        const remove = document.createElement('button')
        remove.type = 'button'
        remove.className = 'dangerButton'
        remove.textContent = 'Delete'
        remove.onclick = () => {
          deletePrompt(prompt.id)
          refresh()
        }
        row.appendChild(remove)
      }

      item.appendChild(row)
      content.appendChild(item)
    })
  }

  const open = () => {
    refresh()
    sheet.open()
  }

  return { sheet, open, refresh }
}

let library

const openPromptLibrary = (options) => {
  if (!library) library = createPromptLibrary(options)
  else if (options && options.onInsert) {
    // the callback of the last opening is replaced
    library.sheet.close()
    library = createPromptLibrary(options)
  }
  library.open()
  return library
}

module.exports = { createPromptLibrary, openPromptLibrary, getPrompts, savePrompt, deletePrompt, BUILT_IN }
