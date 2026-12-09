export const FLEET_BOARD_LANES = [
  { id: 'available', label: 'พร้อมใช้งาน', description: 'รถที่พร้อมสำหรับภารกิจถัดไป', icon: 'ph:car-profile' },
  { id: 'busy', label: 'กำลังใช้งาน', description: 'อยู่ระหว่างภารกิจหรือกำลังชาร์จ', icon: 'ph:path' },
  { id: 'maintenance', label: 'กำลังซ่อม', description: 'ติดตามรายการและความคืบหน้าการซ่อม', icon: 'ph:wrench' },
]

/** Derive a view from the existing snapshot. Never mutate cars or infer availability. */
export function groupFleetBoardCars(cars = []) {
  const lanes = FLEET_BOARD_LANES.map(lane => ({ ...lane, cars: [] }))
  const byStatus = new Map(lanes.map(lane => [lane.id, lane]))
  const unknown = []
  for (const car of cars) {
    const lane = byStatus.get(car.status)
    if (lane) lane.cars.push(car)
    else unknown.push(car)
  }
  if (unknown.length) lanes.push({ id: 'other', label: 'รอตรวจสอบสถานะ', description: 'ยังไม่สามารถระบุความพร้อมของรถได้', icon: 'ph:question', cars: unknown })
  return lanes
}
