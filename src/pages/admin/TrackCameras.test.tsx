// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ADMIN_CAMERAS_PATH,
  CameraAdminPath,
  CameraShown,
  adminCameraPath,
  adminCameraPhotoPath,
  type CameraAccount,
} from '../../../shared/cameras'
import { TrackCameras } from './TrackCameras'
import { TrackCamerasWords } from './trackCamerasWords'

const SIGNED_OUT: CameraAccount = {
  signedIn: false,
  needsCode: false,
  refused: false,
  readAt: null,
  cameras: [],
}
const SIGNED_IN: CameraAccount = {
  signedIn: true,
  needsCode: false,
  refused: false,
  readAt: '2026-12-18T15:10:00.000Z',
  cameras: [
    {
      id: 12,
      name: 'First half',
      shown: CameraShown.SITE,
      hasPhoto: true,
      takenAt: '2026-12-18T15:00:00.000Z',
    },
    {
      id: 11,
      name: 'Gate',
      shown: CameraShown.OFF,
      hasPhoto: false,
      takenAt: null,
    },
  ],
}

let replies: Record<string, CameraAccount>
let calls: { method: string; path: string; body: unknown }[]

beforeEach(() => {
  calls = []
  replies = {}
  vi.stubGlobal('fetch', async (path: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET'
    calls.push({
      method,
      path,
      body: init.body ? JSON.parse(String(init.body)) : undefined,
    })
    const reply = replies[`${method} ${path}`]
    return reply
      ? Response.json(reply)
      : Response.json({ error: 'Nothing here.' }, { status: 404 })
  })
})

describe('Track cameras on the admin page (user, 2026-12-17)', () => {
  it('signs in with the Blink email and password, then clears the password', async () => {
    replies[`GET ${ADMIN_CAMERAS_PATH}`] = SIGNED_OUT
    replies[`POST ${CameraAdminPath.SIGN_IN}`] = SIGNED_IN
    render(<TrackCameras />)
    const password = await screen.findByLabelText(TrackCamerasWords.PASSWORD)
    await userEvent.type(
      screen.getByLabelText(TrackCamerasWords.EMAIL),
      'track@example.com',
    )
    await userEvent.type(password, 'the-password')
    await userEvent.click(
      screen.getByRole('button', { name: TrackCamerasWords.SIGN_IN }),
    )
    expect(calls.find((c) => c.path === CameraAdminPath.SIGN_IN)?.body).toEqual(
      {
        email: 'track@example.com',
        password: 'the-password',
      },
    )
    expect(await screen.findByText('First half')).toBeTruthy()
    expect(screen.queryByDisplayValue('the-password')).toBeNull()
  })

  it('asks for the code Blink sent, and finishes with it', async () => {
    replies[`GET ${ADMIN_CAMERAS_PATH}`] = { ...SIGNED_OUT, needsCode: true }
    replies[`POST ${CameraAdminPath.CODE}`] = SIGNED_IN
    render(<TrackCameras />)
    await userEvent.type(
      await screen.findByLabelText(TrackCamerasWords.CODE),
      '123456',
    )
    await userEvent.click(
      screen.getByRole('button', { name: TrackCamerasWords.FINISH }),
    )
    expect(calls.find((c) => c.path === CameraAdminPath.CODE)?.body).toEqual({
      code: '123456',
    })
    expect(await screen.findByText('Gate')).toBeTruthy()
  })

  it('says when Blink stopped taking the sign-in', async () => {
    replies[`GET ${ADMIN_CAMERAS_PATH}`] = { ...SIGNED_OUT, refused: true }
    render(<TrackCameras />)
    expect(await screen.findByText(TrackCamerasWords.REFUSED)).toBeTruthy()
  })

  it("shows a showing camera's photo, and none for one that's off", async () => {
    replies[`GET ${ADMIN_CAMERAS_PATH}`] = SIGNED_IN
    render(<TrackCameras />)
    const photo = await screen.findByRole('img')
    expect(photo.getAttribute('src')).toBe(
      adminCameraPhotoPath(12, '2026-12-18T15:00:00.000Z'),
    )
    expect(screen.getAllByRole('img')).toHaveLength(1)
  })

  it('sets where a camera shows, and reads its first photo at once', async () => {
    replies[`GET ${ADMIN_CAMERAS_PATH}`] = SIGNED_IN
    replies[`PUT ${adminCameraPath(11)}`] = SIGNED_IN
    replies[`POST ${CameraAdminPath.READ}`] = SIGNED_IN
    render(<TrackCameras />)
    const gate = (await screen.findByText('Gate')).closest('article')!
    await userEvent.selectOptions(
      within(gate).getByLabelText(TrackCamerasWords.SHOWN),
      CameraShown.ADMIN,
    )
    expect(calls.find((c) => c.method === 'PUT')).toEqual({
      method: 'PUT',
      path: adminCameraPath(11),
      body: { shown: CameraShown.ADMIN },
    })
    await vi.waitFor(() =>
      expect(calls.some((c) => c.path === CameraAdminPath.READ)).toBe(true),
    )
  })

  it('goes back to the sign-in when the code came too late', async () => {
    replies[`GET ${ADMIN_CAMERAS_PATH}`] = { ...SIGNED_OUT, needsCode: true }
    render(<TrackCameras />)
    await userEvent.type(
      await screen.findByLabelText(TrackCamerasWords.CODE),
      '123456',
    )
    // Timed out: the code is turned down, and the sign-in starts again.
    replies[`GET ${ADMIN_CAMERAS_PATH}`] = SIGNED_OUT
    await userEvent.click(
      screen.getByRole('button', { name: TrackCamerasWords.FINISH }),
    )
    expect(
      await screen.findByLabelText(TrackCamerasWords.PASSWORD),
    ).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toBe('Nothing here.')
  })

  it('can start the sign-in over while waiting for a code', async () => {
    replies[`GET ${ADMIN_CAMERAS_PATH}`] = { ...SIGNED_OUT, needsCode: true }
    replies[`POST ${CameraAdminPath.SIGN_OUT}`] = SIGNED_OUT
    render(<TrackCameras />)
    await userEvent.click(
      await screen.findByRole('button', { name: TrackCamerasWords.START_OVER }),
    )
    expect(
      await screen.findByLabelText(TrackCamerasWords.PASSWORD),
    ).toBeTruthy()
  })
})
