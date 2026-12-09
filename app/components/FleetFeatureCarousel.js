'use client'

import { useId, useRef, useState } from 'react'
import { Icon } from '@iconify/react'
import './fleet-feature-carousel.css'

/** Native horizontal scrolling keeps touch, trackpad and keyboard navigation familiar. */
export default function FleetFeatureCarousel({ slides }) {
  const viewportId = useId()
  const viewportRef = useRef(null)
  const [activeIndex, setActiveIndex] = useState(0)

  const goToSlide = index => {
    const viewport = viewportRef.current
    const slide = viewport?.children[index]
    if (!viewport || !slide) return
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    viewport.scrollTo({
      left: slide.offsetLeft - viewport.children[0].offsetLeft,
      behavior: reducedMotion ? 'auto' : 'smooth',
    })
  }

  const trackVisibleSlide = () => {
    const viewport = viewportRef.current
    if (!viewport) return
    const viewportLeft = viewport.getBoundingClientRect().left
    let nearestIndex = 0
    let nearestDistance = Infinity
    Array.from(viewport.children).forEach((slide, index) => {
      const distance = Math.abs(slide.getBoundingClientRect().left - viewportLeft)
      if (distance < nearestDistance) {
        nearestDistance = distance
        nearestIndex = index
      }
    })
    setActiveIndex(nearestIndex)
  }

  return (
    <section className="fleet-feature-carousel" aria-label="แนะนำการใช้งาน THAMAKA SMART CAR" aria-roledescription="carousel">
      <div id={viewportId} ref={viewportRef} className="fleet-feature-track" tabIndex={0}
        aria-label="เลื่อนดูคำแนะนำทั้ง 4 เรื่อง" onScroll={trackVisibleSlide}
        onKeyDown={event => {
          if (event.target !== event.currentTarget) return
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
          event.preventDefault()
          goToSlide(Math.max(0, Math.min(slides.length - 1, activeIndex + (event.key === 'ArrowRight' ? 1 : -1))))
        }}>
        {slides.map((slide, index) => (
          <article key={slide.id} className={`fleet-feature-slide fleet-feature-${slide.theme}`}
            role="group" aria-roledescription="slide" aria-label={`${index + 1} จาก ${slides.length}: ${slide.label}`}>
            <div className="fleet-feature-copy">
              <p className="fleet-feature-kicker">{slide.label}</p>
              <h2>{slide.title.map(line => <span key={line}>{line}</span>)}</h2>
              <p className="fleet-feature-description">{slide.description}</p>
              <button type="button" className="fleet-feature-action" onClick={slide.onOpen}>{slide.actionLabel}</button>
            </div>
            <div className="fleet-feature-art" aria-hidden="true">
              <div className="fleet-feature-orbit" />
              <div className="fleet-feature-art-tile"><Icon icon={slide.icon} width="100" height="100" /></div>
              <span className="fleet-feature-art-label">{slide.artLabel}</span>
              <span className="fleet-feature-art-check"><Icon icon="ph:check-bold" width="17" height="17" /></span>
            </div>
          </article>
        ))}
      </div>
      <div className="fleet-feature-controls">
        <div className="fleet-feature-dots" role="group" aria-label="เลือกการ์ดแนะนำ">
          {slides.map((slide, index) => (
            <button type="button" key={slide.id} aria-label={`ไปการ์ดที่ ${index + 1}: ${slide.label}`}
              aria-pressed={activeIndex === index} aria-controls={viewportId} onClick={() => goToSlide(index)} />
          ))}
        </div>
        <div className="fleet-feature-arrows">
          <button type="button" aria-label="การ์ดก่อนหน้า" aria-controls={viewportId} disabled={activeIndex === 0} onClick={() => goToSlide(activeIndex - 1)}><Icon icon="ph:caret-left" width="16" height="16" /></button>
          <button type="button" aria-label="การ์ดถัดไป" aria-controls={viewportId} disabled={activeIndex === slides.length - 1} onClick={() => goToSlide(activeIndex + 1)}><Icon icon="ph:caret-right" width="16" height="16" /></button>
        </div>
      </div>
    </section>
  )
}
