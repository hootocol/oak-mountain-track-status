// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ASK_PATH,
  AskProblem,
  SPEAK_PATH,
  SpeakProblem,
} from '../../shared/ask'
import { AskBox } from './AskBox'
import { AskWords } from './askWords'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** The site answering questions: each call gets the next reply. */
function fakeAnswers(...replies: (Response | Error | Promise<Response>)[]) {
  const fetch = vi.fn(async () => {
    const next = replies.shift()
    if (next instanceof Error) throw next
    if (!next) throw new Error('No reply left')
    return next
  })
  vi.stubGlobal('fetch', fetch)
  return fetch
}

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
        body: JSON.stringify({ question: "When's the next race?" }),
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

describe('asking out loud', () => {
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
    await userEvent.click(screen.getByRole('button', { name: AskWords.MIC }))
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
    await userEvent.click(screen.getByRole('button', { name: AskWords.MIC }))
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
    await userEvent.click(screen.getByRole('button', { name: AskWords.MIC }))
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
    await userEvent.click(screen.getByRole('button', { name: AskWords.MIC }))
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
    await userEvent.click(screen.getByRole('button', { name: AskWords.MIC }))
    expect(screen.getByRole('button', { name: AskWords.MIC })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    expect(screen.getByRole('alert')).toHaveTextContent(AskWords.MIC_FAILED)
  })

  it('says to turn on dictation when the phone has speech turned off', async () => {
    vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
    render(<AskBox />)
    await userEvent.click(screen.getByRole('button', { name: AskWords.MIC }))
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
    await userEvent.click(screen.getByRole('button', { name: AskWords.MIC }))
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
    await userEvent.click(screen.getByRole('button', { name: AskWords.MIC }))
    act(() => {
      FakeRecognition.last!.onerror?.({ error: 'audio-capture' })
      FakeRecognition.last!.end()
    })
    expect(screen.getByRole('alert')).toHaveTextContent(AskWords.MIC_FAILED)
  })

  it('says nothing when the rider just said nothing', async () => {
    vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
    render(<AskBox />)
    await userEvent.click(screen.getByRole('button', { name: AskWords.MIC }))
    act(() => {
      FakeRecognition.last!.onerror?.({ error: 'no-speech' })
      FakeRecognition.last!.end()
    })
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('says how to allow the mic when it is blocked', async () => {
    vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
    render(<AskBox />)
    await userEvent.click(screen.getByRole('button', { name: AskWords.MIC }))
    act(() => {
      FakeRecognition.last!.onerror?.({ error: 'not-allowed' })
      FakeRecognition.last!.end()
    })
    expect(screen.getByRole('alert')).toHaveTextContent(AskWords.MIC_BLOCKED)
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
          await screen.findByRole('button', { name: AskWords.READ }),
        ).toBeEnabled()
      } finally {
        vi.useRealTimers()
      }
    },
  )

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
})
