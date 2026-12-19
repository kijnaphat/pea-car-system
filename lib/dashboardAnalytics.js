import { isChargeTrip } from './tripActivity.js'

const DAY = 86_400_000
const BANGKOK_OFFSET = 7 * 3_600_000

export function bangkokDay(value = new Date()) {
  if (value == null) return ''
  const time = new Date(value).getTime()
  return Number.isFinite(time) ? new Date(time + BANGKOK_OFFSET).toISOString().slice(0, 10) : ''
}

export function bangkokHour(value) {
  if (!bangkokDay(value)) return null
  return new Date(new Date(value).getTime() + BANGKOK_OFFSET).getUTCHours()
}

export function shiftDashboardDay(day, amount) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day || '')) return ''
  const time = Date.parse(day + 'T00:00:00Z')
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== day) return ''
  return new Date(time + amount * DAY).toISOString().slice(0, 10)
}

export function dashboardDateRange(mode, { month, from, to, now = new Date() } = {}) {
  if (mode === 'all') return { isAllTime: true }
  const today = bangkokDay(now)
  let firstDay, lastDay
  if (mode === 'week') {
    const weekday = new Date(today + 'T00:00:00Z').getUTCDay()
    firstDay = shiftDashboardDay(today, -((weekday + 6) % 7))
    lastDay = shiftDashboardDay(firstDay, 6)
  } else if (mode === 'custom') {
    firstDay = shiftDashboardDay(from, 0)
    lastDay = shiftDashboardDay(to, 0)
  } else {
    firstDay = shiftDashboardDay((mode === 'select_month' ? month : today.slice(0, 7)) + '-01', 0)
    if (firstDay) {
      const date = new Date(firstDay + 'T00:00:00Z')
      date.setUTCMonth(date.getUTCMonth() + 1)
      lastDay = shiftDashboardDay(date.toISOString().slice(0, 10), -1)
    }
  }
  if (!firstDay || !lastDay || lastDay < firstDay) return null
  return {
    firstDay, lastDay, isAllTime: false,
    start: new Date(firstDay + 'T00:00:00+07:00').toISOString(),
    endExclusive: new Date(shiftDashboardDay(lastDay, 1) + 'T00:00:00+07:00').toISOString()
  }
}

// A request may return fewer rows than requested because of the server's max-rows setting.
export async function fetchDashboardRows(makeQuery) {
  const rows = []
  let after = null
  for (;;) {
    let query = makeQuery().order('id', { ascending: true }).limit(1000)
    if (after !== null) query = query.gt('id', after)
    const { data, error } = await query
    if (error) throw error
    if (!Array.isArray(data)) throw new Error('Missing dashboard rows')
    if (!data.length) return rows
    const cursor = data.at(-1).id
    if (cursor == null || cursor === after) throw new Error('Dashboard pagination did not advance')
    rows.push(...data)
    after = cursor
  }
}

export function dashboardNumber(value) {
  if (value == null || String(value).trim() === '') return null
  const n = Number(String(value).replaceAll(',', ''))
  return Number.isFinite(n) ? n : null
}

export function dashboardDistance(row) {
  const start = dashboardNumber(row.start_mileage)
  const end = dashboardNumber(row.end_mileage)
  if (start === null || end === null || start < 0 || end < start) return 0
  return end - start
}

export function isDashboardCompleted(row) {
  return row.is_completed !== false && Boolean(bangkokDay(row.end_time))
}

export function isDashboardDrive(row, car) {
  return row.parent_trip_log_id == null && !isChargeTrip(row, car)
}
