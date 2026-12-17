import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { hasMetMoto, keepConversation, meetMoto } from '../ask'
import { AskBox } from './AskBox'
import { AskWords, MOTO_LINES } from './askWords'
import {
  MOTO_EVERY_MS,
  HI_FIRST_MS,
  HI_SHOW_MS,
  useFloor,
  useTurns,
} from './bubbles'
import { CloseIcon, StartOverIcon } from './icons'
import { MotoBot } from './MotoBot'
import { Sheet, type RevealFrom } from './Sheet'
import { snugWidth } from './snugWidth'
import { useAlive, useMove } from './useAlive'

/**
 * Moto (D31), floating in the bottom right corner of every rider page, alive
 * (user, 2026-12-13): bobbing, arms moving, turning now and then. It opens the
 * question pane, growing out of Moto. Until a rider first opens it, a hello
 * announces it; after that, it says hi now and then, then what it can help
 * with, one line each time, all of them before any again. Its bubbles float with it.
 */
/** The lines in a random order (Fisher–Yates). */
function shuffled<T>(items: readonly T[]): T[] {
  const order = [...items]
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  return order
}

export function AskMoto() {
  const [order] = useState(() => shuffled(MOTO_LINES))
  const [revealFrom, setRevealFrom] = useState<RevealFrom | null>(null)
  const [isNew, setIsNew] = useState(() => !hasMetMoto())
  const button = useRef<HTMLButtonElement>(null)
  // Hi soon after the page opens, but a good while after Moto was just used.
  const [justMet, setJustMet] = useState(false)
  const isOpen = revealFrom !== null
  // Whether New conversation is offered, and how many times it's been tapped:
  // each a fresh question box, with fresh examples (user, 2026-12-17).
  const [canRestart, setCanRestart] = useState(false)
  const [round, setRound] = useState(0)
  // Just started anew: the box is ready to type in (not on a later opening).
  const [fresh, setFresh] = useState(false)
  const restart = () => {
    keepConversation([])
    setRound((done) => done + 1)
    setFresh(true)
    // The empty conversation starts from the top of the pane.
    void document.querySelector('.sheet__panel')?.scrollTo?.({ top: 0 })
  }
  const turn = useAlive()
  const move = useMove()
  // The hello and the open pane keep the header's other bubbles quiet.
  useFloor(isNew || isOpen)
  const saying = useTurns({
    firstMs: justMet ? MOTO_EVERY_MS : HI_FIRST_MS,
    everyMs: MOTO_EVERY_MS,
    showMs: HI_SHOW_MS,
    paused: isNew || isOpen,
  })
  const line =
    saying === 0
      ? null
      : saying === 1
        ? AskWords.HI
        : order[(saying - 2) % order.length]
  // As wide as its words, not as wide as it may be (user, 2026-12-16); again
  // once the display font is in, if it wasn't yet.
  const bubble = useRef<HTMLParagraphElement>(null)
  useLayoutEffect(() => {
    if (!bubble.current) return
    const shown = bubble.current
    snugWidth(shown)
    let gone = false
    document.fonts?.ready.then(() => {
      if (!gone) snugWidth(shown)
    })
    return () => {
      gone = true
    }
  }, [line])

  const met = () => {
    setJustMet(true)
    meetMoto()
    setIsNew(false)
  }

  const open = () => {
    met()
    const moto = button.current!.getBoundingClientRect()
    setFresh(false)
    setRevealFrom({
      x: moto.left + moto.width / 2,
      y: moto.top + moto.height / 2,
    })
  }

  return (
    <div className="moto-spot">
      <span className="moto-shadow" aria-hidden="true" />
      <div className="moto-float">
        <button
          ref={button}
          type="button"
          className="moto"
          aria-label={AskWords.BUTTON}
          aria-haspopup="dialog"
          aria-expanded={revealFrom !== null}
          onClick={open}
          style={{ '--turn': turn } as CSSProperties}
          data-move={move ?? undefined}
        >
          <MotoBot />
        </button>
        {line !== null && (
          // Only a greeting: taps go through it to the page, and screen
          // readers have the Moto button.
          <p className="moto-hi" aria-hidden="true" ref={bubble}>
            {line}
          </p>
        )}
        {isNew && (
          <div className="moto-hello">
            <button type="button" className="moto-hello__open" onClick={open}>
              {AskWords.HELLO}
            </button>
            <p className="moto-hello__more">{AskWords.HELLO_MORE}</p>
            <button
              type="button"
              className="moto-hello__hide"
              aria-label={AskWords.HELLO_HIDE}
              onClick={met}
            >
              <CloseIcon />
            </button>
          </div>
        )}
      </div>
      {revealFrom && (
        <Sheet
          heading={AskWords.HEADING}
          badge={
            <span className="moto-badge">
              <MotoBot />
            </span>
          }
          revealFrom={revealFrom}
          action={
            canRestart && (
              <button
                type="button"
                className="sheet__action"
                aria-label={AskWords.START_OVER}
                title={AskWords.START_OVER}
                onClick={restart}
              >
                <StartOverIcon />
              </button>
            )
          }
          returnFocus={button}
          onClose={() => setRevealFrom(null)}
        >
          <AskBox
            key={round}
            fresh={fresh}
            onConversation={setCanRestart}
            onLeave={() => setRevealFrom(null)}
          />
        </Sheet>
      )}
    </div>
  )
}
