// Keep the precision and upper bound in sync with the database constraints.
export function parseMachineHours(value) {
  if (value == null) return null
  const text = String(value).trim()
  if (!/^\d{1,8}(?:[.,]\d{1,2})?$/.test(text)) return null
  return Number(text.replace(',', '.'))
}

export function machineHoursUsed(start, end) {
  const before = parseMachineHours(start)
  const after = parseMachineHours(end)
  if (before == null || after == null || after < before) return null
  return (Math.round(after * 100) - Math.round(before * 100)) / 100
}

export function formatMachineHours(value) {
  const hours = parseMachineHours(value)
  return hours == null ? '' : hours.toLocaleString('th-TH', { maximumFractionDigits: 2 })
}

export function reportMachineHours(log) {
  return log?._repairOnly ? (log.machine_hours ?? '') : formatMachineHours(machineHoursUsed(log?.machine_hours_start, log?.machine_hours_end))
}

// Sum the values in the report column, not the cumulative meter readings.
export function totalReportMachineHours(rows) {
  let hundredths = null
  for (const row of rows) {
    const hours = row._repairOnly
      ? (row.machine_hours == null || String(row.machine_hours).trim() === '' ? null : Number(row.machine_hours))
      : machineHoursUsed(row.machine_hours_start, row.machine_hours_end)
    if (hours == null || !Number.isFinite(hours) || hours < 0) continue
    hundredths = (hundredths ?? 0) + Math.round(hours * 100)
  }
  return hundredths == null ? null : hundredths / 100
}
