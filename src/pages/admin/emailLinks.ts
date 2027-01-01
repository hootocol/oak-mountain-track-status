/**
 * Email links to volunteers (user, 2026-12-31: "We need email one at a
 * time or a group").
 */

/**
 * An address for a mailto link, escaped so a `?`, `&` or `#` in it can't
 * end it early. The `@` may stay as it is (RFC 6068), which keeps the
 * links short. Half an emoji, which sign-up now refuses but an older
 * address may hold, becomes "�" rather than breaking the page.
 */
export const address = (email: string) =>
  encodeURIComponent(email.replace(/\p{Cs}/gu, '\ufffd')).replace(/%40/g, '@')

/**
 * Some mail apps cut off a link past about 2,000 characters. One address
 * always gets a link, even the rare one too long to fit alone.
 */
const LONGEST_LINK = 1900

/** One of a group's emails: its link, and who in the group it holds. */
export interface GroupEmail {
  href: string
  /** The first and last it holds, counted from 1. */
  from: number
  to: number
}

/**
 * Emails to these people, in Bcc so no one sees the others' addresses,
 * split so each link is short enough for any mail app to open whole.
 */
export function groupEmails(emails: string[], subject: string): GroupEmail[] {
  const start = `mailto:?subject=${encodeURIComponent(subject)}&bcc=`
  const links: GroupEmail[] = []
  let href = ''
  let from = 1
  emails.forEach((email, i) => {
    const more = address(email)
    if (href !== '' && href.length + 1 + more.length > LONGEST_LINK) {
      links.push({ href, from, to: i })
      href = ''
      from = i + 1
    }
    href += href === '' ? start + more : `,${more}`
  })
  if (href !== '') links.push({ href, from, to: emails.length })
  return links
}
