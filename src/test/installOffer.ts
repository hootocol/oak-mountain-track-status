import { vi } from 'vitest'

/** Chrome's offer to install the site, as it sends it to the page. */
export function installOffer(outcome: 'accepted' | 'dismissed' = 'accepted') {
  const event = new Event('beforeinstallprompt') as Event & {
    prompt: () => Promise<void>
    userChoice: Promise<{ outcome: string }>
  }
  event.prompt = vi.fn(async () => {})
  event.userChoice = Promise.resolve({ outcome })
  window.dispatchEvent(event)
  return event
}
