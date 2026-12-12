import { CONTACT } from '../contact'

export function Contact() {
  return (
    <section className="panel" aria-labelledby="contact-heading">
      <h2 id="contact-heading">Contact</h2>
      <p>
        {CONTACT.name}, {CONTACT.role}
      </p>
      <div className="contact__actions">
        <a className="button button--big" href={CONTACT.phoneLink}>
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
