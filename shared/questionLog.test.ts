import { describe, expect, it } from 'vitest'
import { CONTACT } from './contact'
import { QUESTION_KEEP_DAYS, scrubPersonal } from './questionLog'

describe("keeping Moto's questions (user, 2026-12-13)", () => {
  it('keeps them 30 days', () => {
    expect(QUESTION_KEEP_DAYS).toBe(30)
  })

  it('takes out phone numbers and emails', () => {
    expect(
      scrubPersonal(
        'Call my mom at 205-555-1234 or (205) 555 9876, or 2055551234',
      ),
    ).toBe('Call my mom at [phone] or [phone], or [phone]')
    expect(scrubPersonal('Text 555-1234.')).toBe('Text [phone].')
    // As a phone pastes them, with the country code.
    expect(
      scrubPersonal('+12055551234 or 12055551234 or +1 205-555-1234'),
    ).toBe('[phone] or [phone] or [phone]')
    expect(scrubPersonal('205–555–1234')).toBe('[phone]')
    expect(scrubPersonal('Email me: kid.racer+bmx@example.com please')).toBe(
      'Email me: [email] please',
    )
  })

  it("leaves the track's own number, dates, times and race numbers", () => {
    const fine = `Call ${CONTACT.name} at ${CONTACT.phone}, or Coach Donna at 205-965-0009. Saturday, May 22, 2027 at 9:00 am, plate 1234, $10, 20 inch, the 2026-2027 season, since 1979.`
    expect(scrubPersonal(fine)).toBe(fine)
  })
})
