// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { Job, type Crews, type CrewMember } from '../../../shared/crew'
import { useStaffing } from './useStaffing'

/** A promise answered when the test says, as a slow server's is. */
function later<T>() {
  let answer!: (value: T) => void
  const promise = new Promise<T>((resolve) => {
    answer = resolve
  })
  return { promise, answer }
}

const asked = vi.hoisted(() => ({
  crews: [] as { promise: Promise<unknown>; answer: (v: unknown) => void }[],
  jobs: [] as { promise: Promise<unknown>; answer: (v: unknown) => void }[],
}))

vi.mock('../../api', async (actual) => ({
  ...(await actual<typeof import('../../api')>()),
  api: {
    crews: () => {
      const answer = later<unknown>()
      asked.crews.push(answer)
      return answer.promise
    },
    raceLeads: () => Promise.resolve({ you: null, leads: [], races: [] }),
    volunteerList: () => Promise.resolve({ volunteers: [] }),
    setCrewJob: () => {
      const answer = later<unknown>()
      asked.jobs.push(answer)
      return answer.promise
    },
  },
}))

const DATE = '2027-03-06'
const member = (id: number, firstName: string, job: Job | null) =>
  ({
    id,
    firstName,
    lastName: 'Lee',
    phone: '2055550100',
    likes: [],
    job,
    isNew: false,
    reminders: true,
    answer: null,
  }) satisfies CrewMember
const crews = (kim: Job | null, pat: Job | null): Crews => ({
  races: [
    {
      date: DATE,
      name: null,
      registration: '09:00',
      lead: null,
      yours: false,
      asked: false,
      crew: [member(1, 'Kim', kim), member(2, 'Pat', pat)],
      level: 'none',
      short: 3,
      open: [],
    } as unknown as Crews['races'][number],
  ],
})

it('puts up no crew loaded while a change was still being made', async () => {
  const staffing = renderHook(() => useStaffing())
  const jobs = () =>
    staffing.result.current.loaded?.crews
      .get(DATE)
      ?.crew.map((someone) => someone.job)
  await act(async () => asked.crews[0].answer(crews(Job.ANNOUNCER, null)))
  const [kim, pat] = staffing.result.current.loaded!.crews.get(DATE)!.crew
  // Pat takes Announcing from Kim: Kim is moved out first, then Pat given it.
  let done!: Promise<void>
  act(() => {
    done = staffing.result.current.giveJob(DATE, pat, Job.ANNOUNCER, kim)
  })
  // A load begins between the two, as the server has it then.
  act(() => staffing.result.current.reload())
  await waitFor(() => expect(asked.crews).toHaveLength(2))
  await act(async () => asked.jobs[0].answer(crews(null, null)))
  await waitFor(() => expect(asked.jobs).toHaveLength(2))
  await act(async () => {
    asked.jobs[1].answer(crews(null, Job.ANNOUNCER))
    await done
  })
  expect(jobs()).toEqual([null, Job.ANNOUNCER])
  await act(async () => asked.crews[1].answer(crews(null, null)))
  expect(jobs()).toEqual([null, Job.ANNOUNCER])
  // Read again instead, as the server has it now.
  await waitFor(() => expect(asked.crews).toHaveLength(3))
  await act(async () => asked.crews[2].answer(crews(null, Job.ANNOUNCER)))
  expect(jobs()).toEqual([null, Job.ANNOUNCER])
})
