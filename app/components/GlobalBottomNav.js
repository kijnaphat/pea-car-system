'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useEffect } from 'react'
import { Icon } from '@iconify/react'

export default function GlobalBottomNav() {
  const pathname = usePathname()
  const router = useRouter()
  const searchParams = useSearchParams()
  const isVehicleWorkflow = Boolean(searchParams.get('car_id'))

  useEffect(() => {
    document.documentElement.classList.remove('dark')
    window.localStorage.setItem('pea-theme', 'light')
  }, [])
  const items = [
    { label:'หน้าหลัก', path:'/', icon:'ph:house-duotone', active:pathname === '/' },
    { label:'Dashboard', path:'/dashboard', icon:'ph:chart-pie-slice-duotone', active:pathname.startsWith('/dashboard') },
    { label:'Admin', path:'/admin', icon:'ph:user-gear-duotone', active:pathname.startsWith('/admin') },
    { label:'ถาม AI', path:'/ask', icon:'ph:chat-circle-dots-duotone', active:pathname === '/ask' },
  ]

  if (isVehicleWorkflow) return null

  return (
    <>
      <div className="global-nav-spacer fleet-nav-spacer print:hidden" aria-hidden="true" />
      <nav className="fleet-nav-shell print:hidden" aria-label="เมนูหลัก">
        <div className="kpn-dock fleet-nav-bar">
          {items.map(item => (
            <button key={item.path} type="button" onClick={() => router.push(item.path)} aria-label={item.label} aria-current={item.active ? 'page' : undefined}
              className="fleet-nav-item">
              <span className="fleet-nav-icon" aria-hidden="true"><Icon icon={item.icon} width="22" height="22" /></span>
              <span className="leading-none">{item.label}</span>
            </button>
          ))}
        </div>
      </nav>
    </>
  )
}
