// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  LessonProblem,
  MOST_LESSONS,
  MOTO_LESSONS_PATH,
  lessonPath,
  type MotoLesson,
} from '../../../shared/motoLessons'
import { messageOf } from '../../api'
import { TeachMoto } from './TeachMoto'
import { TeachMotoWords } from './teachMotoWords'
import type { AdminTools, Notice } from './tools'

let kept: MotoLesson[]
let sent: { path: string; method: string; body: unknown }[]
let refuse: string | null
let down: boolean

beforeEach(() => {
  kept = []
  sent = []
  refuse = null
  down = false
  vi.stubGlobal('fetch', async (path: string, init: RequestInit = {}) => {
    if (down) return Response.json({ error: 'Down' }, { status: 500 })
    const method = init.method ?? 'GET'
    if (method !== 'GET') {
      sent.push({
        path,
        method,
        body:
          init.body === undefined ? undefined : JSON.parse(String(init.body)),
      })
      if (refuse) return Response.json({ error: refuse }, { status: 400 })
    }
    if (method === 'POST') {
      const { lesson } = JSON.parse(String(init.body)) as { lesson: string }
      kept = [
        lessonAt(Math.max(0, ...kept.map(({ id }) => id)) + 1, lesson.trim()),
        ...kept,
      ]
    }
    if (method === 'DELETE')
      kept = kept.filter(({ id }) => lessonPath(id) !== path)
    return Response.json({ lessons: kept })
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

/** The box, with the page's message line and its Undo, as the admin page has it. */
function Page() {
  const [notice, setNotice] = useState<Notice | null>(null)
  const [busy, setBusy] = useState(false)
  const change: AdminTools['change'] = async (work) => {
    setBusy(true)
    try {
      setNotice(await work())
      return true
    } catch (error) {
      setNotice({ text: messageOf(error) })
      return false
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <p role="status">{notice?.text}</p>
      {notice?.undo && (
        <button type="button" onClick={notice.undo}>
          Undo
        </button>
      )}
      <TeachMoto tools={{ busy, change }} />
    </>
  )
}

const lessonAt = (
  id: number,
  lesson: string,
  addedAt: string | null = `2026-12-16T18:0${id % 10}Z`,
): MotoLesson => ({ id, lesson, addedOn: '2026-12-16', addedAt })

const field = () =>
  screen.getByLabelText(TeachMotoWords.LABEL) as HTMLTextAreaElement
const teachButton = () =>
  screen.getByRole('button', {
    name: TeachMotoWords.TEACH,
  }) as HTMLButtonElement
const search = () =>
  screen.getByRole('searchbox', {
    name: TeachMotoWords.SEARCH,
  }) as HTMLInputElement
/** The lessons listed, by their full words. */
const listed = () =>
  [...document.querySelectorAll('.teach-moto__words')].map(
    (words) => words.textContent,
  )

/** The page, with the box opened from its header. */
const open = async () => {
  render(<Page />)
  await userEvent.click(
    await screen.findByText(TeachMotoWords.TITLE, { selector: 'summary *' }),
  )
}

describe('teaching Moto on the admin page (user, 2026-12-16)', () => {
  it('folds to a header that counts the lessons', async () => {
    kept = [lessonAt(1, 'One.'), lessonAt(2, 'Two.')]
    render(<Page />)
    expect(await screen.findByText(TeachMotoWords.count(2))).toBeTruthy()
    const box = document.querySelector('details.teach-moto')
    expect((box as HTMLDetailsElement).open).toBe(false)
  })

  it('teaches Moto something, and lists it first', async () => {
    kept = [lessonAt(1, 'Say gate, not start gate.')]
    await open()
    await userEvent.type(field(), ' Oak Mountain is 3 hours from Nashville. ')
    await userEvent.click(teachButton())
    expect(await screen.findByText(TeachMotoWords.TAUGHT)).toBeTruthy()
    expect(sent).toEqual([
      {
        path: MOTO_LESSONS_PATH,
        method: 'POST',
        body: { lesson: ' Oak Mountain is 3 hours from Nashville. ' },
      },
    ])
    expect(listed()).toEqual([
      'Oak Mountain is 3 hours from Nashville.',
      'Say gate, not start gate.',
    ])
    expect(field().value).toBe('')
  })

  it('heads each lesson with when it was taught and its first words', async () => {
    kept = [lessonAt(3, 'Distances are rough.'), lessonAt(1, 'Old one.', null)]
    await open()
    const [newest, oldest] = document.querySelectorAll('.teach-moto__lesson')
    const newestHeader = newest.querySelector('summary') as HTMLElement
    expect(within(newestHeader).getByText(/Dec 16/)).toBeTruthy()
    expect(newestHeader.textContent).toContain('Distances are rough.')
    // Taught before times were kept: its date.
    expect(
      within(oldest.querySelector('summary') as HTMLElement).getByText(
        'Wednesday, December 16',
      ),
    ).toBeTruthy()
  })

  it('names each lesson by its first words, and keeps its heading', async () => {
    const long = 'Drive times come from the distance lookup, a straight line.'
    kept = [lessonAt(1, long)]
    await open()
    expect(TeachMotoWords.remove(long)).toBe(
      'Remove “Drive times come from the distance…”',
    )
    expect(
      screen.getByRole('heading', { name: TeachMotoWords.TITLE }),
    ).toBeInTheDocument()
  })

  it('shows a lesson just taught, even with a search typed', async () => {
    kept = [lessonAt(1, 'Say gate, not start gate.')]
    await open()
    await userEvent.type(search(), 'gate')
    await userEvent.type(field(), 'Helmets are full-face.')
    await userEvent.click(teachButton())
    await screen.findByText(TeachMotoWords.TAUGHT)
    expect(search().value).toBe('')
    expect(listed()).toEqual([
      'Helmets are full-face.',
      'Say gate, not start gate.',
    ])
  })

  it('finds lessons by any words in them', async () => {
    kept = [
      lessonAt(3, 'Drive times come from the distance lookup.'),
      lessonAt(2, 'Say gate, not start gate.'),
      lessonAt(1, 'Helmets: full-face is best for racing.'),
    ]
    await open()
    await userEvent.type(search(), 'DISTANCE')
    expect(listed()).toEqual(['Drive times come from the distance lookup.'])
    await userEvent.clear(search())
    await userEvent.type(search(), 'gate say')
    expect(listed()).toEqual(['Say gate, not start gate.'])
    await userEvent.clear(search())
    await userEvent.type(search(), 'trophies')
    expect(listed()).toEqual([])
    expect(screen.getByText(TeachMotoWords.NO_MATCH)).toBeTruthy()
  })

  it('takes a lesson away with its X, and can put it back', async () => {
    kept = [lessonAt(2, 'Two.'), lessonAt(1, 'One.')]
    await open()
    // Each X says which lesson it takes away (review, 2026-12-16).
    await userEvent.click(
      screen.getByRole('button', { name: TeachMotoWords.remove('One.') }),
    )
    expect(await screen.findByText(TeachMotoWords.REMOVED)).toBeTruthy()
    expect(sent).toEqual([
      { path: lessonPath(1), method: 'DELETE', body: undefined },
    ])
    expect(listed()).toEqual(['Two.'])
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(await screen.findByText(TeachMotoWords.BACK)).toBeTruthy()
    expect(listed()).toEqual(['One.', 'Two.'])
  })

  it('says when nothing is taught yet, with no search', async () => {
    await open()
    expect(await screen.findByText(TeachMotoWords.NONE)).toBeTruthy()
    expect(screen.queryByRole('searchbox')).toBeNull()
    expect(teachButton().disabled).toBe(true)
  })

  it('says why a lesson was refused, and keeps the words', async () => {
    refuse = LessonProblem.TOO_LONG
    await open()
    await screen.findByText(TeachMotoWords.NONE)
    await userEvent.type(field(), 'Long')
    await userEvent.click(teachButton())
    expect(await screen.findByText(LessonProblem.TOO_LONG)).toBeTruthy()
    expect(field().value).toBe('Long')
  })

  it('takes no more once Moto has the most, and says so', async () => {
    kept = Array.from({ length: MOST_LESSONS }, (_, n) =>
      lessonAt(n + 1, `Lesson ${n + 1}.`),
    )
    await open()
    expect(await screen.findByText(TeachMotoWords.FULL)).toBeTruthy()
    expect(field().readOnly).toBe(true)
  })

  it("teaches nothing when the lessons couldn't be loaded", async () => {
    down = true
    render(<Page />)
    expect(await screen.findByText(TeachMotoWords.FAILED)).toBeTruthy()
    expect(field().readOnly).toBe(true)
  })
})
