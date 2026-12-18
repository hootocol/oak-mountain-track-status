import { CONTACT, PEOPLE } from '../../shared/contact'

export function Contact() {
  return (
    <section className="panel" aria-labelledby="contact-heading">
      <h2 id="contact-heading">Contact</h2>
      {PEOPLE.map((person) => (
        <div className="contact__person" key={person.phone}>
          <div className="contact">
            <span className="contact__badge" aria-hidden="true">
              {person.initials}
            </span>
            <p>
              <strong>{person.name}</strong>
              <br />
              <span className="muted">{person.role}</span>
            </p>
          </div>
          <div className="contact__actions">
            <a className="button" href={person.phoneLink}>
              Call {person.phone}
            </a>
          </div>
        </div>
      ))}
      {CONTACT.facebook && (
        <div className="contact__actions">
          <a className="button" href={CONTACT.facebook}>
            Oak Mountain BMX Track on Facebook
          </a>
        </div>
      )}
    </section>
  )
}
