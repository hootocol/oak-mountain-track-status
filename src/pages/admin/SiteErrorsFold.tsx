import { useEffect, useState } from 'react'
import type { SiteError } from '../../../shared/siteErrors'
import { api } from '../../api'
import { Fold } from './Fold'
import { SiteErrorsWords } from './siteErrorsWords'
import type { AdminTools } from './tools'

/**
 * The site's errors, folded to one line in the band at the top of the Today
 * tab (user, 2026-12-16; there alone, not over every tab, 2026-12-17; in the
 * band, 2026-12-20): a read that
 * keeps failing is seen without anyone checking Cloudflare's logs. Loaded
 * when Today shows; the header's reload checks again.
 */
export function SiteErrorsFold({
  tools: { busy, change },
}: {
  tools: Pick<AdminTools, 'busy' | 'change'>
}) {
  const [errors, setErrors] = useState<SiteError[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let live = true
    api.siteErrors().then(
      (loaded) => live && setErrors(loaded.errors),
      () => live && setFailed(true),
    )
    return () => {
      live = false
    }
  }, [])

  const some = errors !== null && errors.length > 0
  // Up to the newest shown (the list is newest first): one since stays.
  const clear = (newest: string) =>
    void change(async () => {
      setErrors((await api.clearSiteErrors(newest)).errors)
      return { text: SiteErrorsWords.CLEARED }
    })

  return (
    <Fold
      className={some ? 'site-errors site-errors--some' : 'site-errors'}
      summary={
        failed
          ? SiteErrorsWords.FAILED
          : errors === null
            ? SiteErrorsWords.LOADING
            : some
              ? SiteErrorsWords.problems(errors.length)
              : SiteErrorsWords.NONE
      }
    >
      {some && (
        <>
          <ul className="site-errors__list">
            {errors.map((error) => (
              <li key={`${error.what} ${error.reason}`}>
                <p>
                  <strong>{error.what}</strong> <span>{error.reason}</span>
                </p>
                <p className="admin-card__note">
                  {SiteErrorsWords.times(error)}
                </p>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="button button--quiet"
            disabled={busy}
            onClick={() => clear(errors[0].lastAt)}
          >
            {SiteErrorsWords.CLEAR}
          </button>
        </>
      )}
    </Fold>
  )
}
