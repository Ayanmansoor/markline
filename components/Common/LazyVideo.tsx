'use client'
import React, { useEffect, useRef, useState } from 'react'

/**
 * A muted, looping video that only downloads once it is near the screen,
 * and pauses while it is scrolled out of view.
 */
function LazyVideo({ src, className, poster, label }: { src: string; className?: string; poster?: string; label?: string }) {
    const ref = useRef<HTMLVideoElement>(null)
    const [load, setLoad] = useState(false)

    useEffect(() => {
        const el = ref.current
        if (!el) return
        if (typeof IntersectionObserver === 'undefined') {
            setLoad(true)
            return
        }
        const observer = new IntersectionObserver(
            ([entry]) => {
                if (entry.isIntersecting) {
                    setLoad(true)
                    el.play().catch(() => { })
                } else {
                    el.pause()
                }
            },
            { rootMargin: '200px' }
        )
        observer.observe(el)
        return () => observer.disconnect()
    }, [])

    return (
        <video
            ref={ref}
            src={load ? src : undefined}
            poster={poster || undefined}
            className={className}
            preload="none"
            autoPlay={load}
            loop
            muted
            playsInline
            aria-label={label || "Markline footwear video"}
        />
    )
}

export default LazyVideo
