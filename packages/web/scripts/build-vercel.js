/*
 * The build of the static site, for Vercel.
 *
 * 1. the examples are copied (and examples.json is created) when they are
 *    missing : the web application imports examples/examples.json
 * 2. the bundle is built (browserify + uglifyify)
 * 3. the static output is assembled in packages/web/public
 *
 * Usage: node packages/web/scripts/build-vercel.js
 */

const fs = require('fs')
const path = require('path')
const { execSync } = require('child_process')

const webRoot = path.resolve(__dirname, '..')
const output = path.join(webRoot, 'public')

const FOLDERS = ['css', 'dist', 'fonts', 'imgs', 'locales', 'data', 'examples', 'starter']
const FILES = ['manifest.webmanifest', 'sw.js']

const log = (message) => console.log(`[build:vercel] ${message}`)

const exists = (target) => fs.existsSync(target)

const copyDir = (source, target) => {
  fs.mkdirSync(target, { recursive: true })
  fs.readdirSync(source).forEach((name) => {
    const from = path.join(source, name)
    const to = path.join(target, name)
    const stats = fs.statSync(from)
    if (stats.isDirectory()) {
      copyDir(from, to)
    } else {
      fs.copyFileSync(from, to)
    }
  })
}

/*
 * The examples are copied by the postinstall script of the web package.
 * It is run again here when the folder is missing.
 */
const buildExamples = () => {
  const examplesJson = path.join(webRoot, 'examples', 'examples.json')
  if (exists(examplesJson)) {
    log('the examples are already there')
    return
  }
  log('copying the examples')
  execSync('node postInstall.js', { cwd: webRoot, stdio: 'inherit' })
}

/*
 * The bundle of the application.
 */
const buildBundle = () => {
  log('building the bundle')
  execSync('npm run build', { cwd: webRoot, stdio: 'inherit' })
}

/*
 * The static output.
 */
const buildOutput = () => {
  log('assembling the output')
  fs.rmSync(output, { recursive: true, force: true })
  fs.mkdirSync(output, { recursive: true })

  // the entry point
  fs.copyFileSync(path.join(webRoot, 'demo.html'), path.join(output, 'index.html'))
  fs.copyFileSync(path.join(webRoot, 'demo.html'), path.join(output, 'demo.html'))

  FOLDERS.forEach((name) => {
    const source = path.join(webRoot, name)
    if (!exists(source)) {
      log(`skipping ${name} (not found)`)
      return
    }
    copyDir(source, path.join(output, name))
  })

  FILES.forEach((name) => {
    const source = path.join(webRoot, name)
    if (!exists(source)) {
      log(`skipping ${name} (not found)`)
      return
    }
    fs.copyFileSync(source, path.join(output, name))
  })

  log(`the output is ready in ${output}`)
}

const main = () => {
  buildExamples()
  buildBundle()
  buildOutput()
}

main()
