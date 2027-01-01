import { describe, expect, it } from 'vitest'
import { SafariBar, safariBar } from './homeScreen'

const iPhoneSafari = (version: string) =>
  `Mozilla/5.0 (iPhone; CPU iPhone OS ${version.replace('.', '_')} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${version} Mobile/15E148 Safari/604.1`

describe('safariBar', () => {
  it("knows an iPhone's Safari from iOS 26, with Share behind the menu button", () => {
    expect(safariBar(iPhoneSafari('26.2'))).toBe(SafariBar.MENU)
    expect(safariBar(iPhoneSafari('27.0'))).toBe(SafariBar.MENU)
  })

  it('knows an older Safari, with Share in its toolbar', () => {
    expect(safariBar(iPhoneSafari('18.2'))).toBe(SafariBar.SHARE)
    expect(safariBar(iPhoneSafari('16.4'))).toBe(SafariBar.SHARE)
  })

  it('an iPod touch too', () => {
    expect(
      safariBar(iPhoneSafari('18.2').replace('iPhone;', 'iPod touch;')),
    ).toBe(SafariBar.SHARE)
  })

  it("doesn't guess for other browsers on an iPhone, which put Share elsewhere", () => {
    const chrome =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1'
    const firefox =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/133.0 Mobile/15E148 Safari/605.1.15'
    const edge =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 EdgiOS/131.0.2903.87 Mobile/15E148 Safari/605.1.15'
    const duckDuckGo =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 DuckDuckGo/7 Safari/605.1.15'
    const opera =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 OPT/5.0.4 Safari/605.1.15'
    const duckDuckGoNow =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Ddg/17.5 Safari/604.1'
    const uc =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 UCBrowser/13.4.0.1306 Mobile/15E148 Safari/605.1.15'
    const yandex =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 YaBrowser/24.12.0 Mobile/15E148 Safari/604.1'
    const facebook =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/495.0.0.0]'
    for (const agent of [
      chrome,
      firefox,
      edge,
      duckDuckGo,
      duckDuckGoNow,
      uc,
      opera,
      yandex,
      facebook,
    ]) {
      expect(safariBar(agent)).toBeNull()
    }
  })

  it("doesn't guess for an app's own browser, which names no Safari", () => {
    expect(
      safariBar(iPhoneSafari('26.2').replace(' Safari/604.1', '')),
    ).toBeNull()
  })

  it("doesn't guess for an iPad, whose Share sits at the top", () => {
    const iPad =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Safari/605.1.15'
    expect(safariBar(iPad)).toBeNull()
    expect(
      safariBar(
        iPhoneSafari('26.2').replace('iPhone; CPU iPhone', 'iPad; CPU'),
      ),
    ).toBeNull()
  })

  it('nor for Android', () => {
    expect(
      safariBar(
        'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
      ),
    ).toBeNull()
  })
})
