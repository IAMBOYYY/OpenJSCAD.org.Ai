/*
 * Toasts : every toast disappears on its own, even when several are shown
 * in a row. (They used to share one timer, which cancelled the removal
 * of all but the last one : after a save and a render, the first toasts
 * stayed on screen forever.)
 */
const test = require('ava')

require('browser-env')()

const { showToast, showToastWithAction } = require('./toast')

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const toasts = () => Array.from(document.querySelectorAll('.toast'))

test.serial('successive toasts all disappear', async (t) => {
  showToast('Saved', 'success')
  showToast('Rendered in 0.3 s', 'success')
  showToast('Opened Untitled', 'success')
  t.is(toasts().length, 3)
  await sleep(3600)
  t.is(toasts().length, 0)
})

test.serial('the action of a toast runs and dismisses it', async (t) => {
  let clicked = false
  showToastWithAction('All code deleted', 'Undo', () => { clicked = true })
  const button = document.querySelector('.toastAction')
  t.truthy(button)
  button.click()
  t.true(clicked)
  await sleep(500)
  t.is(toasts().length, 0)
})
