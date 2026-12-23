import { describe, expect, it } from 'vitest'
import {
  DEFAULT_FENCE_SETTINGS,
  FenceReason,
  fenceSettingsProblem,
  fenceState,
  isLiveView,
  isMotionClip,
  unknownClipKind,
  type FenceSettings,
} from './fence'
import { TrackStatus } from './track'

// 3 PM and 11 PM, 2 AM and 5 AM in track time (Central, UTC-6 in December).
const AFTERNOON = new Date('2026-12-18T21:00:00Z')
const LATE = new Date('2026-12-19T05:00:00Z')
const SMALL_HOURS = new Date('2026-12-19T08:00:00Z')
const DAWN = new Date('2026-12-19T11:00:00Z')

const settings = (over: Partial<FenceSettings> = {}): FenceSettings => ({
  ...DEFAULT_FENCE_SETTINGS,
  ...over,
})

describe('When fence alerts are on (D47)', () => {
  it('starts with the box ticked, the nightly span 10 PM to 4 AM and switched off', () => {
    expect(DEFAULT_FENCE_SETTINGS).toEqual({
      isOnWhenClosed: true,
      isNightly: false,
      nightlyStart: '22:00',
      nightlyEnd: '04:00',
      pausedUntil: null,
      isTurnedOff: false,
    })
  })

  it('is on while the track is closed with the box ticked, and says why', () => {
    expect(fenceState(settings(), TrackStatus.CLOSED_WET, AFTERNOON)).toEqual({
      isOn: true,
      reason: FenceReason.CLOSED,
      status: TrackStatus.CLOSED_WET,
      pausedUntil: null,
      nightlyEnd: null,
    })
    expect(
      fenceState(settings(), TrackStatus.CLOSED_TRACK_WORK, AFTERNOON).isOn,
    ).toBe(true)
  })

  it('is off while the track is open, or closed with the box unticked', () => {
    expect(fenceState(settings(), TrackStatus.OPEN, AFTERNOON)).toMatchObject({
      isOn: false,
      reason: FenceReason.OPEN,
    })
    expect(fenceState(settings(), null, AFTERNOON).reason).toBe(
      FenceReason.OPEN,
    )
    expect(
      fenceState(
        settings({ isOnWhenClosed: false }),
        TrackStatus.CLOSED_WET,
        AFTERNOON,
      ),
    ).toMatchObject({ isOn: false, reason: FenceReason.UNTICKED })
  })

  it('is on every night in the span when switched on, even with the track open', () => {
    const nightly = settings({ isNightly: true })
    for (const at of [LATE, SMALL_HOURS])
      expect(fenceState(nightly, TrackStatus.OPEN, at)).toMatchObject({
        isOn: true,
        reason: FenceReason.NIGHTLY,
        nightlyEnd: '04:00',
      })
    expect(fenceState(nightly, TrackStatus.OPEN, DAWN).isOn).toBe(false)
    expect(fenceState(nightly, TrackStatus.OPEN, AFTERNOON).isOn).toBe(false)
    // Switched off, the span does nothing.
    expect(fenceState(settings(), TrackStatus.OPEN, LATE).isOn).toBe(false)
  })

  it('takes a span within one day too', () => {
    const evening = settings({
      isNightly: true,
      nightlyStart: '20:00',
      nightlyEnd: '23:30',
    })
    expect(fenceState(evening, TrackStatus.OPEN, LATE).isOn).toBe(true)
    expect(fenceState(evening, TrackStatus.OPEN, SMALL_HOURS).isOn).toBe(false)
  })

  it('is off while paused, over the closure and the span, until the pause ends', () => {
    const paused = settings({
      isNightly: true,
      pausedUntil: '2026-12-19T06:00:00.000Z',
    })
    expect(fenceState(paused, TrackStatus.CLOSED_WET, LATE)).toEqual({
      isOn: false,
      reason: FenceReason.PAUSED,
      status: TrackStatus.CLOSED_WET,
      pausedUntil: '2026-12-19T06:00:00.000Z',
      nightlyEnd: null,
    })
    // Over: on again by itself.
    expect(fenceState(paused, TrackStatus.CLOSED_WET, SMALL_HOURS).isOn).toBe(
      true,
    )
  })

  it('is off when turned off, over everything, until turned on (user, 2026-12-18)', () => {
    const off = settings({
      isNightly: true,
      isTurnedOff: true,
      pausedUntil: '2026-12-19T06:00:00.000Z',
    })
    expect(fenceState(off, TrackStatus.CLOSED_WET, LATE)).toMatchObject({
      isOn: false,
      reason: FenceReason.TURNED_OFF,
      pausedUntil: null,
    })
  })
})

describe('Fence alert settings as sent by the admin page', () => {
  it('takes whole settings with real times', () => {
    expect(fenceSettingsProblem(settings())).toBeNull()
    expect(
      fenceSettingsProblem({ ...settings(), nightlyStart: '25:00' }),
    ).not.toBeNull()
    expect(
      fenceSettingsProblem({ ...settings(), nightlyEnd: '22:00' }),
    ).not.toBeNull()
    expect(
      fenceSettingsProblem({ ...settings(), isNightly: 'yes' }),
    ).not.toBeNull()
    expect(fenceSettingsProblem(null)).not.toBeNull()
  })
})

describe('Which clips are motion clips', () => {
  const PLAIN = '/api/v2/accounts/99/media/clip/1.mp4'
  /** As Blink's addresses name a clip's kind (seen 2026-12-22). */
  const named = (kind: string) =>
    `/media/EVM-777332016-1797977200000-1518573-sonoran-613666-${kind}-7722253273730983216/video/contents`
  const clip = (source: string | null, address = PLAIN) => ({
    source,
    address,
  })

  it("counts only what Blink calls motion, by its source or its address's word", () => {
    expect(isMotionClip(clip('pir'))).toBe(true)
    expect(isMotionClip(clip('cv_motion'))).toBe(true)
    expect(isMotionClip(clip(null, named('pir')))).toBe(true)
    expect(isMotionClip(clip('pir', named('pir')))).toBe(true)
    // A word it doesn't know beside Blink's word for motion doesn't veto
    // it (review, 2026-12-22): only a snapshot or a Live View does.
    expect(isMotionClip(clip('pir', named('sonoran')))).toBe(true)
  })

  // A montage of Blink's photos alerted as motion (user, 2026-12-22): "it's
  // any clip that captured motion".
  it('never counts a snapshot montage, a Live View save, or a kind it does not know', () => {
    expect(isMotionClip(clip('snapshot'))).toBe(false)
    expect(isMotionClip(clip(null, named('snapshot')))).toBe(false)
    expect(isMotionClip(clip('pir', named('snapshot')))).toBe(false)
    expect(isMotionClip(clip('liveview'))).toBe(false)
    expect(isMotionClip(clip('live_view'))).toBe(false)
    expect(isMotionClip(clip('doorbell_press'))).toBe(false)
    expect(isMotionClip(clip(null))).toBe(false)
  })

  it('tells a Live View save from a snapshot', () => {
    expect(isLiveView(clip('liveview'))).toBe(true)
    expect(isLiveView(clip(null, named('liveview')))).toBe(true)
    expect(isLiveView(clip('snapshot'))).toBe(false)
    expect(isLiveView(clip('pir'))).toBe(false)
  })

  // So a new word Blink uses for motion is seen, not missed for good.
  it('names a kind it does not know, and only that', () => {
    expect(unknownClipKind(clip('doorbell_press'))).toBe('doorbell_press')
    expect(unknownClipKind(clip(null))).toBe('none given')
    expect(unknownClipKind(clip('pir'))).toBeNull()
    expect(unknownClipKind(clip('snapshot'))).toBeNull()
    expect(unknownClipKind(clip('liveview'))).toBeNull()
    expect(unknownClipKind(clip('pir', named('sonoran')))).toBe('sonoran')
  })
})
