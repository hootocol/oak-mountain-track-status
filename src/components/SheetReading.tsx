import { useEffect, useState } from 'react'
import {
  CHECKING_SECONDS,
  READING_SECONDS,
  SheetStage,
} from '../../shared/motoSheets'
import { AskWords, secondsSoFar } from './askWords'

const SAID: Record<SheetStage, string> = {
  [SheetStage.READING]: AskWords.SHEET_READING,
  [SheetStage.CHECKING]: AskWords.SHEET_CHECKING,
}
const SECONDS: Record<SheetStage, number> = {
  [SheetStage.READING]: READING_SECONDS,
  [SheetStage.CHECKING]: CHECKING_SECONDS,
}

/**
 * A moto sheet's photo being read (user, 2026-12-16): honest about how long
 * it takes, and shown working: a line passing over the photo and a bar
 * filling over the time said. Past it, "Still reading…" rather than a full
 * bar that sits there. Without motion, the seconds count instead.
 */
export function SheetReading({
  photo,
  stage,
}: {
  photo: string
  stage: SheetStage
}) {
  // The count starts again with each reading.
  const [counted, setCounted] = useState({ stage, seconds: 0 })
  if (counted.stage !== stage) setCounted({ stage, seconds: 0 })
  const seconds = counted.stage === stage ? counted.seconds : 0
  useEffect(() => {
    const tick = setInterval(
      () => setCounted((was) => ({ ...was, seconds: was.seconds + 1 })),
      1000,
    )
    return () => clearInterval(tick)
  }, [])
  const over = seconds >= SECONDS[stage]
  return (
    <div className="sheet-reading" role="status">
      <div className="sheet-reading__photo">
        <img src={photo} alt={AskWords.SHEET_PHOTO} />
        {!over && <span className="sheet-reading__scan" aria-hidden="true" />}
      </div>
      <p className="sheet-reading__said">
        {over ? AskWords.SHEET_STILL : SAID[stage]}
      </p>
      <div className="sheet-reading__bar" aria-hidden="true">
        <span key={stage} style={{ animationDuration: `${SECONDS[stage]}s` }} />
      </div>
      <p className="sheet-reading__seconds" aria-hidden="true">
        {secondsSoFar(seconds)}
      </p>
    </div>
  )
}
