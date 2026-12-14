import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import postcss from 'postcss'

const read = path => fs.readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const theme = postcss.parse(read('app/fizz-studio.css'))
const rules = []
theme.walkRules(rule => rules.push(rule))
const selectors = rules.map(rule => rule.selector).join('\n')

test('studio paper, ink and accent colours match the assistant and installed app', () => {
  const palette = Object.fromEntries(rules.find(rule => rule.selector === '.fizz-studio').nodes.map(d => [d.prop, d.value]))
  for (const name of ['paper', 'ink', 'lime', 'aqua']) {
    const colour = palette['--studio-' + name]
    assert.ok(colour)
    assert.ok(read('app/ask/ask.css').includes('--' + name + ':' + colour))
  }
  assert.ok(read('app/manifest.ts').includes('theme_color: "' + palette['--studio-paper'] + '"'))
  assert.ok(read('app/layout.tsx').includes('import "./fizz-studio.css"'))
})

test('theme decorates only screens and local art; print and export renderer stay independent', () => {
  for (const rule of rules) {
    let parent = rule.parent
    while (parent && !(parent.name === 'media' && /\bscreen\b/.test(parent.params))) parent = parent.parent
    assert.ok(parent, rule.selector)
  }
  assert.doesNotMatch(selectors, /\.print-container|\.page-wrapper|\.page-inner|\.repair-ledger-table|\.twin-flat-grid/)
  assert.ok(rules.filter(rule => rule.selector.includes('.report-workspace')).every(rule => rule.selector.includes(':not(.report-export-mode)')))
  const urls = [...theme.toString().matchAll(/url\("([^"]+)"\)/g)].map(match => match[1])
  assert.deepEqual(urls, ['/fizz-route-stamp.svg'])
  assert.doesNotMatch(read('public/fizz-route-stamp.svg'), /<(script|image|foreignObject)\b|\bhref=/i)
})

test('restyling never forces the navigation dock visible or targets the assistant dock', () => {
  for (const rule of rules.filter(rule => rule.selector.includes('.fleet-nav-'))) {
    assert.ok(rule.selector.includes(':not(:has(.fizz-ask))'))
    assert.ok(rule.nodes.every(node => !['display', 'visibility', 'position', 'z-index', 'pointer-events'].includes(node.prop)))
  }
})
