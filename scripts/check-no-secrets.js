/*
 * A quick check : no API key must be committed.
 *
 * Usage: node scripts/check-no-secrets.js
 *
 * The patterns are the usual ones : the keys of the providers, and the
 * tokens of the platforms.
 */

const { execSync } = require('child_process')

const PATTERNS = [
  { name: 'OpenAI', pattern: /sk-[A-Za-z0-9]{20,}/ },
  { name: 'Google / Gemini', pattern: /AIza[0-9A-Za-z\-_]{30,}/ },
  { name: 'Anthropic', pattern: /sk-ant-[A-Za-z0-9\-_]{20,}/ },
  { name: 'xAI', pattern: /xai-[A-Za-z0-9]{20,}/ },
  { name: 'GitHub token', pattern: /gh[pousr]_[A-Za-z0-9]{20,}/ },
  { name: 'Hugging Face', pattern: /hf_[A-Za-z0-9]{20,}/ },
  { name: 'Groq', pattern: /gsk_[A-Za-z0-9]{20,}/ },
  { name: 'Google OAuth', pattern: /ya29\.[0-9A-Za-z\-_]{20,}/ }
]

const listFiles = () => {
  try {
    return execSync('git ls-files', { encoding: 'utf8' })
      .split('\n')
      .filter((file) => file && !file.match(/(^|\/)(dist|node_modules)\//))
  } catch (e) {
    return []
  }
}

const main = () => {
  const files = listFiles()
  let found = 0

  files.forEach((file) => {
    let content
    try {
      content = require('fs').readFileSync(file, 'utf8')
    } catch (e) {
      return
    }
    PATTERNS.forEach((entry) => {
      const match = content.match(entry.pattern)
      if (!match) return
      found++
      const line = content.slice(0, match.index).split('\n').length
      console.log(`possible ${entry.name} key in ${file}:${line}`)
    })
  })

  if (found) {
    console.log(`\n${found} possible secret(s) found. Remove them before committing.`)
    process.exit(1)
  }

  console.log(`no key found in the ${files.length} tracked files`)
}

main()
