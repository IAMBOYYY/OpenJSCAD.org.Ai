/*
 * Compress the images before they are sent to a provider.
 * The math is pure, the canvas work is in the same module.
 */

const MAX_SIZE = 1280
const QUALITY = 0.8

/**
 * The size of the compressed image.
 * @param {Number} width the width of the image
 * @param {Number} height the height of the image
 * @param {Number} maxSize the longest side of the result
 * @returns {Object} { width, height }
 */
const targetSize = (width, height, maxSize) => {
  const limit = maxSize || MAX_SIZE
  if (!width || !height) return { width: limit, height: limit }
  const longest = Math.max(width, height)
  if (longest <= limit) return { width, height }
  const ratio = limit / longest
  return {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio))
  }
}

/**
 * The approximate number of tokens of a text : about 4 characters per token.
 */
const estimateTokens = (text) => {
  if (!text) return 0
  return Math.ceil(String(text).length / 4)
}

const loadImage = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('unable to read the image'))
    image.src = reader.result
  }
  reader.onerror = () => reject(new Error('unable to read the image'))
  reader.readAsDataURL(file)
})

/**
 * Compress an image file.
 * @param {File} file the image
 * @param {Object} options { maxSize, quality }
 * @returns {Promise} { dataUrl, base64, mimeType, width, height }
 */
const compressImage = async (file, options) => {
  const opts = options || {}
  const maxSize = opts.maxSize || MAX_SIZE
  const quality = opts.quality === undefined ? QUALITY : opts.quality

  const image = await loadImage(file)
  const size = targetSize(image.width, image.height, maxSize)

  const canvas = document.createElement('canvas')
  canvas.width = size.width
  canvas.height = size.height
  const context = canvas.getContext('2d')
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, size.width, size.height)
  context.drawImage(image, 0, 0, size.width, size.height)

  const dataUrl = canvas.toDataURL('image/jpeg', quality)
  const base64 = dataUrl.split(',')[1]
  return {
    dataUrl,
    base64,
    mimeType: 'image/jpeg',
    width: size.width,
    height: size.height
  }
}

/*
 * Build an image object from a data url (a screenshot of the viewer).
 */
const fromDataUrl = (dataUrl) => {
  const source = String(dataUrl || '')
  const mime = (source.split(',')[0].match(/:(.*?);/) || [])[1] || 'image/png'
  const base64 = source.indexOf(',') > -1 ? source.split(',')[1] : ''
  return {
    dataUrl: source,
    base64,
    mimeType: mime,
    width: 0,
    height: 0
  }
}

module.exports = { targetSize, estimateTokens, compressImage, fromDataUrl, MAX_SIZE, QUALITY }
