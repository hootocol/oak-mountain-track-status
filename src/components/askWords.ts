import { DRIVING_REMINDER } from '../../shared/answerText'
import { CHECKING_SECONDS, READING_SECONDS } from '../../shared/motoSheets'
/** What the question box says (D31). */
export const AskWords = {
  BUTTON: 'Ask Moto',
  HELLO: 'Meet Moto, the AI BMX expert',
  HELLO_MORE: 'Ask anything about BMX.',
  HELLO_HIDE: 'Hide',
  HI: "Hi! I'm Moto!",
  HEADING: 'Ask Moto anything about BMX',
  LABEL: 'Your question',
  PLACEHOLDER: "When's the next clinic?",
  TRY: 'Try asking',
  TOPICS: 'Ask Moto about',
  ROUGH_DRIVING: DRIVING_REMINDER,
  ASK: 'Ask',
  CHANGE: 'Change question',
  NEW_CONVERSATION: 'New conversation',
  THREAD: 'Your conversation with Moto',
  YOU_SAID: 'You said:',
  MOTO_SAID: 'Moto said:',
  CLEAR_LABEL: 'Clear the question',
  SEE_RIDERS: 'See the riders found',
  THINKING: 'Thinking…',
  READ: 'Read it to me',
  STOP_READING: 'Stop reading',
  READ_LOADING: "Getting Moto's voice…",
  PLAY: "Play Moto's answer",
  READ_FAILED: "Couldn't read it aloud just now.",
  READ_AGAIN: "Tap Read it to me again to hear it in the phone's own voice.",
  SHEET_READING: `Moto is reading the sheet. This can take up to ${READING_SECONDS} seconds.`,
  SHEET_CHECKING: `Checking it again. This takes about ${CHECKING_SECONDS} more seconds.`,
  SHEET_STILL: 'Still reading…',
  SHEET_PHOTO: 'The moto sheet you sent',
  SHEET_TIP: 'Take it straight on, with the whole class in the photo.',
  SHEET_UNREAD: "Couldn't open that photo. Try taking it again.",
  NOTE: "Answers are written by AI from this site, the track's own answers, USA BMX's track list and schedule, and the USA BMX rulebook. They can be wrong, so check anything important with the track. Questions are kept for 30 days, without who asked, to improve Moto's answers. Don't put your name or address in a question.",
} as const

/** The photo button, for the sheet Moto asked for (user, 2026-12-16). */
export const addSheet = (name: string | null) =>
  name ? `Add the ${name} sheet` : 'Add the moto sheet'

/** Telling Moto the class it asked for didn't run that day: a clue too. */
export const noClass = (name: string) => `There was no ${name} class`

/** How long the sheet has been reading. */
export const secondsSoFar = (seconds: number) =>
  seconds === 1 ? '1 second' : `${seconds} seconds`

/** The button to a rider Moto looked up, on Rider points (D44). */
export const seeRider = (rider: string) => `See ${rider}'s points`

/**
 * Questions the box suggests (D31), a few at a time, to show what Moto knows.
 * About this track: its days, costs, gear, the weather and how to start.
 */
export const TRACK_EXAMPLES = [
  'Is the track open today?',
  "When's the next race?",
  "When's the next free clinic?",
  'What does a race cost?',
  'What should my kid wear to ride?',
  'Can we borrow a bike and helmet?',
  'How can I start racing at any age?',
  "What's the Strider class?",
  'Will it rain at practice this week?',
  'Can we just come ride when there is no race?',
  'How do I get to the track?',
] as const

/** About BMX beyond the track: the rules, the nationals, the Gold Cup, other tracks. */
export const BMX_EXAMPLES = [
  'How does a BMX moto work?',
  'How does a rider move up from novice?',
  'Can I race a cruiser too?',
  'Why was I put in that moto?',
  'When are the BMX nationals?',
  'Which nationals are closest to Alabama?',
  "When is Oak Mountain's Gold Cup qualifier?",
  'When and where is the next Southeast Gold Cup race?',
  "Where's the nearest other BMX track?",
  "Which BMX races are within 3 hours' drive?",
  'Which indoor nationals are within a 7-hour drive?',
  'What BMX tracks are in Georgia?',
  'Who leads the Alabama district standings?',
] as const

export const EXAMPLES = [...TRACK_EXAMPLES, ...BMX_EXAMPLES] as const

/** What Moto can answer, scrolling by slowly for ideas (user, 2026-12-13). */
export const MOTO_TOPICS = [
  'Track forecast',
  'Is the track open today',
  'The track schedule',
  'Free clinics for new riders',
  'Race costs',
  'What to wear',
  'Loaner bikes and helmets',
  'The Strider class',
  'Weather at the track',
  'USA BMX rules',
  'Classes and moving up',
  'The 2027 nationals',
  'Gold Cup locations',
  'Races within a drive',
  'Other BMX tracks',
  'Rider points and standings',
  'Directions to the track',
] as const

/** How many examples show at once: half about the track, half about BMX. */
export const EXAMPLES_SHOWN = 4

const pick = (from: readonly string[], count: number): string[] => {
  const left = [...from]
  const picked: string[] = []
  while (picked.length < count) {
    picked.push(left.splice(Math.floor(Math.random() * left.length), 1)[0])
  }
  return picked
}

/** A few examples, picked afresh each time the box opens. */
export function someExamples(): string[] {
  const half = EXAMPLES_SHOWN / 2
  return [...pick(TRACK_EXAMPLES, half), ...pick(BMX_EXAMPLES, half)]
}

/**
 * What Moto's bubble says after its first hi, one now and then, each in turn
 * in a shuffled order (user, 2026-12-13): what it can help with.
 */
export const MOTO_LINES = [
  'Ask me anything about BMX!',
  'I can help plan your season!',
  'I can tell you where the next Gold Cup race is!',
  'I can clarify USA BMX rules!',
  "Ask me if the track's open today!",
  'Ask me when the next free clinic is!',
  'Ask me what gear you need to ride!',
  'Ask me what it costs to race!',
  'Ask me about borrowing a bike and helmet!',
  'Ask me how to start racing, at any age!',
  "I can find nationals within a day's drive!",
  "Ask me about another track's schedule!",
  "Ask me any rider's points and standings!",
  "Tell me where and when you're going, and I'll find races nearby!",
  'Ask me if this weekend looks dry!',
  'Ask me how to move up a class!',
  'Ask me how a race day works!',
  'Ask me how to find the track in the park!',
] as const
