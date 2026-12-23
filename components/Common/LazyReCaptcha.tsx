'use client'
/**
 * Drop-in replacement for react-google-recaptcha-v3's provider and hook.
 *
 * The original provider downloaded Google's reCAPTCHA script (~400 KB of JavaScript)
 * on every page as soon as it opened. This one waits until the visitor first
 * interacts with the page (scroll, tap, click, key), or until a form actually
 * asks for a token, whichever comes first. Tokens are the same reCAPTCHA v3 tokens,
 * so the server-side checks do not change.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef } from 'react'

type ExecuteRecaptcha = (action?: string) => Promise<string>

interface ReCaptchaContextValue {
    executeRecaptcha?: ExecuteRecaptcha
}

const ReCaptchaContext = createContext<ReCaptchaContextValue>({})

declare global {
    interface Window {
        grecaptcha?: any
    }
}

const SCRIPT_ID = 'google-recaptcha-v3'

export function GoogleReCaptchaProvider({
    reCaptchaKey,
    children,
}: {
    reCaptchaKey: string
    children: React.ReactNode
}) {
    const loadPromise = useRef<Promise<any> | null>(null)

    const loadScript = useCallback((): Promise<any> => {
        if (!reCaptchaKey) return Promise.reject(new Error('reCAPTCHA site key is missing'))
        if (loadPromise.current) return loadPromise.current

        loadPromise.current = new Promise((resolve, reject) => {
            const whenReady = () => {
                if (window.grecaptcha?.ready) {
                    window.grecaptcha.ready(() => resolve(window.grecaptcha))
                } else {
                    loadPromise.current = null
                    reject(new Error('reCAPTCHA failed to load'))
                }
            }

            if (window.grecaptcha?.execute) {
                whenReady()
                return
            }

            const existing = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null
            const script = existing || document.createElement('script')
            script.addEventListener('load', whenReady)
            script.addEventListener('error', () => {
                loadPromise.current = null
                script.remove()
                reject(new Error('reCAPTCHA failed to load'))
            })
            if (!existing) {
                script.id = SCRIPT_ID
                script.src = `https://www.google.com/recaptcha/api.js?render=${encodeURIComponent(reCaptchaKey)}`
                script.async = true
                script.defer = true
                document.head.appendChild(script)
            }
        })
        return loadPromise.current
    }, [reCaptchaKey])

    // Warm up on the first interaction so the token is quick when a form is submitted.
    useEffect(() => {
        if (!reCaptchaKey) return
        const events = ['pointerdown', 'keydown', 'touchstart', 'scroll'] as const
        const start = () => {
            events.forEach((e) => window.removeEventListener(e, start))
            loadScript().catch(() => { })
        }
        events.forEach((e) => window.addEventListener(e, start, { passive: true, once: true }))
        return () => events.forEach((e) => window.removeEventListener(e, start))
    }, [reCaptchaKey, loadScript])

    const executeRecaptcha = useCallback<ExecuteRecaptcha>(
        async (action?: string) => {
            const grecaptcha = await loadScript()
            return grecaptcha.execute(reCaptchaKey, { action })
        },
        [loadScript, reCaptchaKey]
    )

    const value = useMemo(
        () => ({ executeRecaptcha: reCaptchaKey ? executeRecaptcha : undefined }),
        [executeRecaptcha, reCaptchaKey]
    )

    return <ReCaptchaContext.Provider value={value}>{children}</ReCaptchaContext.Provider>
}

export function useGoogleReCaptcha() {
    return useContext(ReCaptchaContext)
}
