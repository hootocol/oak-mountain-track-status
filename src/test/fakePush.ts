import { vi } from 'vitest'

export interface FakePush {
  /** What the browser has been told about notifications for this site. */
  permission: NotificationPermission
  /** What the rider answers when asked. */
  answer: NotificationPermission
  /** This browser's push subscription, if it has one. */
  subscription: { endpoint: string; key: Uint8Array } | null
  /** Each time the page asked for permission. */
  asked: number
  /** The service worker file the page registered, if any. */
  registered: string | null
  /** How many times a subscription was dropped. */
  unsubscribed: number
}

export const FAKE_ENDPOINT = 'https://fcm.googleapis.com/fcm/send/this-phone'
export const FAKE_KEYS = { p256dh: 'BPhone', auth: 'secret' }

/**
 * Stands in for the browser's notifications, service worker and push
 * manager, which jsdom doesn't have. `supported: false` leaves them out, as
 * in Safari on an iPhone before the site is on the Home Screen.
 */
export function fakePush(
  start: Partial<FakePush> & {
    supported?: boolean
    userAgent?: string
    /** Opened from an iPhone's Home Screen. */
    standalone?: boolean
  } = {},
): FakePush {
  const {
    supported = true,
    userAgent = navigator.userAgent,
    standalone,
    ...rest
  } = start
  const push: FakePush = {
    permission: 'default',
    answer: 'granted',
    subscription: null,
    asked: 0,
    registered: null,
    unsubscribed: 0,
    ...rest,
  }
  if (!supported) {
    vi.stubGlobal('Notification', undefined)
    vi.stubGlobal('PushManager', undefined)
    vi.stubGlobal('navigator', {
      userAgent,
      standalone,
      serviceWorker: undefined,
    })
    return push
  }

  const subscriptionOf = () =>
    push.subscription && {
      endpoint: push.subscription.endpoint,
      options: {
        applicationServerKey: push.subscription.key.slice().buffer,
      },
      toJSON: () => ({
        endpoint: push.subscription?.endpoint,
        keys: FAKE_KEYS,
      }),
      unsubscribe: async () => {
        push.unsubscribed++
        push.subscription = null
        return true
      },
    }
  const registration = {
    pushManager: {
      getSubscription: async () => subscriptionOf(),
      subscribe: async (options: { applicationServerKey: Uint8Array }) => {
        push.subscription = {
          endpoint: FAKE_ENDPOINT,
          key: options.applicationServerKey,
        }
        return subscriptionOf()
      },
    },
  }
  vi.stubGlobal('Notification', {
    get permission() {
      return push.permission
    },
    requestPermission: async () => {
      push.asked++
      push.permission = push.answer
      return push.answer
    },
  })
  vi.stubGlobal('PushManager', function PushManager() {})
  vi.stubGlobal('navigator', {
    userAgent,
    standalone,
    serviceWorker: {
      register: async (file: string) => {
        push.registered = file
        return registration
      },
      ready: Promise.resolve(registration),
      getRegistration: async () =>
        push.registered || push.subscription ? registration : undefined,
    },
  })
  return push
}
