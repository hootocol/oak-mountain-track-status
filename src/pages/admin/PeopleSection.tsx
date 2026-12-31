import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import {
  MAX_NAME,
  StaffRole,
  type Person,
  type PersonRole,
} from '../../../shared/people'
import { api, type PeopleList } from '../../api'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { PeopleWords } from './peopleWords'
import type { AdminTools } from './tools'

const ROLE_ORDER: PersonRole[] = [StaffRole.LEAD, StaffRole.ADMIN]

/**
 * The People list (PLAN item 20), for the operator alone: who signs in to
 * the admin and what they see. The operator stays at the top and can't be
 * taken off; everyone else can be changed or removed, which counts on
 * their next tap.
 */
export function PeopleSection({
  tools: { busy, change },
}: {
  tools: Pick<AdminTools, 'busy' | 'change'>
}) {
  const id = useId()
  const [list, setList] = useState<PeopleList | null>(null)
  const [failed, setFailed] = useState(false)
  const [myName, setMyName] = useState('')
  const [draft, setDraft] = useState({
    name: '',
    email: '',
    role: StaffRole.LEAD as PersonRole,
  })
  const [removing, setRemoving] = useState<Person | null>(null)
  const removeButton = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    let live = true
    api.people().then(
      (got) => {
        if (!live) return
        setList(got)
        setMyName(got.you.name ?? '')
      },
      () => {
        if (live) setFailed(true)
      },
    )
    return () => {
      live = false
    }
  }, [])

  if (list === null) {
    return (
      <section className="admin-card people" aria-labelledby={`${id}-title`}>
        <h2 id={`${id}-title`} className="admin-card__title">
          {PeopleWords.TITLE}
        </h2>
        <p className="muted">{failed ? PeopleWords.LOAD_FAILED : 'Loading…'}</p>
      </section>
    )
  }

  const saveName = () =>
    void change(async () => {
      const got = await api.setMyName(myName)
      setList(got)
      setMyName(got.you.name ?? '')
      return { text: PeopleWords.NAME_SAVED }
    })

  const add = (event: FormEvent) => {
    event.preventDefault()
    void change(async () => {
      setList(await api.addPerson(draft))
      const name = draft.name.trim()
      setDraft({ name: '', email: '', role: StaffRole.LEAD })
      return { text: PeopleWords.added(name) }
    })
  }

  const setRole = (person: Person, role: PersonRole) =>
    void change(async () => {
      setList(
        await api.changePerson(person.id, {
          name: person.name,
          email: person.email,
          role,
        }),
      )
      return { text: PeopleWords.changed(person.name) }
    })

  const remove = (person: Person) =>
    void change(async () => {
      setList(await api.removePerson(person.id))
      return { text: PeopleWords.removed(person.name) }
    })

  return (
    <section className="admin-card people" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="admin-card__title">
        {PeopleWords.TITLE}
      </h2>
      <p className="muted">
        {PeopleWords.intro(
          list.others.map((other) => other.name ?? other.email),
        )}
      </p>

      <div className="people__you">
        <p className="people__name">{PeopleWords.YOU}</p>
        <p className="muted">{PeopleWords.YOU_NOTE}</p>
        <label className="people__field">
          {PeopleWords.YOUR_NAME}
          <span className="people__inline">
            <input
              value={myName}
              maxLength={MAX_NAME}
              placeholder={PeopleWords.NAME_HINT}
              onChange={(e) => setMyName(e.target.value)}
            />
            <button
              type="button"
              className="button button--quiet"
              disabled={busy || myName.trim() === (list.you.name ?? '')}
              onClick={saveName}
            >
              {PeopleWords.SAVE}
            </button>
          </span>
        </label>
      </div>

      {list.others.map((other) => {
        const name = other.name ?? other.email
        return (
          <div
            key={other.email}
            className="people__you"
            role="group"
            aria-label={name}
          >
            <p className="people__name">{name}</p>
            {other.name !== null && (
              <p className="muted people__email">{other.email}</p>
            )}
            <p className="muted">{PeopleWords.OTHER_NOTE}</p>
          </div>
        )
      })}

      <ul className="people__list">
        {list.people.map((person) => (
          <li key={person.id} className="people__person">
            <div className="people__inline people__head">
              <div>
                <p className="people__name">{person.name}</p>
                <p className="muted people__email">{person.email}</p>
              </div>
              <button
                type="button"
                className="button button--danger"
                aria-label={PeopleWords.removeOf(person.name)}
                disabled={busy}
                onClick={(e) => {
                  removeButton.current = e.currentTarget
                  setRemoving(person)
                }}
              >
                {PeopleWords.REMOVE}
              </button>
            </div>
            <label className="people__field">
              {PeopleWords.CAN_SEE}
              <select
                aria-label={PeopleWords.roleOf(person.name)}
                value={person.role}
                disabled={busy}
                onChange={(e) => setRole(person, e.target.value as PersonRole)}
              >
                {ROLE_ORDER.map((role) => (
                  <option key={role} value={role}>
                    {PeopleWords.ROLES[role]}
                  </option>
                ))}
              </select>
            </label>
            {person.role === StaffRole.LEAD && (
              <p className="people__races">{PeopleWords.races(person.races)}</p>
            )}
          </li>
        ))}
      </ul>

      <form className="people__add" onSubmit={add}>
        <h3 className="people__add-title">{PeopleWords.ADD_TITLE}</h3>
        <label className="people__field">
          {PeopleWords.NAME}
          <input
            value={draft.name}
            maxLength={MAX_NAME}
            required
            placeholder={PeopleWords.NAME_HINT}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          />
        </label>
        <label className="people__field">
          {PeopleWords.EMAIL}
          <input
            type="email"
            value={draft.email}
            required
            autoComplete="off"
            onChange={(e) => setDraft({ ...draft, email: e.target.value })}
          />
        </label>
        <label className="people__field">
          {PeopleWords.CAN_SEE}
          <select
            value={draft.role}
            onChange={(e) =>
              setDraft({ ...draft, role: e.target.value as PersonRole })
            }
          >
            {ROLE_ORDER.map((role) => (
              <option key={role} value={role}>
                {PeopleWords.ROLES[role]}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="button button--plate" disabled={busy}>
          {PeopleWords.ADD}
        </button>
        <p className="people__cloudflare">{PeopleWords.CLOUDFLARE}</p>
      </form>
      <p className="muted">{PeopleWords.REMOVING}</p>

      {removing && (
        <ConfirmDialog
          title={PeopleWords.askRemove(removing.name)}
          body={PeopleWords.ASK_REMOVE_BODY}
          yes={PeopleWords.REMOVE}
          no={PeopleWords.KEEP}
          onYes={() => {
            const person = removing
            setRemoving(null)
            remove(person)
          }}
          onNo={() => setRemoving(null)}
          returnFocus={removeButton}
        />
      )}
    </section>
  )
}
