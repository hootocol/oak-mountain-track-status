import { CONTACT } from '../../shared/contact'
import { QUESTION_KEEP_DAYS } from '../../shared/questionLog'
import { FENCE_CLIP_DAYS } from '../../shared/fence'
import { FEEDBACK_KEEP_DAYS } from '../../shared/feedback'
import { FRESH_PHOTO_HOURS } from '../../shared/cameras'
import { TRACK_ADDRESS } from '../../shared/place'
import { CONVERSATION_IDLE_MS } from '../ask'

const IDLE_HOURS = CONVERSATION_IDLE_MS / (60 * 60 * 1000)

/**
 * What the site keeps, and why (user, 2026-12-22): many riders are kids,
 * and COPPA asks a site that keeps a phone's number or address to run
 * itself to say so. Each line here must stay true to what the site does
 * (PLAN D26, D28, D31, D33, D37, D45, D47, D50).
 */
export function PrivacyPage() {
  return (
    <article className="page privacy" aria-labelledby="privacy-heading">
      <h1 id="privacy-heading">Privacy</h1>
      <p>
        Many of our riders are kids, so this site keeps as little as it can
        about anyone. There are no accounts and no ads. Nothing is sold.
      </p>

      <h2>What the site keeps, and why</h2>
      <ul>
        <li>
          <strong>Counting visitors.</strong> The site gives your phone a random
          number, which isn't your name, your phone number or anything about
          you, and your phone sends it with each visit. The site uses it, with
          your internet address and the kind of browser you use, only to count
          visitors and keep daily limits fair. It stores none of them, just a
          code that changes every day and can't be traced back to anyone after
          about a week.
        </li>
        <li>
          <strong>Questions to Moto.</strong> Moto's answers are written by AI
          from Anthropic, so your question, with the conversation so far, is
          sent there. The site keeps questions and answers for{' '}
          {QUESTION_KEEP_DAYS} days to make Moto better. It tries to take out
          phone numbers and emails first. For that day only, it groups the
          questions that came from the same phone, so staff can spot misuse; it
          forgets that when the day ends. Please don't put a name or address in
          a question.
        </li>
        <li>
          <strong>Moto sheet photos.</strong> A moto sheet photo you send goes
          to Anthropic too, to be read. The site doesn't keep the photo; a small
          copy stays in your conversation on your phone. Moto's answers are, and
          they can name riders, from a moto sheet or a points lookup.
        </li>
        <li>
          <strong>Feedback.</strong> Kept for {FEEDBACK_KEEP_DAYS} days so the
          track can act on it, without who sent it. The site tries to take out
          phone numbers and emails.
        </li>
        <li>
          <strong>Alerts.</strong> If you turn alerts on, the site keeps the
          address your phone's alert service gives it, and which alerts you
          picked, so it can send them. Turning alerts off deletes them.
        </li>
        <li>
          <strong>Volunteers.</strong> Volunteers are adults: you need to be 18
          or older to sign up to help at a race or join the volunteer list, and
          a parent signs up a teenager. The site keeps your full name, your
          mobile number, your email address, the jobs you like, the races you
          sign up for, and whether you signed up in the app on an iPhone's or
          iPad's Home Screen. If the same number signs up there and somewhere
          else, staff can move the other sign-up's races to the one made in the
          app and delete the other. Your email is for telling you about workdays
          and when help is needed. Only track staff and race leads see your
          name, number and email, so your race lead can reach you; the site
          shows everyone else only how much help each race has. Your phone keeps
          a random code that tells the site it's you, and once you're on the
          list the site keeps it in a cookie on your phone too, so the app on an
          iPhone's Home Screen knows it's you; the site keeps only a code made
          from it. For new volunteers, the site also keeps a code made from your
          internet address with that day's key, which can't be traced back to
          the address after the day. Cloudflare's check that you're a person
          sees your internet address and browser. "Take me off the volunteer
          list", on the sign-up, deletes your name, number and email. Track
          staff and race leads can do that too, or fix your details; they can
          also put you on a race or take you off one, and your phone is told of
          that if you turned on reminders. If track staff deny a sign-up as fake
          or a duplicate, the site deletes its email and jobs but keeps its name
          and number, so that phone can't sign up again, and nor can the number
          unless a volunteer staff approved has it.
        </li>
        <li>
          <strong>Track cameras.</strong> The track's Blink cameras take photos
          and video, and Blink keeps them. The site shows the latest photo from
          the cameras the track picks: for {FRESH_PHOTO_HOURS} hours by day, and
          overnight from the evening's last one. When someone is at the track
          while fence alerts are on, or staff send a test alert, a camera's
          video clip can be seen on the site for {FENCE_CLIP_DAYS} days. The
          track keeps cameras that show faces, like the gate's, for staff only.
        </li>
        <li>
          <strong>On your phone.</strong> Your phone remembers a few things so
          the site works the way you left it, like whether you've met Moto and
          which updates you've seen. Your conversation with Moto is kept in that
          browser tab until you close it or start a new one, and isn't shown
          again after {IDLE_HOURS} hours.
        </li>
      </ul>

      <h2>Other services</h2>
      <ul>
        <li>
          The site runs on Cloudflare, which, like any web host, sees each
          visit's internet address and browser.
        </li>
        <li>
          Your phone gets the weather from Open-Meteo, a free weather service,
          so Open-Meteo sees your internet address.
        </li>
        <li>
          The Finding the track page shows a Google map, so Google sees your
          internet address when you open that page or swipe toward it, and may
          set its own cookies.
        </li>
      </ul>

      <h2>Who sees it</h2>
      <p>
        Only track staff can see questions and feedback, on the admin page and
        in staff alerts, and volunteers' names and numbers. Everything here is
        used only to run this site.
      </p>

      <h2>Parents</h2>
      <p>
        This site is run by {TRACK_ADDRESS}. Questions about this page? Call{' '}
        {CONTACT.name}, {CONTACT.role}, at{' '}
        <a href={CONTACT.phoneLink}>{CONTACT.phone}</a>.
      </p>

      <p className="muted">Updated December 2026.</p>
    </article>
  )
}
