import assert from 'node:assert/strict'
import test from 'node:test'
import { parseMachineHours, machineHoursUsed, reportMachineHours, totalReportMachineHours } from '../lib/machineHours.mjs'

test('meter accepts zero and decimals but rejects missing or malformed values', () => {
  assert.equal(parseMachineHours('0'), 0)
  assert.equal(parseMachineHours('125,75'), 125.75)
  assert.equal(parseMachineHours('99999999.99'), 99999999.99)
  for (const value of [null, '', ' ', -1, '25.001', '1e3', '1,234', '100000000', NaN, Infinity]) {
    assert.equal(parseMachineHours(value), null)
  }
})

test('ยพ.6 prints the trip difference including zero, not the meter total', () => {
  assert.equal(machineHoursUsed(125.8, 128.1), 2.3)
  assert.equal(machineHoursUsed(0.1, 0.3), 0.2)
  assert.equal(machineHoursUsed(3, 2), null)
  assert.equal(reportMachineHours({ machine_hours_start: '125.80', machine_hours_end: '128.10' }), '2.3')
  assert.equal(reportMachineHours({ machine_hours_start: 0, machine_hours_end: 0 }), '0')
  assert.equal(reportMachineHours({ machine_hours_start: 10, machine_hours_end: null }), '')
  assert.equal(reportMachineHours({ start_mileage: 100, end_mileage: 150 }), '')
  assert.equal(reportMachineHours({ _repairOnly: true, machine_hours: 1.5 }), 1.5)
})

test('ยพ.6 totals the hours shown across all report rows, including repair-only rows', () => {
  const trips = [
    ...Array.from({ length: 12 }, () => ({ machine_hours_start: '125.80', machine_hours_end: '128.10' })),
    { machine_hours_start: '270.00', machine_hours_end: '270.20' },
    { _repairOnly: true, machine_hours: '1.25' },
  ]
  assert.equal(totalReportMachineHours(trips), 29.05)
  assert.equal(totalReportMachineHours([{ machine_hours_start: '0.00', machine_hours_end: '0.00' }]), 0)
  assert.equal(totalReportMachineHours([
    { start_mileage: 100, end_mileage: 150 },
    { machine_hours_start: 10, machine_hours_end: null },
    { _repairOnly: true, machine_hours: null },
    { _repairOnly: true, machine_hours: '' },
  ]), null)
})
