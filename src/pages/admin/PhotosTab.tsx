import { useEffect, useId, useState } from 'react'
import {
  MAX_DESCRIPTION,
  MEDIA_ACCEPT,
  MediaKind,
  libraryWords,
  mediaFilePath,
  sizeWords,
  uploadProblem,
  type MediaItem,
} from '../../../shared/media'
import { api, messageOf } from '../../api'
import { PhotosTabWords } from './photosTabWords'

const Card = {
  IDLE: 'idle',
  SAVING: 'saving',
  SAVED: 'saved',
  ASKING: 'asking',
  REMOVING: 'removing',
} as const
type Card = (typeof Card)[keyof typeof Card]

/** One photo or video: what's in it, in the operator's words, and Delete. */
function MediaCard({
  item,
  onSaved,
  onRemoved,
}: {
  item: MediaItem
  onSaved: (item: MediaItem) => void
  onRemoved: (id: number) => void
}) {
  const [draft, setDraft] = useState(item.description)
  const [card, setCard] = useState<Card>(Card.IDLE)
  const [problem, setProblem] = useState<string | null>(null)
  const fieldId = useId()
  const src = mediaFilePath(item.id)
  const name = item.description || item.fileName || ''
  const busy = card === Card.SAVING || card === Card.REMOVING

  async function save() {
    setCard(Card.SAVING)
    setProblem(null)
    try {
      const { item: saved } = await api.describeMedia(item.id, draft)
      onSaved(saved)
      setDraft(saved.description)
      setCard(Card.SAVED)
    } catch (e) {
      setProblem(messageOf(e))
      setCard(Card.IDLE)
    }
  }

  async function remove() {
    setCard(Card.REMOVING)
    setProblem(null)
    try {
      await api.removeMedia(item.id)
      onRemoved(item.id)
    } catch (e) {
      setProblem(messageOf(e))
      setCard(Card.IDLE)
    }
  }

  return (
    <article className="library__item">
      {item.kind === MediaKind.VIDEO ? (
        <video
          className="library__media"
          src={src}
          controls
          playsInline
          preload="metadata"
          aria-label={name || 'Video'}
        />
      ) : (
        <img
          className="library__media"
          src={src}
          loading="lazy"
          alt={name || 'Photo'}
        />
      )}
      <p className="library__meta">
        {[item.fileName, sizeWords(item.bytes)].filter(Boolean).join(', ')}
      </p>
      <label htmlFor={fieldId} className="library__label">
        {PhotosTabWords.WHATS_IN_IT}
      </label>
      <textarea
        id={fieldId}
        className="admin-textarea"
        rows={2}
        maxLength={MAX_DESCRIPTION}
        placeholder={PhotosTabWords.WHATS_IN_IT_HINT}
        value={draft}
        readOnly={busy}
        onChange={(e) => {
          setDraft(e.target.value)
          if (card === Card.SAVED) setCard(Card.IDLE)
        }}
      />
      <div className="library__actions">
        <button
          type="button"
          className="button button--quiet"
          disabled={busy || draft.trim() === item.description}
          onClick={() => void save()}
        >
          {PhotosTabWords.SAVE}
        </button>
        {card === Card.ASKING || card === Card.REMOVING ? (
          <>
            <button
              type="button"
              className="button library__delete"
              disabled={busy}
              onClick={() => void remove()}
            >
              {PhotosTabWords.DELETE_FOR_GOOD}
            </button>
            <button
              type="button"
              className="button button--quiet"
              disabled={busy}
              onClick={() => setCard(Card.IDLE)}
            >
              {PhotosTabWords.KEEP}
            </button>
          </>
        ) : (
          <button
            type="button"
            className="button button--quiet"
            disabled={busy}
            onClick={() => setCard(Card.ASKING)}
          >
            {PhotosTabWords.DELETE}
          </button>
        )}
      </div>
      <p role="status" className="library__said">
        {card === Card.SAVED ? PhotosTabWords.SAVED : ''}
      </p>
      {problem && <p className="library__problem">{problem}</p>}
    </article>
  )
}

/**
 * The photo library (D39): the operator's photos and clips of the track, for
 * the track's posts.
 */
export function PhotosTab() {
  const [items, setItems] = useState<MediaItem[] | null>(null)
  const [loadProblem, setLoadProblem] = useState<string | null>(null)
  const [adding, setAdding] = useState<string | null>(null)
  const [added, setAdded] = useState<string | null>(null)
  const [refused, setRefused] = useState<string[]>([])
  const headingId = useId()
  const addId = useId()

  useEffect(() => {
    let current = true
    api.media().then(
      (library) => current && setItems(library.items),
      (e) => current && setLoadProblem(messageOf(e)),
    )
    return () => {
      current = false
    }
  }, [])

  /** Adds each file in turn, saying which it couldn't take and why. */
  async function add(files: File[]) {
    setAdded(null)
    setRefused([])
    const problems: string[] = []
    let count = 0
    for (const [i, file] of files.entries()) {
      const problem = uploadProblem(file.type, file.size)
      if (problem) {
        problems.push(`${file.name}: ${problem}`)
        continue
      }
      setAdding(PhotosTabWords.ADDING(i + 1, files.length, file.name))
      try {
        const { item } = await api.addMedia(file)
        count += 1
        setItems((shown) => [item, ...(shown ?? [])])
      } catch (e) {
        problems.push(`${file.name}: ${messageOf(e)}`)
      }
    }
    setAdding(null)
    setRefused(problems)
    if (count > 0) setAdded(PhotosTabWords.ADDED(count))
  }

  const holds = (items ?? []).reduce(
    (sum, item) => ({
      photos: sum.photos + (item.kind === MediaKind.PHOTO ? 1 : 0),
      videos: sum.videos + (item.kind === MediaKind.VIDEO ? 1 : 0),
      bytes: sum.bytes + item.bytes,
    }),
    { photos: 0, videos: 0, bytes: 0 },
  )

  return (
    <section className="panel library" aria-labelledby={headingId}>
      <h2 id={headingId}>{PhotosTabWords.HEADING}</h2>
      {loadProblem ? (
        <p className="admin-card__note">{loadProblem}</p>
      ) : items === null ? (
        <p className="admin-card__note">{PhotosTabWords.LOADING}</p>
      ) : (
        <>
          <p className="admin-card__note">{PhotosTabWords.ABOUT}</p>
          <p className="admin-card__note">{PhotosTabWords.KIDS}</p>
          <div className="library__add">
            <input
              id={addId}
              type="file"
              className="sr-only"
              accept={MEDIA_ACCEPT}
              multiple
              disabled={adding !== null}
              onChange={(e) => {
                const files = [...(e.target.files ?? [])]
                e.target.value = ''
                if (files.length > 0) void add(files)
              }}
            />
            <label htmlFor={addId} className="button button--plate">
              {PhotosTabWords.ADD}
            </label>
          </div>
          <p role="status" className="library__said">
            {adding ?? added ?? ''}
          </p>
          {refused.length > 0 && (
            <ul className="library__refused">
              {refused.map((problem, i) => (
                <li key={i} className="library__problem">
                  {problem}
                </li>
              ))}
            </ul>
          )}
          <p className="admin-card__note">{libraryWords(holds)}</p>
          {items.length === 0 ? (
            <p className="admin-card__note">{PhotosTabWords.NONE}</p>
          ) : (
            <div className="library__grid">
              {items.map((item) => (
                <MediaCard
                  key={item.id}
                  item={item}
                  onSaved={(saved) =>
                    setItems((shown) =>
                      (shown ?? []).map((i) => (i.id === saved.id ? saved : i)),
                    )
                  }
                  onRemoved={(id) =>
                    setItems((shown) =>
                      (shown ?? []).filter((i) => i.id !== id),
                    )
                  }
                />
              ))}
            </div>
          )}
        </>
      )}
    </section>
  )
}
