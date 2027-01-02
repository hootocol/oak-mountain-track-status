// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { canInstall, installApp, listenForInstall } from './installApp'
import { installOffer } from './test/installOffer'

let stop: () => void = () => {}
afterEach(() => stop())

describe('Chrome\'s own install prompt (user, 2027-01-01: "Both phones")', () => {
  it('offers nothing until Chrome says the site can be installed', async () => {
    stop = listenForInstall()
    expect(canInstall()).toBe(false)
    expect(await installApp()).toBe(false)
  })

  it("shows Chrome's prompt from a tap, and says whether they added it", async () => {
    stop = listenForInstall()
    const offer = installOffer('accepted')
    expect(canInstall()).toBe(true)
    expect(await installApp()).toBe(true)
    expect(offer.prompt).toHaveBeenCalledOnce()
    // A prompt shows once: after it, there's nothing more to offer.
    expect(canInstall()).toBe(false)
  })

  it('says so when they turn it down', async () => {
    stop = listenForInstall()
    installOffer('dismissed')
    expect(await installApp()).toBe(false)
  })

  it("says they didn't add it when Chrome's prompt fails", async () => {
    stop = listenForInstall()
    const offer = installOffer()
    offer.prompt = vi.fn(async () => {
      throw new Error('already shown')
    })
    expect(await installApp()).toBe(false)
  })

  it('leaves Chrome its own way of offering it, for riders', () => {
    stop = listenForInstall()
    expect(installOffer().defaultPrevented).toBe(false)
  })

  it('offers nothing once the app is installed, however it was', () => {
    stop = listenForInstall()
    installOffer()
    window.dispatchEvent(new Event('appinstalled'))
    expect(canInstall()).toBe(false)
  })
})
