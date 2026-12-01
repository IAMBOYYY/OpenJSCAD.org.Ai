const { showToast } = require('./toast')
const commands = require('../../utils/commands')

/*
 * A screenshot of the viewer.
 * The canvas keeps its drawing buffer (preserveDrawingBuffer), so the image
 * can be read at any time.
 */

const getCanvas = () => document.querySelector('#renderTarget')

/*
 * The PNG of the current view, as a data url.
 * @returns {String} the data url, or undefined
 */
const takeScreenshot = () => {
  const canvas = getCanvas()
  if (!canvas) return undefined
  try {
    const dataUrl = canvas.toDataURL('image/png')
    if (!dataUrl || dataUrl.length < 100) return undefined
    return dataUrl
  } catch (e) {
    return undefined
  }
}

/*
 * A data url as a blob.
 */
const dataUrlToBlob = (dataUrl) => {
  const parts = String(dataUrl).split(',')
  const mime = (parts[0].match(/:(.*?);/) || [])[1] || 'image/png'
  const binary = atob(parts[1])
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index)
  return new Blob([bytes], { type: mime })
}

/*
 * Download the screenshot as a PNG.
 */
const downloadScreenshot = () => {
  const dataUrl = takeScreenshot()
  if (!dataUrl) {
    showToast('The screenshot is not available', 'error')
    return false
  }
  const { saveAs } = require('file-saver')
  saveAs(dataUrlToBlob(dataUrl), 'jscad-studio.png')
  return true
}

/*
 * Send the screenshot to the AI, for a visual review.
 */
const sendScreenshotToAI = () => {
  const dataUrl = takeScreenshot()
  if (!dataUrl) {
    showToast('The screenshot is not available', 'error')
    return false
  }
  const { fromDataUrl } = require('../../ai/image')
  const chat = require('./chat')
  chat.addImage(fromDataUrl(dataUrl))
  commands.send({ type: 'panel', data: 'ai' })
  return true
}

module.exports = { takeScreenshot, downloadScreenshot, sendScreenshotToAI, dataUrlToBlob }
