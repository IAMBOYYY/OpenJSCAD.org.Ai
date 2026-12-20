const test = require('ava')
const fs = require('fs')
const path = require('path')

const { isBrokenStarter, repairCode, reset } = require('./starterRepair')

// the broken starter of the old versions (the one which crashed on the first
// load with 'roundRadius must be smaller than the radius of all dimensions')
const OLD_BROKEN_STARTER = fs.readFileSync(
  path.join(__dirname, '..', '..', 'starter', 'drone.js'),
  'utf8'
)

test('the old broken starter design is recognized', (t) => {
  const broken = OLD_BROKEN_STARTER.replace('safeRound(p.armWidth / 3', 'p.armWidth / 3')
  t.true(isBrokenStarter(broken))
})

test('other code is not touched', (t) => {
  t.false(isBrokenStarter(OLD_BROKEN_STARTER)) // the fixed starter
  t.false(isBrokenStarter('const main = () => 1'))
  t.false(isBrokenStarter(undefined))
  t.false(isBrokenStarter(''))
})

test('the broken design is replaced by the current starter', async (t) => {
  reset()
  const broken = OLD_BROKEN_STARTER.replace('safeRound(p.armWidth / 3', 'p.armWidth / 3')
  const fetchImpl = async () => ({ ok: true, text: async () => 'REPAIRED CODE' })
  const repaired = await repairCode(broken, fetchImpl)
  t.is(repaired, 'REPAIRED CODE')
})

test('a healthy design keeps its code', async (t) => {
  reset()
  let called = false
  const fetchImpl = async () => { called = true; return { ok: true, text: async () => 'X' } }
  const code = 'const main = () => 42'
  t.is(await repairCode(code, fetchImpl), code)
  t.false(called, 'the starter is not fetched when the design is healthy')
})

test('a broken design keeps its code when the starter cannot be fetched', async (t) => {
  reset()
  const broken = OLD_BROKEN_STARTER.replace('safeRound(p.armWidth / 3', 'p.armWidth / 3')
  const fetchImpl = async () => { throw new Error('offline') }
  t.is(await repairCode(broken, fetchImpl), broken)
})
