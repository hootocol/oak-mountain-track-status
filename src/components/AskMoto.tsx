import { useEffect, useRef, useState } from 'react'
import { hasMetMoto, meetMoto } from '../ask'
import { AskBox } from './AskBox'
import { AskWords } from './askWords'
import { CloseIcon, MotoIcon } from './icons'
import { Sheet, type RevealFrom } from './Sheet'

/** When Moto says hi: a little after the page opens, for a few seconds, every so often. */
export const HI_FIRST_MS = 5_000
export const HI_SHOW_MS = 4_000
export const HI_EVERY_MS = 120_000

/**
 * Moto in the site header (D31), beside the alerts bell: opens the question
 * pane, growing out of the button as the bell's does. Its ring always
 * pulses; until a rider first opens it, a hello announces it too. After
 * that, it says hi now and then.
 */
export function AskMoto() {
  const [revealFrom, setRevealFrom] = useState<RevealFrom | null>(null)
  const [isNew, setIsNew] = useState(() => !hasMetMoto())
  const button = useRef<HTMLButtonElement>(null)
  const [hi, setHi] = useState(false)
  // Hi soon after the page opens, but a good while after Moto was just used.
  const justMet = useRef(false)
  const isOpen = revealFrom !== null

  useEffect(() => {
    if (isNew || isOpen) return
    let hide: ReturnType<typeof setTimeout> | undefined
    let every: ReturnType<typeof setInterval> | undefined
    const sayHi = () => {
      if (document.visibilityState !== 'visible') return
      setHi(true)
      hide = setTimeout(() => setHi(false), HI_SHOW_MS)
    }
    const first = setTimeout(
      () => {
        sayHi()
        every = setInterval(sayHi, HI_EVERY_MS)
      },
      justMet.current ? HI_EVERY_MS : HI_FIRST_MS,
    )
    return () => {
      clearTimeout(first)
      clearTimeout(hide)
      clearInterval(every)
      setHi(false)
    }
  }, [isNew, isOpen])

  const met = () => {
    justMet.current = true
    meetMoto()
    setIsNew(false)
  }

  const open = () => {
    met()
    const moto = button.current!.getBoundingClientRect()
    setRevealFrom({
      x: moto.left + moto.width / 2,
      y: moto.top + moto.height / 2,
    })
  }

  return (
    <div className="moto-spot">
      <button
        ref={button}
        type="button"
        className="moto"
        aria-label={AskWords.BUTTON}
        aria-haspopup="dialog"
        aria-expanded={revealFrom !== null}
        onClick={open}
      >
        <MotoIcon />
      </button>
      {hi && (
        // Only a greeting: taps go through it to the header, and screen
        // readers have the Moto button.
        <p className="moto-hi" aria-hidden="true">
          {AskWords.HI}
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
      {revealFrom && (
        <Sheet
          heading={AskWords.HEADING}
          badge={<MotoIcon className="moto-icon--big" />}
          revealFrom={revealFrom}
          returnFocus={button}
          onClose={() => setRevealFrom(null)}
        >
          <AskBox />
        </Sheet>
      )}
    </div>
  )
}
