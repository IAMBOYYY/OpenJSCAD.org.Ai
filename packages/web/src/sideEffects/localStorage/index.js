const callbackToObservable = require('../../most-utils/callbackToObservable')

const makeStorageSideEffect = ({ name }) => {
  const reply = callbackToObservable()

  const sink = (outToStore$) => {
    let enabled = true
    try {
      localStorage.getItem('jscad:')
    } catch (e) {
      enabled = false
    }

    if (!enabled) {
      const commandResponses = callbackToObservable()
      commandResponses.callback({ type: undefined, id: undefined, error: new Error('Local storage not supported in this environment!') })
    } else {
      if (outToStore$) {
        outToStore$.forEach((command) => {
          const { type, key, data } = command
          // const storage = target === `local` ? localStorage : sessionStorage
          try {
            if (type === 'write') {
              localStorage.setItem(`jscad:${name}-${key}`, JSON.stringify(data))
            } else if (type === 'read') {
              const settings = localStorage.getItem(`jscad:${name}-${key}`)
              let allData = {}
              try {
                allData = JSON.parse(settings) || {}
              } catch (e) {
                // the stored data is corrupted : it is ignored
                console.warn(`the stored settings of ${key} are corrupted`, e)
                allData = {}
              }
              reply.callback({ type, key, data: allData })
            }
          } catch (e) {
            // the storage is full, or not available : the application continues
            console.warn(`unable to ${type} the settings of ${key}`, e)
            if (type === 'read') reply.callback({ type, key, data: {} })
          }
        })
      }
    }
  }

  const source = () => {
    const reply$ = reply.stream.multicast()
    return reply$
  }
  return { sink, source }
}

module.exports = makeStorageSideEffect
