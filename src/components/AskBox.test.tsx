// @vitest-environment jsdom
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ASK_PATH,
  AskProblem,
  HEAR_PATH,
  HearProblem,
  SPEAK_PATH,
  SpeakProblem,
  VOICE_PATH,
  questionProblem,
  type VoiceStatus,
} from '../../shared/ask'
import { canRecord, startRecording, type Recording } from '../listen'
import { AskBox } from './AskBox'
import {
  AskWords,
  BMX_EXAMPLES,
  EXAMPLES,
  EXAMPLES_SHOWN,
  MOTO_TOPICS,
  TRACK_EXAMPLES,
} from './askWords'

// The mic and the sound itself can't be had here: recordings are stood in for.
vi.mock('../listen', async (real) => ({
  ...(await real<typeof import('../listen')>()),
  canRecord: vi.fn(() => true),
  startRecording: vi.fn(),
}))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.mocked(canRecord).mockReturnValue(true)
})

/** What the site says works out loud: everything, unless a test says not. */
let voiceWorks: VoiceStatus | Response | Promise<Response> = {
  hear: true,
  talk: true,
}

beforeEach(() => {
  voiceWorks = { hear: true, talk: true }
  voiceChecks = 0
  fakeAnswers()
})

/**
 * The site answering questions: each call gets the next reply. Asking what
 * works out loud is answered apart, from `voiceWorks`, and isn't counted.
 */
function fakeAnswers(...replies: (Response | Error | Promise<Response>)[]) {
  const fetch = vi.fn<(path: string, init?: RequestInit) => Promise<Response>>(
    async () => {
      const next = replies.shift()
      if (next instanceof Error) throw next
      if (!next) throw new Error('No reply left')
      return next
    },
  )
  vi.stubGlobal('fetch', async (path: string, init?: RequestInit) => {
    if (path !== VOICE_PATH) return fetch(path, init)
    voiceChecks++
    return voiceWorks instanceof Response || voiceWorks instanceof Promise
      ? voiceWorks
      : Response.json(voiceWorks)
  })
  return fetch
}
let voiceChecks = 0

const answered = (answer: string) => Response.json({ answer })
const refused = (error: string, status: number) =>
  Response.json({ error }, { status })

/** Just enough of the browser's speech recognition. */
class FakeRecognition {
  static last: FakeRecognition | null = null
  lang = ''
  interimResults = false
  onresult: ((event: unknown) => void) | null = null
  onerror: ((event: { error: string }) => void) | null = null
  onend: (() => void) | null = null
  started = false
  constructor() {
    FakeRecognition.last = this
  }
  aborted = false
  start() {
    this.started = true
  }
  ended = false
  /** The browser stops listening: once, however it's asked to. */
  end() {
    if (this.ended) return
    this.ended = true
    this.onend?.()
  }
  stop() {
    this.end()
  }
  abort() {
    this.aborted = true
    this.end()
  }
  hear(words: string, isFinal = true) {
    const result = Object.assign([{ transcript: words }], { isFinal })
    this.onresult?.({ resultIndex: 0, results: [result] })
  }
}

const question = () => screen.getByRole('textbox', { name: AskWords.LABEL })
const askButton = () => screen.getByRole('button', { name: AskWords.ASK })

/** Recordings, one each time Moto listens; each says what it was told to. */
function fakeRecordings({
  mic = 'allowed' as 'allowed' | 'blocked' | 'broken',
} = {}) {
  vi.stubGlobal(
    'AudioContext',
    class {
      resume = vi.fn(async () => {})
      close = vi.fn(async () => {})
    },
  )
  const recordings: (Recording & { say(audio: string | null): void })[] = []
  vi.mocked(startRecording).mockImplementation(async () => {
    if (mic === 'blocked') throw new DOMException('No.', 'NotAllowedError')
    if (mic === 'broken') throw new Error('Sound is paused.')
    let say: (audio: string | null) => void = () => {}
    const done = new Promise<string | null>((resolve) => (say = resolve))
    const recording = {
      done,
      say: (audio: string | null) => act(() => say(audio)),
      finish: vi.fn(() => say('UklGRfinished')),
      cancel: vi.fn(() => say(null)),
    }
    recordings.push(recording)
    return recording
  })
  return recordings
}

const heardText = (text: string) => Response.json({ text })

describe('the topics Moto knows', () => {
  const topics = () => screen.getByRole('list', { name: AskWords.TOPICS })

  it('lists them for ideas, including the ones the user named', () => {
    render(<AskBox />)
    const shown = within(topics())
      .getAllByRole('listitem')
      .map((item) => item.textContent)
    expect(shown).toEqual([...MOTO_TOPICS])
    for (const topic of [
      'Track forecast',
      'USA BMX rules',
      'The track schedule',
      'Gold Cup locations',
      'Races within a drive',
    ])
      expect(shown).toContain(topic)
  })

  it('scrolls by with a second copy that screen readers skip', () => {
    const { container } = render(<AskBox />)
    const strip = container.querySelector('.ask__topics-strip')!
    const lists = strip.querySelectorAll('ul')
    expect(lists).toHaveLength(2)
    expect(lists[1].getAttribute('aria-hidden')).toBe('true')
  })

  it('goes once a question is asked, with the examples', async () => {
    fakeAnswers(answered('Saturday.'))
    render(<AskBox />)
    await userEvent.type(question(), 'Next race?')
    await userEvent.click(askButton())
    await screen.findByText('Saturday.')
    expect(screen.queryByRole('list', { name: AskWords.TOPICS })).toBeNull()
  })
})

describe('the note under Moto', () => {
  it('says questions are kept 30 days, without who asked (user, 2026-12-13)', () => {
    render(<AskBox />)
    expect(
      screen.getByText(
        /Questions are kept for 30 days, without who asked.*Don't put your name or address in a question/,
      ),
    ).toBeVisible()
  })
})

describe('example questions', () => {
  const examples = () =>
    within(screen.getByRole('list', { name: AskWords.TRY })).getAllByRole(
      'button',
    )

  it('suggests a few different questions Moto can answer', () => {
    // However the picks fall, none comes up twice.
    vi.spyOn(Math, 'random').mockReturnValue(0)
    render(<AskBox />)
    const shown = examples().map((button) => button.textContent)
    expect(shown).toHaveLength(EXAMPLES_SHOWN)
    expect(new Set(shown).size).toBe(EXAMPLES_SHOWN)
    for (const example of shown) expect(EXAMPLES).toContain(example)
  })

  it('always shows some about BMX beyond the track, and some about the track', () => {
    for (const pick of [0, 0.5, 0.999]) {
      vi.spyOn(Math, 'random').mockReturnValue(pick)
      const { unmount } = render(<AskBox />)
      const shown = examples().map((button) => button.textContent ?? '')
      const wider = shown.filter((q) =>
        (BMX_EXAMPLES as readonly string[]).includes(q),
      )
      const ours = shown.filter((q) =>
        (TRACK_EXAMPLES as readonly string[]).includes(q),
      )
      expect(wider).toHaveLength(EXAMPLES_SHOWN / 2)
      expect(ours).toHaveLength(EXAMPLES_SHOWN / 2)
      unmount()
    }
  })

  it('suggests questions on the rules, the nationals, the Gold Cup and other tracks', () => {
    const wider = BMX_EXAMPLES.join(' ')
    for (const topic of [
      /rule|novice|cruiser/i,
      /national/i,
      /Gold Cup/,
      /track/,
    ])
      expect(wider).toMatch(topic)
  })

  it("suggests the user's own: races within a drive, planning nationals, and the next Gold Cup", () => {
    expect(BMX_EXAMPLES).toContain("Which BMX races are within 3 hours' drive?")
    // Shortened from the user's own, word for word, which was too long for a
    // button (user, 2026-12-13).
    expect(BMX_EXAMPLES).toContain(
      'Which indoor nationals are within a 7-hour drive?',
    )
    expect(BMX_EXAMPLES).toContain(
      'When and where is the next Southeast Gold Cup race?',
    )
  })

  it('keeps every example short enough for a button (user, 2026-12-13)', () => {
    for (const example of [...TRACK_EXAMPLES, ...BMX_EXAMPLES]) {
      expect(example.length).toBeLessThanOrEqual(60)
    }
  })

  it('suggests different ones on different openings', () => {
    const seen = new Set<string | null>()
    for (let i = 0; i < 20; i++) {
      const { unmount } = render(<AskBox />)
      for (const button of examples()) seen.add(button.textContent)
      unmount()
    }
    expect(seen.size).toBeGreaterThan(EXAMPLES_SHOWN)
  })

  it('asks one when it is tapped', async () => {
    const fetch = fakeAnswers(answered('Saturday.'))
    render(<AskBox />)
    const example = examples()[0]
    const asked = example.textContent!
    await userEvent.click(example)
    expect(await screen.findByText('Saturday.')).toBeVisible()
    const [, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(JSON.parse(init.body as string).question).toBe(asked)
    // Once asking has started, the suggestions have done their job.
    expect(screen.queryByRole('list', { name: AskWords.TRY })).toBeNull()
  })

  it('are all questions Moto takes', () => {
    for (const example of EXAMPLES) expect(questionProblem(example)).toBeNull()
  })
})

describe('asking a question', () => {
  it('sends the question and shows the answer under it', async () => {
    const fetch = fakeAnswers(answered('Saturday, December 19.'))
    render(<AskBox />)
    await userEvent.type(question(), "When's the next race?")
    await userEvent.click(askButton())
    expect(
      await screen.findByText('Saturday, December 19.'),
    ).toBeInTheDocument()
    expect(screen.getByText("When's the next race?")).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith(
      ASK_PATH,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          question: "When's the next race?",
          history: [],
        }),
      }),
    )
    // Ready for the next one.
    expect(question()).toHaveValue('')
  })

  it("says what's wrong with an empty question, and sends nothing", async () => {
    const fetch = fakeAnswers()
    render(<AskBox />)
    await userEvent.click(askButton())
    expect(screen.getByRole('alert')).toHaveTextContent(AskProblem.EMPTY)
    expect(fetch).not.toHaveBeenCalled()
  })

  it("shows the site's reason when it won't answer", async () => {
    fakeAnswers(refused(AskProblem.VISITOR_LIMIT, 429))
    render(<AskBox />)
    await userEvent.type(question(), 'Again?')
    await userEvent.click(askButton())
    expect(await screen.findByRole('alert')).toHaveTextContent(
      AskProblem.VISITOR_LIMIT,
    )
    // Kept, to try again.
    expect(question()).toHaveValue('Again?')
  })

  it("says so when the site can't be reached", async () => {
    fakeAnswers(new TypeError('offline'))
    render(<AskBox />)
    await userEvent.type(question(), 'Open?')
    await userEvent.click(askButton())
    expect(await screen.findByRole('alert')).toHaveTextContent(
      AskProblem.FAILED,
    )
  })

  it('keeps what was typed while it was thinking', async () => {
    let finish: (reply: Response) => void = () => {}
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>((done) => (finish = done))),
    )
    render(<AskBox />)
    await userEvent.type(question(), 'Open?')
    await userEvent.click(askButton())
    await userEvent.type(question(), ' And tomorrow?')
    await act(async () => finish(answered('Yes.')))
    await screen.findByText('Yes.')
    expect(question()).toHaveValue('Open? And tomorrow?')
  })

  it('says it is thinking until the answer comes', async () => {
    let finish: (reply: Response) => void = () => {}
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>((done) => (finish = done))),
    )
    render(<AskBox />)
    await userEvent.type(question(), 'Open?')
    await userEvent.click(askButton())
    expect(
      screen.getByRole('button', { name: AskWords.THINKING }),
    ).toBeDisabled()
    await act(async () => finish(answered('Yes.')))
    expect(await screen.findByText('Yes.')).toBeInTheDocument()
  })
})

describe('offering only what works out loud', () => {
  const talk = () => screen.queryByRole('button', { name: AskWords.TALK })
  const mic = () => screen.queryByRole('button', { name: AskWords.MIC })
  /** Long enough for the page to hear back from the site. */
  const settle = () => act(() => new Promise((done) => setTimeout(done, 50)))

  it('offers Talk to Moto once the site says it works', async () => {
    render(<AskBox />)
    expect(
      await screen.findByRole('button', { name: AskWords.TALK }),
    ).toBeVisible()
  })

  it("doesn't offer Talk to Moto when the site says it won't work", async () => {
    inHomeScreenApp()
    voiceWorks = { hear: true, talk: false }
    render(<AskBox />)
    // The mic coming shows the site's answer has arrived.
    await screen.findByRole('button', { name: AskWords.MIC })
    expect(talk()).toBeNull()
  })

  it("doesn't offer Talk to Moto when the site can't say", async () => {
    voiceWorks = Response.json({ error: 'Down.' }, { status: 500 })
    render(<AskBox />)
    await settle()
    expect(voiceChecks).toBeGreaterThan(0)
    expect(talk()).toBeNull()
  })

  it("doesn't offer the mic in the Home Screen app when hearing won't work", async () => {
    inHomeScreenApp()
    vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
    voiceWorks = { hear: false, talk: false }
    render(<AskBox />)
    await settle()
    expect(voiceChecks).toBeGreaterThan(0)
    expect(mic()).toBeNull()
    expect(screen.queryByText(AskWords.VOICE_NOTE)).toBeNull()
  })

  it('offers the mic in the Home Screen app when hearing works, without talking', async () => {
    inHomeScreenApp()
    voiceWorks = { hear: true, talk: false }
    render(<AskBox />)
    expect(
      await screen.findByRole('button', { name: AskWords.MIC }),
    ).toBeVisible()
    expect(screen.getByText(AskWords.MIC_NOTE)).toBeVisible()
    expect(talk()).toBeNull()
  })

  it("offers the browser's own mic whatever the site says", async () => {
    vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
    voiceWorks = { hear: false, talk: false }
    render(<AskBox />)
    await settle()
    expect(mic()).toBeVisible()
  })

  it('checks again when talking stops, and stops offering it if it no longer works', async () => {
    vi.stubGlobal(
      'Audio',
      class {
        play = vi.fn(async () => {})
        pause = vi.fn()
      },
    )
    const recordings = fakeRecordings()
    fakeAnswers(refused(HearProblem.FAILED, 502))
    render(<AskBox />)
    await userEvent.click(
      await screen.findByRole('button', { name: AskWords.TALK }),
    )
    await waitFor(() => expect(recordings).toHaveLength(1))
    voiceWorks = { hear: false, talk: false }
    recordings[0].say('UklGRquestion')
    expect(await screen.findByRole('alert')).toHaveTextContent(
      HearProblem.FAILED,
    )
    await waitFor(() => expect(talk()).toBeNull())
  })

  it('checks again when a recorded question fails', async () => {
    inHomeScreenApp()
    const recordings = fakeRecordings()
    fakeAnswers(refused(HearProblem.FAILED, 502))
    render(<AskBox />)
    await userEvent.click(
      await screen.findByRole('button', { name: AskWords.MIC }),
    )
    await waitFor(() => expect(recordings).toHaveLength(1))
    voiceWorks = { hear: false, talk: false }
    recordings[0].say('UklGRquestion')
    expect(await screen.findByRole('alert')).toHaveTextContent(
      HearProblem.FAILED,
    )
    await waitFor(() => expect(mic()).toBeNull())
  })

  it('goes by the latest check when answers arrive out of order', async () => {
    let slowAnswer: (works: Response) => void = () => {}
    voiceWorks = new Promise<Response>((done) => (slowAnswer = done))
    fakeAnswers(refused(AskProblem.VISITOR_LIMIT, 429))
    render(<AskBox />)
    // A typed question over the limit checks again; that answer comes first.
    voiceWorks = { hear: false, talk: false }
    await userEvent.type(question(), 'Open?')
    await userEvent.click(askButton())
    expect(await screen.findByRole('alert')).toHaveTextContent(
      AskProblem.VISITOR_LIMIT,
    )
    await act(async () => slowAnswer(Response.json({ hear: true, talk: true })))
    await settle()
    expect(voiceChecks).toBe(2)
    expect(talk()).toBeNull()
  })

  it('checks again when a typed question is refused', async () => {
    fakeAnswers(refused(AskProblem.SITE_LIMIT, 429))
    render(<AskBox />)
    await screen.findByRole('button', { name: AskWords.TALK })
    voiceWorks = { hear: false, talk: false }
    await userEvent.type(question(), 'Open?')
    await userEvent.click(askButton())
    await waitFor(() => expect(talk()).toBeNull())
  })

  it("checks again when Moto's voice can't be had", async () => {
    vi.stubGlobal(
      'Audio',
      class {
        play = vi.fn(async () => {})
        pause = vi.fn()
      },
    )
    vi.stubGlobal('speechSynthesis', { speak: vi.fn(), cancel: vi.fn() })
    vi.stubGlobal('SpeechSynthesisUtterance', class {})
    fakeAnswers(answered('Saturday.'), refused(SpeakProblem.FAILED, 502))
    render(<AskBox />)
    await screen.findByRole('button', { name: AskWords.TALK })
    await userEvent.type(question(), 'Next race?')
    await userEvent.click(askButton())
    voiceWorks = { hear: false, talk: false }
    await userEvent.click(
      await screen.findByRole('button', { name: AskWords.READ }),
    )
    await waitFor(() => expect(talk()).toBeNull())
  })

  it('keeps the mic while it records, whatever is checked meanwhile', async () => {
    inHomeScreenApp()
    const recordings = fakeRecordings()
    fakeAnswers(refused(AskProblem.VISITOR_LIMIT, 429))
    render(<AskBox />)
    const mic = await screen.findByRole('button', { name: AskWords.MIC })
    // A refused question checks again; the answer comes once the mic is on.
    let lateAnswer: (works: Response) => void = () => {}
    voiceWorks = new Promise<Response>((done) => (lateAnswer = done))
    await userEvent.type(question(), 'Open?')
    await userEvent.click(askButton())
    await screen.findByRole('alert')
    await userEvent.click(mic)
    await waitFor(() => expect(recordings).toHaveLength(1))
    await act(async () =>
      lateAnswer(Response.json({ hear: false, talk: false })),
    )
    await settle()
    expect(voiceChecks).toBe(2)
    expect(
      screen.getByRole('button', { name: AskWords.MIC_STOP }),
    ).toBeVisible()
  })

  it("doesn't ask the site where nothing can record", async () => {
    vi.mocked(canRecord).mockReturnValue(false)
    render(<AskBox />)
    await settle()
    expect(voiceChecks).toBe(0)
  })
})

describe('asking out loud in the browser', () => {
  it("uses the browser's own speech recognition, which costs nothing", async () => {
    vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
    const recordings = fakeRecordings()
    render(<AskBox />)
    await userEvent.click(
      await screen.findByRole('button', { name: AskWords.MIC }),
    )
    expect(FakeRecognition.last!.started).toBe(true)
    expect(recordings).toHaveLength(0)
  })

  it('says only talking sends what is said to be heard', async () => {
    vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
    render(<AskBox />)
    expect(await screen.findByText(AskWords.TALK_NOTE)).toBeVisible()
    expect(screen.queryByText(AskWords.VOICE_NOTE)).toBeNull()
  })

  it("records where the browser can't recognise speech", async () => {
    const recordings = fakeRecordings()
    render(<AskBox />)
    await userEvent.click(
      await screen.findByRole('button', { name: AskWords.MIC }),
    )
    await waitFor(() => expect(recordings).toHaveLength(1))
  })
})

describe("asking out loud where the browser can't record", () => {
  beforeEach(() => {
    vi.mocked(canRecord).mockReturnValue(false)
  })

  it("has no mic where the browser can't listen", () => {
    render(<AskBox />)
    expect(
      screen.queryByRole('button', { name: AskWords.MIC }),
    ).not.toBeInTheDocument()
  })

  it('writes the words as they are said, then asks', async () => {
    vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
    const fetch = fakeAnswers(answered('Yes, Friday night races in June.'))
    render(<AskBox />)
    await userEvent.click(
      await screen.findByRole('button', { name: AskWords.MIC }),
    )
    const listening = FakeRecognition.last!
    expect(listening.started).toBe(true)
    expect(listening.lang).toBe('en-US')
    expect(
      screen.getByRole('button', { name: AskWords.MIC_STOP }),
    ).toHaveAttribute('aria-pressed', 'true')
    act(() => listening.hear('any Friday night', false))
    expect(question()).toHaveValue('any Friday night')
    act(() => listening.hear('any Friday night races'))
    act(() => listening.end())
    expect(
      await screen.findByText('Yes, Friday night races in June.'),
    ).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledOnce()
  })

  it('asks nothing when nothing was heard', async () => {
    vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
    const fetch = fakeAnswers()
    render(<AskBox />)
    await userEvent.click(
      await screen.findByRole('button', { name: AskWords.MIC }),
    )
    act(() => FakeRecognition.last!.end())
    expect(fetch).not.toHaveBeenCalled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: AskWords.MIC })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
  })

  it('asks nothing when the pane closes mid-sentence', async () => {
    vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
    const fetch = fakeAnswers()
    const { unmount } = render(<AskBox />)
    await userEvent.click(
      await screen.findByRole('button', { name: AskWords.MIC }),
    )
    const listening = FakeRecognition.last!
    act(() => listening.hear('when is the next'))
    unmount()
    expect(listening.aborted).toBe(true)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('asks once when Ask is tapped while listening', async () => {
    vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
    const fetch = fakeAnswers(answered('Saturday.'))
    render(<AskBox />)
    await userEvent.click(
      await screen.findByRole('button', { name: AskWords.MIC }),
    )
    act(() => FakeRecognition.last!.hear('next race'))
    await userEvent.click(askButton())
    // However the browser then finishes listening.
    act(() => FakeRecognition.last!.end())
    expect(await screen.findByText('Saturday.')).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledOnce()
  })

  it("isn't left listening when the mic won't start", async () => {
    vi.stubGlobal(
      'webkitSpeechRecognition',
      class extends FakeRecognition {
        start() {
          throw new Error('InvalidStateError')
        }
      },
    )
    render(<AskBox />)
    await userEvent.click(
      await screen.findByRole('button', { name: AskWords.MIC }),
    )
    expect(screen.getByRole('button', { name: AskWords.MIC })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    expect(screen.getByRole('alert')).toHaveTextContent(AskWords.MIC_FAILED)
  })

  it('says to turn on dictation when the phone has speech turned off', async () => {
    vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
    render(<AskBox />)
    await userEvent.click(
      await screen.findByRole('button', { name: AskWords.MIC }),
    )
    act(() => {
      FakeRecognition.last!.onerror?.({ error: 'service-not-allowed' })
      FakeRecognition.last!.end()
    })
    expect(screen.getByRole('alert')).toHaveTextContent(AskWords.DICTATION_OFF)
  })

  it('asks what was typed when nothing was said', async () => {
    vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
    const fetch = fakeAnswers(answered('Yes.'))
    render(<AskBox />)
    await userEvent.click(
      await screen.findByRole('button', { name: AskWords.MIC }),
    )
    await userEvent.type(question(), 'Is it open?')
    await userEvent.click(askButton())
    act(() => FakeRecognition.last!.end())
    expect(await screen.findByText('Yes.')).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledOnce()
    const [, sent] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(JSON.parse(sent.body as string).question).toBe('Is it open?')
  })

  it('asks once when Ask is tapped twice at once', async () => {
    const fetch = fakeAnswers(answered('Yes.'))
    render(<AskBox />)
    await userEvent.type(question(), 'Open?')
    act(() => {
      askButton().click()
      askButton().click()
    })
    expect(await screen.findByText('Yes.')).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledOnce()
  })

  it('says so when the mic fails for another reason', async () => {
    vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
    render(<AskBox />)
    await userEvent.click(
      await screen.findByRole('button', { name: AskWords.MIC }),
    )
    act(() => {
      FakeRecognition.last!.onerror?.({ error: 'audio-capture' })
      FakeRecognition.last!.end()
    })
    expect(screen.getByRole('alert')).toHaveTextContent(AskWords.MIC_FAILED)
  })

  it('says nothing when the rider just said nothing', async () => {
    vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
    render(<AskBox />)
    await userEvent.click(
      await screen.findByRole('button', { name: AskWords.MIC }),
    )
    act(() => {
      FakeRecognition.last!.onerror?.({ error: 'no-speech' })
      FakeRecognition.last!.end()
    })
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it("doesn't read an answer aloud while listening", async () => {
    vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
    fakeAnswers(answered('Yes.'))
    render(<AskBox />)
    await userEvent.type(question(), 'Open?')
    await userEvent.click(askButton())
    await screen.findByText('Yes.')
    await userEvent.click(
      await screen.findByRole('button', { name: AskWords.MIC }),
    )
    expect(screen.getByRole('button', { name: AskWords.READ })).toBeDisabled()
  })

  it('says how to allow the mic when it is blocked', async () => {
    vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
    render(<AskBox />)
    await userEvent.click(
      await screen.findByRole('button', { name: AskWords.MIC }),
    )
    act(() => {
      FakeRecognition.last!.onerror?.({ error: 'not-allowed' })
      FakeRecognition.last!.end()
    })
    expect(screen.getByRole('alert')).toHaveTextContent(AskWords.MIC_BLOCKED)
  })
})

/** As an iPhone says when the site is opened from its Home Screen. */
function inHomeScreenApp() {
  Object.defineProperty(navigator, 'standalone', {
    value: true,
    configurable: true,
  })
}

afterEach(() => {
  delete (navigator as { standalone?: boolean }).standalone
})

describe('asking out loud in the iPhone Home Screen app', () => {
  // The app offers speech recognition, which then hears nothing: the page's
  // own recording is used instead.
  beforeEach(() => {
    inHomeScreenApp()
    FakeRecognition.last = null
    vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
  })
  afterEach(() => {
    expect(FakeRecognition.last).toBeNull()
  })

  it('says what happens to the recording', async () => {
    render(<AskBox />)
    expect(await screen.findByText(AskWords.VOICE_NOTE)).toBeVisible()
  })

  const micButton = () => screen.getByRole('button', { name: AskWords.MIC })
  const findMic = () => screen.findByRole('button', { name: AskWords.MIC })
  const stopButton = () =>
    screen.getByRole('button', { name: AskWords.MIC_STOP })
  const sentTo = (fetch: ReturnType<typeof fakeAnswers>, call: number) => {
    const [path, init] = fetch.mock.calls[call] as unknown as [
      string,
      RequestInit,
    ]
    return { path, body: JSON.parse(init.body as string) }
  }

  it('records the question, turns it into text, then asks it', async () => {
    const recordings = fakeRecordings()
    const fetch = fakeAnswers(
      heardText('When is the next race?'),
      answered('Saturday.'),
    )
    render(<AskBox />)
    await userEvent.click(await findMic())
    await waitFor(() => expect(recordings).toHaveLength(1))
    expect(stopButton()).toHaveAttribute('aria-pressed', 'true')
    recordings[0].say('UklGRquestion')
    expect(await screen.findByText('Saturday.')).toBeVisible()
    expect(sentTo(fetch, 0)).toEqual({
      path: HEAR_PATH,
      body: { audio: 'UklGRquestion' },
    })
    expect(sentTo(fetch, 1)).toEqual({
      path: ASK_PATH,
      body: { question: 'When is the next race?', history: [] },
    })
    expect(micButton()).toHaveAttribute('aria-pressed', 'false')
  })

  it('stops recording when the mic is tapped again', async () => {
    const recordings = fakeRecordings()
    fakeAnswers(heardText('Is it open?'), answered('Yes.'))
    render(<AskBox />)
    await userEvent.click(await findMic())
    await waitFor(() => expect(recordings).toHaveLength(1))
    await userEvent.click(stopButton())
    expect(recordings[0].finish).toHaveBeenCalled()
    expect(await screen.findByText('Yes.')).toBeVisible()
  })

  it('stops recording when Ask is tapped', async () => {
    const recordings = fakeRecordings()
    fakeAnswers(heardText('Is it open?'), answered('Yes.'))
    render(<AskBox />)
    await userEvent.click(await findMic())
    await waitFor(() => expect(recordings).toHaveLength(1))
    await userEvent.click(askButton())
    expect(recordings[0].finish).toHaveBeenCalled()
    expect(await screen.findByText('Yes.')).toBeVisible()
  })

  it('stops as soon as the mic is on when tapped again before', async () => {
    let micOn: () => void = () => {}
    const recordings = fakeRecordings()
    const real = vi.mocked(startRecording).getMockImplementation()!
    vi.mocked(startRecording).mockImplementation(
      (context) =>
        new Promise((resolve) => (micOn = () => resolve(real(context)))),
    )
    fakeAnswers(heardText('Is it open?'), answered('Yes.'))
    render(<AskBox />)
    await userEvent.click(await findMic())
    await userEvent.click(stopButton())
    await act(async () => micOn())
    await waitFor(() => expect(recordings[0].finish).toHaveBeenCalled())
    expect(await screen.findByText('Yes.')).toBeVisible()
  })

  it('lets go of the mic if it comes on after the pane has closed', async () => {
    let micOn: () => void = () => {}
    const recordings = fakeRecordings()
    const real = vi.mocked(startRecording).getMockImplementation()!
    vi.mocked(startRecording).mockImplementation(
      (context) =>
        new Promise((resolve) => (micOn = () => resolve(real(context)))),
    )
    const fetch = fakeAnswers()
    const { unmount } = render(<AskBox />)
    await userEvent.click(await findMic())
    unmount()
    await act(async () => micOn())
    await waitFor(() => expect(recordings[0].cancel).toHaveBeenCalled())
    expect(fetch).not.toHaveBeenCalled()
  })

  it("can't be typed in while recording", async () => {
    const recordings = fakeRecordings()
    render(<AskBox />)
    await userEvent.click(await findMic())
    await waitFor(() => expect(recordings).toHaveLength(1))
    expect(question()).toBeDisabled()
  })

  it('shows Moto working while the words are turned into text', async () => {
    const recordings = fakeRecordings()
    fakeAnswers(new Promise<Response>(() => {}))
    render(<AskBox />)
    await userEvent.click(await findMic())
    await waitFor(() => expect(recordings).toHaveLength(1))
    recordings[0].say('UklGRquestion')
    expect(
      await screen.findByRole('button', { name: AskWords.THINKING }),
    ).toBeDisabled()
    expect(micButton()).toBeDisabled()
    // Starting to talk would throw away what's being heard.
    expect(
      await screen.findByRole('button', { name: AskWords.TALK }),
    ).toBeDisabled()
  })

  it('says so when nothing was said', async () => {
    const recordings = fakeRecordings()
    const fetch = fakeAnswers()
    render(<AskBox />)
    await userEvent.click(await findMic())
    await waitFor(() => expect(recordings).toHaveLength(1))
    recordings[0].say(null)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      AskWords.MIC_NOTHING,
    )
    expect(fetch).not.toHaveBeenCalled()
    expect(micButton()).toHaveAttribute('aria-pressed', 'false')
  })

  it("says why when the words couldn't be made out", async () => {
    const recordings = fakeRecordings()
    const fetch = fakeAnswers(refused(HearProblem.LIMIT, 429))
    render(<AskBox />)
    await userEvent.click(await findMic())
    await waitFor(() => expect(recordings).toHaveLength(1))
    recordings[0].say('UklGRquestion')
    expect(await screen.findByRole('alert')).toHaveTextContent(
      HearProblem.LIMIT,
    )
    expect(fetch).toHaveBeenCalledOnce()
    expect(question()).toBeEnabled()
  })

  it('says how to allow the mic when it is blocked', async () => {
    fakeRecordings({ mic: 'blocked' })
    render(<AskBox />)
    await userEvent.click(await findMic())
    expect(await screen.findByRole('alert')).toHaveTextContent(
      AskWords.MIC_BLOCKED,
    )
    expect(micButton()).toHaveAttribute('aria-pressed', 'false')
  })

  it("says so when the mic won't start", async () => {
    fakeRecordings({ mic: 'broken' })
    render(<AskBox />)
    await userEvent.click(await findMic())
    expect(await screen.findByRole('alert')).toHaveTextContent(
      AskWords.MIC_FAILED,
    )
  })

  it('asks nothing when the pane closes mid-sentence', async () => {
    const recordings = fakeRecordings()
    const fetch = fakeAnswers()
    const { unmount } = render(<AskBox />)
    await userEvent.click(await findMic())
    await waitFor(() => expect(recordings).toHaveLength(1))
    unmount()
    expect(recordings[0].cancel).toHaveBeenCalled()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('stops recording when Talk to Moto starts', async () => {
    vi.stubGlobal(
      'Audio',
      class {
        play = vi.fn(async () => {})
        pause = vi.fn()
      },
    )
    const recordings = fakeRecordings()
    fakeAnswers()
    render(<AskBox />)
    await userEvent.click(await findMic())
    await waitFor(() => expect(recordings).toHaveLength(1))
    await userEvent.click(
      await screen.findByRole('button', { name: AskWords.TALK }),
    )
    expect(recordings[0].cancel).toHaveBeenCalled()
    expect(await screen.findByText(AskWords.TALK_LISTENING)).toBeVisible()
    await waitFor(() => expect(recordings).toHaveLength(2))
    expect(micButton()).toHaveAttribute('aria-pressed', 'false')
  })

  it('shares one sound with talking, as phones allow few', async () => {
    vi.stubGlobal(
      'Audio',
      class {
        play = vi.fn(async () => {})
        pause = vi.fn()
      },
    )
    const recordings = fakeRecordings()
    let made = 0
    const Sound = globalThis.AudioContext
    vi.stubGlobal(
      'AudioContext',
      class extends Sound {
        constructor() {
          super()
          made++
        }
      },
    )
    fakeAnswers()
    render(<AskBox />)
    await userEvent.click(await findMic())
    await userEvent.click(
      await screen.findByRole('button', { name: AskWords.TALK }),
    )
    await waitFor(() => expect(recordings).toHaveLength(2))
    expect(made).toBe(1)
  })

  it("doesn't read an answer aloud while recording", async () => {
    const recordings = fakeRecordings()
    fakeAnswers(heardText('Open?'), answered('Yes.'))
    render(<AskBox />)
    await userEvent.click(await findMic())
    await waitFor(() => expect(recordings).toHaveLength(1))
    recordings[0].say('UklGRquestion')
    await screen.findByText('Yes.')
    await userEvent.click(await findMic())
    await waitFor(() => expect(recordings).toHaveLength(2))
    expect(screen.getByRole('button', { name: AskWords.READ })).toBeDisabled()
  })
})

describe('hearing the answer', () => {
  /** The phone's own voice; an iPhone may hold it back after a wait. */
  function fakePhoneVoice({ starts = true } = {}) {
    const speak = vi.fn((speech: { onstart?: () => void }) => {
      if (starts) setTimeout(() => speech.onstart?.(), 0)
    })
    vi.stubGlobal('speechSynthesis', { speak, cancel: vi.fn() })
    vi.stubGlobal(
      'SpeechSynthesisUtterance',
      class {
        text: string
        onstart?: () => void
        constructor(text: string) {
          this.text = text
        }
      },
    )
    return speak
  }

  /** The audio players told to play, in order. */
  const players: HTMLMediaElement[] = []
  /** Moto's answer, playing, comes to its end. */
  const finishPlaying = () =>
    act(() => {
      players.at(-1)!.dispatchEvent(new Event('ended'))
    })

  /**
   * What each audio player was playing when told to play, and pauses. An
   * iPhone may refuse Moto's audio, or leave it waiting for ever, once the tap
   * that asked for it is a few seconds old.
   */
  function fakePlayer({
    answer = 'plays' as 'plays' | 'refuses' | 'waits',
  } = {}) {
    const played: string[] = []
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (
      this: HTMLMediaElement,
    ) {
      played.push(this.src)
      players.push(this)
      if (!this.src.startsWith('blob:') || answer === 'plays') {
        return Promise.resolve()
      }
      if (answer === 'refuses') {
        return Promise.reject(new DOMException('No.', 'NotAllowedError'))
      }
      return new Promise<void>(() => {})
    })
    const pause = vi
      .spyOn(HTMLMediaElement.prototype, 'pause')
      .mockImplementation(() => {})
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:moto')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    /** The phone now plays it, as it does from a fresh tap. */
    const allow = () => {
      answer = 'plays'
    }
    return { played, pause, allow }
  }

  const mp3 = () =>
    new Response('mp3', { headers: { 'Content-Type': 'audio/mpeg' } })

  async function askThenRead() {
    const { unmount } = render(<AskBox />)
    await userEvent.type(question(), 'Next race?')
    await userEvent.click(askButton())
    await userEvent.click(
      await screen.findByRole('button', { name: AskWords.READ }),
    )
    return unmount
  }

  it("reads the answer in Moto's own voice", async () => {
    const phone = fakePhoneVoice()
    const { played } = fakePlayer()
    const fetch = fakeAnswers(answered('Saturday.'), mp3())
    await askThenRead()
    await waitFor(() => expect(played).toContain('blob:moto'))
    // Silence first, in the tap itself, so the phone lets the answer play.
    expect(played[0]).toMatch(/^data:audio\/wav;base64,/)
    const [path, sent] = fetch.mock.calls[1] as unknown as [string, RequestInit]
    expect(path).toBe(SPEAK_PATH)
    expect(JSON.parse(sent.body as string)).toEqual({ text: 'Saturday.' })
    // Given up on in time, so the phone's own voice can step in.
    expect(sent.signal).toBeInstanceOf(AbortSignal)
    expect(phone).not.toHaveBeenCalledWith(
      expect.objectContaining({ text: 'Saturday.' }),
    )
  })

  it("uses the phone's own voice when Moto's can't be had", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const phone = fakePhoneVoice()
      fakePlayer()
      fakeAnswers(answered('Saturday.'), refused(SpeakProblem.LIMIT, 429))
      await askThenRead()
      await waitFor(() =>
        expect(phone).toHaveBeenCalledWith(
          expect.objectContaining({ text: 'Saturday.' }),
        ),
      )
      // It started, so no word of it being held back.
      act(() => vi.advanceTimersByTime(10_000))
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('says so when no voice can read it', async () => {
    fakePlayer()
    fakeAnswers(answered('Saturday.'), refused(SpeakProblem.OFF, 503))
    await askThenRead()
    expect(await screen.findByRole('alert')).toHaveTextContent(
      AskWords.READ_FAILED,
    )
  })

  it("shows it's getting Moto's voice while it waits", async () => {
    fakePlayer()
    fakeAnswers(answered('Saturday.'), new Promise<Response>(() => {}))
    await askThenRead()
    expect(
      screen.getByRole('button', { name: AskWords.READ_LOADING }),
    ).toBeDisabled()
  })

  it.each(['refuses', 'waits'] as const)(
    "offers a tap to play Moto's answer when the phone %s to play it",
    async (answer) => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      try {
        const { played, allow } = fakePlayer({ answer })
        fakeAnswers(answered('Saturday.'), mp3())
        await askThenRead()
        await waitFor(() => expect(played).toContain('blob:moto'))
        act(() => vi.advanceTimersByTime(10_000))
        const again = await screen.findByRole('button', {
          name: AskWords.PLAY,
        })
        allow()
        // In the tap itself, nothing awaited first: that's what a phone allows.
        fireEvent.click(again)
        expect(played.filter((src) => src === 'blob:moto')).toHaveLength(2)
        expect(
          await screen.findByRole('button', { name: AskWords.STOP_READING }),
        ).toBeEnabled()
      } finally {
        vi.useRealTimers()
      }
    },
  )

  it('offers Stop reading while Moto reads, and stops when tapped (user, 2026-12-13)', async () => {
    fakePhoneVoice()
    const { pause } = fakePlayer()
    fakeAnswers(answered('Saturday.'), mp3())
    await askThenRead()
    const stop = await screen.findByRole('button', {
      name: AskWords.STOP_READING,
    })
    expect(stop).toBeEnabled()
    pause.mockClear()
    await userEvent.click(stop)
    expect(pause).toHaveBeenCalled()
    expect(
      await screen.findByRole('button', { name: AskWords.READ }),
    ).toBeEnabled()
  })

  it('goes back to Read it to me when Moto finishes reading (user, 2026-12-13)', async () => {
    fakePhoneVoice()
    fakePlayer()
    fakeAnswers(answered('Saturday.'), mp3())
    await askThenRead()
    await screen.findByRole('button', { name: AskWords.STOP_READING })
    finishPlaying()
    expect(
      await screen.findByRole('button', { name: AskWords.READ }),
    ).toBeEnabled()
  })

  it("offers Stop reading in the phone's own voice too (user, 2026-12-13)", async () => {
    const phone = fakePhoneVoice()
    fakePlayer()
    fakeAnswers(answered('Saturday.'), refused(SpeakProblem.LIMIT, 429))
    await askThenRead()
    const stop = await screen.findByRole('button', {
      name: AskWords.STOP_READING,
    })
    await userEvent.click(stop)
    expect(speechSynthesis.cancel).toHaveBeenCalled()
    expect(
      await screen.findByRole('button', { name: AskWords.READ }),
    ).toBeEnabled()
    // And back to Read it to me when it finishes by itself.
    await userEvent.click(screen.getByRole('button', { name: AskWords.READ }))
    await screen.findByRole('button', { name: AskWords.STOP_READING })
    const speech = phone.mock.calls.at(-1)![0] as { onend?: () => void }
    act(() => speech.onend?.())
    expect(
      await screen.findByRole('button', { name: AskWords.READ }),
    ).toBeEnabled()
  })

  it("reads a list in the phone's own voice as sentences", async () => {
    const phone = fakePhoneVoice()
    fakePlayer()
    fakeAnswers(
      answered('Two:\n- Cajun\n- Carolina'),
      refused(SpeakProblem.LIMIT, 429),
    )
    await askThenRead()
    await waitFor(() => expect(phone).toHaveBeenCalled())
    expect(phone.mock.calls[0][0]).toMatchObject({
      text: 'Two: Cajun. Carolina.',
    })
  })

  it("says so when the phone's own voice doesn't start either", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      fakePhoneVoice({ starts: false })
      fakePlayer()
      fakeAnswers(answered('Saturday.'), refused(SpeakProblem.LIMIT, 429))
      await askThenRead()
      await waitFor(() => expect(speechSynthesis.speak).toHaveBeenCalled())
      act(() => vi.advanceTimersByTime(10_000))
      expect(await screen.findByRole('alert')).toHaveTextContent(
        AskWords.READ_AGAIN,
      )
      // Starting late after all takes the message away.
      const [[speech]] = vi.mocked(speechSynthesis.speak).mock
        .calls as unknown as [[{ onstart: () => void }]]
      act(() => speech.onstart())
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it("reads in the phone's own voice, in the tap, once Moto's can't be had", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const phone = fakePhoneVoice({ starts: false })
      fakePlayer()
      const fetch = fakeAnswers(
        answered('Saturday.'),
        refused(SpeakProblem.LIMIT, 429),
      )
      await askThenRead()
      await waitFor(() => expect(phone).toHaveBeenCalledTimes(1))
      act(() => vi.advanceTimersByTime(10_000))
      expect(await screen.findByRole('alert')).toHaveTextContent(
        AskWords.READ_AGAIN,
      )
      // In the tap itself, nothing awaited first: that's what a phone allows.
      fireEvent.click(screen.getByRole('button', { name: AskWords.READ }))
      expect(phone).toHaveBeenCalledTimes(2)
      expect(fetch).toHaveBeenCalledTimes(2)
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      // Held back even in a tap: say so, rather than asking for yet another.
      act(() => vi.advanceTimersByTime(10_000))
      expect(screen.getByRole('alert')).toHaveTextContent(AskWords.READ_FAILED)
    } finally {
      vi.useRealTimers()
    }
  })

  it('stops reading, and lets go of the audio, when the pane closes', async () => {
    const { played, pause } = fakePlayer()
    fakeAnswers(answered('Saturday.'), mp3())
    const unmount = await askThenRead()
    await waitFor(() => expect(played).toContain('blob:moto'))
    unmount()
    expect(pause).toHaveBeenCalled()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:moto')
  })

  it('stops reading when the next question is asked', async () => {
    const { played, pause } = fakePlayer()
    fakeAnswers(answered('Saturday.'), mp3(), answered('Sunday.'))
    await askThenRead()
    await waitFor(() => expect(played).toContain('blob:moto'))
    pause.mockClear()
    await userEvent.type(question(), 'And after?')
    await userEvent.click(askButton())
    expect(pause).toHaveBeenCalled()
  })

  describe('talking with Moto', () => {
    const talkButton = () =>
      screen.findByRole('button', { name: AskWords.TALK })
    const sent = (fetch: ReturnType<typeof fakeAnswers>, call: number) => {
      const [path, init] = fetch.mock.calls[call] as unknown as [
        string,
        RequestInit,
      ]
      return { path, body: JSON.parse(init.body as string) }
    }

    it('listens, answers out loud, then listens again, remembering the conversation', async () => {
      fakePlayer()
      const recordings = fakeRecordings()
      const fetch = fakeAnswers(
        heardText('When is the next race?'),
        answered('Saturday.'),
        mp3(),
        heardText('What about July?'),
        answered('July 10.'),
        mp3(),
      )
      render(<AskBox />)
      await userEvent.click(await talkButton())
      expect(await screen.findByText(AskWords.TALK_LISTENING)).toBeVisible()
      await waitFor(() => expect(recordings).toHaveLength(1))
      recordings[0].say('UklGRfirst')
      expect(await screen.findByText('Saturday.')).toBeVisible()
      await screen.findByText(AskWords.TALK_SPEAKING)
      expect(sent(fetch, 0)).toEqual({
        path: HEAR_PATH,
        body: { audio: 'UklGRfirst' },
      })
      expect(sent(fetch, 1)).toEqual({
        path: ASK_PATH,
        body: { question: 'When is the next race?', history: [] },
      })
      expect(sent(fetch, 2).path).toBe(SPEAK_PATH)
      finishPlaying()
      await waitFor(() => expect(recordings).toHaveLength(2))
      recordings[1].say('UklGRsecond')
      expect(await screen.findByText('July 10.')).toBeVisible()
      expect(sent(fetch, 4).body).toEqual({
        question: 'What about July?',
        history: [{ question: 'When is the next race?', answer: 'Saturday.' }],
      })
      // The whole conversation stays on screen.
      expect(screen.getByText('Saturday.')).toBeVisible()
    })

    it('says what it does with what a rider says, before they start', async () => {
      fakeRecordings()
      render(<AskBox />)
      expect(await screen.findByText(AskWords.VOICE_NOTE)).toBeVisible()
    })

    it('sends what was said when the rider says they are done', async () => {
      fakePlayer()
      const recordings = fakeRecordings()
      fakeAnswers(heardText('Open?'), answered('Yes.'), mp3())
      render(<AskBox />)
      await userEvent.click(await talkButton())
      await userEvent.click(
        await screen.findByRole('button', { name: AskWords.TALK_DONE }),
      )
      expect(recordings[0].finish).toHaveBeenCalled()
      expect(await screen.findByText('Yes.')).toBeVisible()
    })

    it('stops Moto and listens when the rider talks over Moto', async () => {
      const { pause } = fakePlayer()
      const recordings = fakeRecordings()
      fakeAnswers(heardText('Open?'), answered('Yes.'), mp3())
      render(<AskBox />)
      await userEvent.click(await talkButton())
      await waitFor(() => expect(recordings).toHaveLength(1))
      recordings[0].say('UklGRfirst')
      await userEvent.click(
        await screen.findByRole('button', { name: AskWords.TALK_OVER }),
      )
      expect(pause).toHaveBeenCalled()
      await waitFor(() => expect(recordings).toHaveLength(2))
    })

    it('ends the conversation, letting go of the mic', async () => {
      fakePlayer()
      const recordings = fakeRecordings()
      render(<AskBox />)
      await userEvent.click(await talkButton())
      await userEvent.click(
        await screen.findByRole('button', { name: AskWords.TALK_END }),
      )
      expect(recordings[0].cancel).toHaveBeenCalled()
      expect(await talkButton()).toBeEnabled()
      expect(
        screen.queryByText(AskWords.TALK_LISTENING),
      ).not.toBeInTheDocument()
    })

    it('lets go of the mic when the pane closes', async () => {
      fakePlayer()
      const recordings = fakeRecordings()
      const { unmount } = render(<AskBox />)
      await userEvent.click(await talkButton())
      await waitFor(() => expect(recordings).toHaveLength(1))
      unmount()
      expect(recordings[0].cancel).toHaveBeenCalled()
    })

    it('stops, and says so, when nothing was said', async () => {
      fakePlayer()
      const recordings = fakeRecordings()
      render(<AskBox />)
      await userEvent.click(await talkButton())
      await waitFor(() => expect(recordings).toHaveLength(1))
      recordings[0].say(null)
      expect(await screen.findByRole('alert')).toHaveTextContent(
        AskWords.TALK_NOTHING,
      )
      expect(await talkButton()).toBeEnabled()
    })

    it("says why when what was said couldn't be heard", async () => {
      fakePlayer()
      const recordings = fakeRecordings()
      fakeAnswers(refused(HearProblem.NOTHING, 422))
      render(<AskBox />)
      await userEvent.click(await talkButton())
      await waitFor(() => expect(recordings).toHaveLength(1))
      recordings[0].say('UklGRmumble')
      expect(await screen.findByRole('alert')).toHaveTextContent(
        HearProblem.NOTHING,
      )
    })

    it("shows the answer, and stops, when Moto's voice can't be had", async () => {
      fakePlayer()
      const recordings = fakeRecordings()
      fakeAnswers(
        heardText('Open?'),
        answered('Yes.'),
        refused(SpeakProblem.LIMIT, 429),
      )
      render(<AskBox />)
      await userEvent.click(await talkButton())
      await waitFor(() => expect(recordings).toHaveLength(1))
      recordings[0].say('UklGRfirst')
      expect(await screen.findByRole('alert')).toHaveTextContent(
        AskWords.TALK_NO_VOICE,
      )
      expect(screen.getByText('Yes.')).toBeVisible()
      expect(recordings).toHaveLength(1)
    })

    it("says so when listening can't start for another reason", async () => {
      fakePlayer()
      fakeRecordings({ mic: 'broken' })
      render(<AskBox />)
      await userEvent.click(await talkButton())
      expect(await screen.findByRole('alert')).toHaveTextContent(
        AskWords.MIC_FAILED,
      )
    })

    it('listens again when the rider talks over Moto before Moto starts', async () => {
      fakePlayer({ answer: 'waits' })
      const recordings = fakeRecordings()
      fakeAnswers(heardText('Open?'), answered('Yes.'), mp3())
      render(<AskBox />)
      await userEvent.click(await talkButton())
      await waitFor(() => expect(recordings).toHaveLength(1))
      recordings[0].say('UklGRfirst')
      await userEvent.click(
        await screen.findByRole('button', { name: AskWords.TALK_OVER }),
      )
      await waitFor(() => expect(recordings).toHaveLength(2))
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it("listens again when Moto's answer stops partway", async () => {
      fakePlayer()
      const recordings = fakeRecordings()
      fakeAnswers(heardText('Open?'), answered('Yes.'), mp3())
      render(<AskBox />)
      await userEvent.click(await talkButton())
      await waitFor(() => expect(recordings).toHaveLength(1))
      recordings[0].say('UklGRfirst')
      await screen.findByText(AskWords.TALK_SPEAKING)
      act(() => {
        players.at(-1)!.dispatchEvent(new Event('error'))
      })
      await waitFor(() => expect(recordings).toHaveLength(2))
    })

    it('waits for the mic when the rider is done before it is on', async () => {
      fakePlayer()
      let micOn: () => void = () => {}
      const recordings = fakeRecordings()
      const real = vi.mocked(startRecording).getMockImplementation()!
      vi.mocked(startRecording).mockImplementation(
        (context) =>
          new Promise((resolve) => (micOn = () => resolve(real(context)))),
      )
      fakeAnswers(heardText('Open?'), answered('Yes.'), mp3())
      render(<AskBox />)
      await userEvent.click(await talkButton())
      await userEvent.click(
        await screen.findByRole('button', { name: AskWords.TALK_DONE }),
      )
      await act(async () => micOn())
      await waitFor(() => expect(recordings[0].finish).toHaveBeenCalled())
    })

    it('keeps typed questions out of the way while talking', async () => {
      fakePlayer()
      fakeRecordings()
      render(<AskBox />)
      await userEvent.click(await talkButton())
      expect(askButton()).toBeDisabled()
      expect(question()).toBeDisabled()
    })

    it('says how to allow the mic when it is blocked', async () => {
      fakePlayer()
      fakeRecordings({ mic: 'blocked' })
      render(<AskBox />)
      await userEvent.click(await talkButton())
      expect(await screen.findByRole('alert')).toHaveTextContent(
        AskWords.MIC_BLOCKED,
      )
    })
  })

  it("starts the conversation afresh when the old one can't go on", async () => {
    const fetch = fakeAnswers(
      answered('Saturday.'),
      refused(AskProblem.HISTORY, 400),
      answered('July 10.'),
    )
    render(<AskBox />)
    await userEvent.type(question(), 'Next race?')
    await userEvent.click(askButton())
    await screen.findByText('Saturday.')
    await userEvent.type(question(), 'And July?')
    await userEvent.click(askButton())
    expect(await screen.findByText('July 10.')).toBeVisible()
    const [, init] = fetch.mock.calls[2] as unknown as [string, RequestInit]
    expect(JSON.parse(init.body as string)).toEqual({
      question: 'And July?',
      history: [],
    })
    expect(screen.queryByText('Saturday.')).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows the newest answer first, each under the question asked', async () => {
    fakeAnswers(answered('Saturday.'), answered('July 10.'), answered('$10.'))
    render(<AskBox />)
    for (const [asked, said] of [
      ['Next race?', 'Saturday.'],
      ['And July?', 'July 10.'],
      ['What does it cost?', '$10.'],
    ]) {
      await userEvent.type(question(), asked)
      await userEvent.click(askButton())
      await screen.findByText(said)
    }
    const inOrder = [
      'What does it cost?',
      '$10.',
      'And July?',
      'July 10.',
      'Next race?',
      'Saturday.',
    ].map((text) => screen.getByText(text))
    inOrder
      .slice(1)
      .forEach((later, i) =>
        expect(
          inOrder[i].compareDocumentPosition(later) &
            Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy(),
      )
    // Read it to me goes with the newest, at the top.
    const read = screen.getByRole('button', { name: /Read it to me/ })
    expect(
      read.compareDocumentPosition(screen.getByText('And July?')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  it('shows a list in an answer as a bulleted list (user, 2026-12-13)', async () => {
    fakeAnswers(
      answered(
        'Within 7 hours:\n- Cajun Nationals, West Monroe\n- Music City Nationals\nWatch the site.',
      ),
      answered('Thanks!'),
    )
    render(<AskBox />)
    await userEvent.type(question(), 'Nationals near me?')
    await userEvent.click(askButton())
    const list = await screen.findByRole('list')
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Cajun Nationals, West Monroe', 'Music City Nationals'])
    expect(screen.getByText('Within 7 hours:')).toBeVisible()
    expect(screen.getByText('Watch the site.')).toBeVisible()
    // Still a list once it's an earlier answer.
    await userEvent.type(question(), 'Thanks')
    await userEvent.click(askButton())
    await screen.findByText('Thanks!')
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(
      ['Cajun Nationals, West Monroe', 'Music City Nationals'],
    )
  })

  it('marks an answer with drive times as rough, plainly, now and later (user, 2026-12-13)', async () => {
    fakeAnswers(
      answered("Bradley BMX is about 1.5 hours' drive."),
      answered('Saturday.'),
    )
    render(<AskBox />)
    await userEvent.type(question(), 'Tracks near Huntsville?')
    await userEvent.click(askButton())
    await screen.findByText("Bradley BMX is about 1.5 hours' drive.")
    expect(screen.getAllByRole('note')).toHaveLength(1)
    expect(screen.getByRole('note')).toHaveTextContent(AskWords.ROUGH_DRIVING)
    // Not on an answer with none, and still on the earlier one.
    await userEvent.type(question(), 'Next race?')
    await userEvent.click(askButton())
    await screen.findByText('Saturday.')
    const notes = screen.getAllByRole('note')
    expect(notes).toHaveLength(1)
    expect(
      screen
        .getByText("Bradley BMX is about 1.5 hours' drive.")
        .closest('.ask__answer')
        ?.contains(notes[0]),
    ).toBe(true)
  })

  it('shows the reminder that drive times are rough only once, in its box (user, 2026-12-13)', async () => {
    fakeAnswers(
      answered(
        "Bradley BMX is about 1.5 hours' drive.\nDrive times and distances are rough estimates; double-check them with a map app before you go.",
      ),
    )
    render(<AskBox />)
    await userEvent.type(question(), 'Tracks near Huntsville?')
    await userEvent.click(askButton())
    await screen.findByText("Bradley BMX is about 1.5 hours' drive.")
    expect(screen.getByRole('note')).toHaveTextContent(AskWords.ROUGH_DRIVING)
    expect(screen.queryAllByText(/rough estimates/i)).toHaveLength(1)
  })

  it('remembers the conversation for typed follow-ups too', async () => {
    const fetch = fakeAnswers(answered('Saturday.'), answered('July 10.'))
    render(<AskBox />)
    await userEvent.type(question(), 'Next race?')
    await userEvent.click(askButton())
    await screen.findByText('Saturday.')
    await userEvent.type(question(), 'And July?')
    await userEvent.click(askButton())
    await screen.findByText('July 10.')
    const [, init] = fetch.mock.calls[1] as unknown as [string, RequestInit]
    expect(JSON.parse(init.body as string).history).toEqual([
      { question: 'Next race?', answer: 'Saturday.' },
    ])
  })
})
