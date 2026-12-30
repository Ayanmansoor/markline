'use client'

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'

// When the shopper switches to another tab, the tab title alternates between the page's own
// title and a short "come back" line. The real title comes back as soon as they return.
// Only on the home page, product lists and single product pages.

const SWITCH_EVERY_MS = 2000

function messagesFor(pathname: string): string[] | null {
  if (pathname === '/') return ['👋 Come back! We miss you', '🛍️ New styles are waiting']
  if (pathname.startsWith('/product/')) return ['👀 Still thinking about it?', '🔥 Selling fast. Don’t miss out!']
  if (pathname.startsWith('/products')) return ['👋 Come back! We miss you', '🔥 Don’t miss these styles!']
  return null
}

export default function TabAttentionTitle() {
  const pathname = usePathname() || ''

  useEffect(() => {
    const messages = messagesFor(pathname)
    if (!messages) return

    let timer: ReturnType<typeof setInterval> | null = null
    let realTitle = ''

    const stop = () => {
      if (timer) clearInterval(timer)
      timer = null
      if (realTitle) document.title = realTitle
      realTitle = ''
    }

    const start = () => {
      if (timer) return
      realTitle = document.title
      let step = 0
      // Show the first message at once, then alternate: message, real title, next message, ...
      document.title = messages[0]
      timer = setInterval(() => {
        step += 1
        document.title = step % 2 === 1 ? realTitle : messages[(step / 2) % messages.length]
      }, SWITCH_EVERY_MS)
    }

    const onVisibility = () => (document.hidden ? start() : stop())
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      stop()
    }
  }, [pathname])

  return null
}
