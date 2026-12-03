#!/usr/bin/env node
/*
 * The smoke test of JSCAD Studio.
 *
 * The application is loaded in a real browser (Chromium), in the conditions
 * which used to show a blank page : a small screen and a dark theme.
 *
 * The checks are :
 * - the application is displayed (the container, the header, the bottom bar
 *   and the canvas of the viewer have a size) ;
 * - the text of the panels is readable (the contrast is checked) ;
 * - no error was reported by the application.
 *
 * Usage:
 *   node scripts/smoke-test.mjs [--url <url>] [--screenshot <file>] [--timeout <ms>]
 *
 * Playwright is required : npm install --no-save playwright && npx playwright install chromium
 */

import process from 'node:process'

const parseArgs = (argv) => {
  const options = {
    url: 'http://localhost:3000',
    screenshot: undefined,
    timeout: 45000
  }
  for (let index = 0; index < argv.length; index++) {
    const argument = argv[index]
    if (argument === '--url') options.url = argv[++index]
    else if (argument === '--screenshot') options.screenshot = argv[++index]
    else if (argument === '--timeout') options.timeout = parseInt(argv[++index], 10)
    else if (argument === '--help') {
      console.log('usage: node scripts/smoke-test.mjs [--url <url>] [--screenshot <file>] [--timeout <ms>]')
      process.exit(0)
    }
  }
  return options
}

const options = parseArgs(process.argv.slice(2))

const loadPlaywright = async () => {
  try {
    return await import('playwright')
  } catch (e) {
    try {
      return await import('playwright-core')
    } catch (e2) {
      console.error('playwright is not installed.')
      console.error('install it with : npm install --no-save playwright && npx playwright install chromium')
      process.exit(2)
    }
  }
}

const parseColor = (value) => {
  if (!value) return [0, 0, 0, 1]
  const match = String(value).match(/rgba?\(([^)]+)\)/)
  if (!match) return [0, 0, 0, 1]
  const parts = match[1].split(',').map((part) => parseFloat(part.trim()))
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0, parts.length > 3 ? parts[3] : 1]
}

const composite = (foreground, background) => {
  const alpha = foreground[3]
  return [0, 1, 2].map((index) => foreground[index] * alpha + background[index] * (1 - alpha))
}

const luminance = (rgb) => {
  const channels = rgb.map((value) => {
    const channel = value / 255
    return channel <= 0.03928 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4)
  })
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]
}

const contrast = (first, second) => {
  const one = luminance(first)
  const two = luminance(second)
  const high = Math.max(one, two)
  const low = Math.min(one, two)
  return (high + 0.05) / (low + 0.05)
}

const scenarios = [
  { name: 'mobile dark', viewport: { width: 360, height: 800 }, colorScheme: 'dark', mobile: true },
  { name: 'mobile light', viewport: { width: 360, height: 800 }, colorScheme: 'light', mobile: true },
  { name: 'desktop dark', viewport: { width: 1280, height: 800 }, colorScheme: 'dark', mobile: false },
  { name: 'desktop light', viewport: { width: 1280, height: 800 }, colorScheme: 'light', mobile: false }
]

const check = (results, name, ok, details) => {
  results.push({ name, ok, details })
  const status = ok ? 'ok  ' : 'FAIL'
  console.log(`${status} ${name}${details ? ` (${details})` : ''}`)
}

/*
 * The editor : it must start, accept typing, and render the starter project.
 */
const checkEditor = async (page, results, scenario) => {
  // the starter project is loaded into the editor, when the application starts
  let starterLoaded = false
  try {
    await page.waitForFunction(() => {
      const studio = window.__jscadStudio
      if (!studio || !studio.editor) return false
      const code = studio.editor.getCode()
      return typeof code === 'string' && code.indexOf('primitives') > -1
    }, undefined, { timeout: options.timeout })
    starterLoaded = true
  } catch (e) {
    starterLoaded = false
  }
  check(results, 'the starter project is loaded in the editor', starterLoaded)

  // open the panel of the editor
  const selectors = scenario.mobile ? ['#tabCode', '#toggleEditor'] : ['#toggleEditor', '#tabCode']
  let opened
  for (const selector of selectors) {
    const clicked = await page.evaluate((sel) => {
      const button = document.querySelector(sel)
      if (!button) return false
      button.click()
      return true
    }, selector)
    if (clicked) {
      opened = selector
      break
    }
  }
  check(results, 'the panel of the editor can be opened', !!opened, opened || 'not found')

  // the editor itself : CodeMirror must be there
  let hasCodeMirror = false
  try {
    await page.waitForSelector('.CodeMirror', { timeout: options.timeout })
    hasCodeMirror = true
  } catch (e) {
    hasCodeMirror = false
  }
  check(results, 'the editor is created (CodeMirror)', hasCodeMirror)
  if (!hasCodeMirror) return

  // the original code : the drone starter
  const original = await page.evaluate(() => window.__jscadStudio.editor.getCode())

  // typing in the editor : the code must change
  await page.evaluate(() => window.__jscadStudio.editor.setCode(''))
  await page.evaluate(() => {
    const input = document.querySelector('.CodeMirror textarea')
    if (input) input.focus()
  })
  await page.keyboard.type('const smoke = 1')
  const typed = await page.evaluate(() => window.__jscadStudio.editor.getCode())
  check(results, 'the editor accepts typing', typed === 'const smoke = 1', JSON.stringify(typed))

  // restore the drone starter, and render it
  await page.evaluate((code) => window.__jscadStudio.editor.setCode(code), original)
  const requested = await page.evaluate(() => {
    const button = document.getElementById('renderBtn')
    if (button) {
      button.click()
      return true
    }
    return !!window.__jscadStudio.editor.render()
  })
  check(results, 'the render of the starter project is requested', !!requested)

  const readPolys = async () => page.evaluate(() => {
    const hud = document.getElementById('hud')
    const match = hud ? hud.textContent.match(/(\d+)\s+polys/) : null
    return match ? parseInt(match[1], 10) : 0
  })

  let polys = 0
  try {
    await page.waitForFunction(() => {
      const hud = document.getElementById('hud')
      if (!hud) return false
      const match = hud.textContent.match(/(\d+)\s+polys/)
      return match ? parseInt(match[1], 10) > 0 : false
    }, undefined, { timeout: options.timeout })
  } catch (e) {
    polys = await readPolys()
  }
  if (!polys) polys = await readPolys()
  check(results, 'the drone starter renders (polys > 0)', polys > 0, `${polys} polys`)

  // the geometry is built by a worker : an error there is displayed in the error panel
  await new Promise((resolve) => setTimeout(resolve, 300))
  const workerErrors = await page.evaluate(() => {
    const panel = document.querySelector('.errorPanelMessage')
    const reported = (window.__JSCAD_ERRORS__ || []).map((error) => `${error.message} ${error.detail || ''}`.trim())
    return {
      panel: panel ? panel.textContent.trim() : '',
      reported
    }
  })
  const broken = workerErrors.reported
    .concat(workerErrors.panel ? [workerErrors.panel] : [])
    .filter((text) => /Assignment to constant variable|constant variable/i.test(text))
  const noWorkerError = broken.length === 0 && workerErrors.panel === ''
  check(results, 'the drone starter renders without any worker error', noWorkerError,
    broken.join(' | ') || workerErrors.panel)
}

/*
 * The gestures of the viewer.
 *
 * Touch events are dispatched on the canvas of the viewer, followed by mouse
 * events. The touch sequences include the cases which used to crash :
 * a touchend event has an empty list of touches, and several fingers may be
 * lifted one after the other.
 *
 * Then the buttons of the viewer (Top, Front, Side and Perspective) are tapped.
 * No error (ie about 'pageX') must be reported, and the viewer must still render.
 */
const checkGestures = async (page, results) => {
  const outcome = await page.evaluate(async () => {
    const canvas = document.getElementById('renderTarget')
    if (!canvas) return { noCanvas: true, missing: [], tapped: [], errors: [] }

    const errors = []
    const onError = (event) => {
      errors.push(event.message || (event.error && event.error.message) || String(event.error))
    }
    window.addEventListener('error', onError)

    const makeTouch = (type, points, changed) => {
      const event = new window.Event(type, { bubbles: true, cancelable: true })
      const toTouches = (list) => (list || []).map((point, index) => ({
        pageX: point[0],
        pageY: point[1],
        clientX: point[0],
        clientY: point[1],
        identifier: index
      }))
      event.touches = toTouches(points)
      event.changedTouches = toTouches(changed)
      return event
    }

    const bounds = canvas.getBoundingClientRect()
    const x = bounds.left + bounds.width / 2
    const y = bounds.top + bounds.height / 2

    // an error thrown by a listener must not stop the test
    const dispatch = (target, event) => {
      try {
        target.dispatchEvent(event)
        return true
      } catch (e) {
        errors.push(e && e.message ? e.message : String(e))
        return false
      }
    }

    // one finger, then a second one : the fingers are lifted one after the other
    dispatch(canvas, makeTouch('touchstart', [[x, y]], [[x, y]]))
    dispatch(canvas, makeTouch('touchstart', [[x, y], [x + 40, y + 10]], [[x + 40, y + 10]]))
    dispatch(canvas, makeTouch('touchend', [], [[x, y]]))
    dispatch(canvas, makeTouch('touchend', [], [[x + 40, y + 10]]))
    // a touchend without any touch at all
    dispatch(canvas, makeTouch('touchend', [], []))
    // a touch which does not move
    dispatch(canvas, makeTouch('touchstart', [[x, y]], [[x, y]]))
    dispatch(canvas, makeTouch('touchmove', [[x, y]], [[x, y]]))
    dispatch(canvas, makeTouch('touchend', [], [[x, y]]))

    // the mouse, for the same gestures
    const mouse = (type, px, py) => {
      dispatch(canvas, new window.MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        clientX: px,
        clientY: py
      }))
    }
    mouse('mousedown', x, y)
    mouse('mousemove', x + 5, y + 5)
    mouse('mouseup', x + 5, y + 5)

    // the buttons of the viewer : Top, Front, Side and Perspective
    const tapped = []
    const tap = (id) => {
      const button = document.getElementById(id)
      if (!button) return false
      const buttonBounds = button.getBoundingClientRect()
      const px = buttonBounds.left + buttonBounds.width / 2
      const py = buttonBounds.top + buttonBounds.height / 2
      dispatch(button, makeTouch('touchstart', [[px, py]], [[px, py]]))
      dispatch(button, makeTouch('touchend', [], [[px, py]]))
      dispatch(button, new window.MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX: px, clientY: py }))
      dispatch(button, new window.MouseEvent('mouseup', { bubbles: true, cancelable: true, clientX: px, clientY: py }))
      try {
        button.click()
      } catch (e) {
        errors.push(e && e.message ? e.message : String(e))
      }
      tapped.push(id)
      return true
    }
    const buttons = ['viewTopBtn', 'viewFrontBtn', 'viewSideBtn', 'toggleProjectionBtn']
    const missing = buttons.filter((id) => !tap(id))

    // the gestures are processed asynchronously : wait for them
    await new Promise((resolve) => setTimeout(resolve, 500))

    window.removeEventListener('error', onError)

    return { missing, tapped, errors }
  })

  if (outcome.noCanvas) {
    check(results, 'the canvas of the viewer is available', false, 'not found')
    return
  }

  const missing = outcome.missing || []
  check(results, 'the buttons of the viewer are tapped', missing.length === 0, missing.join(' | '))

  const pageXErrors = outcome.errors.filter((text) => /pageX/i.test(text))
  check(results, 'no error about pageX during the gestures', pageXErrors.length === 0, pageXErrors.join(' | '))

  // the viewer must still render the model
  let polys = 0
  try {
    await page.waitForFunction(() => {
      const hud = document.getElementById('hud')
      if (!hud) return false
      const match = hud.textContent.match(/(\d+)\s+polys/)
      return match ? parseInt(match[1], 10) > 0 : false
    }, undefined, { timeout: options.timeout })
  } catch (e) {
    polys = await page.evaluate(() => {
      const hud = document.getElementById('hud')
      const match = hud ? hud.textContent.match(/(\d+)\s+polys/) : null
      return match ? parseInt(match[1], 10) : 0
    })
  }
  check(results, 'the viewer still renders after the gestures', polys > 0, `${polys} polys`)

  // the errors may be reported a little later
  await new Promise((resolve) => setTimeout(resolve, 500))

  const errors = await page.evaluate(() => {
    const panel = document.querySelector('.errorPanelMessage')
    const reported = (window.__JSCAD_ERRORS__ || []).map((error) => `${error.message} ${error.detail || ''}`.trim())
    return reported.concat(panel ? [panel.textContent.trim()] : [])
  })
  const broken = errors.filter((text) => /pageX|constant variable/i.test(text))
  check(results, 'no error was reported during the gestures', broken.length === 0, broken.join(' | '))
}

const runScenario = async (browser, scenario) => {
  const results = []
  const context = await browser.newContext({
    viewport: scenario.viewport,
    colorScheme: scenario.colorScheme,
    isMobile: false,
    hasTouch: scenario.mobile
  })
  const page = await context.newPage()

  const consoleErrors = []
  const pageErrors = []
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text())
  })
  page.on('pageerror', (error) => pageErrors.push(error.message))

  console.log(`\n--- ${scenario.name} (${scenario.viewport.width}x${scenario.viewport.height}) ---`)

  try {
    await page.goto(options.url, { waitUntil: 'domcontentloaded', timeout: options.timeout })
  } catch (e) {
    check(results, 'the page is loaded', false, e.message)
    await context.close()
    return results
  }
  check(results, 'the page is loaded', true)

  let ready = false
  try {
    await page.waitForFunction(() => window.__JSCAD_READY__ === true, undefined, { timeout: options.timeout })
    ready = true
  } catch (e) {
    ready = false
  }
  check(results, 'the application is ready', ready, ready ? '' : 'the application did not render')

  const layout = await page.evaluate(() => {
    const sizeOf = (selector) => {
      const element = document.querySelector(selector)
      if (!element) return undefined
      const bounds = element.getBoundingClientRect()
      const style = window.getComputedStyle(element)
      return {
        width: bounds.width,
        height: bounds.height,
        display: style.display,
        visibility: style.visibility,
        opacity: style.opacity,
        color: style.color,
        backgroundColor: style.backgroundColor
      }
    }
    return {
      container: sizeOf('#container'),
      header: sizeOf('#header'),
      bottomBar: sizeOf('#bottomBar'),
      canvas: sizeOf('#renderTarget'),
      bodyBackground: window.getComputedStyle(document.body).backgroundColor,
      errors: (window.__JSCAD_ERRORS__ || []).map((error) => `${error.message} ${error.detail || ''}`.trim())
    }
  })

  check(results, 'the container is displayed', !!layout.container && layout.container.width > 0 && layout.container.height > 0,
    layout.container ? `${Math.round(layout.container.width)}x${Math.round(layout.container.height)}` : 'not found')

  if (scenario.mobile) {
    const header = layout.header
    const visible = !!header && header.width > 0 && header.height > 0 && header.display !== 'none' && header.visibility !== 'hidden'
    check(results, 'the header is displayed', visible, header ? `${Math.round(header.width)}x${Math.round(header.height)}` : 'not found')

    const bottomBar = layout.bottomBar
    const bottomVisible = !!bottomBar && bottomBar.width > 0 && bottomBar.height > 0 && bottomBar.display !== 'none' && bottomBar.visibility !== 'hidden'
    check(results, 'the bottom bar is displayed', bottomVisible, bottomBar ? `${Math.round(bottomBar.width)}x${Math.round(bottomBar.height)}` : 'not found')
  }

  const canvas = layout.canvas
  check(results, 'the canvas of the viewer is displayed', !!canvas && canvas.width > 0 && canvas.height > 0,
    canvas ? `${Math.round(canvas.width)}x${Math.round(canvas.height)}` : 'not found')

  // the text of the header must be readable
  if (layout.header) {
    const page_ = parseColor(layout.bodyBackground)
    const pageBackground = page_[3] < 1 ? composite(page_, [255, 255, 255]) : page_.slice(0, 3)
    const headerBackground = composite(parseColor(layout.header.backgroundColor), pageBackground)
    const headerText = parseColor(layout.header.color)
    const ratio = contrast(headerText.slice(0, 3), headerBackground)
    check(results, 'the header is readable', ratio >= 3, `contrast ${ratio.toFixed(2)}`)
  }

  check(results, 'no error was reported', layout.errors.length === 0, layout.errors.join(' | '))
  check(results, 'no uncaught error', pageErrors.length === 0, pageErrors.join(' | '))
  check(results, 'no error in the console', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '))

  // the editor, and the rendering of the starter project
  try {
    await checkEditor(page, results, scenario)
  } catch (e) {
    check(results, 'the editor works', false, e.message)
  }

  // the gestures of the viewer (touch, mouse and the buttons of the viewer)
  try {
    await checkGestures(page, results)
  } catch (e) {
    check(results, 'the gestures work', false, e.message)
  }

  if (options.screenshot) {
    const file = options.screenshot.includes('.png')
      ? options.screenshot
      : `${options.screenshot}-${scenario.name.replace(/\s+/g, '-')}.png`
    try {
      await page.screenshot({ path: file, fullPage: false })
      console.log(`     the screenshot is in ${file}`)
    } catch (e) {
      console.log(`     unable to save the screenshot: ${e.message}`)
    }
  }

  await context.close()
  return results
}

const main = async () => {
  const playwright = await loadPlaywright()
  const browser = await playwright.chromium.launch({ args: ['--no-sandbox'] })

  let all = []
  try {
    for (const scenario of scenarios) {
      const results = await runScenario(browser, scenario)
      all = all.concat(results)
    }
  } finally {
    await browser.close()
  }

  const failed = all.filter((result) => !result.ok)
  console.log(`\n${all.length - failed.length}/${all.length} checks passed`)
  if (failed.length) {
    console.log('the failed checks are :')
    failed.forEach((result) => console.log(` - ${result.name} ${result.details || ''}`))
    process.exit(1)
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
