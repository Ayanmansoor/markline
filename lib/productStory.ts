// COPY of the CMS file lib/productStory.ts (marklinecms). Keep both files the same.
// Product story: the content blocks shown on the product page under "Details".
// Saved in product.story (jsonb). Shared by the CMS Story tab (client) and the product API (server),
// so it has no server-only imports. The website keeps a matching reader (lib/productStory.ts there).

export const STORY_VERSION = 1

export const SECTION_TYPES = ['highlight', 'gallery', 'pairs_with', 'image_text', 'facts'] as const
export type SectionType = (typeof SECTION_TYPES)[number]

export const BACKGROUNDS = ['white', 'beige', 'dark'] as const
export type StoryBackground = (typeof BACKGROUNDS)[number]

export type ImageSide = 'left' | 'right'
export type GalleryLayout = 'row' | 'feature'

type Base = {
  id: string
  type: SectionType
  enabled: boolean
  eyebrow: string
  title: string
  background: StoryBackground
}

export type HighlightSection = Base & { type: 'highlight'; image: string; features: { title: string; text: string }[] }
export type GallerySection = Base & { type: 'gallery'; images: string[]; layout: GalleryLayout }
export type PairsWithSection = Base & { type: 'pairs_with'; image: string; items: string[]; image_side: ImageSide }
export type ImageTextSection = Base & { type: 'image_text'; image: string; text: string; image_side: ImageSide }
export type FactsSection = Base & { type: 'facts'; facts: { value: string; label: string }[] }

export type StorySection = HighlightSection | GallerySection | PairsWithSection | ImageTextSection | FactsSection

export type ProductStory = {
  version: number
  enabled: boolean
  sections: StorySection[]
}

/** Character and count limits: keep the page layout from breaking. */
export const LIMITS = {
  sections: 8,
  eyebrow: 30,
  title: 80,
  featureTitle: 40,
  featureText: 120,
  features: 4,
  galleryMin: 2,
  galleryMax: 6,
  item: 60,
  itemsMax: 8,
  text: 600,
  factValue: 20,
  factLabel: 40,
  factsMin: 2,
  factsMax: 4,
  url: 1000,
} as const

export const SECTION_LABELS: Record<SectionType, { name: string; hint: string }> = {
  highlight: { name: 'Highlight', hint: 'Headline, centre photo and up to 4 features' },
  gallery: { name: 'Every angle', hint: '2 to 6 photos side by side' },
  pairs_with: { name: 'Wear it with', hint: 'Photo and a list of outfit ideas' },
  image_text: { name: 'Image + text', hint: 'A photo with a short paragraph' },
  facts: { name: 'Key facts', hint: '2 to 4 short facts in a strip' },
}

export const BACKGROUND_LABELS: Record<StoryBackground, string> = {
  white: 'White',
  beige: 'Soft beige',
  dark: 'Dark',
}

/** `{name}` in a title or eyebrow is replaced by the product name on the page. */
export const NAME_TOKEN = '{name}'

export function fillName(text: string, productName: string): string {
  return text.split(NAME_TOKEN).join(productName || 'this product')
}

export function newSectionId(): string {
  return `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
}

export function emptyStory(): ProductStory {
  return { version: STORY_VERSION, enabled: false, sections: [] }
}

/** A new section of a type, with example text to replace. */
export function createSection(type: SectionType, images: string[] = []): StorySection {
  const base = { id: newSectionId(), enabled: true, background: 'white' as StoryBackground }
  switch (type) {
    case 'highlight':
      return {
        ...base,
        type,
        background: 'beige',
        eyebrow: 'Why you will love it',
        title: 'Elegant on top. Comfortable all day.',
        image: images[0] || '',
        features: [
          { title: 'Premium finish', text: 'Hand-finished upper that keeps its shine' },
          { title: 'Cushioned insole', text: 'Soft padding for long days on your feet' },
          { title: 'Steady heel', text: 'Balanced height that is easy to walk in' },
          { title: 'Made to match', text: 'Works with ethnic and western outfits' },
        ],
      }
    case 'gallery':
      return { ...base, type, eyebrow: 'Up close', title: `Every angle of ${NAME_TOKEN}`, images: images.slice(0, 3), layout: 'row' }
    case 'pairs_with':
      return {
        ...base,
        type,
        eyebrow: 'Pairs with',
        title: `Wear ${NAME_TOKEN} with`,
        image: images[1] || images[0] || '',
        items: ['Sarees and lehengas', 'Kurta sets for festive days', 'Flowy dresses for evenings', 'Wide-leg trousers for work'],
        image_side: 'left',
      }
    case 'image_text':
      return {
        ...base,
        type,
        eyebrow: 'The details',
        title: 'Crafted to last',
        image: images[2] || images[0] || '',
        text: 'Tell the story of this product: how it is made, what makes it special, and when to wear it.',
        image_side: 'right',
      }
    case 'facts':
      return {
        ...base,
        type,
        background: 'beige',
        eyebrow: '',
        title: 'At a glance',
        facts: [
          { value: '3 inch', label: 'Heel height' },
          { value: 'Cushioned', label: 'Insole' },
          { value: 'Anti-slip', label: 'Sole' },
        ],
      }
  }
}

/** Highlight + Every angle + Wear it with, filled with example text. */
export function storyTemplate(images: string[]): ProductStory {
  return {
    version: STORY_VERSION,
    enabled: false,
    sections: [createSection('highlight', images), createSection('gallery', images), createSection('pairs_with', images)],
  }
}

// ---------------------------------------------------------------------------
// Reading and checking (server and client)
// ---------------------------------------------------------------------------

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const oneOf = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T =>
  (allowed as readonly string[]).includes(v as string) ? (v as T) : fallback
const isHttpUrl = (v: string) => /^https?:\/\/[^\s]+$/i.test(v)
const url = (v: unknown) => {
  const s = str(v, LIMITS.url)
  return s && isHttpUrl(s) ? s : ''
}

/** Cleans one section: known fields only, trimmed, cut to the limits. Null for an unknown type. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- untrusted input, every field is checked below
function cleanSection(raw: any): StorySection | null {
  if (!raw || typeof raw !== 'object') return null
  const type = raw.type as SectionType
  if (!(SECTION_TYPES as readonly string[]).includes(type)) return null
  const base = {
    id: str(raw.id, 40) || newSectionId(),
    enabled: raw.enabled !== false,
    eyebrow: str(raw.eyebrow, LIMITS.eyebrow),
    title: str(raw.title, LIMITS.title),
    background: oneOf(raw.background, BACKGROUNDS, 'white'),
  }
  const list = (v: unknown) => (Array.isArray(v) ? v : [])
  switch (type) {
    case 'highlight':
      return {
        ...base,
        type,
        image: url(raw.image),
        features: list(raw.features)
          .slice(0, LIMITS.features)
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          .map((f: any) => ({ title: str(f?.title, LIMITS.featureTitle), text: str(f?.text, LIMITS.featureText) })),
      }
    case 'gallery':
      return {
        ...base,
        type,
        images: list(raw.images).map(url).filter(Boolean).slice(0, LIMITS.galleryMax),
        layout: oneOf(raw.layout, ['row', 'feature'] as const, 'row'),
      }
    case 'pairs_with':
      return {
        ...base,
        type,
        image: url(raw.image),
        items: list(raw.items).map((i: unknown) => str(i, LIMITS.item)).slice(0, LIMITS.itemsMax),
        image_side: oneOf(raw.image_side, ['left', 'right'] as const, 'left'),
      }
    case 'image_text':
      return {
        ...base,
        type,
        image: url(raw.image),
        text: str(raw.text, LIMITS.text),
        image_side: oneOf(raw.image_side, ['left', 'right'] as const, 'right'),
      }
    case 'facts':
      return {
        ...base,
        type,
        facts: list(raw.facts)
          .slice(0, LIMITS.factsMax)
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          .map((f: any) => ({ value: str(f?.value, LIMITS.factValue), label: str(f?.label, LIMITS.factLabel) })),
      }
  }
}

/** Any stored value (or nothing) as a clean story. */
export function readStory(value: unknown): ProductStory {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- untrusted input, checked field by field
  let raw: any = value
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw)
    } catch {
      raw = null
    }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return emptyStory()
  const sections = (Array.isArray(raw.sections) ? raw.sections : [])
    .map(cleanSection)
    .filter((s: StorySection | null): s is StorySection => s !== null)
    .slice(0, LIMITS.sections)
  return { version: STORY_VERSION, enabled: raw.enabled === true, sections }
}

/** What is missing in one section before it can be shown. Empty when complete. */
export function sectionProblems(s: StorySection): string[] {
  const p: string[] = []
  if (!s.title) p.push('Add a title')
  switch (s.type) {
    case 'highlight': {
      if (!s.image) p.push('Choose a centre photo')
      const filled = s.features.filter(f => f.title)
      if (filled.length === 0) p.push('Add at least one feature')
      if (s.features.some(f => !f.title && f.text)) p.push('Every feature needs a title')
      break
    }
    case 'gallery':
      if (s.images.length < LIMITS.galleryMin) p.push(`Choose at least ${LIMITS.galleryMin} photos`)
      break
    case 'pairs_with':
      if (!s.image) p.push('Choose a photo')
      if (s.items.filter(Boolean).length === 0) p.push('Add at least one outfit idea')
      break
    case 'image_text':
      if (!s.image) p.push('Choose a photo')
      if (!s.text) p.push('Write the text')
      break
    case 'facts':
      if (s.facts.filter(f => f.value && f.label).length < LIMITS.factsMin) p.push(`Fill in at least ${LIMITS.factsMin} facts (value and label)`)
      break
  }
  return p
}

/**
 * Checks a story before saving. A story that is switched off may be incomplete (a draft).
 * A story that is switched on needs at least one shown section, and every shown section complete.
 */
export function checkStory(value: unknown): { ok: true; story: ProductStory | null } | { ok: false; reason: string } {
  if (value === null || value === undefined) return { ok: true, story: null }
  const story = readStory(value)
  if (story.sections.length === 0 && !story.enabled) return { ok: true, story: null }
  if (story.enabled) {
    const shown = story.sections.filter(s => s.enabled)
    if (shown.length === 0) return { ok: false, reason: 'Story: turn on at least one section, or switch the story off.' }
    for (const [i, s] of story.sections.entries()) {
      if (!s.enabled) continue
      const problems = sectionProblems(s)
      if (problems.length) {
        return { ok: false, reason: `Story section ${i + 1} (${SECTION_LABELS[s.type].name}): ${problems.join(', ')}.` }
      }
    }
  }
  return { ok: true, story }
}
