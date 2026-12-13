import { useRef, useState, type MouseEvent } from 'react'
import { AskBox } from './AskBox'
import { AskWords } from './askWords'
import { MotoIcon } from './icons'
import { Sheet, type RevealFrom } from './Sheet'

/**
 * Moto in the site header (D31), beside the alerts bell: opens the question
 * pane, growing out of the button as the bell's does.
 */
export function AskMoto() {
  const [revealFrom, setRevealFrom] = useState<RevealFrom | null>(null)
  const button = useRef<HTMLButtonElement>(null)

  const open = (event: MouseEvent<HTMLButtonElement>) => {
    const moto = event.currentTarget.getBoundingClientRect()
    setRevealFrom({
      x: moto.left + moto.width / 2,
      y: moto.top + moto.height / 2,
    })
  }

  return (
    <>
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
    </>
  )
}
