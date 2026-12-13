/** What the 7-day track forecast says (user, 2026-12-13). */
export const OutlookWords = {
  HEADING: 'Track forecast',
  LIST: 'The next 7 days',
  NOTE: "Tap a day to see why. Worked out from the rain and the track's plans. It's only a forecast, not set in stone: the status at the top is the real answer.",
  /** A day opened: why it says what it does (user, 2026-12-13). */
  DAY: (day: string, words: string) => `${day}: ${words}`,
  SET: (words: string) => `The track set this day: ${words.toLowerCase()}.`,
  WEATHER_SAYS: (words: string) =>
    `The weather alone says: ${words.toLowerCase()}.`,
  CHANCE: (percent: number) => `Chance of rain: ${percent}%`,
  RAIN: (inches: number) =>
    inches > 0 ? `Rain: about ${inches} in` : 'Rain: none forecast',
  NIGHT: (inches: number) => `Rain the night before: about ${inches} in`,
  HIGH: (degrees: number) => `High: ${degrees}°F`,
  WHY: 'Why:',
  NO_WEATHER: "The weather forecast doesn't reach this day yet.",
  CLOSE: 'Close',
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
