/** What the 7-day track forecast says (user, 2026-12-13). */
export const OutlookWords = {
  HEADING: 'Track forecast',
  LIST: 'The next 7 days',
  NOTE: "Worked out from the rain and the track's plans. It's only a forecast, not set in stone: the status at the top is the real answer.",
} as const

/** What the admin's 7 days say. */
export const AdminOutlookWords = {
  HEADING: 'Next 7 days',
  /** Read before each day's name: "Forecast for Saturday, December 19". */
  FOR: 'Forecast for',
  WEATHER: "The weather's guess",
  WEATHER_GUESS: (words: string) =>
    `The weather's guess: ${words.toLowerCase()}`,
  SAVED: (day: string) => `Saved the forecast for ${day}.`,
  NOTE: "Riders see these days on the front page. Set a planned work day, or a day you know better than the weather. It's only a forecast: it never changes the track's status.",
} as const
