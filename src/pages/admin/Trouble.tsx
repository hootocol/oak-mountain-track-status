import { reloadPage } from '../../appUpdate'
import { AdminWords } from './adminWords'
import type { Problem } from './tools'

export function Trouble({ problem }: { problem: Problem }) {
  return (
    <div role="alert" className="message message--problem">
      <p>{problem.text}</p>
      {problem.reload && (
        <button type="button" className="button" onClick={reloadPage}>
          {AdminWords.RELOAD_PAGE}
        </button>
      )}
    </div>
  )
}
