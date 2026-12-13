import { CONTACT } from '../../shared/contact'

const initials = CONTACT.name
  .split(' ')
  .map((word) => word[0])
  .join('')

export function Contact() {
  return (
    <section className="panel" aria-labelledby="contact-heading">
      <h2 id="contact-heading">Contact</h2>
      <div className="contact">
        <span className="contact__badge" aria-hidden="true">
          {initials}
        </span>
        <p>
          <strong>{CONTACT.name}</strong>
          <br />
          <span className="muted">{CONTACT.role}</span>
        </p>
      </div>
      <div className="contact__actions">
        <a className="button" href={CONTACT.phoneLink}>
          Call {CONTACT.phone}
        </a>
        {CONTACT.facebook && (
          <a className="button" href={CONTACT.facebook}>
            Oak Mountain BMX Track on Facebook
          </a>
        )}
      </div>
    </section>
  )
}
