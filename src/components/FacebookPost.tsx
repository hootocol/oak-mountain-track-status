import { useId, useState } from 'react'

const COPIED = 'Copied. Paste it into Facebook.'
const COPY_FAILED = "Couldn't copy. Select the text and copy it."

/** A ready-to-paste post with a copy button (D10). */
export function FacebookPost({
  label,
  copyLabel,
  text,
}: {
  label: string
  copyLabel: string
  text: string
}) {
  const id = useId()
  const [note, setNote] = useState<{ text: string; for: string } | null>(null)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setNote({ text: COPIED, for: text })
    } catch {
      setNote({ text: COPY_FAILED, for: text })
    }
  }
  return (
    <div className="post">
      <label htmlFor={id} className="post__label">
        {label}
      </label>
      <textarea id={id} className="post__text" readOnly value={text} rows={5} />
      <div className="post__actions">
        <button type="button" className="button" onClick={() => void copy()}>
          {copyLabel}
        </button>
        <p role="status" className="muted">
          {note?.for === text ? note.text : ''}
        </p>
      </div>
    </div>
  )
}
