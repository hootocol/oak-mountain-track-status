import { useEffect, useRef, useState } from 'react'

/**
 * Cloudflare's bot check (Turnstile) for a new volunteer: it runs by
 * itself and asks for a tap only when it isn't sure, so most people never
 * see it. Loaded only on the sign-up, only for a phone not signed up yet.
 */

const SCRIPT =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

interface Turnstile {
  render: (
    element: HTMLElement,
    options: {
      sitekey: string
      appearance: 'interaction-only'
      size: 'flexible'
      callback: (token: string) => void
      'expired-callback': () => void
      'error-callback': () => void
    },
  ) => string
  reset: (id: string) => void
  remove: (id: string) => void
}

declare global {
  interface Window {
    turnstile?: Turnstile
  }
}

/** The script being loaded, shared by every page that needs the check. */
interface Loading {
  script: HTMLScriptElement
  promise: Promise<Turnstile>
}

let loading: Loading | null = null

/** How long the check may take to load before the page says it didn't. */
export const CHECK_WAIT_MS = 15_000

/**
 * Forgets a script that failed or took too long, taking it off the page,
 * so trying again asks for it afresh. Only the latest: a late failure of
 * an older script mustn't forget a newer one.
 */
function forget(attempt: Loading | null) {
  if (attempt === null || attempt !== loading) return
  attempt.script.remove()
  loading = null
}

function load(): Promise<Turnstile> {
  if (window.turnstile) return Promise.resolve(window.turnstile)
  if (loading) return loading.promise
  const script = document.createElement('script')
  script.src = SCRIPT
  script.async = true
  const attempt: Loading = {
    script,
    promise: new Promise((resolve, reject) => {
      const fail = () => {
        forget(attempt)
        reject(new Error('no check'))
      }
      script.onload = () =>
        window.turnstile ? resolve(window.turnstile) : fail()
      script.onerror = fail
    }),
  }
  loading = attempt
  document.head.append(script)
  return attempt.promise
}

/**
 * The check's answer, once it has one, the element it shows in when it
 * must, and `reset` for a fresh answer after one is used. `failed` when it
 * couldn't load or answer (a blocker, a bad connection), with `reset` to
 * try again, so a volunteer is never left waiting with no way on. With no
 * site key there's no check: `needed` is false.
 */
export function useHumanCheck(siteKey: string | null) {
  const box = useRef<HTMLDivElement>(null)
  const widget = useRef<string | null>(null)
  const [token, setToken] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  // Bumped to load the script again after it failed to load.
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (siteKey === null || box.current === null) return
    const element = box.current
    let gone = false
    const ready = load()
    const started = loading
    // A request a network drops without an error would otherwise leave
    // the volunteer waiting for good.
    const timer = setTimeout(() => {
      forget(started)
      setFailed(true)
    }, CHECK_WAIT_MS)
    ready
      .then((turnstile) => {
        clearTimeout(timer)
        if (gone) return
        widget.current = turnstile.render(element, {
          sitekey: siteKey,
          appearance: 'interaction-only',
          size: 'flexible',
          callback: (answer) => {
            setToken(answer)
            setFailed(false)
          },
          'expired-callback': () => setToken(null),
          'error-callback': () => {
            setToken(null)
            setFailed(true)
          },
        })
      })
      .catch(() => {
        clearTimeout(timer)
        if (!gone) setFailed(true)
      })
    return () => {
      gone = true
      clearTimeout(timer)
      // An answer is good for one sign-up: a page that needs the check
      // again (a volunteer who left, coming back) asks afresh.
      setToken(null)
      if (widget.current !== null) window.turnstile?.remove(widget.current)
      widget.current = null
    }
  }, [siteKey, attempt])
  return {
    box,
    needed: siteKey !== null,
    token,
    failed,
    reset: () => {
      setToken(null)
      setFailed(false)
      if (widget.current !== null) window.turnstile?.reset(widget.current)
      else setAttempt((n) => n + 1)
    },
  }
}
