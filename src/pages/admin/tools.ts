import type { TrackReply } from '../../api'

/** What the last change did, with a way to take it back when there is one. */
export interface Notice {
  text: string
  undo?: () => void
}

/** What went wrong. Reloading signs in again if the Access session ran out. */
export interface Problem {
  text: string
  reload: boolean
}

/** What every admin tab uses to change the track and say how it went. */
export interface AdminTools {
  reply: TrackReply
  now: Date
  /** Today at the track, `YYYY-MM-DD`. */
  today: string
  busy: boolean
  update: (change: (reply: TrackReply) => TrackReply) => void
  /** Runs one change, showing what it did or what went wrong; true if it worked. */
  change: (work: () => Promise<Notice>) => Promise<boolean>
  /** Shows a mistake the operator can fix on the page, sending nothing. */
  refuse: (text: string) => false
  /** Says something without changing anything. */
  tell: (text: string) => void
}

export const plural = (n: number, word: string) =>
  `${n} ${word}${n === 1 ? '' : 's'}`
