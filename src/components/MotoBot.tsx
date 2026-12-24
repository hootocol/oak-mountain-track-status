import { useId } from 'react'
import { santaHatOn } from '../../shared/holidays'
import { useNow } from '../useNow'

const EDGE = '#7d8a91'
const PINE = '#0b241c'
const PLATE = '#ffd23f'
const HAT_RED = '#c8102e'
const HAT_EDGE = '#7a0a1c'

/**
 * A Santa hat on the helmet, flopping over to the right with its pompom
 * (user, 2026-12-23). Up top, clear of the face and the arms.
 */
function SantaHat() {
  return (
    <g data-part="santa-hat">
      <path
        d="M21 12C23 3 37-1.5 49 0.5C58 2 65 7 68.5 15.5C64 11.5 61.5 10.3 59 9.6z"
        fill={HAT_RED}
        stroke={HAT_EDGE}
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <path
        d="M26 4.5Q36 0 47 1.8"
        fill="none"
        stroke="#fff"
        strokeOpacity="0.3"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <rect
        x="17"
        y="8.5"
        width="46"
        height="7.5"
        rx="3.75"
        fill="#fff"
        stroke={EDGE}
        strokeWidth="1"
        transform="rotate(-5 40 12.25)"
      />
      <circle
        cx="69"
        cy="16.5"
        r="4.3"
        fill="#fff"
        stroke={EDGE}
        strokeWidth="1"
      />
    </g>
  )
}

/** One of Moto's arms, from its shoulder, with a round hand. */
function Arm({
  side,
  path,
  hand,
  shell,
}: {
  side: 'left' | 'right'
  path: string
  hand: [number, number]
  shell: string
}) {
  return (
    <g className={`moto-bot__arm moto-bot__arm--${side}`}>
      <path
        d={path}
        fill="none"
        stroke={EDGE}
        strokeWidth="8"
        strokeLinecap="round"
      />
      <path
        d={path}
        fill="none"
        stroke="#e3e8eb"
        strokeWidth="5.4"
        strokeLinecap="round"
      />
      <circle
        cx={hand[0]}
        cy={hand[1]}
        r="4.4"
        fill={shell}
        stroke={EDGE}
        strokeWidth="1.3"
      />
    </g>
  )
}

/**
 * Moto as a little floating robot (user, 2026-12-13): glossy off-white in a
 * BMX helmet, a dark face screen with glowing yellow eyes and smile, and the
 * track's yellow number plate on its chest with Moto's M. Its own character,
 * not a copy of YallBot. The CSS floats it, swings the arms, blinks, turns
 * it by `--turn`, sliding the face that way so it looks 3D, and makes its
 * moves by `data-move` on the button around it. A Santa hat at
 * Christmas.
 */
export function MotoBot() {
  // Its own ids, so two Motos on a page (the corner and the pane) don't clash.
  const id = `moto${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const hat = santaHatOn(useNow())
  const shell = `url(#${id}-shell)`
  return (
    <svg
      className="moto-bot"
      viewBox="0 0 80 80"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <radialGradient id={`${id}-shell`} cx="0.35" cy="0.25" r="0.85">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.5" stopColor="#e8ecee" />
          <stop offset="1" stopColor="#aab5bb" />
        </radialGradient>
        <linearGradient id={`${id}-screen`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#24333a" />
          <stop offset="1" stopColor="#060c0f" />
        </linearGradient>
        <filter id={`${id}-glow`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="1.3" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      {/* The body behind the head. */}
      <path
        d="M28 40H52a5 5 0 0 1 5 5V58a17 17 0 0 1-34 0V45a5 5 0 0 1 5-5z"
        fill={shell}
        stroke={EDGE}
        strokeWidth="1.4"
      />
      {/* The track's number plate, with Moto's M. */}
      <path
        d="M32 51.5Q40 47.5 48 51.5V60a3 3 0 0 1-3 3H35a3 3 0 0 1-3-3z"
        fill={PLATE}
        stroke={PINE}
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <path
        d="M36 60V53.5L40 57.5L44 53.5V60"
        fill="none"
        stroke={PINE}
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* The head: a BMX helmet with a yellow stripe and a peak. */}
      <rect
        data-part="helmet"
        x="15"
        y="4"
        width="50"
        height="40"
        rx="19"
        fill={shell}
        stroke={EDGE}
        strokeWidth="1.4"
      />
      <path
        d="M35.5 4.6Q40 4 44.5 4.6L43.5 13Q40 12.6 36.5 13z"
        fill={PLATE}
        stroke="#b88f00"
        strokeWidth="0.8"
      />
      <path
        d="M18.5 18Q40 9.5 61.5 18L60 21Q40 13.5 20 21z"
        fill="#d4dbde"
        stroke={EDGE}
        strokeWidth="1"
        strokeLinejoin="round"
      />
      {/* A shine on the shell, as on a glossy toy. */}
      <ellipse
        cx="25"
        cy="12.5"
        rx="5"
        ry="2.6"
        fill="#fff"
        fillOpacity="0.85"
        transform="rotate(-28 25 12.5)"
      />
      {hat && <SantaHat />}
      <g className="moto-bot__face">
        <rect
          x="21"
          y="19.5"
          width="38"
          height="21"
          rx="9"
          fill={`url(#${id}-screen)`}
        />
        <path
          d="M25.5 23.5Q30.5 21 37 21"
          fill="none"
          stroke="#fff"
          strokeOpacity="0.22"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <g filter={`url(#${id}-glow)`}>
          <g className="moto-bot__eyes">
            <ellipse cx="32" cy="28.5" rx="3.2" ry="3.9" fill={PLATE} />
            <ellipse cx="48" cy="28.5" rx="3.2" ry="3.9" fill={PLATE} />
          </g>
          <path
            d="M35.5 34.5q4.5 3 9 0"
            fill="none"
            stroke={PLATE}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </g>
      </g>
      {/* The arms in front of the body and head, so a wave never goes
          behind them (user, 2026-12-14). */}
      <Arm
        side="left"
        path="M25 50Q17 53 15 60"
        hand={[14.5, 61.5]}
        shell={shell}
      />
      <Arm
        side="right"
        path="M55 50Q63 53 65 60"
        hand={[65.5, 61.5]}
        shell={shell}
      />
    </svg>
  )
}
