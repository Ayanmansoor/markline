'use client'

import React, { useMemo } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { getCloudflareImageUrl } from '@/lib/utils'
import {
  fillName,
  readStory,
  sectionProblems,
  type StoryBackground,
  type StorySection,
} from '@/lib/productStory'

// Product story: the sections made in the CMS "Story" tab.
// Shown after "Details" and before "You may also like". Hidden when the story is off,
// and any section that is hidden or incomplete is skipped.

const PAD = 'px-5 lg:px-10 xl:px-20 2xl:px-40'

const BG: Record<StoryBackground, string> = {
  white: 'bg-white text-gray-900',
  beige: 'bg-[#f5f2ed] text-gray-900',
  dark: 'bg-[#141414] text-white',
}
const MUTED: Record<StoryBackground, string> = {
  white: 'text-gray-600',
  beige: 'text-gray-600',
  dark: 'text-gray-300',
}
const RULE: Record<StoryBackground, string> = {
  white: 'border-gray-200',
  beige: 'border-gray-300',
  dark: 'border-white/15',
}
const EYEBROW: Record<StoryBackground, string> = {
  white: 'text-gray-500',
  beige: 'text-gray-500',
  dark: 'text-gray-400',
}

function Reveal({ children, className, delay = 0 }: { children: React.ReactNode; className?: string; delay?: number }) {
  const reduce = useReducedMotion()
  if (reduce) return <div className={className}>{children}</div>
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-80px' }}
      transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1], delay }}
    >
      {children}
    </motion.div>
  )
}

function Photo({ src, alt, className }: { src: string; alt: string; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={getCloudflareImageUrl(src)} alt={alt} loading="lazy" decoding="async" className={`object-contain ${className || ''}`} />
  )
}

function Heading({ s, name, center }: { s: StorySection; name: string; center?: boolean }) {
  return (
    <div className={center ? 'text-center' : ''}>
      {s.eyebrow && (
        <p className={`mb-2 text-[11px] md:text-xs font-medium uppercase tracking-[0.2em] ${EYEBROW[s.background]}`}>
          {fillName(s.eyebrow, name)}
        </p>
      )}
      <h2 className="text-xl md:text-3xl xl:text-4xl font-semibold leading-tight tracking-tight">{fillName(s.title, name)}</h2>
    </div>
  )
}

function Section({ s, name }: { s: StorySection; name: string }) {
  const bg = s.background
  const wrap = `w-full ${BG[bg]} ${PAD} py-12 md:py-20`

  switch (s.type) {
    case 'highlight': {
      const left = s.features.slice(0, 2).filter(f => f.title)
      const right = s.features.slice(2, 4).filter(f => f.title)
      const feature = (f: { title: string; text: string }, i: number, alignRight: boolean) => (
        <Reveal key={i} delay={0.1 * i} className={`border-t pt-4 ${RULE[bg]} ${alignRight ? 'lg:text-right' : ''}`}>
          <h3 className="text-sm md:text-base font-semibold">{f.title}</h3>
          {f.text && <p className={`mt-1 text-xs md:text-sm leading-relaxed ${MUTED[bg]}`}>{f.text}</p>}
        </Reveal>
      )
      return (
        <section className={wrap}>
          <Reveal><Heading s={s} name={name} /></Reveal>
          <div className="mt-10 md:mt-14 grid grid-cols-1 lg:grid-cols-[1fr_1.5fr_1fr] items-center gap-8 lg:gap-12">
            <div className="order-2 lg:order-1 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-6">
              {left.map((f, i) => feature(f, i, false))}
            </div>
            <Reveal className="order-1 lg:order-2">
              <Photo src={s.image} alt={fillName(s.title, name)} className="w-full aspect-[4/3]" />
            </Reveal>
            <div className="order-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-6">
              {right.map((f, i) => feature(f, i, true))}
            </div>
          </div>
        </section>
      )
    }

    case 'gallery': {
      const imgs = s.images
      const tile = 'w-full aspect-square bg-white border border-gray-100'
      return (
        <section className={wrap}>
          <Reveal><Heading s={s} name={name} /></Reveal>
          {s.layout === 'feature' && imgs.length >= 3 ? (
            <div className="mt-10 md:mt-14 grid grid-cols-2 md:grid-cols-3 md:grid-rows-2 gap-3 md:gap-5">
              <Reveal className="col-span-2 md:row-span-2">
                <Photo src={imgs[0]} alt={`${name} view 1`} className={tile} />
              </Reveal>
              {imgs.slice(1).map((src, i) => (
                <Reveal key={i} delay={0.08 * (i + 1)}>
                  <Photo src={src} alt={`${name} view ${i + 2}`} className={tile} />
                </Reveal>
              ))}
            </div>
          ) : (
            <div className={`mt-10 md:mt-14 grid grid-cols-2 ${imgs.length === 2 || imgs.length === 4 ? 'md:grid-cols-2 lg:grid-cols-4' : 'md:grid-cols-3'} gap-3 md:gap-5`}>
              {imgs.map((src, i) => (
                <Reveal key={i} delay={0.08 * i}>
                  <Photo src={src} alt={`${name} view ${i + 1}`} className={tile} />
                </Reveal>
              ))}
            </div>
          )}
        </section>
      )
    }

    case 'pairs_with':
    case 'image_text': {
      const imageRight = s.image_side === 'right'
      return (
        <section className={wrap}>
          <div className="grid grid-cols-1 md:grid-cols-2 items-center gap-10 md:gap-16">
            <Reveal className={imageRight ? 'md:order-2' : ''}>
              <Photo src={s.image} alt={fillName(s.title, name)} className="w-full aspect-[4/3]" />
            </Reveal>
            <Reveal delay={0.1}>
              <Heading s={s} name={name} />
              {s.type === 'pairs_with' ? (
                <ul className="mt-8">
                  {s.items.filter(Boolean).map((item, i) => (
                    <li key={i} className={`border-t py-4 text-sm md:text-lg font-medium ${RULE[bg]} last:border-b`}>{item}</li>
                  ))}
                </ul>
              ) : (
                <p className={`mt-5 whitespace-pre-line text-sm md:text-base leading-relaxed ${MUTED[bg]}`}>{s.text}</p>
              )}
            </Reveal>
          </div>
        </section>
      )
    }

    case 'facts': {
      const facts = s.facts.filter(f => f.value && f.label)
      return (
        <section className={wrap}>
          {(s.title || s.eyebrow) && <Reveal><Heading s={s} name={name} center /></Reveal>}
          <dl className={`mt-10 grid grid-cols-2 ${facts.length === 3 ? 'md:grid-cols-3' : 'md:grid-cols-4'} gap-8`}>
            {facts.map((f, i) => (
              <Reveal key={i} delay={0.08 * i} className="text-center">
                <dt className="sr-only">{f.label}</dt>
                <dd className="text-xl md:text-3xl font-semibold">{f.value}</dd>
                <dd aria-hidden className={`mt-1 text-[11px] md:text-xs uppercase tracking-[0.15em] ${MUTED[bg]}`}>{f.label}</dd>
              </Reveal>
            ))}
          </dl>
        </section>
      )
    }
  }
}

export default function ProductStory({ story, productName }: { story: unknown; productName: string }) {
  const sections = useMemo(() => {
    const s = readStory(story)
    if (!s.enabled) return []
    return s.sections.filter(sec => sec.enabled && sectionProblems(sec).length === 0)
  }, [story])

  if (sections.length === 0) return null

  return (
    <div className="w-full relative flex flex-col">
      {sections.map(s => (
        <Section key={s.id} s={s} name={productName} />
      ))}
    </div>
  )
}
