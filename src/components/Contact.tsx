import { CONTACT } from '../contact'

export function Contact() {
  return (
    <section className="panel" aria-labelledby="contact-heading">
      <h2 id="contact-heading">Contact</h2>
      <p>
        {CONTACT.name}, {CONTACT.role}
      </p>
      <p>
        <a className="phone" href={CONTACT.phoneLink}>
          {CONTACT.phone}
        </a>
      </p>
      {CONTACT.facebook && (
        <p>
          <a href={CONTACT.facebook}>Oak Mountain BMX Track on Facebook</a>
        </p>
      )}
    </section>
  )
}
