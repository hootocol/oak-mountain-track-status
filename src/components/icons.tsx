import type { ReactNode } from 'react'
import { Sky } from '../../shared/weather'

/** Line icons drawn on a 24-unit grid, in the text's color. Decoration only. */
function Icon({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <svg
      className={className ? `icon ${className}` : 'icon'}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  )
}

export function FlagIcon() {
  return (
    <Icon>
      <path d="M5 21V4h14v9H5" />
      <g fill="currentColor" stroke="none">
        <rect x="5" y="4" width="3.5" height="3" />
        <rect x="12" y="4" width="3.5" height="3" />
        <rect x="8.5" y="7" width="3.5" height="3" />
        <rect x="15.5" y="7" width="3.5" height="3" />
        <rect x="5" y="10" width="3.5" height="3" />
        <rect x="12" y="10" width="3.5" height="3" />
      </g>
    </Icon>
  )
}

export function BikeIcon() {
  return (
    <Icon>
      <circle cx="5.5" cy="16" r="3.5" />
      <circle cx="18.5" cy="16" r="3.5" />
      <path d="M5.5 16h6l4.5-7 2.5 7M11.5 16 8.5 9M7 9h3M15 7h3" />
    </Icon>
  )
}

export function CalendarIcon() {
  return (
    <Icon>
      <rect x="3.5" y="5" width="17" height="15" rx="2" />
      <path d="M8 3v4M16 3v4M3.5 10h17M12 13v5M9.5 15.5h5" />
    </Icon>
  )
}

export function StatusIcon() {
  return (
    <Icon>
      <path d="M3 18c3 0 3-5 6-5s3 5 6 5 3-5 6-5" />
      <circle cx="12" cy="6" r="2.5" />
    </Icon>
  )
}

export function ScheduleIcon() {
  return (
    <Icon>
      <rect x="3.5" y="5" width="17" height="15" rx="2" />
      <path d="M8 3v4M16 3v4M3.5 10h17M8 14h2M14 14h2M8 17h2" />
    </Icon>
  )
}

export function MapIcon() {
  return (
    <Icon>
      <path d="M12 21s-6-6.2-6-11a6 6 0 0 1 12 0c0 4.8-6 11-6 11z" />
      <circle cx="12" cy="10" r="2.5" />
    </Icon>
  )
}

/** Rider points: a podium. */
export function PodiumIcon() {
  return (
    <Icon>
      <path d="M3 20h18M4 20v-6h5v6M9.5 20V9h5v11M15 20v-4h5v4" />
      <path d="M12 3.5l.8 1.6 1.7.2-1.2 1.2.3 1.7-1.6-.8-1.6.8.3-1.7-1.2-1.2 1.7-.2z" />
    </Icon>
  )
}

export function LogIcon() {
  return (
    <Icon>
      <rect x="4" y="4" width="16" height="17" rx="2" />
      <path d="M8 2v4M16 2v4M8 11h8M8 14h8M8 17h5" />
    </Icon>
  )
}

/** The admin's Today tab: the track, right now. */
export function TodayIcon() {
  return (
    <Icon>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="3.5" fill="currentColor" />
    </Icon>
  )
}

export function BellIcon() {
  return (
    <Icon>
      <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" />
      <path d="M10 20.5a2 2 0 0 0 4 0" />
    </Icon>
  )
}

export function CheckIcon() {
  return (
    <Icon>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </Icon>
  )
}

export function DropIcon() {
  return (
    <Icon>
      <path d="M12 3.5s-6 6.6-6 10.8a6 6 0 0 0 12 0c0-4.2-6-10.8-6-10.8z" />
    </Icon>
  )
}

export function WrenchIcon() {
  return (
    <Icon>
      <path d="M14.5 4.2a4.8 4.8 0 0 0-5.9 6.2L3.8 15.2a2 2 0 0 0 2.9 2.9l4.8-4.8a4.8 4.8 0 0 0 6.2-5.9l-2.9 2.9-2.4-.6-.6-2.4z" />
    </Icon>
  )
}

export function SparkleIcon() {
  return (
    <Icon>
      <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" />
      <path d="M19 15l.7 1.8 1.8.7-1.8.7L19 20l-.7-1.8-1.8-.7 1.8-.7z" />
    </Icon>
  )
}

/** A sun behind a cloud: the admin's Forecast tab. */
export function ForecastIcon() {
  return (
    <Icon>
      <path d="M9 3.5v1.5M4.2 5.7l1 1M3 10.5h1.5M13.8 5.7l-1 1" />
      <path d="M6.3 12.4a3.5 3.5 0 1 1 6.3-2.8" />
      <path d="M8 19.5h9a3.5 3.5 0 0 0 .4-7 4.5 4.5 0 0 0-8.6 1.2A3 3 0 0 0 8 19.5z" />
    </Icon>
  )
}

export function QuestionIcon() {
  return (
    <Icon>
      <path d="M5 5h14v10H10l-4 4v-4H5z" />
      <path d="M10 8.5a2 2 0 1 1 2.8 1.8c-.5.3-.8.7-.8 1.2M12 13.5v.01" />
    </Icon>
  )
}

export function FeedbackIcon() {
  return (
    <Icon>
      <path d="M5 5h14v10H10l-4 4v-4H5z" />
      <path d="M9 9h6M9 12h4" />
    </Icon>
  )
}

export function PostIcon() {
  return (
    <Icon>
      <path d="M4 10v4h3l7 4V6L7 10H4z" />
      <path d="M17.5 9.5a3.5 3.5 0 0 1 0 5M7 14l1.5 5h2.5l-1-4.5" />
    </Icon>
  )
}

/** A picture: a frame with a hill and the sun. */
export function PhotoIcon() {
  return (
    <Icon>
      <rect x="3.5" y="5" width="17" height="14" rx="2" />
      <path d="M3.5 16l5-5 4 4 2.5-2.5 5.5 5.5" />
      <circle cx="15.5" cy="9.5" r="1.5" />
    </Icon>
  )
}

/** A camera: its body, lens and the bump on top. */
export function CameraIcon() {
  return (
    <Icon>
      <path d="M4 8.5h3.5L9 6h6l1.5 2.5H20a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9.5a1 1 0 0 1 1-1z" />
      <circle cx="12" cy="13.5" r="3.5" />
    </Icon>
  )
}

const CLOUD = 'M7 18h10a4 4 0 0 0 0-8 5.5 5.5 0 0 0-10.6-.8A4.3 4.3 0 0 0 7 18z'
const RAIN_CLOUD =
  'M7 14h10a4 4 0 0 0 0-8 5.5 5.5 0 0 0-10.6-.8A4.3 4.3 0 0 0 7 14z'

/** A picture of the weather, in color. */
export function SkyIcon({ sky }: { sky: Sky | null }) {
  switch (sky) {
    case Sky.CLEAR:
      return (
        <Icon className="icon--sun">
          <circle cx="12" cy="12" r="4.5" />
          <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4" />
        </Icon>
      )
    case Sky.PARTLY:
      return (
        <Icon className="icon--partly">
          <g className="icon__sun">
            <circle cx="9" cy="9" r="3.5" />
            <path d="M9 2.5v1.5M2.5 9H4M4.4 4.4l1 1M13.6 4.4l-1 1" />
          </g>
          <path
            className="icon__cloud"
            d="M9 20h8a3.5 3.5 0 0 0 0-7 4.8 4.8 0 0 0-9.2-.7A3.7 3.7 0 0 0 9 20z"
          />
        </Icon>
      )
    case Sky.RAIN:
      return (
        <Icon className="icon--rain">
          <path className="icon__cloud" d={RAIN_CLOUD} />
          <path className="icon__drops" d="M9 17l-1 3M13 17l-1 3M17 17l-1 3" />
        </Icon>
      )
    case Sky.STORM:
      return (
        <Icon className="icon--rain">
          <path className="icon__cloud" d={RAIN_CLOUD} />
          <path className="icon__bolt" d="M13 15l-2.5 4h3l-2 4" />
        </Icon>
      )
    case Sky.SNOW:
      return (
        <Icon className="icon--snow">
          <path className="icon__cloud" d={RAIN_CLOUD} />
          <path
            d="M9 18h.01M13 20h.01M17 18h.01M11 22h.01M15 22h.01"
            strokeWidth="2.6"
          />
        </Icon>
      )
    case Sky.FOG:
      return (
        <Icon className="icon--cloudy">
          <path d="M4 10h16M6 14h12M4 18h16" />
        </Icon>
      )
    case Sky.CLOUDY:
      return (
        <Icon className="icon--cloudy">
          <path className="icon__cloud" d={CLOUD} />
        </Icon>
      )
    default:
      // A code Open-Meteo doesn't document: no picture rather than a wrong one.
      return null
  }
}

/** Round arrows: load again. */
export function ReloadIcon() {
  return (
    <Icon>
      <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" />
      <path d="M19.5 4.5v4.2h-4.2" />
    </Icon>
  )
}

/**
 * Round arrows going back: start over (user, 2026-12-17). The other way round
 * from ReloadIcon, so the two never read alike.
 */
export function StartOverIcon() {
  return (
    <Icon>
      <path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3" />
      <path d="M4.5 4.5v4.2h4.2" />
    </Icon>
  )
}

/** An arrow up: send, as in a text app (user, 2026-12-17). */
export function SendIcon() {
  return (
    <Icon>
      <path d="M12 19V5.5M6 11.5l6-6 6 6" />
    </Icon>
  )
}

/** A pencil: change what was written (user, 2026-12-17). */
export function PencilIcon() {
  return (
    <Icon>
      <path d="M15.6 4.9a2.1 2.1 0 0 1 3 3L8.4 18.1l-4 1 1-4z" />
      <path d="M13.8 6.7l3 3" />
    </Icon>
  )
}

export function CloseIcon() {
  return (
    <Icon>
      <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />
    </Icon>
  )
}

/** Safari's page menu, at the left of the address from iOS 26. */
export function SafariMenuIcon() {
  return (
    <Icon>
      <path d="M4 7h16M4 12h16M4 17h10" />
    </Icon>
  )
}

/** The iPhone's Share: a box with an arrow out of its top. */
export function ShareIcon() {
  return (
    <Icon>
      <path d="M12 14V3M8 7l4-4 4 4M8 10H6v11h12V10h-2" />
    </Icon>
  )
}

/** The iPhone's Add to Home Screen: a plus in a rounded square. */
export function AddSquareIcon() {
  return (
    <Icon>
      <rect x="3.5" y="3.5" width="17" height="17" rx="4" />
      <path d="M12 8v8M8 12h8" />
    </Icon>
  )
}

/** The share sheet's More: three dots. */
export function MoreIcon() {
  return (
    <Icon>
      <path d="M6 12h.01M12 12h.01M18 12h.01" strokeWidth="3" />
    </Icon>
  )
}
