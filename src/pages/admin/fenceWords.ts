import { FenceReason, type AdminFence } from '../../../shared/fence'
import { CLOSURE_REASON } from '../../../shared/track'
import {
  formatClock,
  formatInstant,
  trackTimeOfDay,
} from '../../../shared/trackTime'

/** Why fence alerts are on or off now, as the strip says it (D47). */
function why(fence: AdminFence): string {
  const { state } = fence
  switch (state.reason) {
    case FenceReason.CLOSED:
      return `the track is closed${state.status ? ` (${CLOSURE_REASON[state.status]})` : ''}`
    case FenceReason.NIGHTLY:
      return state.nightlyEnd
        ? `nightly until ${formatClock(state.nightlyEnd)}`
        : 'nightly'
    case FenceReason.OPEN:
      return 'the track is open'
    case FenceReason.UNTICKED:
      return 'the track is closed with the fence alerts box unticked'
    case FenceReason.PAUSED:
      return state.pausedUntil
        ? `paused until ${formatClock(trackTimeOfDay(new Date(state.pausedUntil)))}`
        : 'paused'
    case FenceReason.TURNED_OFF:
      return 'turned off by you'
  }
}

export const FenceWords = {
  HEADING: 'Fence alerts',
  ABOUT:
    "When someone's at the track while it's locked up, riders who ticked fence alerts get one, with the camera's clip. Only motion clips from the cameras ticked here alert.",
  CAMERAS: 'Cameras that alert',
  NO_CAMERAS: 'Sign in to Blink under Track cameras to pick cameras.',
  NIGHTLY: 'Every night',
  NIGHTLY_ABOUT: 'On during these hours, even while the track is open.',
  FROM: 'From',
  TO: 'To',
  SAVE_TIMES: 'Save times',
  TURN_OFF: 'Turn off',
  TURN_ON: 'Turn on',
  TURNED_OFF_ABOUT: 'Off until you tap Turn on, whatever the track is set to.',
  UNPAUSE: 'Unpause',
  PAUSE_HOURS: 'Hours to pause',
  CLOSING_BOX: 'Fence alerts and clips while closed',
  closingSaved: (isOn: boolean) =>
    `Saved: fence alerts ${isOn ? 'on' : 'off'} while the track is closed.`,
  pause: (hours: number) => `Pause ${hours} h`,
  hours: (hours: number) => `${hours} ${hours === 1 ? 'hour' : 'hours'}`,
  TEST: 'Send a test fence alert',
  TEST_ABOUT:
    "Sends a fence alert, marked a test, to every phone with fence alerts ticked, as a real one goes. It sends a ticked camera's newest Live View you saved in the Blink app, or motion it recorded while fence alerts were on in the last 7 days, never other motion, which may show riders. Tapped, it opens the site. It doesn't hold back a real alert.",
  testSent: (camera: string, recordedAt: string, phones: number) =>
    `Sent to the ${phones} ${phones === 1 ? 'phone' : 'phones'} with fence alerts: the ${camera} camera's clip from ${formatInstant(recordedAt)}. It comes within a minute.`,
  /** The strip's line: on or off now, and why. */
  line(fence: AdminFence): string {
    const now = `Fence alerts are ${fence.state.isOn ? 'ON' : 'OFF'}: ${why(fence)}.`
    if (!fence.state.isOn) return now
    if (!fence.signedIn)
      return `${now} But Blink is signed out, so none can come.`
    if (fence.pickedCameras === 0)
      return `${now} But no camera is picked, so none can come.`
    if (fence.alertsHeldUntil)
      return `${now} One went in the last 12 hours: clips are kept, and the next alert can go after ${formatClock(trackTimeOfDay(new Date(fence.alertsHeldUntil)))}.`
    return now
  },
}
