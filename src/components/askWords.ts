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
  /** The wheel of everything Moto can answer (user, 2026-12-29). */
  IDEAS: 'Things to ask Moto',
  IDEAS_HINT:
    'Flick the list, or use the up and down arrow keys, to turn it. Tap the question in the middle to ask it.',
  ROUGH_DRIVING: DRIVING_REMINDER,
  ASK: 'Ask',
  CHANGE: 'Change question',
  START_OVER: 'Start over',
  THREAD: 'Your conversation with Moto',
  YOU_SAID: 'You said:',
  MOTO_SAID: 'Moto said:',
  SEE_RIDERS: 'See the riders found',
  THINKING: 'Thinking…',
  SHEET_READING: `Moto is reading the sheet. This can take up to ${READING_SECONDS} seconds.`,
  SHEET_CHECKING: `Checking it again. This takes about ${CHECKING_SECONDS} more seconds.`,
  SHEET_STILL: 'Still reading…',
  SHEET_PHOTO: 'The moto sheet you sent',
  SHEET_TIP: 'Take it straight on, with the whole class in the photo.',
  /** The buttons to tap the race's points (user, 2026-12-20). */
  RACE_POINTS: "The race's points",
  /** The buttons to tap whether it was a Gold Cup race (user, 2026-12-29). */
  GOLD_CUP_RACE: 'Whether it was a Gold Cup race',
  /** The buttons to tap the asker's moto on a sheet (user, 2026-12-20). */
  WHICH_MOTO: 'Which moto is yours',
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
 * Everything Moto can answer, as questions on the wheel (user, 2026-12-29:
 * "a more comprehensive list"): the track, racing and its rules, moto
 * sheets, points and standings, then the series and other tracks.
 */
export const MOTO_IDEAS = [
  'Is the track open today?',
  "What's the track forecast for this weekend?",
  'Will it rain at practice this week?',
  "When's the next race?",
  "When's practice this week?",
  "When's the next free clinic?",
  'What does a race cost?',
  "I'm new here. What should I know?",
  'How can I start racing at any age?',
  "What's the Strider class?",
  'What should my kid wear to ride?',
  'Can we borrow a bike and helmet?',
  'What size bike does my kid need?',
  "Can we just come ride when there's no race?",
  'How do I find the track in the park?',
  'How does a race day work?',
  'How does a BMX moto work?',
  'How does a rider move up from Novice?',
  'Can I race a cruiser too?',
  'Why was I put in that moto?',
  'What do I need to know for my moto?',
  'Would a win in my moto count toward moving up?',
  'What is each place in my moto worth?',
  'How many Gold Cup points is each place in my moto worth?',
  'How many points do the riders in my moto have?',
  "How many Gold Cup qualifiers have my moto's riders raced?",
  'Who leads the Alabama district standings?',
  'Where does my rider rank in the standings?',
  'Who was ranked second in 10 Boys NAG last year?',
  "When is Oak Mountain's Gold Cup qualifier?",
  'When and where is the next Southeast Gold Cup race?',
  'Who can race the Gold Cup Finals?',
  'When are the BMX nationals?',
  'Which nationals are closest to Alabama?',
  'Which indoor nationals are within a 7-hour drive?',
  "Which BMX races are within 3 hours' drive?",
  'Where can I race a multi-point this weekend?',
  "Where's the nearest other BMX track?",
  'What BMX tracks are in Georgia?',
] as const

/** The question the wheel opens on: a different one each time Moto opens. */
export const someIdea = () => Math.floor(Math.random() * MOTO_IDEAS.length)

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
