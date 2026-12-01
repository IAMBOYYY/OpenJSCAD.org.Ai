const most = require('most')

const { withLatestFrom } = require('../../most-utils')

const actions = ({ sources }) => {
  const setActiveTool$ = most.mergeArray([
    sources.dom.select('#toggleOptions').events('click').map(() => 'options'),
    sources.dom.select('#toggleEditor').events('click').map(() => 'editor'),
    sources.dom.select('#toggleHelp').events('click').map(() => 'help'),
    sources.dom.select('#toggleMore').events('click').map(() => 'more'),
    sources.dom.select('#tabCode').events('click').map(() => 'editor'),
    sources.dom.select('#tabParams').events('click').map(() => 'params'),
    sources.dom.select('#tabAi').events('click').map(() => 'ai'),
    sources.dom.select('#tabMore').events('click').map(() => 'more'),
    sources.dom.select('#moreOptionsBtn').events('click').map(() => 'options'),
    sources.dom.select('#moreHelpBtn').events('click').map(() => 'help'),
    sources.dom.select('.example').events('mouseup').map(() => undefined)
  ])
    .thru(withLatestFrom((state, tool) => {
      const activeTool = state.activeTool === tool ? undefined : tool
      return { activeTool }
    }, sources.state))
    .map((payload) => Object.assign({}, { type: 'setActiveTool', sink: 'state' }, { state: payload }))
    .tap((payload) => {
      // the panels which live outside of the application tree
      const commands = require('../../utils/commands')
      commands.send({ type: 'panel', data: payload.state.activeTool })
    })

  // the view tab closes all panels
  const closePanel$ = sources.dom.select('#tabView').events('click')
    .thru(withLatestFrom((state, _) => ({ activeTool: undefined }), sources.state))
    .map((payload) => Object.assign({}, { type: 'setActiveTool', sink: 'state' }, { state: payload }))
    .tap((payload) => {
      const commands = require('../../utils/commands')
      commands.send({ type: 'panel', data: payload.state.activeTool })
    })

  return { setActiveTool$, closePanel$ }
}

module.exports = actions
