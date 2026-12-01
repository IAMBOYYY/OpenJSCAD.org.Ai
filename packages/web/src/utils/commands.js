const { create } = require('@most/create')
const most = require('most')

/*
 * A simple command channel, used to trigger actions from outside of the
 * reactive flows (buttons, keyboard shortcuts, the AI layer).
 */

let sendCommand

const command$ = most.multicast(create((add) => {
  sendCommand = add
}))

const send = (command) => {
  if (!sendCommand) return false
  sendCommand(command)
  return true
}

module.exports = { stream: command$, send }
