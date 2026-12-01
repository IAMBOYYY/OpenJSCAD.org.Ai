const test = require('ava')

const { parse, resolveModel, suggest, help, COMMANDS } = require('./commands')

const aliases = {
  gemini: 'gemini',
  g: 'gemini',
  nvidia: 'nvidia',
  n: 'nvidia',
  claude: 'anthropic'
}

const options = { aliases, defaultTarget: 'gemini' }

test('a plain text goes to the default target', (t) => {
  const parsed = parse('make a drone', options)
  t.is(parsed.kind, 'chat')
  t.is(parsed.provider, 'gemini')
  t.is(parsed.text, 'make a drone')
})

test('an alias selects the provider', (t) => {
  const parsed = parse('/nvidia make it faster', options)
  t.is(parsed.kind, 'chat')
  t.is(parsed.provider, 'nvidia')
  t.is(parsed.text, 'make it faster')
})

test('a short alias works too', (t) => {
  const parsed = parse('/g a box', options)
  t.is(parsed.kind, 'chat')
  t.is(parsed.provider, 'gemini')
})

test('a model can be given after the alias', (t) => {
  const parsed = parse('/gemini:2.5-flash make a drone', options)
  t.is(parsed.kind, 'chat')
  t.is(parsed.provider, 'gemini')
  t.is(parsed.model, '2.5-flash')
  t.is(parsed.text, 'make a drone')
})

test('a command is recognized', (t) => {
  const parsed = parse('/quality draft', options)
  t.is(parsed.kind, 'command')
  t.is(parsed.command, 'quality')
  t.is(parsed.args, 'draft')
})

test('a command cannot be used in a chain', (t) => {
  const parsed = parse('/gemini a /quality high', options)
  t.is(parsed.kind, 'error')
})

test('a chain runs the segments in order', (t) => {
  const parsed = parse('/gemini analyse this /nvidia write the code', options)
  t.is(parsed.kind, 'chain')
  t.is(parsed.segments.length, 2)
  t.is(parsed.segments[0].provider, 'gemini')
  t.is(parsed.segments[0].text, 'analyse this')
  t.is(parsed.segments[1].provider, 'nvidia')
  t.is(parsed.segments[1].text, 'write the code')
})

test('a chain keeps the new lines of the segments', (t) => {
  const parsed = parse('/gemini line one\nline two /nvidia line three', options)
  t.is(parsed.kind, 'chain')
  t.is(parsed.segments[0].text, 'line one\nline two')
  t.is(parsed.segments[1].text, 'line three')
})

test('a slash inside a quoted text is not a command', (t) => {
  const parsed = parse('/gemini make a "a / b" sign', options)
  t.is(parsed.kind, 'chat')
  t.is(parsed.text, 'make a "a / b" sign')
})

test('a slash in the middle of a word is not a command', (t) => {
  const parsed = parse('make a 1/2 scale model', options)
  t.is(parsed.kind, 'chat')
  t.is(parsed.text, 'make a 1/2 scale model')
})

test('an unknown command gives an error with suggestions', (t) => {
  const parsed = parse('/qualiy draft', options)
  t.is(parsed.kind, 'error')
  t.true(parsed.error.indexOf('qualiy') > -1)
  t.true(parsed.suggestions.indexOf('quality') > -1)
})

test('the text before the command is refused', (t) => {
  const parsed = parse('hello /gemini a drone', options)
  t.is(parsed.kind, 'error')
})

test('an empty text is refused', (t) => {
  const parsed = parse('   ', options)
  t.is(parsed.kind, 'error')
})

test('the all command is parallel', (t) => {
  const parsed = parse('/all compare these', options)
  t.is(parsed.kind, 'chat')
  t.true(parsed.parallel)
  t.is(parsed.text, 'compare these')
})

test('the pipeline command is recognized', (t) => {
  const parsed = parse('/pipeline make a drone', options)
  t.is(parsed.kind, 'pipeline')
  t.is(parsed.text, 'make a drone')
})

test('the model is resolved by an exact id', (t) => {
  const models = [{ id: 'gpt-4o' }, { id: 'gpt-4o-mini' }]
  const resolved = resolveModel('gpt-4o', models)
  t.is(resolved.exact.id, 'gpt-4o')
  t.false(resolved.ambiguous)
})

test('the model is resolved by a prefix', (t) => {
  const models = [{ id: 'gpt-4o' }, { id: 'gpt-4o-mini' }]
  const resolved = resolveModel('gpt-4', models)
  t.falsy(resolved.exact)
  t.true(resolved.ambiguous)
  t.is(resolved.matches.length, 2)
})

test('an unknown prefix is not ambiguous', (t) => {
  const resolved = resolveModel('llama', [{ id: 'gpt-4o' }])
  t.falsy(resolved.exact)
  t.false(resolved.ambiguous)
})

test('the suggestions are close to the name', (t) => {
  const suggestions = suggest('qualiy', COMMANDS)
  t.true(suggestions.indexOf('quality') > -1)
})

test('the help lists the commands', (t) => {
  const lines = help(aliases)
  t.true(lines.join('\n').indexOf('/help') > -1)
  t.true(lines.join('\n').indexOf('/gemini') > -1)
})
