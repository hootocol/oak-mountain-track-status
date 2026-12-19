// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ADMIN_CAMERAS_PATH,
  adminCameraFencePath,
} from '../../../shared/cameras'
import {
  ADMIN_FENCE_PATH,
  DEFAULT_FENCE_SETTINGS,
  FENCE_PAUSE_PATH,
  FENCE_TEST_PATH,
  FenceProblem,
  FenceReason,
  type AdminFence,
} from '../../../shared/fence'
import { formatInstant } from '../../../shared/trackTime'
import { FAKE_ENDPOINT, fakePush } from '../../test/fakePush'
import { TrackStatus } from '../../../shared/track'
import { FenceAlerts, FenceStrip } from './FenceAlerts'
import { refreshFence, resetFence, setFence } from './useFence'

const ON: AdminFence = {
  settings: DEFAULT_FENCE_SETTINGS,
  state: {
    isOn: true,
    reason: FenceReason.CLOSED,
    status: TrackStatus.CLOSED_WET,
    pausedUntil: null,
    nightlyEnd: null,
  },
  pickedCameras: 1,
  signedIn: true,
  alertsHeldUntil: null,
}
const CAMERAS = {
  signedIn: true,
  needsCode: false,
  refused: false,
  readAt: null,
  cameras: [
    {
      id: 11,
      name: 'Gate',
      shown: 'admin',
      isFenceAlert: true,
      hasPhoto: false,
      takenAt: null,
    },
    {
      id: 12,
      name: 'First half',
      shown: 'site',
      isFenceAlert: false,
      hasPhoto: false,
      takenAt: null,
    },
  ],
}

/** What the stubbed server says to anything it has no reply for. */
const NOT_FOUND = 'Nothing here.'
let replies: Record<string, unknown>
let calls: { method: string; path: string; body: unknown }[]

beforeEach(() => {
  resetFence()
  calls = []
  replies = {
    [`GET ${ADMIN_FENCE_PATH}`]: ON,
    [`GET ${ADMIN_CAMERAS_PATH}`]: CAMERAS,
  }
  vi.stubGlobal('fetch', async (path: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET'
    const body = init.body ? JSON.parse(String(init.body)) : undefined
    calls.push({ method, path, body })
    const reply = replies[`${method} ${path}`]
    return reply
      ? Response.json(reply)
      : Response.json({ error: NOT_FOUND }, { status: 404 })
  })
})

const sent = (method: string, path: string) =>
  calls.filter((c) => c.method === method && c.path === path).map((c) => c.body)

describe('The fence alert strip, on every admin tab (D47)', () => {
  it('says plainly that they are on, and why', async () => {
    render(<FenceStrip />)
    expect(
      (await screen.findByRole('status', { name: 'Fence alerts' })).textContent,
    ).toContain('Fence alerts are ON: the track is closed (Wet track).')
  })

  it('says when they are paused, and until when', async () => {
    replies[`GET ${ADMIN_FENCE_PATH}`] = {
      ...ON,
      state: {
        ...ON.state,
        isOn: false,
        reason: FenceReason.PAUSED,
        pausedUntil: '2026-12-18T21:40:00.000Z',
      },
    }
    render(<FenceStrip />)
    expect(
      (await screen.findByRole('status', { name: 'Fence alerts' })).textContent,
    ).toContain('Fence alerts are OFF: paused until 3:40 pm.')
  })

  it('says when the next alert can go, in the 12 hours after one', async () => {
    replies[`GET ${ADMIN_FENCE_PATH}`] = {
      ...ON,
      alertsHeldUntil: '2026-12-18T21:55:00.000Z',
    }
    render(<FenceStrip />)
    expect(
      (await screen.findByRole('status', { name: 'Fence alerts' })).textContent,
    ).toBe(
      'Fence alerts are ON: the track is closed (Wet track). One went in the last 12 hours: clips are kept, and the next alert can go after 3:55 pm.',
    )
  })

  it("says when nothing can alert though they're on", async () => {
    replies[`GET ${ADMIN_FENCE_PATH}`] = { ...ON, pickedCameras: 0 }
    const { unmount } = render(<FenceStrip />)
    expect(
      (await screen.findByRole('status', { name: 'Fence alerts' })).textContent,
    ).toContain('no camera is picked')
    unmount()
    resetFence()
    replies[`GET ${ADMIN_FENCE_PATH}`] = { ...ON, signedIn: false }
    render(<FenceStrip />)
    expect(
      (await screen.findByRole('status', { name: 'Fence alerts' })).textContent,
    ).toContain('Blink is signed out')
  })
})

describe('Keeping up with the server (D47)', () => {
  it('shows the newer of two reads, whichever answers first', async () => {
    const answers: ((value: AdminFence) => void)[] = []
    vi.stubGlobal(
      'fetch',
      () =>
        new Promise<Response>((resolve) =>
          answers.push((value) => resolve(Response.json(value))),
        ),
    )
    const OFF = {
      ...ON,
      state: { ...ON.state, isOn: false, reason: FenceReason.OPEN },
    }
    const strip = () => screen.getByRole('status', { name: 'Fence alerts' })
    const settle = () => new Promise((resolve) => setTimeout(resolve, 20))
    render(<FenceStrip />)
    // The older read answers first, then the newer: the newer shows.
    void refreshFence()
    answers[0](OFF)
    await settle()
    answers[1](ON)
    await settle()
    expect(strip()).toHaveTextContent('Fence alerts are ON')
    // The newer answers first: the older, after, is dropped.
    void refreshFence()
    void refreshFence()
    answers[3](OFF)
    await settle()
    answers[2](ON)
    await settle()
    expect(strip()).toHaveTextContent('Fence alerts are OFF')
  })

  it("doesn't let a slow read overwrite a change made since", async () => {
    let answer: (() => void) | null = null
    const held = new Promise<void>((resolve) => (answer = resolve))
    const real = fetch
    vi.stubGlobal('fetch', async (path: string, init: RequestInit = {}) => {
      if ((init.method ?? 'GET') === 'GET' && path === ADMIN_FENCE_PATH) {
        await held
        return Response.json(ON)
      }
      return real(path, init)
    })
    const turnedOff = {
      ...ON,
      settings: { ...ON.settings, isTurnedOff: true },
      state: { ...ON.state, isOn: false, reason: FenceReason.TURNED_OFF },
    }
    render(<FenceStrip />)
    setFence(turnedOff)
    await screen.findByText(/turned off by you/)
    answer!()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(
      screen.getByRole('status', { name: 'Fence alerts' }),
    ).toHaveTextContent('turned off by you')
  })
})

describe('The fence alerts panel (D47)', () => {
  it('pauses for the hours picked', async () => {
    replies[`POST ${FENCE_PAUSE_PATH}`] = ON
    render(<FenceAlerts />)
    await userEvent.click(
      await screen.findByRole('button', { name: 'Pause 2 h' }),
    )
    expect(sent('POST', FENCE_PAUSE_PATH)).toEqual([{ hours: 2 }])
  })

  it('turns them off until turned on, and on again', async () => {
    replies[`PUT ${ADMIN_FENCE_PATH}`] = {
      ...ON,
      settings: { ...ON.settings, isTurnedOff: true },
      state: { ...ON.state, isOn: false, reason: FenceReason.TURNED_OFF },
    }
    render(<FenceAlerts />)
    await userEvent.click(
      await screen.findByRole('button', { name: 'Turn off' }),
    )
    // Only what changed: a page a minute behind can't undo anything else.
    expect(sent('PUT', ADMIN_FENCE_PATH)).toEqual([{ isTurnedOff: true }])
    replies[`PUT ${ADMIN_FENCE_PATH}`] = ON
    await userEvent.click(
      await screen.findByRole('button', { name: 'Turn on' }),
    )
    expect(sent('PUT', ADMIN_FENCE_PATH)[1]).toEqual({ isTurnedOff: false })
  })

  it('resumes a pause at once', async () => {
    const paused = {
      ...ON,
      settings: { ...ON.settings, pausedUntil: '2026-12-18T21:40:00.000Z' },
      state: {
        ...ON.state,
        isOn: false,
        reason: FenceReason.PAUSED,
        pausedUntil: '2026-12-18T21:40:00.000Z',
      },
    }
    replies[`GET ${ADMIN_FENCE_PATH}`] = paused
    replies[`PUT ${ADMIN_FENCE_PATH}`] = ON
    render(<FenceAlerts />)
    await userEvent.click(
      await screen.findByRole('button', { name: 'Resume now' }),
    )
    expect(sent('PUT', ADMIN_FENCE_PATH)).toEqual([{ pausedUntil: null }])
  })

  it('switches on the nightly span, 10 PM to 4 AM to start, and saves new times', async () => {
    replies[`PUT ${ADMIN_FENCE_PATH}`] = ON
    render(<FenceAlerts />)
    const nightly = await screen.findByRole('switch', { name: 'Every night' })
    expect(nightly).not.toBeChecked()
    expect(screen.getByLabelText('From')).toHaveValue('22:00')
    expect(screen.getByLabelText('To')).toHaveValue('04:00')
    await userEvent.click(nightly)
    expect(sent('PUT', ADMIN_FENCE_PATH)).toEqual([{ isNightly: true }])
    fireEvent.change(screen.getByLabelText('From'), {
      target: { value: '21:30' },
    })
    await userEvent.click(screen.getByRole('button', { name: 'Save times' }))
    expect(sent('PUT', ADMIN_FENCE_PATH)[1]).toEqual({
      nightlyStart: '21:30',
      nightlyEnd: '04:00',
    })
  })

  it("sets each camera's fence alert, kept until changed", async () => {
    replies[`PUT ${adminCameraFencePath(12)}`] = { ...ON, pickedCameras: 2 }
    render(<FenceAlerts />)
    const cameras = await screen.findByRole('group', {
      name: 'Cameras that alert',
    })
    expect(
      await within(cameras).findByRole('checkbox', { name: 'Gate' }),
    ).toBeChecked()
    await userEvent.click(
      within(cameras).getByRole('checkbox', { name: 'First half' }),
    )
    expect(sent('PUT', adminCameraFencePath(12))).toEqual([
      { isFenceAlert: true },
    ])
  })
})

describe('A test fence alert, to this phone (D49)', () => {
  const TEST = 'Send me a test fence alert'
  const RECORDED = '2026-12-16T21:12:00.000Z'

  it("sends one to this phone's alerts, and says which clip it carries", async () => {
    fakePush({
      subscription: { endpoint: FAKE_ENDPOINT, key: new Uint8Array() },
    })
    replies[`POST ${FENCE_TEST_PATH}`] = {
      camera: 'Gate',
      recordedAt: RECORDED,
    }
    render(<FenceAlerts />)
    await userEvent.click(await screen.findByRole('button', { name: TEST }))
    expect(
      await screen.findByText(
        `Sent to this phone: the Gate camera's clip from ${formatInstant(RECORDED)}. Tap the alert to see what riders will see.`,
      ),
    ).toBeTruthy()
    expect(sent('POST', FENCE_TEST_PATH)).toEqual([{ endpoint: FAKE_ENDPOINT }])
  })

  it('says to turn on alerts first on a phone without them, asking nothing', async () => {
    fakePush()
    render(<FenceAlerts />)
    await userEvent.click(await screen.findByRole('button', { name: TEST }))
    expect((await screen.findByRole('alert')).textContent).toBe(
      FenceProblem.TEST_PHONE,
    )
    expect(sent('POST', FENCE_TEST_PATH)).toEqual([])
  })

  it("says why the site couldn't send one", async () => {
    fakePush({
      subscription: { endpoint: FAKE_ENDPOINT, key: new Uint8Array() },
    })
    render(<FenceAlerts />)
    await userEvent.click(await screen.findByRole('button', { name: TEST }))
    expect((await screen.findByRole('alert')).textContent).toBe(NOT_FOUND)
  })

  it('clears what was sent once something else is tapped', async () => {
    fakePush({
      subscription: { endpoint: FAKE_ENDPOINT, key: new Uint8Array() },
    })
    replies[`POST ${FENCE_TEST_PATH}`] = {
      camera: 'Gate',
      recordedAt: RECORDED,
    }
    render(<FenceAlerts />)
    await userEvent.click(await screen.findByRole('button', { name: TEST }))
    await screen.findByText(/^Sent to this phone/)
    await userEvent.click(screen.getByRole('button', { name: 'Pause 1 h' }))
    await screen.findByRole('alert')
    expect(screen.queryByText(/^Sent to this phone/)).toBeNull()
  })
})
