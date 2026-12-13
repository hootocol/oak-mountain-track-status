import { useRef, useState } from 'react'
import { hasMetMoto, meetMoto } from '../ask'
import { AskBox } from './AskBox'
import { AskWords } from './askWords'
import { CloseIcon, MotoIcon } from './icons'
import { Sheet, type RevealFrom } from './Sheet'

/**
 * Moto in the site header (D31), beside the alerts bell: opens the question
 * pane, growing out of the button as the bell's does. Until a rider first
 * opens it, a pulsing ring and a hello announce it.
 */
export function AskMoto() {
  const [revealFrom, setRevealFrom] = useState<RevealFrom | null>(null)
  const [isNew, setIsNew] = useState(() => !hasMetMoto())
  const button = useRef<HTMLButtonElement>(null)

  const met = () => {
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
        className={isNew ? 'moto moto--new' : 'moto'}
        aria-label={AskWords.BUTTON}
        aria-haspopup="dialog"
        aria-expanded={revealFrom !== null}
        onClick={open}
      >
        <MotoIcon />
      </button>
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
