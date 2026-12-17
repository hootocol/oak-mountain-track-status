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
  MAX_HISTORY,
  SPEAK_PATH,
  SpeakProblem,
  questionProblem,
} from '../../shared/ask'
import { MAX_SHEETS, SHEET_PATH, SheetProblem } from '../../shared/motoSheets'
import { shrinkPhoto, thumbnailOf } from '../sheetPhoto'
import {
  CONVERSATION_IDLE_MS,
  keepConversation,
  keptConversation,
} from '../ask'
import { AskBox } from './AskBox'
import {
  AskWords,
  BMX_EXAMPLES,
  EXAMPLES,
  EXAMPLES_SHOWN,
  MOTO_TOPICS,
  TRACK_EXAMPLES,
} from './askWords'

vi.mock('../sheetPhoto', () => ({ shrinkPhoto: vi.fn(), thumbnailOf: vi.fn() }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

beforeEach(() => {
  fakeAnswers()
})

/** The site answering questions: each call gets the next reply. */
function fakeAnswers(...replies: (Response | Error | Promise<Response>)[]) {
  const fetch = vi.fn<(path: string, init?: RequestInit) => Promise<Response>>(
    async () => {
      const next = replies.shift()
      if (next instanceof Error) throw next
      if (!next) throw new Error('No reply left')
      return next
    },
  )
  vi.stubGlobal('fetch', fetch)
  return fetch
}

const answered = (answer: string) => Response.json({ answer })
const refused = (error: string, status: number) =>
  Response.json({ error }, { status })

const question = () => screen.getByRole('textbox', { name: AskWords.LABEL })
const askButton = () => screen.getByRole('button', { name: AskWords.ASK })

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
      'Rider points and standings',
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

  it('suggests asking about points and standings (user, 2026-12-16)', () => {
    expect(BMX_EXAMPLES).toContain('Who leads the Alabama district standings?')
  })

  it('suggests asking why you were put in a moto, not about jumping the gate (user, 2026-12-17)', () => {
    expect(BMX_EXAMPLES).toContain('Why was I put in that moto?')
    expect(BMX_EXAMPLES).not.toContain(
      'What happens if a rider jumps the gate?',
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

  it("opens the rider Moto looked up on Rider points, and doesn't send it back (D44)", async () => {
    const fetch = fakeAnswers(
      Response.json({
        answer: 'Braden is 5th in 10 Boys.',
        riderPoints: {
          path: '/rider-points?name=beebe',
          rider: 'Braden Beebe',
        },
      }),
      Response.json({
        answer: 'Two riders.',
        riderPoints: { path: '/rider-points?name=bee', rider: null },
      }),
      answered('Saturday.'),
    )
    render(<AskBox />)
    await userEvent.type(question(), 'Where is Braden Beebe?')
    await userEvent.click(askButton())
    expect(
      await screen.findByRole('link', { name: "See Braden Beebe's points" }),
    ).toHaveAttribute('href', '/rider-points?name=beebe')
    await userEvent.type(question(), 'Who is Bee?')
    await userEvent.click(askButton())
    expect(
      await screen.findByRole('link', { name: 'See the riders found' }),
    ).toHaveAttribute('href', '/rider-points?name=bee')
    await userEvent.type(question(), 'Next race?')
    await userEvent.click(askButton())
    await screen.findByText('Saturday.')
    const [, init] = fetch.mock.calls[2]
    expect(JSON.parse(init!.body as string).history[0]).toEqual({
      question: 'Where is Braden Beebe?',
      answer: 'Braden is 5th in 10 Boys.',
    })
  })

  it("won't link anywhere but Rider points", async () => {
    fakeAnswers(
      Response.json({
        answer: 'Here.',
        riderPoints: { path: 'https://example.com/', rider: 'X' },
      }),
    )
    render(<AskBox />)
    await userEvent.type(question(), 'Where is X?')
    await userEvent.click(askButton())
    await screen.findByText('Here.')
    expect(screen.queryByRole('link')).toBeNull()
  })

  it("says what's wrong with an empty question, and sends nothing", async () => {
    const fetch = fakeAnswers()
    render(<AskBox />)
    await userEvent.type(question(), '{Enter}')
    expect(screen.getByRole('alert')).toHaveTextContent(AskProblem.EMPTY)
    expect(fetch).not.toHaveBeenCalled()
  })

  // As a text on an iPhone (user, 2026-12-17).
  it('offers to send only once there is something to send: an arrow inside the box', async () => {
    render(<AskBox />)
    const send = () => screen.queryByRole('button', { name: AskWords.ASK })
    expect(send()).not.toBeInTheDocument()
    await userEvent.type(question(), '   ')
    expect(send()).not.toBeInTheDocument()
    await userEvent.type(question(), 'Open?')
    expect(send()).toBeInTheDocument()
    expect(send()!.closest('.ask__field')).toContainElement(question())
    expect(send()!.textContent).toBe('')
    expect(send()!.querySelector('svg')).not.toBeNull()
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
    await userEvent.type(question(), 'And tomorrow?')
    await act(async () => finish(answered('Yes.')))
    await screen.findByText('Yes.')
    expect(question()).toHaveValue('And tomorrow?')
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
    // Said in the conversation, as Moto's dots and in words anyone sees,
    // and a light sweeps across the box (user, 2026-12-17).
    expect(screen.getByRole('status')).toHaveTextContent(AskWords.THINKING)
    expect(screen.getByText(AskWords.THINKING)).not.toHaveClass('sr-only')
    expect(document.querySelector('.ask__form .ask__scan')).not.toBeNull()
    // Something typed meanwhile waits to be sent.
    await userEvent.type(question(), 'And tomorrow?')
    expect(askButton()).toBeDisabled()
    await act(async () => finish(answered('Yes.')))
    expect(await screen.findByText('Yes.')).toBeInTheDocument()
    expect(document.querySelector('.ask__scan')).toBeNull()
  })
})

// An answer to "Which indoor nationals are within a 7-hour drive?" said only
// "about 5.5 hours" and showed no note (user, 2026-12-17).
describe('the drive note, for a question about driving', () => {
  it('shows under the answer even when the answer has no drive words', async () => {
    fakeAnswers(answered('The Cajun Nationals, about 5.5 hours.'))
    render(<AskBox />)
    await userEvent.type(
      question(),
      'Which indoor nationals are within a 7-hour drive?',
    )
    await userEvent.click(askButton())
    await screen.findByText('The Cajun Nationals, about 5.5 hours.')
    expect(screen.getByRole('note')).toHaveTextContent(AskWords.ROUGH_DRIVING)
  })

  it("doesn't show for a question and answer that aren't about driving", async () => {
    fakeAnswers(answered('Motos take about 2 hours.'))
    render(<AskBox />)
    await userEvent.type(question(), 'How long is a race day?')
    await userEvent.click(askButton())
    await screen.findByText('Motos take about 2 hours.')
    expect(screen.queryByRole('note')).not.toBeInTheDocument()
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
    // The bulleted list inside the answer, not the conversation's own list.
    const list = (await screen.findByText('Cajun Nationals, West Monroe'))
      .parentElement!
    expect(list).toHaveClass('ask__list')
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
    expect(
      [...document.querySelectorAll('.ask__list li')].map(
        (li) => li.textContent,
      ),
    ).toEqual(['Cajun Nationals, West Monroe', 'Music City Nationals'])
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
        .closest('.ask__msg')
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

// Like a text conversation (user, 2026-12-17): every question had looked like
// the start of a new conversation.
describe('a conversation, like texting (user, 2026-12-17)', () => {
  const said = (text: string) =>
    screen.getByText(text).closest<HTMLElement>('.ask__msg')!
  const before = (first: Element, second: Element) =>
    expect(
      first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()

  it('shows it oldest first, your questions on one side, Moto on the other, the box last', async () => {
    fakeAnswers(answered('Saturday.'), answered('July 10.'))
    render(<AskBox />)
    for (const [asked, answer] of [
      ['Next race?', 'Saturday.'],
      ['And July?', 'July 10.'],
    ]) {
      await userEvent.type(question(), asked)
      await userEvent.click(askButton())
      await screen.findByText(answer)
    }
    const inOrder = ['Next race?', 'Saturday.', 'And July?', 'July 10.'].map(
      said,
    )
    inOrder.slice(1).forEach((later, i) => before(inOrder[i], later))
    expect(said('Next race?')).toHaveClass('ask__msg--you')
    expect(said('Saturday.')).toHaveClass('ask__msg--moto')
    expect(within(said('Next race?')).getByText('You said:')).toHaveClass(
      'sr-only',
    )
    expect(within(said('Saturday.')).getByText('Moto said:')).toHaveClass(
      'sr-only',
    )
    before(said('July 10.'), question())
  })

  it('shows the question at once, with Moto thinking, and empties the box', async () => {
    let finish: (reply: Response) => void = () => {}
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>((done) => (finish = done))),
    )
    render(<AskBox />)
    await userEvent.type(question(), 'Open?')
    await userEvent.click(askButton())
    expect(said('Open?')).toHaveClass('ask__msg--you')
    expect(question()).toHaveValue('')
    expect(screen.getByRole('status')).toHaveTextContent(AskWords.THINKING)
    await act(async () => finish(answered('Yes.')))
    await screen.findByText('Yes.')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(screen.getAllByText('Open?')).toHaveLength(1)
  })

  it('puts the question back in the box when no answer comes', async () => {
    fakeAnswers(refused(AskProblem.VISITOR_LIMIT, 429))
    render(<AskBox />)
    await userEvent.type(question(), 'Again?')
    await userEvent.click(askButton())
    await screen.findByRole('alert')
    expect(question()).toHaveValue('Again?')
    expect(screen.queryByText('Again?', { selector: 'p' })).toBeNull()
  })

  it('offers Read it to me under every answer, and reads the one tapped', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:moto')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const fetch = fakeAnswers(
      answered('Saturday.'),
      answered('July 10.'),
      new Response('mp3', { headers: { 'Content-Type': 'audio/mpeg' } }),
    )
    render(<AskBox />)
    for (const [asked, answer] of [
      ['Next race?', 'Saturday.'],
      ['And July?', 'July 10.'],
    ]) {
      await userEvent.type(question(), asked)
      await userEvent.click(askButton())
      await screen.findByText(answer)
    }
    expect(screen.getAllByRole('button', { name: AskWords.READ })).toHaveLength(
      2,
    )
    await userEvent.click(
      within(said('Saturday.')).getByRole('button', { name: AskWords.READ }),
    )
    const [path, sent] = fetch.mock.calls[2] as unknown as [string, RequestInit]
    expect(path).toBe(SPEAK_PATH)
    expect(JSON.parse(sent.body as string)).toEqual({ text: 'Saturday.' })
    await waitFor(() =>
      expect(
        within(said('Saturday.')).getByRole('button', {
          name: AskWords.STOP_READING,
        }),
      ).toBeInTheDocument(),
    )
    expect(
      within(said('July 10.')).getByRole('button', { name: AskWords.READ }),
    ).toBeInTheDocument()
  })

  it('keeps each Read it to me button as you type, so focus and screen readers stay put (review, 2026-12-17)', async () => {
    fakeAnswers(answered('Saturday.'))
    render(<AskBox />)
    await userEvent.type(question(), 'Next race?')
    await userEvent.click(askButton())
    const read = await screen.findByRole('button', { name: AskWords.READ })
    await userEvent.type(question(), 'And')
    expect(read).toBeInTheDocument()
  })

  it("doesn't let an answer still coming land in a conversation started anew (review, 2026-12-17)", async () => {
    let finish: (reply: Response) => void = () => {}
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>((done) => (finish = done))),
    )
    const first = render(<AskBox />)
    await userEvent.type(question(), 'Open?')
    await userEvent.click(askButton())
    first.unmount()
    // New conversation, as Moto's pane does it.
    keepConversation([])
    await act(async () => finish(answered('Yes.')))
    expect(keptConversation()).toEqual([])
  })

  it('offers Change question for your last question only', async () => {
    fakeAnswers(answered('Saturday.'), answered('July 10.'))
    render(<AskBox />)
    for (const [asked, answer] of [
      ['Next race?', 'Saturday.'],
      ['And July?', 'July 10.'],
    ]) {
      await userEvent.type(question(), asked)
      await userEvent.click(askButton())
      await screen.findByText(answer)
    }
    const change = screen.getAllByRole('button', { name: AskWords.CHANGE })
    expect(change).toHaveLength(1)
    // A pencil beside the question, as for changing anything (user, 2026-12-17).
    expect(change[0].textContent).toBe('')
    expect(change[0].querySelector('svg')).not.toBeNull()
    before(said('Next race?'), change[0])
    before(change[0], screen.getByText('And July?'))
    expect(change[0].closest('li')).toContainElement(said('And July?'))
  })

  it('sends Moto the last 8 turns, so it remembers more of a long one', async () => {
    expect(MAX_HISTORY).toBe(8)
    keepConversation(
      Array.from({ length: 10 }, (_, i) => ({
        question: `Question ${i}?`,
        answer: `Answer ${i}.`,
      })),
    )
    const fetch = fakeAnswers(answered('Saturday.'))
    render(<AskBox />)
    await userEvent.type(question(), 'Next race?')
    await userEvent.click(askButton())
    await screen.findByText('Saturday.')
    const [, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    const { history } = JSON.parse(init.body as string)
    expect(history).toHaveLength(8)
    expect(history[0].question).toBe('Question 2?')
  })

  it('starts fresh when the conversation has sat for 2 hours', () => {
    const asked = new Date('2026-12-17T14:00:00Z')
    keepConversation([{ question: 'Open?', answer: 'Yes, open.' }], asked)
    const soon = new Date(asked.getTime() + CONVERSATION_IDLE_MS - 60_000)
    expect(keptConversation(soon)).toHaveLength(1)
    const later = new Date(asked.getTime() + CONVERSATION_IDLE_MS + 60_000)
    expect(keptConversation(later)).toEqual([])
  })

  it('says whether a new conversation can start: once there is one, not while Moto answers', async () => {
    let finish: (reply: Response) => void = () => {}
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>((done) => (finish = done))),
    )
    const onConversation = vi.fn()
    render(<AskBox onConversation={onConversation} />)
    expect(onConversation).toHaveBeenLastCalledWith(false)
    await userEvent.type(question(), 'Open?')
    await userEvent.click(askButton())
    expect(onConversation).toHaveBeenLastCalledWith(false)
    await act(async () => finish(answered('Yes.')))
    await screen.findByText('Yes.')
    expect(onConversation).toHaveBeenLastCalledWith(true)
  })

  describe('the newest message, just above the box (user, 2026-12-17)', () => {
    /** The pane the conversation scrolls in, as Moto's is, with a made-up size. */
    let pane: HTMLElement
    let scrolls: {
      in: Element
      top: number
      behavior?: ScrollBehavior
    }[]
    /** How the pane was scrolled, in order. */
    const moved = () => scrolls.filter((scroll) => scroll.in === pane)
    /** The pane's size changing, as when a phone's keyboard comes up. */
    let resized: () => void
    beforeEach(() => {
      scrolls = []
      resized = () => {}
      // Chrome's scrolling now answers with a promise; handing one back to
      // React as an effect's clean-up crashed Moto's pane (2026-12-17).
      Element.prototype.scrollTo = function (
        this: Element,
        to?: ScrollToOptions | number,
      ) {
        if (typeof to === 'object')
          scrolls.push({ in: this, top: to.top!, behavior: to.behavior })
        return Promise.resolve() as unknown as void
      } as Element['scrollTo']
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(seen: () => void) {
            resized = seen
          }
          observe() {}
          disconnect() {}
        },
      )
    })
    afterEach(() => {
      delete (Element.prototype as Partial<Element>).scrollTo
    })
    const inPane = () => {
      const shown = render(
        <div style={{ overflowY: 'auto' }} data-testid="pane">
          <AskBox />
        </div>,
      )
      pane = screen.getByTestId('pane')
      return shown
    }
    /** Where the pane is scrolled to, of how tall its content is. */
    const sized = (scrollTop: number, scrollHeight = 2000) => {
      Object.defineProperty(pane, 'scrollHeight', {
        configurable: true,
        value: scrollHeight,
      })
      Object.defineProperty(pane, 'clientHeight', {
        configurable: true,
        value: 500,
      })
      pane.scrollTop = scrollTop
    }

    it('scrolls the pane to its end on opening and as each message comes', async () => {
      keepConversation([{ question: 'Open?', answer: 'Yes, open.' }])
      let finish: (reply: Response) => void = () => {}
      vi.stubGlobal(
        'fetch',
        vi.fn(() => new Promise<Response>((done) => (finish = done))),
      )
      const { unmount } = inPane()
      // On opening, there at once.
      expect(moved()).toHaveLength(1)
      expect(moved()[0].behavior).toBe('auto')
      sized(1500)
      await userEvent.type(question(), 'Next race?')
      await userEvent.click(askButton())
      // Your question, and Moto's dots, as they come.
      expect(moved().at(-1)?.top).toBe(2000)
      const asked = moved().length
      sized(1500, 2600)
      await act(async () => finish(answered('Saturday.')))
      await screen.findByText('Saturday.')
      // And the answer.
      expect(moved().length).toBeGreaterThan(asked)
      expect(moved().at(-1)?.top).toBe(2600)
      // Only ever the pane, never the page around it.
      expect(scrolls.every((scroll) => scroll.in === pane)).toBe(true)
      expect(() => unmount()).not.toThrow()
    })

    it('stays at the end as the keyboard comes up and the pane shrinks', () => {
      keepConversation([{ question: 'Open?', answer: 'Yes, open.' }])
      inPane()
      sized(1500)
      fireEvent.scroll(pane)
      // The keyboard: the pane is shorter, still scrolled where it was.
      Object.defineProperty(pane, 'clientHeight', { value: 250 })
      act(() => resized())
      expect(pane.scrollTop).toBe(2000)
    })

    it('leaves the pane where a rider scrolled back up to read', () => {
      keepConversation([{ question: 'Open?', answer: 'Yes, open.' }])
      inPane()
      sized(300)
      fireEvent.scroll(pane)
      act(() => resized())
      expect(pane.scrollTop).toBe(300)
    })
  })

  it('is ready to type in when it starts afresh', () => {
    render(<AskBox fresh />)
    expect(question()).toHaveFocus()
  })
})

// On a phone, fixing a long question in a one-line box was too fiddly, and
// closing Moto forgot what had been asked (user, 2026-12-16).
describe('changing a question, and following up', () => {
  it('keeps the conversation when Moto is closed and opened again', async () => {
    const fetch = fakeAnswers(answered('Saturday.'), answered('July 10.'))
    const first = render(<AskBox />)
    await userEvent.type(question(), 'Next race?')
    await userEvent.click(askButton())
    await screen.findByText('Saturday.')
    first.unmount()
    render(<AskBox />)
    expect(screen.getByText('Saturday.')).toBeInTheDocument()
    await userEvent.type(question(), 'And July?')
    await userEvent.click(askButton())
    await screen.findByText('July 10.')
    const [, init] = fetch.mock.calls[1] as unknown as [string, RequestInit]
    expect(JSON.parse(init.body as string).history).toEqual([
      { question: 'Next race?', answer: 'Saturday.' },
    ])
  })

  it("forgets another day's conversation: its answers may be stale", async () => {
    sessionStorage.setItem(
      'motoConversation',
      JSON.stringify({
        day: '2020-01-01',
        turns: [{ question: 'Open today?', answer: 'Yes, open.' }],
      }),
    )
    render(<AskBox />)
    expect(screen.queryByText('Yes, open.')).not.toBeInTheDocument()
  })

  it("doesn't send while the keyboard is still making a word", () => {
    const fetch = fakeAnswers(answered('Yes.'))
    render(<AskBox />)
    fireEvent.change(question(), { target: { value: 'Open?' } })
    fireEvent.keyDown(question(), { key: 'Enter', isComposing: true })
    // Safari's way of saying the same.
    fireEvent.keyDown(question(), { key: 'Enter', keyCode: 229 })
    expect(fetch).not.toHaveBeenCalled()
  })

  it('puts the question asked back in the box, ready to change', async () => {
    fakeAnswers(answered('Saturday.'))
    render(<AskBox />)
    await userEvent.type(question(), 'Next race?')
    await userEvent.click(askButton())
    await screen.findByText('Saturday.')
    expect(question()).toHaveValue('')
    await userEvent.click(screen.getByRole('button', { name: AskWords.CHANGE }))
    expect(question()).toHaveValue('Next race?')
    expect(question()).toHaveFocus()
  })

  it('shows a long question whole, over lines, and sends it with Enter', async () => {
    const fetch = fakeAnswers(answered('Yes.'))
    render(<AskBox />)
    expect(question().tagName).toBe('TEXTAREA')
    await userEvent.type(question(), 'Open?{Enter}')
    await screen.findByText('Yes.')
    expect(fetch).toHaveBeenCalledTimes(1)
    const [, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(JSON.parse(init.body as string).question).toBe('Open?')
  })

  it('has no X in the box, as a text app has none (user, 2026-12-17)', async () => {
    render(<AskBox />)
    await userEvent.type(question(), 'A long question')
    const field = question().closest('.ask__field')!
    expect(within(field as HTMLElement).getAllByRole('button')).toEqual([
      askButton(),
    ])
  })
})

describe('moto sheets, when Moto asks for one (user, 2026-12-16)', () => {
  beforeEach(() => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:sheet')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    vi.mocked(shrinkPhoto).mockResolvedValue('BASE64')
    vi.mocked(thumbnailOf).mockResolvedValue('data:image/jpeg;base64,SMALL')
  })

  const wants = (answer: string, name: string | null) =>
    Response.json({ answer, sheetWanted: { name } })
  const photo = () => new File(['jpeg'], 'sheet.jpg', { type: 'image/jpeg' })
  const sentTo = (fetch: ReturnType<typeof fakeAnswers>, call: number) => {
    const [path, init] = fetch.mock.calls[call] as unknown as [
      string,
      RequestInit,
    ]
    return { path, body: JSON.parse(init.body as string) }
  }

  async function askWhy() {
    await userEvent.type(question(), 'Why did he race the Experts?')
    await userEvent.click(askButton())
  }

  it('offers no photo button unless Moto asks for a sheet', async () => {
    fakeAnswers(answered('Saturday.'))
    render(<AskBox />)
    expect(screen.queryByLabelText(/sheet/)).not.toBeInTheDocument()
    await userEvent.type(question(), 'Next race?')
    await userEvent.click(askButton())
    await screen.findByText('Saturday.')
    expect(screen.queryByLabelText(/sheet/)).not.toBeInTheDocument()
  })

  it('names the sheet Moto asked for, with a way to say there was no such class', async () => {
    fakeAnswers(wants('Send the 14 Intermediate sheet.', '14 Intermediate'))
    render(<AskBox />)
    await askWhy()
    expect(
      await screen.findByLabelText('Add the 14 Intermediate sheet'),
    ).toHaveAttribute('accept', 'image/*')
    expect(
      screen.getByRole('button', {
        name: 'There was no 14 Intermediate class',
      }),
    ).toBeInTheDocument()
  })

  it("asks for the rider's own sheet without a class name, and nothing to say there wasn't one", async () => {
    fakeAnswers(wants('Send his sheet.', null))
    render(<AskBox />)
    await askWhy()
    expect(await screen.findByLabelText('Add the moto sheet')).toBeVisible()
    expect(
      screen.queryByRole('button', { name: /There was no/ }),
    ).not.toBeInTheDocument()
  })

  it('keeps what you were typing when you tap that there was no such class (review, 2026-12-17)', async () => {
    fakeAnswers(
      wants('Send the 9 Novice sheet.', '9 Novice'),
      answered('Then the 9 Novices moved up.'),
    )
    render(<AskBox />)
    await askWhy()
    await userEvent.type(question(), 'Also, my draft')
    await userEvent.click(
      await screen.findByRole('button', {
        name: 'There was no 9 Novice class',
      }),
    )
    await screen.findByText('Then the 9 Novices moved up.')
    expect(question()).toHaveValue('Also, my draft')
  })

  it('says when there was no such class, as the next question', async () => {
    const fetch = fakeAnswers(
      wants('Send the 9 Novice sheet.', '9 Novice'),
      answered('Then the 9 Novices moved up.'),
    )
    render(<AskBox />)
    await askWhy()
    await userEvent.click(
      await screen.findByRole('button', {
        name: 'There was no 9 Novice class',
      }),
    )
    await screen.findByText('Then the 9 Novices moved up.')
    expect(sentTo(fetch, 1).body.question).toBe('There was no 9 Novice class')
  })

  it('sends the photo, shows it being read, then what Moto sees, and carries the sheet on', async () => {
    let send: (reply: Response) => void = () => {}
    const fetch = fakeAnswers(
      wants('Send the 14 Expert sheet.', '14 Expert'),
      new Promise<Response>((resolve) => (send = resolve)),
      answered('Yes, that one.'),
    )
    render(<AskBox />)
    await askWhy()
    await userEvent.upload(
      await screen.findByLabelText('Add the 14 Expert sheet'),
      photo(),
    )
    // Honest about the wait, with the photo shown being read (user, 2026-12-16).
    expect(await screen.findByText(AskWords.SHEET_READING)).toBeVisible()
    expect(
      screen.getByRole('img', { name: AskWords.SHEET_PHOTO }),
    ).toHaveAttribute('src', 'blob:sheet')
    const sent = sentTo(fetch, 1)
    expect(sent.path).toBe(SHEET_PATH)
    expect(sent.body).toEqual({
      photo: 'BASE64',
      sheet: '14 Expert',
      history: [
        {
          question: 'Why did he race the Experts?',
          answer: 'Send the 14 Expert sheet.',
        },
      ],
      sheets: [],
    })
    // Only one photo at a time.
    expect(screen.queryByLabelText(/Add the/)).not.toBeInTheDocument()
    await act(async () =>
      send(
        Response.json({
          answer: 'Noah is a 13 Intermediate, moved up.',
          sheet: 'Race at track 1830: 14 Expert',
        }),
      ),
    )
    expect(
      await screen.findByText('Noah is a 13 Intermediate, moved up.'),
    ).toBeVisible()
    expect(screen.getByText("Here's the 14 Expert sheet.")).toBeVisible()
    expect(screen.queryByText(AskWords.SHEET_READING)).not.toBeInTheDocument()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:sheet')
    await userEvent.type(question(), 'Is that right?')
    await userEvent.click(askButton())
    await screen.findByText('Yes, that one.')
    expect(sentTo(fetch, 2).body.sheets).toEqual([
      'Race at track 1830: 14 Expert',
    ])
  })

  it('says when the photo is read again, with care, and sends it again for that', async () => {
    const fetch = fakeAnswers(
      wants('Send his sheet.', null),
      Response.json({ recheck: true }),
      new Promise<Response>(() => {}),
    )
    render(<AskBox />)
    await askWhy()
    await userEvent.upload(
      await screen.findByLabelText('Add the moto sheet'),
      photo(),
    )
    expect(await screen.findByText(AskWords.SHEET_CHECKING)).toBeVisible()
    expect(sentTo(fetch, 2).body).toMatchObject({
      photo: 'BASE64',
      sheet: null,
      careful: true,
    })
  })

  it("says why when the photo can't be read, and offers the button again", async () => {
    fakeAnswers(
      wants('Send his sheet.', null),
      refused(SheetProblem.UNREAD, 422),
    )
    render(<AskBox />)
    await askWhy()
    await userEvent.upload(
      await screen.findByLabelText('Add the moto sheet'),
      photo(),
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      SheetProblem.UNREAD,
    )
    expect(screen.getByLabelText('Add the moto sheet')).toBeVisible()
  })

  it('offers no more photos once the conversation carries the most sheets (review, 2026-12-16)', () => {
    keepConversation([
      ...Array.from({ length: MAX_SHEETS }, (_, i) => ({
        question: `Sheet ${i}`,
        answer: `Read ${i}.`,
        sheet: `Race ${i}`,
      })),
      {
        question: 'And?',
        answer: 'Send another.',
        sheetWanted: { name: null },
      },
    ])
    render(<AskBox />)
    expect(screen.getByText('Send another.')).toBeVisible()
    expect(screen.queryByLabelText(/Add the/)).not.toBeInTheDocument()
  })

  it("starts afresh, saying so, when the conversation can't go on (review, 2026-12-16)", async () => {
    fakeAnswers(
      wants('Send his sheet.', null),
      refused(AskProblem.HISTORY, 400),
    )
    render(<AskBox />)
    await askWhy()
    await userEvent.upload(
      await screen.findByLabelText('Add the moto sheet'),
      photo(),
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      AskProblem.HISTORY,
    )
    expect(screen.queryByText('Send his sheet.')).not.toBeInTheDocument()
    expect(keptConversation()).toEqual([])
  })

  it('keeps what was asked in a reopened Moto while a sheet was still being read (review, 2026-12-16)', async () => {
    let send: (reply: Response) => void = () => {}
    fakeAnswers(
      wants('Send his sheet.', null),
      new Promise<Response>((resolve) => (send = resolve)),
    )
    const first = render(<AskBox />)
    await askWhy()
    await userEvent.upload(
      await screen.findByLabelText('Add the moto sheet'),
      photo(),
    )
    await screen.findByText(AskWords.SHEET_READING)
    first.unmount()
    fakeAnswers(answered('Saturday.'))
    render(<AskBox />)
    await userEvent.type(question(), 'Next race?')
    await userEvent.click(askButton())
    await screen.findByText('Saturday.')
    await act(async () =>
      send(Response.json({ answer: 'I see it.', sheet: 'Race' })),
    )
    expect(keptConversation().map((turn) => turn.answer)).toEqual([
      'Send his sheet.',
      'Saturday.',
      'I see it.',
    ])
  })

  it('shows the photo you sent in the conversation, after Moto is closed too (user, 2026-12-17)', async () => {
    fakeAnswers(
      wants('Send his sheet.', null),
      Response.json({ answer: 'I see it.', sheet: 'Race at track 1830' }),
    )
    const first = render(<AskBox />)
    await askWhy()
    await userEvent.upload(
      await screen.findByLabelText('Add the moto sheet'),
      photo(),
    )
    await screen.findByText('I see it.')
    const sent = () =>
      within(
        screen
          .getByText("Here's the moto sheet.")
          .closest<HTMLElement>('.ask__msg')!,
      ).getByRole('img', { name: AskWords.SHEET_PHOTO })
    expect(sent()).toHaveAttribute('src', 'data:image/jpeg;base64,SMALL')
    first.unmount()
    render(<AskBox />)
    expect(sent()).toHaveAttribute('src', 'data:image/jpeg;base64,SMALL')
  })

  it("sends the sheet even when its small copy can't be made", async () => {
    vi.mocked(thumbnailOf).mockRejectedValue(new Error('No canvas.'))
    fakeAnswers(
      wants('Send his sheet.', null),
      Response.json({ answer: 'I see it.', sheet: 'Race at track 1830' }),
    )
    render(<AskBox />)
    await askWhy()
    await userEvent.upload(
      await screen.findByLabelText('Add the moto sheet'),
      photo(),
    )
    expect(await screen.findByText('I see it.')).toBeVisible()
    expect(screen.getByText("Here's the moto sheet.")).toBeVisible()
  })

  it('keeps the sheets with the conversation, for after Moto is closed', async () => {
    fakeAnswers(
      wants('Send his sheet.', null),
      Response.json({ answer: 'I see it.', sheet: 'Race at track 1830' }),
    )
    const first = render(<AskBox />)
    await askWhy()
    await userEvent.upload(
      await screen.findByLabelText('Add the moto sheet'),
      photo(),
    )
    await screen.findByText('I see it.')
    first.unmount()
    const fetch = fakeAnswers(answered('Still here.'))
    render(<AskBox />)
    await userEvent.type(question(), 'And then?')
    await userEvent.click(askButton())
    await screen.findByText('Still here.')
    expect(sentTo(fetch, 0).body.sheets).toEqual(['Race at track 1830'])
  })
})
