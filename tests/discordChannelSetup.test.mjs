import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const seed = read('supabase/seed_thamaka_discord_channels.sql').replace(/^\s*--.*$/gm, '')

test('Thamaka restores all 35 Discord reference channels without copying credentials', () => {
  const keys = [...seed.matchAll(/^\s*\('([a-z_]+)',/gm)].map(match => match[1])
  assert.equal(keys.length, 35)
  assert.equal(new Set(keys).size, 35)
  for (const key of ['all', 'daily_summary', 'car_out', 'car_return', 'maintenance_report', 'maintenance_billing', 'maintenance_records', 'maintenance_items', 'maintenance_complete', 'discord_admin']) {
    assert.ok(keys.includes(key), key)
  }
  assert.match(seed, /group_key, group_label, false, null/)
  assert.doesNotMatch(seed, /https?:\/\/|vault\.|create_secret|update_secret|net\.|cron\./i)
})

test('catalog repair is idempotent, Thamaka guarded, and never resets existing configuration', () => {
  assert.match(seed, /begin;/)
  assert.match(seed, /name = 'thamaka_structure_only_bootstrap'/)
  assert.ok(seed.indexOf("raise exception") < seed.indexOf('insert into'))
  assert.match(seed, /insert into private\.discord_audit_channels/)
  assert.match(seed, /on conflict \(channel_key\) do nothing/)
  assert.match(seed, /commit;/)
  assert.equal([...seed.matchAll(/insert into /gi)].length, 1)
  assert.doesNotMatch(seed, /\b(?:grant|revoke|update|delete|truncate|drop|alter|create)\b/i)
})

test('empty catalog has a distinct explanation and every Webhook field is labeled and masked', () => {
  const panel = read('app/admin/components/DiscordAuditPanel.js')
  assert.match(panel, /status\.channels\?\.length \? 'ไม่พบ Channel ที่ค้นหา' : 'ยังไม่มีรายการห้อง Discord/)
  assert.match(panel, /type="password" autoComplete="off" aria-label=\{`Webhook URL ของ #\$\{channel\.channel_name\}`\}/)
  assert.match(panel, /supabase\.rpc\('get_discord_audit_channels_status'\)/)
  assert.match(panel, /supabase\.rpc\('configure_discord_audit_channel'/)
  assert.doesNotMatch(panel, /localStorage|sessionStorage|service_role/)
})

test('catalog setup preserves admin authorization and secret-free status RPCs', () => {
  const rpc = read('supabase/migrations/20260826143000_expand_discord_audit_channels.sql')
    .split('create or replace function public.get_discord_audit_channels_status()')[1]
  assert.match(rpc, /app_metadata' ->> 'role'/)
  assert.match(rpc, /using errcode = '42501'/)
  assert.match(rpc, /'configured', c\.webhook_secret_id is not null/)
  assert.doesNotMatch(rpc, /'webhook_secret_id'|'webhook_url'|decrypted_secret/)
})
