// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ADMIN_CAMERAS_PATH,
  CameraAdminPath,
  CameraShown,
  CheckResult,
  adminCameraPath,
  adminCameraPhotoPath,
  type CameraAccount,
} from '../../../shared/cameras'
import { openAllSections } from '../../test/openSections'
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
      isFenceAlert: false,
      hasPhoto: true,
      takenAt: '2026-12-18T15:00:00.000Z',
    },
    {
      id: 11,
      name: 'Gate',
      shown: CameraShown.OFF,
      isFenceAlert: false,
      hasPhoto: false,
      takenAt: null,
    },
  ],
}

let replies: Record<string, unknown>
let calls: { method: string; path: string; body: unknown }[]

beforeEach(() => {
  // What's inside the section; how it folds is AdminSection.test's.
  openAllSections()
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

describe('Signing in with your own browser (user, 2026-12-18)', () => {
  const LINK = 'https://api.oauth.blink.com/oauth/v2/authorize?x=1'
  const LINE =
    "Failed to launch 'immedia-blink://applinks.blink.com/signin/callback?code=c1' because the scheme does not have a registered handler."

  it('gives a sign-in link to open in a new tab, takes the console line, and says how the check went', async () => {
    replies[`GET ${ADMIN_CAMERAS_PATH}`] = SIGNED_OUT
    replies[`POST ${CameraAdminPath.BROWSER_SIGN_IN}`] = { address: LINK }
    replies[`POST ${CameraAdminPath.BROWSER_ADDRESS}`] = {
      account: SIGNED_IN,
      check: {
        renewal: CheckResult.WORKED,
        cameras: CheckResult.BLOCKED,
        cameraCount: 0,
      },
    }
    render(<TrackCameras />)
    await userEvent.click(
      await screen.findByRole('button', { name: TrackCamerasWords.GET_LINK }),
    )
    const link = await screen.findByRole('link', {
      name: TrackCamerasWords.LINK,
    })
    expect(link.getAttribute('href')).toBe(LINK)
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toContain('noreferrer')
    // A whole console line is a lot to type: pasted.
    await userEvent.click(screen.getByLabelText(TrackCamerasWords.ADDRESS))
    await userEvent.paste(LINE)
    await userEvent.click(
      screen.getByRole('button', { name: TrackCamerasWords.BROWSER_FINISH }),
    )
    expect(
      calls.find((c) => c.path === CameraAdminPath.BROWSER_ADDRESS)?.body,
    ).toEqual({ address: LINE })
    expect(
      await screen.findByText(TrackCamerasWords.renewal(CheckResult.WORKED)),
    ).toBeTruthy()
    expect(
      screen.getByText(TrackCamerasWords.cameraList(CheckResult.BLOCKED, 0)),
    ).toBeTruthy()
    expect(await screen.findByText('First half')).toBeTruthy()
  })

  it('offers a new link when Blink turns the code down, and clears the old result', async () => {
    replies[`GET ${ADMIN_CAMERAS_PATH}`] = SIGNED_OUT
    replies[`POST ${CameraAdminPath.BROWSER_SIGN_IN}`] = { address: LINK }
    render(<TrackCameras />)
    await userEvent.click(
      await screen.findByRole('button', { name: TrackCamerasWords.GET_LINK }),
    )
    await userEvent.click(
      await screen.findByLabelText(TrackCamerasWords.ADDRESS),
    )
    await userEvent.paste(LINE)
    // No reply set for the address: the site's error shows.
    await userEvent.click(
      screen.getByRole('button', { name: TrackCamerasWords.BROWSER_FINISH }),
    )
    expect(await screen.findByText('Nothing here.')).toBeTruthy()
    replies[`POST ${CameraAdminPath.BROWSER_SIGN_IN}`] = { address: `${LINK}2` }
    await userEvent.click(
      screen.getByRole('button', { name: TrackCamerasWords.NEW_LINK }),
    )
    expect(
      (
        await screen.findByRole('link', { name: TrackCamerasWords.LINK })
      ).getAttribute('href'),
    ).toBe(`${LINK}2`)
    expect(
      calls.filter((c) => c.path === CameraAdminPath.BROWSER_SIGN_IN),
    ).toHaveLength(2)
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

  it('puts each camera on one line, its photo small until tapped (user, 2026-12-18)', async () => {
    replies[`GET ${ADMIN_CAMERAS_PATH}`] = SIGNED_IN
    render(<TrackCameras />)
    const rows = within(await screen.findByRole('list')).getAllByRole(
      'listitem',
    )
    expect(
      rows.map((row) =>
        within(row).getByRole('radiogroup').getAttribute('aria-label'),
      ),
    ).toEqual([
      TrackCamerasWords.shownFor('First half'),
      TrackCamerasWords.shownFor('Gate'),
    ])
    expect(
      within(rows[0]).getByRole('radio', {
        name: TrackCamerasWords.SHOWN_WORDS[CameraShown.SITE],
      }),
    ).toBeChecked()
    const enlarge = within(rows[0]).getByRole('button', {
      name: TrackCamerasWords.bigger('First half'),
    })
    expect(enlarge).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(enlarge)
    expect(enlarge).toHaveAttribute('aria-expanded', 'true')
    expect(rows[0].querySelector('.cameras__photo--big')).not.toBeNull()
  })

  it('says what Check for new photos does, and does it', async () => {
    replies[`GET ${ADMIN_CAMERAS_PATH}`] = SIGNED_IN
    replies[`POST ${CameraAdminPath.READ}`] = SIGNED_IN
    render(<TrackCameras />)
    await userEvent.click(
      await screen.findByRole('button', { name: TrackCamerasWords.READ_NOW }),
    )
    expect(TrackCamerasWords.READ_NOW).toBe('Check for new photos')
    expect(calls.some((c) => c.path === CameraAdminPath.READ)).toBe(true)
  })

  it('checks motion clips and their alert setting with Blink, and says how each step went (D47)', async () => {
    replies[`GET ${ADMIN_CAMERAS_PATH}`] = SIGNED_IN
    replies[`POST ${CameraAdminPath.CHECK_CLIPS}`] = {
      renewal: CheckResult.WORKED,
      settings: CheckResult.WORKED,
      settingNames: ['motion: off', 'low_battery: on'],
      change: CheckResult.BLOCKED,
      clips: CheckResult.WORKED,
      clipCount: 4,
      newest: [
        {
          camera: 'Gate',
          createdAt: '2026-12-18T14:03:00.000Z',
          source: 'pir',
          deleted: false,
        },
      ],
      download: CheckResult.WORKED,
      clipBytes: 2_400_000,
    }
    render(<TrackCameras />)
    await userEvent.click(
      await screen.findByRole('button', {
        name: TrackCamerasWords.CHECK_CLIPS,
      }),
    )
    expect(TrackCamerasWords.CHECK_CLIPS).toBe('Check motion clips')
    const said = (
      await screen.findByRole('status', { name: TrackCamerasWords.CLIP_CHECK })
    ).textContent
    expect(said).toContain('Keeping the sign-in going: worked')
    expect(said).toContain('Reading the alert settings: worked')
    expect(said).toContain('motion: off, low_battery: on')
    expect(said).toContain('Saving them back unchanged: Blink blocked it')
    expect(said).toContain("Listing the last week's clips: worked, 4 clips")
    expect(said).toContain('Gate')
    expect(said).toContain('pir')
    expect(said).toContain('Downloading the newest: worked, 2.4 MB')
  })

  it('sets where a camera shows, and reads its first photo at once', async () => {
    replies[`GET ${ADMIN_CAMERAS_PATH}`] = SIGNED_IN
    replies[`PUT ${adminCameraPath(11)}`] = SIGNED_IN
    replies[`POST ${CameraAdminPath.READ}`] = SIGNED_IN
    render(<TrackCameras />)
    const gate = await screen.findByRole('radiogroup', {
      name: TrackCamerasWords.shownFor('Gate'),
    })
    await userEvent.click(
      within(gate).getByRole('radio', {
        name: TrackCamerasWords.SHOWN_WORDS[CameraShown.ADMIN],
      }),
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
