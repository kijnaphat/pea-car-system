import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import postcss from 'postcss'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('blocking repair dialogs hide both bottom navigation and its spacer on screen', () => {
  const css = postcss.parse(read('app/components/fleet-bottom-nav.css'))
  const rules = []
  css.walkRules(rule => { if (rule.selector.startsWith('body:has(')) rules.push(rule) })
  assert.equal(rules.length, 1)
  const rule = rules[0]
  assert.equal(rule.parent.name, 'media')
  assert.equal(rule.parent.params, 'screen')
  for (const role of ['dialog', 'alertdialog']) {
    assert.ok(rule.selector.includes(`[role="${role}"][aria-modal="true"]:not([hidden], [aria-hidden="true"])`))
  }
  assert.ok(rule.selector.includes('dialog[open]:modal'), 'closed or modeless native dialogs do not hide navigation')
  assert.ok(rule.selector.includes('.admin-confirm-overlay'), 'legacy blocking admin confirmations remain usable')
  assert.ok(rule.selector.endsWith(':is(.fleet-nav-shell, .global-nav-spacer.fleet-nav-spacer)'))
  assert.ok(rule.nodes.some(node => node.prop === 'display' && node.value === 'none' && node.important))
  assert.doesNotMatch(rule.selector, /\.pea-admin|\.kpn-admin|\.kpn-home|overflow/)

  for (const path of ['app/components/MaintenanceActionModal.js', 'app/admin/components/MaintenanceBillingPanel.js']) {
    assert.match(read(path), /role="dialog" aria-modal="true"/, `${path}: repair form exposes a blocking dialog marker`)
  }
})

test('ordinary routes keep the four destinations and vehicle-specific workflows still omit navigation', () => {
  const nav = read('app/components/GlobalBottomNav.js')
  assert.ok(nav.includes("const isVehicleWorkflow = Boolean(searchParams.get('car_id'))"))
  assert.ok(nav.includes('if (isVehicleWorkflow) return null'))
  assert.deepEqual([...nav.matchAll(/path:'([^']+)'/g)].map(match => match[1]), ['/', '/dashboard', '/admin', '/ask'])
  assert.doesNotMatch(nav, /pathname[^\n]*(?:return null|hidden)/)
})
