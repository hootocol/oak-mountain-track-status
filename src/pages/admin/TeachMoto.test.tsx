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
import type { AdminTools } from './tools'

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
        ...kept,
        { id: kept.length + 1, lesson: lesson.trim(), addedOn: '2026-12-16' },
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

/** The box, with the page's message line, as the admin page has it. */
function Page() {
  const [said, setSaid] = useState('')
  const [busy, setBusy] = useState(false)
  const change: AdminTools['change'] = async (work) => {
    setBusy(true)
    try {
      setSaid((await work()).text)
      return true
    } catch (error) {
      setSaid(messageOf(error))
      return false
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <p role="status">{said}</p>
      <TeachMoto tools={{ busy, change }} />
    </>
  )
}

const field = () =>
  screen.getByLabelText(TeachMotoWords.LABEL) as HTMLTextAreaElement
const teachButton = () =>
  screen.getByRole('button', {
    name: TeachMotoWords.TEACH,
  }) as HTMLButtonElement

const lesson = (id: number, words: string): MotoLesson => ({
  id,
  lesson: words,
  addedOn: '2026-12-16',
})

describe('teaching Moto on the admin page (user, 2026-12-16)', () => {
  it('teaches Moto something, and shows it with the others', async () => {
    kept = [lesson(1, 'Say gate, not start gate.')]
    render(<Page />)
    expect(await screen.findByText('Say gate, not start gate.')).toBeTruthy()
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
    expect(
      screen.getByText('Oak Mountain is 3 hours from Nashville.'),
    ).toBeTruthy()
    expect(field().value).toBe('')
  })

  it('takes a lesson away', async () => {
    kept = [lesson(1, 'One.'), lesson(2, 'Two.')]
    render(<Page />)
    const one = (await screen.findByText('One.')).closest('li')!
    await userEvent.click(
      within(one).getByRole('button', { name: TeachMotoWords.REMOVE }),
    )
    expect(await screen.findByText(TeachMotoWords.REMOVED)).toBeTruthy()
    expect(sent).toEqual([
      { path: lessonPath(1), method: 'DELETE', body: undefined },
    ])
    expect(screen.queryByText('One.')).toBeNull()
    expect(screen.getByText('Two.')).toBeTruthy()
  })

  it('says when nothing is taught yet', async () => {
    render(<Page />)
    expect(screen.getByText(TeachMotoWords.LOADING)).toBeTruthy()
    expect(await screen.findByText(TeachMotoWords.NONE)).toBeTruthy()
    expect(teachButton().disabled).toBe(true)
  })

  it('says why a lesson was refused, and keeps the words', async () => {
    refuse = LessonProblem.TOO_LONG
    render(<Page />)
    await screen.findByText(TeachMotoWords.NONE)
    await userEvent.type(field(), 'Long')
    await userEvent.click(teachButton())
    expect(await screen.findByText(LessonProblem.TOO_LONG)).toBeTruthy()
    expect(field().value).toBe('Long')
  })

  it('takes no more once Moto has the most, and says so', async () => {
    kept = Array.from({ length: MOST_LESSONS }, (_, n) =>
      lesson(n + 1, `Lesson ${n + 1}.`),
    )
    render(<Page />)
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
