/*
 * Repair of the known broken starter designs.
 *
 * The starter project of the old versions ('Drone') failed to render with
 * 'roundRadius must be smaller than the radius of all dimensions', and the
 * broken design was saved in the browsers of the users. The known broken
 * designs are recognized and replaced by the current starter code when they
 * are loaded.
 */

const STARTER_URL = 'starter/drone.js'

const isBrokenStarter = (code) => typeof code === 'string' &&
  code.toLowerCase().indexOf('parametric quadcopter drone') !== -1 &&
  code.indexOf('roundRadius: p.armWidth / 3') !== -1

let repairedStarterCode

/*
 * The code to use for the given design : the current starter code when the
 * design is a known broken starter, the given code otherwise.
 */
const repairCode = async (code, fetchImpl) => {
  if (!isBrokenStarter(code)) return code
  try {
    if (!repairedStarterCode) {
      const fetcher = fetchImpl || fetch
      const response = await fetcher(STARTER_URL)
      if (response.ok) repairedStarterCode = await response.text()
    }
  } catch (e) {
    repairedStarterCode = undefined
  }
  return repairedStarterCode || code
}

/* for the tests : forget the cached starter code */
const reset = () => {
  repairedStarterCode = undefined
}

module.exports = { STARTER_URL, isBrokenStarter, repairCode, reset }
