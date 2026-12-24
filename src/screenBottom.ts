import { SITE_NAV_CLASS } from './navigation'
import { typesIn, zoomedIn } from './viewport'

/**
 * On the page's root: how far below where the browser put the bottom of the
 * screen for things pinned there it really is. The phone menu, Moto, the
 * admin's Add a race button and confirm box, and the panes sit that much
 * lower (`responsive.css`, `moto.css`, `admin-races.css`, `schedule.css`).
 */
export const SCREEN_DROP = '--screen-drop'

/**
 * In the address (`?screen-check`), the screen check comes on in this
 * browser, and stays on there; `?screen-check=off` (or `0`, `false`, `no`)
 * turns it off. Also its key in this browser's storage.
 */
export const SCREEN_CHECK = 'screen-check'
const ON = 'on'
/** The words for no, which turn it off. */
const OFF = new Set(['off', '0', 'false', 'no'])

/** Less than this out is only rounding, not a browser getting it wrong. */
const SLACK_PX = 3

/**
 * With a box chosen to type in, less in view than this share of the window
 * means its keyboard is up: an iPhone's keyboard shrinks what's in view,
 * not the window, and leaves well under this.
 */
const KEYBOARD_LEAVES = 0.75

/**
 * How often it looks again, while on: a browser may come right, or go
 * wrong, with no event to say so, as while a pane holds the page still.
 */
const RECHECK_MS = 500

/** The marker: pinned to the bottom of the screen, and out of sight. */
const MARKER_STYLE =
  'position:fixed;bottom:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none'

/** Asked for on this visit, for a browser that keeps nothing. */
let askedThisVisit = false

/**
 * Whether the screen check is on in this browser: asked for in the address
 * now, or before. Riders who never ask see no change (user, 2026-12-24).
 * Once read, it's taken out of the address, so a link copied from there
 * doesn't pass it on.
 */
export function screenCheckOn(): boolean {
  const address = new URL(window.location.href)
  const asked = address.searchParams.get(SCREEN_CHECK)
  const off = asked !== null && OFF.has(asked.toLowerCase())
  if (asked !== null) {
    askedThisVisit = !off
    address.searchParams.delete(SCREEN_CHECK)
    window.history.replaceState(window.history.state, '', address)
  }
  try {
    if (off) localStorage.removeItem(SCREEN_CHECK)
    else if (asked !== null) localStorage.setItem(SCREEN_CHECK, ON)
    return localStorage.getItem(SCREEN_CHECK) === ON
  } catch {
    // Without storage, on for this visit only.
    return askedThisVisit
  }
}

/**
 * The screen check (user, 2026-12-24): on an iPhone, in a browser other
 * than Safari, the phone menu and Moto stuck part way up the screen while
 * the page scrolled on under them, with no typing first, until the page was
 * closed. iPhone browsers have reports like it (WebKit bugs 297779,
 * 300523), not yet shown to be the same, and it can't be tried off that
 * phone, so it's on only where asked for (`screenCheckOn`), to try there
 * first. It shows the numbers it goes by at the top of the page, and goes
 * by what the phone says is in view: as the page scrolls or the view
 * changes, it measures where the browser put the bottom for pinned things
 * against the bottom of what's in view, and once the difference holds for
 * two frames, sets SCREEN_DROP to it. Only ever down, by more than a pixel
 * or two, and never further than the phone's screen is tall below the top
 * of what's in view (a loose bound: the screen's height takes in the
 * browser's own bars). With a keyboard up, or the page zoomed in, it leaves
 * them where the browser has them, and says so by the drop. If the browser
 * only draws them in the wrong place and says they're right, its numbers
 * show a plain drop 0 while they're stuck: then this can't see it. Returns
 * the undo.
 */
export function keepOnScreenBottom(): () => void {
  // First, so the address is cleaned in any browser.
  const on = screenCheckOn()
  const view = window.visualViewport
  if (!view || !on) return () => {}
  const root = document.documentElement
  // Pinned to the bottom like them, so it sits where the browser puts them.
  const marker = document.createElement('div')
  marker.setAttribute('aria-hidden', 'true')
  marker.style.cssText = MARKER_STYLE
  document.body.append(marker)
  const check = readout()

  let frame: number | null = null
  let dropped = 0
  // The most it has dropped them by, so a moment out shows after it has
  // passed. Not what it only measured: a difference that changes every
  // frame, a toolbar sliding say, isn't counted; one sliding slowly enough
  // to hold for two frames is.
  let most = 0
  // A new difference, waiting a frame to see that it holds.
  let pending: number | null = null
  const measure = () => {
    frame = null
    const pinned = marker.getBoundingClientRect().top
    const tall = phoneHeight()
    const held = zoomedIn()
      ? 'zoomed in'
      : typesIn(document.activeElement) &&
          view.height < window.innerHeight * KEYBOARD_LEAVES
        ? 'keyboard'
        : null
    const out = held ? 0 : view.offsetTop + Math.min(view.height, tall) - pinned
    const now = out >= SLACK_PX ? Math.round(out) : 0
    const menu = document
      .querySelector(`.${SITE_NAV_CLASS}`)
      ?.getBoundingClientRect().bottom
    const numbers = [
      `window ${whole(window.innerHeight)} (outer ${whole(window.outerHeight)}, page ${root.clientHeight})`,
      `view ${whole(view.offsetTop)} + ${whole(view.height)}, page top ${whole(view.pageTop)}, scale ${view.scale.toFixed(2)}`,
      `pinned ${whole(pinned)}`,
      `menu ${menu === undefined ? '-' : whole(menu)}`,
      `scrolled ${whole(window.scrollY)}`,
      `phone ${window.screen.width} × ${window.screen.height} at ${window.devicePixelRatio}x`,
      `drop ${dropped}${held ? ` (${held})` : ''}${now === dropped ? '' : `, maybe ${now}`}, most ${most}`,
      browserName(navigator.userAgent),
    ].join('\n')
    if (check.textContent !== numbers) check.textContent = numbers
    if (now === dropped) {
      pending = null
      return
    }
    // Still moving, a toolbar sliding say: wait for it to hold still.
    if (now !== pending) {
      pending = now
      soon()
      return
    }
    pending = null
    dropped = now
    most = Math.max(most, now)
    if (now) root.style.setProperty(SCREEN_DROP, `${now}px`)
    else root.style.removeProperty(SCREEN_DROP)
    // The browser may still be moving them: look again next frame.
    soon()
  }
  const soon = () => {
    if (frame === null) frame = requestAnimationFrame(measure)
  }

  const windowEvents = ['scroll', 'scrollend', 'resize', 'pageshow']
  const documentEvents = ['visibilitychange', 'focusin', 'focusout']
  const viewEvents = ['scroll', 'resize']
  measure()
  for (const type of windowEvents)
    window.addEventListener(type, soon, { passive: true })
  for (const type of documentEvents) document.addEventListener(type, soon)
  for (const type of viewEvents) view.addEventListener(type, soon)
  const recheck = setInterval(soon, RECHECK_MS)
  return () => {
    if (frame !== null) cancelAnimationFrame(frame)
    frame = null
    clearInterval(recheck)
    for (const type of windowEvents) window.removeEventListener(type, soon)
    for (const type of documentEvents) document.removeEventListener(type, soon)
    for (const type of viewEvents) view.removeEventListener(type, soon)
    marker.remove()
    check.remove()
    root.style.removeProperty(SCREEN_DROP)
  }
}

/**
 * How tall the phone's screen is, held as it is now: an iPhone gives its
 * upright size however it's held. None known, none.
 */
function phoneHeight(): number {
  const { width, height, orientation } = window.screen
  if (!height) return Infinity
  const sideways = orientation
    ? orientation.type.startsWith('landscape')
    : window.innerWidth > window.innerHeight
  return sideways ? Math.min(width, height) : Math.max(width, height)
}

/** What every browser's own description repeats, which says nothing. */
const BOILERPLATE =
  /Mozilla\/5\.0 |AppleWebKit\/[\d.]+ \(KHTML, like Gecko\) ?|CPU | like Mac OS X/g

/**
 * The browser's description of itself, less the boilerplate: the browser or
 * the app it's in, however that app puts it, and the system it claims (on
 * iOS 26 most claim 18_6; Facebook's FBSV says the real one). Browsers that
 * pass as Safari, Brave say, read as Safari.
 */
function browserName(agent: string): string {
  return agent.replace(BOILERPLATE, '').replace(/\s+/g, ' ').trim()
}

/** To the nearest pixel, for numbers that read the same as the page moves. */
const whole = (px: number) => Math.round(px)

/**
 * The numbers, over the very top of the page: placed on the page, not
 * pinned, so a browser that has pinned things in the wrong place can't move
 * them too, and laid over it, so the page under them doesn't move. So
 * they're seen at the top of the page, not while it's scrolled, nor while a
 * pane holds a scrolled page; "most" keeps the most they were dropped by
 * meanwhile.
 */
function readout(): HTMLElement {
  const box = document.createElement('pre')
  box.setAttribute(`data-${SCREEN_CHECK}`, '')
  box.setAttribute('aria-hidden', 'true')
  box.style.cssText =
    'position:absolute;top:0;left:0;right:0;z-index:100;margin:0;padding:calc(env(safe-area-inset-top) + 6px) 8px 6px;background:rgb(0 0 0 / 0.85);color:#fff;font:11px/1.3 monospace;white-space:pre-wrap;overflow-wrap:anywhere;pointer-events:none'
  document.body.prepend(box)
  return box
}
