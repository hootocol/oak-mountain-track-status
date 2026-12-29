import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { reducedMotion } from '../reducedMotion'

/** Longest a turn of the wheel takes, smooth. */
const TURN_MS = 1000

/**
 * Everything Moto can answer, on a wheel to flick through (user,
 * 2026-12-29: "one you can flick and it shows the selected one and one
 * above and below like they are on a wheel"). The middle one is chosen;
 * tapping it asks it right away. Tapping the one above or below, or the
 * arrow keys, turns the wheel to it.
 */
export function QuestionWheel({
  label,
  hint,
  questions,
  onAsk,
  start = 0,
}: {
  label: string
  /** How to use it, for a screen reader. */
  hint: string
  questions: readonly string[]
  onAsk: (question: string) => void
  /** The question in the middle to begin with. */
  start?: number
}) {
  const [chosen, setChosen] = useState(start)
  const wheel = useRef<HTMLUListElement>(null)
  const buttons = useRef<(HTMLButtonElement | null)[]>([])
  const settling = useRef(0)
  // The question a key or tap is turning the wheel to, until it gets there:
  // the rows a smooth turn passes aren't chosen (review, 2026-12-29).
  const turning = useRef<number | null>(null)
  const turned = useRef(0)
  const hintId = useId()

  /**
   * A row's height: every row is one height, so the scroll says which is in
   * the middle. Measured exactly: rounded to whole pixels, it drifts down the
   * list (59.5 read as 60, in Chrome).
   */
  const rowHeight = () =>
    buttons.current[0]?.parentElement?.getBoundingClientRect().height ?? 0

  /** Turns the wheel so a question is in the middle. */
  function turnTo(index: number, smooth: boolean) {
    const row = rowHeight()
    wheel.current?.scrollTo?.({
      top: index * row,
      behavior: smooth && !reducedMotion() ? 'smooth' : 'auto',
    })
  }

  // Opens on the question it starts with.
  useEffect(() => {
    turnTo(start, false)
  }, [start])

  useEffect(
    () => () => {
      cancelAnimationFrame(settling.current)
      clearTimeout(turned.current)
    },
    [],
  )

  /** The question in the middle of the wheel as it sits; null before it's laid out. */
  function inMiddle() {
    const row = rowHeight()
    if (row <= 0) return null
    const top = wheel.current?.scrollTop ?? 0
    return Math.min(questions.length - 1, Math.max(0, Math.round(top / row)))
  }

  /** As it's flicked, the question in the middle is the one chosen. */
  function onScroll() {
    cancelAnimationFrame(settling.current)
    settling.current = requestAnimationFrame(() => {
      const index = inMiddle()
      if (index === null) return
      if (turning.current !== null) {
        if (index === turning.current) turning.current = null
        return
      }
      setChosen(index)
    })
  }

  function choose(index: number) {
    const next = Math.min(questions.length - 1, Math.max(0, index))
    setChosen(next)
    turning.current = next
    // If the turn never gets there (cut short by a flick), the one the
    // flick left in the middle is chosen, and flicking chooses again.
    clearTimeout(turned.current)
    turned.current = window.setTimeout(() => {
      if (turning.current === null) return
      turning.current = null
      const index = inMiddle()
      if (index !== null) setChosen(index)
    }, TURN_MS)
    turnTo(next, true)
    buttons.current[next]?.focus({ preventScroll: true })
  }

  function onKeyDown(event: KeyboardEvent) {
    const step: Record<string, number> = {
      ArrowDown: chosen + 1,
      ArrowUp: chosen - 1,
      Home: 0,
      End: questions.length - 1,
    }
    if (!(event.key in step)) return
    event.preventDefault()
    choose(step[event.key])
  }

  return (
    <div className="wheel">
      <p className="sr-only" id={hintId}>
        {hint}
      </p>
      <ul
        ref={wheel}
        className="wheel__list"
        aria-label={label}
        aria-describedby={hintId}
        onScroll={onScroll}
        onKeyDown={onKeyDown}
      >
        {questions.map((question, index) => {
          const place = index - chosen
          return (
            <li
              key={question}
              className="wheel__row"
              data-place={Math.max(-2, Math.min(2, place))}
            >
              <button
                ref={(button) => {
                  buttons.current[index] = button
                }}
                type="button"
                className="wheel__question"
                tabIndex={place === 0 ? 0 : -1}
                aria-current={place === 0 || undefined}
                onClick={() => (place === 0 ? onAsk(question) : choose(index))}
              >
                {question}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
