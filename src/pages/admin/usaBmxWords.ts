import { formatTrackDate } from '../../../shared/trackTime'
import { plural } from './tools'

/** The USA BMX card's words, apart from the card so it hot-reloads. */
export const UsaBmxWords = {
  HEADING: 'USA BMX',
  CHECKING: 'Checking USA BMX…',
  ALL_THERE:
    "Every local race coming up is on USA BMX, and USA BMX has none that aren't here.",
  missing: (n: number) =>
    `${plural(n, 'local race')} here ${n === 1 ? "isn't" : "aren't"} on USA BMX yet`,
  extra: (n: number) =>
    `${plural(n, 'race')} on USA BMX ${n === 1 ? "isn't" : "aren't"} here`,
  MISSING_TITLE: 'Here, not on USA BMX',
  EXTRA_TITLE: 'On USA BMX, not here',
  NONE: 'None.',
  WHAT: "Single-point local races, with registration during the race's practice and no fees. USA BMX approves each before it shows on their event list.",
  EXTRA_WHAT:
    "USA BMX doesn't let a track delete a race, so cancelling sets it to Cancelled there. To keep one, add it to the calendar here instead.",
  send: (n: number) => `Send ${plural(n, 'race')} to USA BMX`,
  CANCEL: 'Cancel on USA BMX',
  confirmCancel: (date: string) =>
    `Cancel ${formatTrackDate(date)} on USA BMX?`,
  YES_CANCEL: 'Yes, cancel it',
  KEEP: 'Keep it',
} as const

/** Where a race stands in the pane, once something's been done with it. */
export const UsaBmxProgress = {
  SENDING: 'Sending…',
  SENT: 'On USA BMX now',
  SEND_FAILED: "Couldn't send",
  CANCELLING: 'Cancelling…',
  CANCELLED: 'Cancelled on USA BMX',
  CANCEL_FAILED: "Couldn't cancel",
} as const
