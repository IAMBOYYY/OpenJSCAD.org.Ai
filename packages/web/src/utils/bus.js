/*
 * A tiny event bus, used to decouple imperative UI (toasts, sheets) from
 * the reactive streams used by the rest of the application.
 */
const createBus = () => {
  const listeners = {}

  const on = (event, callback) => {
    if (!listeners[event]) listeners[event] = []
    listeners[event].push(callback)
    return () => {
      const index = listeners[event].indexOf(callback)
      if (index > -1) listeners[event].splice(index, 1)
    }
  }

  const emit = (event, data) => {
    const callbacks = listeners[event] || []
    callbacks.slice().forEach((callback) => {
      try {
        callback(data)
      } catch (e) {
        console.warn('bus listener failed for', event, e)
      }
    })
  }

  return { on, emit }
}

// the application wide bus
const bus = createBus()

module.exports = { createBus, bus }
