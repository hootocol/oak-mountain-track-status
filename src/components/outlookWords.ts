import { OutlookKind, PlannedForecast } from '../../shared/outlook'
/** What the 7-day track forecast says (user, 2026-12-13). */
export const OutlookWords = {
  HEADING: 'Track forecast',
  /** What it is, first thing under the heading (user, 2026-12-30). */
  LEDE: "Moto's best guess for the next 7 days",
  LIST: 'The next 7 days',
  NOTE: "Tap a day to see why. Moto works it out from the rain and the track's plans. It's only a forecast, not set in stone: the status at the top is the real answer.",
  /** A day opened: why it says what it does (user, 2026-12-13). */
  DAY: (day: string, words: string) => `${day}: ${words}`,
  SET: (words: string) => `The track set this day: ${words.toLowerCase()}.`,
  WEATHER_SAYS: (words: string) =>
    `The weather alone says: ${words.toLowerCase()}.`,
  CHANCE: (percent: number) => `Chance of rain: ${percent}%`,
  /** The night and the day together (user, 2026-12-13). */
  RAIN: (inches: number) =>
    `Rain, 7 PM the night before to 7 PM: ${inches > 0 ? `about ${inches} in` : 'none forecast'}`,
  NIGHT: (inches: number) => `Of that, overnight: about ${inches} in`,
  HIGH: (degrees: number) => `High: ${degrees}°F`,
  /** Above a day opened: the forecast is Moto's (user, 2026-12-13). */
  BY: 'Moto predicts',
  BY_TOO_FAR: 'Too far ahead for Moto to predict yet',
  WHY: 'Why:',
  NO_WEATHER: "The weather forecast doesn't reach this day yet.",
  CLOSE: 'Close',
} as const

/** What the admin's 7 days say. */
export const AdminOutlookWords = {
  HEADING: 'Next 7 days',
  /** Each day's choices, short to fit a row on a phone. */
  CHOICE: {
    WEATHER: 'Weather',
    [PlannedForecast.OPEN]: 'Open',
    [PlannedForecast.WET]: 'Wet',
    [PlannedForecast.WORK]: 'Work',
  },
  /** Under "Weather": its guess, so a day left to it isn't taken for unset. */
  WEATHER_SAYS: {
    [OutlookKind.OPEN]: 'says open',
    [OutlookKind.UNSURE]: 'says maybe',
    [OutlookKind.WET]: 'says wet',
    [OutlookKind.WORK]: 'says work',
    [OutlookKind.UNKNOWN]: 'no guess yet',
  },
  NOT_READ: 'not read',
  /** The day tiles, as riders see them (user, 2026-12-20). */
  TAP: 'Tap a day to see why the weather says what it does, and to set it. A pencil marks a day you set.',
  /** A day the operator set: on its tile, read out, and its pane. */
  SET_BY_YOU: 'set by you',
  YOU_SET: (words: string) => `You set this day: ${words.toLowerCase()}.`,
  /** At the bottom of a day opened: what riders see. */
  CHOICES: 'Forecast riders see',
  /** Sun and wind change how much rain closes the track. */
  SUN: (hours: number) => `Sun: about ${hours} h`,
  WIND: (mph: number) => `Top wind: ${mph} mph`,
  NOT_READ_NOTE:
    "The weather can't be read here just now, so its guesses aren't shown. Riders' phones read it themselves, so they still see them.",
  SAVED: (day: string) => `Saved the forecast for ${day}.`,
  LEAD: "These change only the forecast riders see on the front page, never the track's status.",
  NOTE: 'Weather follows the weather. Set a planned work day, or a day you know better than the weather.',
} as const
