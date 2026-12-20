import { addDays } from '../../../shared/trackTime'
import { CHANCE_WORDS } from '../../../shared/trackDrying'
import { AdminOutlookWords } from '../../components/outlookWords'
import { AboutThis, AdminSection } from './AdminSection'
import { AdminSectionId } from './sectionKey'
import { ForecastDays } from './ForecastDays'
import type { AdminTools } from './tools'
import type { WeatherCheckState } from './useWeatherCheck'

const WeatherWords = {
  HEADING: 'Track forecast',
  FAILED: "Couldn't load the track forecast.",
  NO_WEATHER: "The weather can't be had just now.",
  NOTE: 'From the rain and temperatures at the park, by your rules of thumb. An estimate: you know the track.',
} as const

/**
 * The Track forecast card (D32, D35): tomorrow's chance and why, the next 7
 * days the operator can set; its alerts are under the bell (user,
 * 2026-12-15). Today's
 * estimate sits under the status buttons instead (user, 2026-12-13), so
 * one place sets the status.
 */
export function WeatherCheck({
  tools,
  weather,
}: {
  tools: AdminTools
  weather: WeatherCheckState
}) {
  const { today } = tools
  const { check, failed } = weather
  const tomorrow = check?.chances.find((c) => c.date === addDays(today, 1))

  const tomorrowWords = tomorrow && `Tomorrow: ${CHANCE_WORDS[tomorrow.chance]}`
  return (
    <AdminSection
      id={AdminSectionId.TRACK_FORECAST}
      title={WeatherWords.HEADING}
      summary={failed ? WeatherWords.FAILED : tomorrowWords}
      defaultOpen
      className="weather-check"
    >
      {failed ? (
        <p className="admin-card__note">{WeatherWords.FAILED}</p>
      ) : (
        check && (
          <>
            {check.chances.length === 0 && (
              <p className="admin-card__note">{WeatherWords.NO_WEATHER}</p>
            )}
            {tomorrow && (
              <div className="weather-check__day">
                <p className="weather-check__chance">{tomorrowWords}</p>
                <p className="admin-card__note">{tomorrow.why}</p>
              </div>
            )}
          </>
        )
      )}
      {/* Set even when the weather can't be read: a work day is still a work day. */}
      <ForecastDays
        tools={tools}
        chances={check?.chances ?? null}
        rainDays={check?.rainDays ?? []}
      />
      {/* One explanation for the card, the days' included. */}
      <AboutThis>
        <p>{WeatherWords.NOTE}</p>
        <p>{AdminOutlookWords.LEAD}</p>
        <p>{AdminOutlookWords.NOTE}</p>
      </AboutThis>
    </AdminSection>
  )
}
