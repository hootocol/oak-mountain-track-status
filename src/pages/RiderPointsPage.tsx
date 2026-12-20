import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react'
import {
  KIND_ORDER,
  KIND_WORDS,
  MIN_SEARCH_LETTERS,
  PointsKind,
  ordinal,
  riderClasses,
  SearchQuery,
  searchLetters,
  searchQuery,
  type RiderPoints,
  type RiderSearch,
} from '../../shared/riderPoints'
import { formatTrackDate } from '../../shared/trackTime'
import { api, messageOf } from '../api'
import { useMoves } from '../navigation'

const TOO_SHORT = `Type at least ${MIN_SEARCH_LETTERS} letters of the name.`
const tooShort = (name: string) =>
  name.trim() !== '' && searchLetters(name) < MIN_SEARCH_LETTERS

/** Kinds whose lists have an area: a district or Gold Cup region. */
const HAS_AREA = new Set<PointsKind>([PointsKind.DISTRICT, PointsKind.GOLD_CUP])

/** A search shown, with the name as typed. */
interface Found {
  name: string
  search: RiderSearch
}

/**
 * What's showing, kept with the page's history entry: picking a rider is a
 * step of its own, so Back (the phone's or the page's) goes to the riders
 * found, and Forward to the rider, without asking the site again.
 */
interface Shown {
  found: Found
  /** The rider picked from the riders found, by place in them. */
  picked: number | null
  /** This visit's: a reload, which keeps history entries, asks afresh. */
  visit: string
}

const SHOWN = 'riderPoints'
const VISIT = Math.random().toString(36).slice(2)

/** What this history entry showed, if it was this page's. */
function shownOf(state: unknown): Shown | null {
  const shown = (state as Record<string, unknown> | null)?.[SHOWN] as
    Shown | undefined
  return shown?.visit === VISIT && Array.isArray(shown.found?.search?.riders)
    ? shown
    : null
}

/** Keeps what's showing with the page's history entry, adding one or not. */
function keepShown(
  shown: Omit<Shown, 'visit'>,
  url: string | URL,
  step: boolean,
) {
  const state = {
    ...(window.history.state as object | null),
    [SHOWN]: { ...shown, visit: VISIT },
  }
  if (step) window.history.pushState(state, '', url)
  else window.history.replaceState(state, '', url)
}

/**
 * Any rider's rankings, found by name (D44): every district, Gold Cup, NAG
 * and national place together, easier to read than USA BMX's own pages.
 */
export function RiderPointsPage() {
  // A link here from Moto, while here, looks afresh for the rider it names.
  return <RiderPoints key={useMoves()} />
}

function RiderPoints() {
  const [start] = useState(() => new URLSearchParams(window.location.search))
  // Back or Forward to a search already shown: shown again as it was.
  const [kept] = useState(() => shownOf(window.history.state))
  // A link's name (Moto gives them), looked for as the page opens.
  const linked = start.get(SearchQuery.NAME)?.trim() ?? ''
  const [name, setName] = useState(kept?.found.name ?? linked)
  // A season picked, kept for the next name; none is the newest.
  const [season, setSeason] = useState(start.get(SearchQuery.SEASON))
  const [found, setFound] = useState<Found | null>(kept?.found ?? null)
  const [picked, setPicked] = useState<RiderPoints | null>(
    kept?.picked == null
      ? null
      : (kept.found.search.riders[kept.picked] ?? null),
  )
  const [busy, setBusy] = useState(!kept && linked !== '' && !tooShort(linked))
  const [error, setError] = useState(tooShort(linked) ? TOO_SHORT : null)
  // Only the newest search's answer shows.
  const latest = useRef(0)

  /** Asks for a name; what shows waits for the answer. */
  const look = (trimmed: string, season: string | null) => {
    const mine = ++latest.current
    const newest = () => mine === latest.current
    void api
      .riders(trimmed, season)
      .then(
        (reply) => {
          if (!newest()) return
          const found = { name: trimmed, search: reply }
          setFound(found)
          setPicked(null)
          const url = new URL(window.location.href)
          url.search = searchQuery(trimmed, season).toString()
          keepShown({ found, picked: null }, url, false)
        },
        (e: unknown) => {
          if (newest()) setError(messageOf(e))
        },
      )
      .finally(() => {
        if (newest()) setBusy(false)
      })
  }

  const search = (asked: string, season: string | null) => {
    const trimmed = asked.trim()
    if (trimmed === '') return
    setBusy(true)
    setError(null)
    look(trimmed, season)
  }

  useEffect(() => {
    if (busy) look(linked, season)
    // Gone (Back, Forward or a link): a search still out answers nothing,
    // since the history entry it would write to is another's now.
    return () => {
      // A counter, not a node: the newest value is the one to bump.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      latest.current++
    }
    // Once, for a link that names a rider.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (tooShort(name)) {
      // Whatever was found before isn't what this asks for.
      ++latest.current
      setFound(null)
      setBusy(false)
      setError(TOO_SHORT)
      return
    }
    search(name, season)
  }

  return (
    <div className="page rider-points">
      <h1>Rider points</h1>
      <p>
        Any rider's district, Gold Cup, national age group and national
        rankings, from USA BMX's standings, all in one place.
      </p>
      <form role="search" className="rider-points__search" onSubmit={onSubmit}>
        <label htmlFor="rider-name">Rider's name</label>
        <div className="rider-points__row">
          <input
            id="rider-name"
            type="search"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="off"
            autoCapitalize="words"
            enterKeyHint="search"
          />
          <button type="submit" className="button" disabled={busy}>
            Find
          </button>
        </div>
        {found && found.search.seasons.length > 1 && (
          <label className="rider-points__season">
            Season
            <select
              value={found.search.season}
              onChange={(event) => {
                setSeason(event.target.value)
                search(found.name, event.target.value)
              }}
            >
              {found.search.seasons.map((season) => (
                <option key={season}>{season}</option>
              ))}
            </select>
          </label>
        )}
      </form>
      {error && <p role="alert">{error}</p>}
      {busy && (
        <p className="muted" role="status">
          Looking…
        </p>
      )}
      {found && !busy && (
        <Results
          found={found}
          picked={picked}
          onPick={(rider) => {
            setPicked(rider)
            keepShown(
              { found, picked: found.search.riders.indexOf(rider) },
              window.location.href,
              true,
            )
          }}
        />
      )}
    </div>
  )
}

function Results({
  found: { name, search },
  picked,
  onPick,
}: {
  found: Found
  picked: RiderPoints | null
  onPick: (rider: RiderPoints) => void
}) {
  const { riders, more } = search
  if (riders.length === 0)
    return (
      <p className="rider-points__none" role="status">
        {search.readOn === null
          ? "USA BMX's standings are read each night, and the first read hasn't finished yet. Try again tomorrow."
          : more
            ? 'Too many riders match to show. Type more of the name.'
            : `No rider named “${name}” in USA BMX's ${search.season} standings. Check the spelling, or try just the last name.`}
      </p>
    )
  const shown = picked ?? (riders.length === 1 ? riders[0] : null)
  const moreLine = more && (
    <p className="muted">
      More riders match than are shown. Type more of the name.
    </p>
  )
  if (shown)
    return (
      <>
        {riders.length > 1 && (
          <button
            type="button"
            className="button rider-points__back"
            // The rider's own step undone, as the phone's Back does.
            onClick={() => window.history.back()}
          >
            Back to the {riders.length} riders found
          </button>
        )}
        <RiderCard rider={shown} search={search} />
      </>
    )
  return (
    <>
      <Summary>{riders.length} riders match. Pick one.</Summary>
      {moreLine}
      <ul className="rider-points__picks" aria-label="Riders found">
        {riders.map((rider, n) => (
          <li key={n}>
            <button
              type="button"
              className="rider-points__pick"
              onClick={() => onPick(rider)}
            >
              <span className="rider-points__pick-name">{rider.name}</span>
              {rider.from && (
                <span className="rider-points__pick-from">{rider.from}</span>
              )}
              <span className="rider-points__pick-where">{whereOf(rider)}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}

/** What tells riders with the same name apart: districts, then classes. */
function whereOf(rider: RiderPoints) {
  const areas = [
    ...new Set(
      rider.rankings
        .filter((r) => r.kind === PointsKind.DISTRICT)
        .map((r) => r.area),
    ),
  ]
  const { race, cruiser } = riderClasses(rider.rankings)
  return [...areas, race, cruiser].filter(Boolean).join(', ')
}

/**
 * The riders found, said first: where keyboard and screen reader go on
 * from, coming back from a rider.
 */
function Summary({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLParagraphElement>(null)
  useEffect(() => ref.current?.focus(), [])
  return (
    <p ref={ref} tabIndex={-1} className="rider-points__summary">
      {children}
    </p>
  )
}

function RiderCard({
  rider,
  search,
}: {
  rider: RiderPoints
  search: RiderSearch
}) {
  const id = useId()
  // The rider opened: where keyboard and screen reader go on from.
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus(), [rider])
  const { age, race, cruiser } = riderClasses(rider.rankings)
  const facts: [string, string | null][] = [
    ['From', rider.from],
    ['Age', age],
    ['Class', race],
    ['Cruiser', cruiser],
  ]
  const current =
    search.readOn !== null && search.readOn.startsWith(search.season)
  return (
    <article className="rider-card" aria-labelledby={id}>
      <h2 id={id} ref={heading} tabIndex={-1} className="rider-card__name">
        {rider.name}
      </h2>
      <dl className="rider-card__facts">
        {facts.map(([term, value]) =>
          value === null ? null : (
            <div key={term}>
              <dt>{term}</dt>
              <dd>{value}</dd>
            </div>
          ),
        )}
      </dl>
      {KIND_ORDER.map((kind) => {
        const rankings = rider.rankings.filter((r) => r.kind === kind)
        if (rankings.length === 0) return null
        const area = HAS_AREA.has(kind)
        return (
          <table key={kind} className="rider-card__table">
            <caption>{KIND_WORDS[kind]}</caption>
            <thead>
              <tr>
                {area && <th scope="col">Where</th>}
                <th scope="col">Ranked in</th>
                <th scope="col">Place</th>
                <th scope="col">Points</th>
              </tr>
            </thead>
            <tbody>
              {rankings.map((r) => (
                <tr key={`${r.area}|${r.group}`}>
                  {area && <td>{r.area}</td>}
                  <td>{r.group}</td>
                  <td className="rider-card__place">{ordinal(r.place)}</td>
                  <td className="rider-card__points">
                    {r.points.toLocaleString('en-US')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )
      })}
      <p className="rider-card__source">
        {current
          ? `From USA BMX's ${search.season} standings, as read ${formatTrackDate(search.readOn as string)}.`
          : `From USA BMX's ${search.season} standings.`}
      </p>
    </article>
  )
}
