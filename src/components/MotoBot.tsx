/**
 * Moto as a little floating figure (user, 2026-12-13): the yellow number-plate
 * face, with depth and arms. The CSS floats it, swings the arms, blinks, and
 * turns it by `--turn`, shifting the face and its edge apart so it looks 3D.
 */
export function MotoBot() {
  return (
    <svg
      className="moto-bot"
      viewBox="0 0 80 80"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="moto-bot-plate" x1="0" y1="0" x2="0.35" y2="1">
          <stop offset="0" stopColor="#ffe68a" />
          <stop offset="0.55" stopColor="#ffd23f" />
          <stop offset="1" stopColor="#f0b417" />
        </linearGradient>
        <radialGradient id="moto-bot-glove" cx="0.35" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#fff" />
          <stop offset="1" stopColor="#d5e2dc" />
        </radialGradient>
      </defs>
      {/* The arms, behind the plate: light, edged dark, so they show on the
          dark band and on white alike; white gloves at the ends. */}
      <g className="moto-bot__arm moto-bot__arm--left">
        <path
          d="M22 41Q12 43 9.5 51"
          fill="none"
          stroke="#0b241c"
          strokeWidth="7"
          strokeLinecap="round"
        />
        <path
          d="M22 41Q12 43 9.5 51"
          fill="none"
          stroke="#e3eee8"
          strokeWidth="3.4"
          strokeLinecap="round"
        />
        <circle
          cx="9"
          cy="54"
          r="5"
          fill="url(#moto-bot-glove)"
          stroke="#0b241c"
          strokeWidth="2.2"
        />
      </g>
      <g className="moto-bot__arm moto-bot__arm--right">
        <path
          d="M58 41Q68 43 70.5 51"
          fill="none"
          stroke="#0b241c"
          strokeWidth="7"
          strokeLinecap="round"
        />
        <path
          d="M58 41Q68 43 70.5 51"
          fill="none"
          stroke="#e3eee8"
          strokeWidth="3.4"
          strokeLinecap="round"
        />
        <circle
          cx="71"
          cy="54"
          r="5"
          fill="url(#moto-bot-glove)"
          stroke="#0b241c"
          strokeWidth="2.2"
        />
      </g>
      <g className="moto-bot__body">
        {/* Its edge, showing below and to the side it turns away from. */}
        <path
          className="moto-bot__side"
          d="M19 27Q40 13 61 27V58a8 8 0 0 1-8 8H27a8 8 0 0 1-8-8z"
          fill="#c98f0a"
          stroke="#0b241c"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <path
          d="M19 23Q40 9 61 23V54a8 8 0 0 1-8 8H27a8 8 0 0 1-8-8z"
          fill="url(#moto-bot-plate)"
          stroke="#0b241c"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <g className="moto-bot__face">
          {/* A shine across the top, as on a glossy plate. */}
          <path
            d="M25 24.5Q34 18.5 45 17.5"
            fill="none"
            stroke="#fff"
            strokeOpacity="0.7"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <ellipse
            cx="27.5"
            cy="45"
            rx="3.4"
            ry="2.2"
            fill="#f28c3a"
            fillOpacity="0.4"
          />
          <ellipse
            cx="52.5"
            cy="45"
            rx="3.4"
            ry="2.2"
            fill="#f28c3a"
            fillOpacity="0.4"
          />
          <g className="moto-bot__eyes">
            <ellipse cx="32" cy="37" rx="3.3" ry="4.2" fill="#0b241c" />
            <ellipse cx="48" cy="37" rx="3.3" ry="4.2" fill="#0b241c" />
            <circle cx="33.2" cy="35.4" r="1.2" fill="#fff" />
            <circle cx="49.2" cy="35.4" r="1.2" fill="#fff" />
          </g>
          <path
            d="M33 46.5q7 6.5 14 0"
            fill="none"
            stroke="#0b241c"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
        </g>
      </g>
    </svg>
  )
}
