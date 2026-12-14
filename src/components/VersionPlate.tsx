import { RELEASES } from '../../shared/releases'
import { WhatsNewWords } from './whatsNewWords'

const VERSION = RELEASES[0].version

/**
 * The site's version at the very bottom of the footer, as a small number
 * plate (user, 2026-12-14).
 */
export function VersionPlate() {
  return (
    <p className="version-plate">
      <span
        className="version-plate__plate"
        role="img"
        aria-label={WhatsNewWords.VERSION(VERSION)}
      >
        v{VERSION}
      </span>
    </p>
  )
}
