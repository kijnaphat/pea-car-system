'use client'

import { useState } from 'react'
import { Icon } from '@iconify/react'
import MileageCorrectionPanel from '@/app/admin/components/MileageCorrectionPanel'
import MaintenanceBillingPanel from '@/app/admin/components/MaintenanceBillingPanel'
import FuelCorrectionPanel from '@/app/admin/components/FuelCorrectionPanel'
import MachineHoursCorrectionPanel from '@/app/admin/components/MachineHoursCorrectionPanel'

export default function DataManagementPanel({
  mileageAnomalyCount,
  pendingBillingCount,
  onAnomalyCountChange,
  onPendingBillingCountChange,
}) {
  const [activeTab, setActiveTab] = useState(pendingBillingCount > 0 ? 'maintenance' : 'mileage')

  const tabs = [
    { id: 'mileage', label: 'เลขไมล์', icon: 'ph:speedometer-duotone', count: mileageAnomalyCount },
    { id: 'machine-hours', label: 'ชั่วโมงเครื่องจักร', icon: 'ph:timer-duotone' },
    { id: 'fuel', label: 'ข้อมูลเติมน้ำมัน', icon: 'ph:gas-pump-duotone', count: 0, badge: 'ใหม่' },
    { id: 'maintenance', label: 'ข้อมูลซ่อมรอวางบิล', icon: 'ph:receipt-duotone', count: pendingBillingCount },
  ]

  return (
    <div className="space-y-4">
      <div className="admin-data-tabs flex gap-2 overflow-x-auto rounded-[10px] border border-[#dce1e2] bg-white p-2">
        {tabs.map(tab => (
          <button key={tab.id} type="button" onClick={() => setActiveTab(tab.id)} className={`flex min-w-fit flex-1 items-center justify-center gap-2 rounded-[8px] px-4 py-3 text-[12px] font-semibold transition-colors ${activeTab === tab.id ? 'is-active bg-[#f1eaf3] text-[#5b246b]' : 'bg-white text-[#687279]'}`}>
            <Icon icon={tab.icon} width="19" height="19" />
            {tab.label}
            {tab.badge && <span className={`rounded-full px-2 py-0.5 text-[8px] font-black ${activeTab === tab.id ? 'bg-white/20 text-white' : 'bg-[#efffc9] text-[#4a6f00]'}`}>{tab.badge}</span>}
            {tab.count > 0 && <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-[#ff453a] px-1.5 py-0.5 text-[9px] font-bold text-white">{tab.count > 99 ? '99+' : tab.count}</span>}
          </button>
        ))}
      </div>

      {activeTab === 'mileage' && <MileageCorrectionPanel onAnomalyCountChange={onAnomalyCountChange} />}
      {activeTab === 'machine-hours' && <MachineHoursCorrectionPanel />}
      {activeTab === 'fuel' && <FuelCorrectionPanel />}
      {activeTab === 'maintenance' && <MaintenanceBillingPanel onPendingCountChange={onPendingBillingCountChange} />}
    </div>
  )
}
