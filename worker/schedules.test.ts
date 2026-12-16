import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { EVERY_MINUTE_CRON } from './schedules'
import { POINTS_DAY_CRON, POINTS_READ_CRON } from './riderPoints'
import { EVENT_READ_CRON } from './usaBmx'

describe('the scheduled runs', () => {
  it("are exactly the schedules wrangler.jsonc lists: a run whose schedule doesn't match does nothing", () => {
    const config = readFileSync(
      join(import.meta.dirname, '../wrangler.jsonc'),
      'utf8',
    )
    const crons = JSON.parse(/"crons":\s*(\[[^\]]*\])/.exec(config)![1])
    expect(crons).toEqual([
      EVERY_MINUTE_CRON,
      EVENT_READ_CRON,
      POINTS_READ_CRON,
      POINTS_DAY_CRON,
    ])
  })
})
