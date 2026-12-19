import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import postcss from 'postcss'

const read = path => fs.readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const theme = postcss.parse(read('app/fizz-studio.css'))
const palettes = new Map()
theme.walkRules(rule => {
  const ids = [...rule.selector.matchAll(/\[data-menu-swatch="(\w+)"\]/g)]
  if (ids.length) {
    const colors = Object.fromEntries(rule.nodes.map(d => [d.prop, d.value]))
    for (const [,id] of ids) palettes.set(id, colors)
  }
})
function luminance(hex) {
  const [r,g,b] = hex.slice(1).match(/../g).map(pair => parseInt(pair,16)/255)
    .map(x => x <= .04045 ? x/12.92 : ((x + .055)/1.055)**2.4)
  return .2126*r + .7152*g + .0722*b
}
function contrast(light, dark) { return (luminance(light)+.05)/(luminance(dark)+.05) }

for (const [page, list, binding] of [['admin','sidebarMenus','menu'],['dashboard','categories','cat']]) {
  test(page + ': every current menu ID has a distinct readable full-card swatch', () => {
    const source = read('app/' + page + '/page.js')
    const declaration = source.match(new RegExp('const ' + list + ' = \\[([\\s\\S]*?)\\n  \\]'))
    assert.ok(declaration)
    const ids = [...declaration[1].matchAll(/id: '([^']+)'/g)].map(m=>m[1])
    assert.ok(ids.length >= 4)
    assert.ok(source.includes('data-menu-swatch={' + binding + '.id}'))
    const fills = ids.map(id => {
      const p = palettes.get(id)
      assert.ok(p,id)
      for (const fill of ['--tile-paper','--tile-chip']) {
        assert.ok(contrast(p[fill],p['--tile-ink']) >= 4.5, id+' contrast on '+fill)
      }
      assert.ok(contrast('#ffffff',p['--tile-ink']) >= 4.5, id+' arrow contrast')
      return p['--tile-paper']
    })
    assert.equal(new Set(fills).size, ids.length)
  })
}
