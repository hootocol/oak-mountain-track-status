import { describe, expect, it } from 'vitest'
import { ClosureProblem, type StatusRecord } from '../shared/closures'
import { TrackStatus } from '../shared/track'
import { OpKind, planDelete, planEdit } from './closureEdits'
import { Problem } from './routes/http'

const OPEN = TrackStatus.OPEN
const WET = TrackStatus.CLOSED_WET
const WORK = TrackStatus.CLOSED_TRACK_WORK
const NOW = new Date('2026-12-30T16:00:00.000Z')

const rec = (id: number, status: TrackStatus, changedAt: string) => ({
  id,
  status,
  changedAt,
})

// Open, then wet (set twice), open, then track work still going on.
const LOG: StatusRecord[] = [
  rec(1, OPEN, '2026-12-01T12:00:00.000Z'),
  rec(2, WET, '2026-12-10T12:00:00.000Z'),
  rec(3, WET, '2026-12-11T12:00:00.000Z'),
  rec(4, OPEN, '2026-12-12T12:00:00.000Z'),
  rec(5, WORK, '2026-12-20T12:00:00.000Z'),
  rec(6, WORK, '2026-12-21T12:00:00.000Z'),
]

/** The problem a plan was turned away with. */
function refused(plan: () => unknown): { status: number; message: string } {
  try {
    plan()
  } catch (error) {
    if (error instanceof Problem)
      return { status: error.status, message: error.message }
    throw error
  }
  throw new Error('It was not turned away.')
}

describe('editing a closure (user, 2026-12-30)', () => {
  it("rewrites its first change and the one that reopened, and drops the run's repeats", () => {
    expect(
      planEdit(
        LOG,
        2,
        {
          reason: WORK,
          from: '2026-12-09T15:00:00.000Z',
          to: '2026-12-12T09:00:00.000Z',
        },
        NOW,
      ),
    ).toEqual([
      {
        kind: OpKind.UPDATE,
        id: 2,
        status: WORK,
        changedAt: '2026-12-09T15:00:00.000Z',
      },
      { kind: OpKind.DELETE, id: 3 },
      { kind: OpKind.UPDATE, id: 4, changedAt: '2026-12-12T09:00:00.000Z' },
    ])
  })

  it('keeps a closure still going on going, its later repeats with it', () => {
    expect(
      planEdit(
        LOG,
        5,
        { reason: WET, from: '2026-12-20T18:00:00.000Z', to: null },
        NOW,
      ),
    ).toEqual([
      {
        kind: OpKind.UPDATE,
        id: 5,
        status: WET,
        changedAt: '2026-12-20T18:00:00.000Z',
      },
      { kind: OpKind.UPDATE, id: 6, status: WET },
    ])
    // Moved past a repeat, the repeat goes.
    expect(
      planEdit(
        LOG,
        5,
        { reason: WORK, from: '2026-12-22T12:00:00.000Z', to: null },
        NOW,
      ),
    ).toEqual([
      {
        kind: OpKind.UPDATE,
        id: 5,
        status: WORK,
        changedAt: '2026-12-22T12:00:00.000Z',
      },
      { kind: OpKind.DELETE, id: 6 },
    ])
  })

  it('takes only a closure in the log, by its first change', () => {
    const edit = {
      reason: WET,
      from: '2026-12-10T12:00:00.000Z',
      to: '2026-12-12T12:00:00.000Z',
    }
    for (const id of [3, 4, 99])
      expect(refused(() => planEdit(LOG, id, edit, NOW))).toEqual({
        status: 404,
        message: ClosureProblem.NOT_FOUND,
      })
  })

  it('turns away times that make no sense', () => {
    const edit = (from: unknown, to: unknown, reason: unknown = WET) =>
      refused(() => planEdit(LOG, 2, { reason, from, to }, NOW))
    expect(
      edit('2026-12-10T12:00:00.000Z', '2026-12-12T12:00:00.000Z', OPEN),
    ).toEqual({
      status: 400,
      message: ClosureProblem.REASON,
    })
    // No such day: not read as March 2.
    expect(
      edit('2026-02-30T12:00:00.000Z', '2026-12-12T12:00:00.000Z'),
    ).toEqual({
      status: 400,
      message: ClosureProblem.TIMES,
    })
    expect(edit('not a time', '2026-12-12T12:00:00.000Z')).toEqual({
      status: 400,
      message: ClosureProblem.TIMES,
    })
    // A finished closure needs its end.
    expect(edit('2026-12-10T12:00:00.000Z', null)).toEqual({
      status: 400,
      message: ClosureProblem.TIMES,
    })
    expect(
      edit('2026-12-11T12:00:00.000Z', '2026-12-11T12:00:00.000Z'),
    ).toEqual({
      status: 400,
      message: ClosureProblem.ORDER,
    })
    expect(
      refused(() =>
        planEdit(
          [
            rec(1, WET, '2026-12-10T12:00:00.000Z'),
            rec(2, OPEN, '2026-12-20T12:00:00.000Z'),
          ],
          1,
          {
            reason: WET,
            from: '2026-12-10T12:00:00.000Z',
            to: '2026-12-31T12:00:00.000Z',
          },
          NOW,
        ),
      ),
    ).toEqual({ status: 400, message: ClosureProblem.FUTURE })
    expect(
      refused(() =>
        planEdit(
          LOG,
          5,
          { reason: WORK, from: '2026-12-31T12:00:00.000Z', to: null },
          NOW,
        ),
      ),
    ).toEqual({ status: 400, message: ClosureProblem.FUTURE })
  })

  it("can't reopen a closure still going on: that's the status buttons", () => {
    expect(
      refused(() =>
        planEdit(
          LOG,
          5,
          {
            reason: WORK,
            from: '2026-12-20T12:00:00.000Z',
            to: '2026-12-25T12:00:00.000Z',
          },
          NOW,
        ),
      ),
    ).toEqual({ status: 409, message: ClosureProblem.STILL_CLOSED })
  })

  it('stays between the changes before and after it', () => {
    // Back past the open before it.
    expect(
      refused(() =>
        planEdit(
          LOG,
          2,
          {
            reason: WET,
            from: '2026-12-01T12:00:00.000Z',
            to: '2026-12-12T12:00:00.000Z',
          },
          NOW,
        ),
      ),
    ).toEqual({ status: 409, message: ClosureProblem.OVERLAP })
    // On past the closure after it.
    expect(
      refused(() =>
        planEdit(
          LOG,
          2,
          {
            reason: WET,
            from: '2026-12-10T12:00:00.000Z',
            to: '2026-12-20T12:00:00.000Z',
          },
          NOW,
        ),
      ),
    ).toEqual({ status: 409, message: ClosureProblem.OVERLAP })
    // The very first change has nothing before it.
    expect(
      planEdit(
        [
          rec(7, WET, '2026-12-10T12:00:00.000Z'),
          rec(8, OPEN, '2026-12-12T12:00:00.000Z'),
        ],
        7,
        {
          reason: WET,
          from: '2026-11-01T12:00:00.000Z',
          to: '2026-12-12T12:00:00.000Z',
        },
        NOW,
      ),
    ).toEqual([
      {
        kind: OpKind.UPDATE,
        id: 7,
        status: WET,
        changedAt: '2026-11-01T12:00:00.000Z',
      },
      { kind: OpKind.UPDATE, id: 8, changedAt: '2026-12-12T12:00:00.000Z' },
    ])
  })
})

describe('the repeats around a closure (review, 2026-12-30)', () => {
  it('moves a reopening past the Open set again after it, which goes', () => {
    const log = [
      rec(1, WET, '2026-12-10T12:00:00.000Z'),
      rec(2, OPEN, '2026-12-11T12:00:00.000Z'),
      rec(3, OPEN, '2026-12-11T12:05:00.000Z'),
      rec(4, WORK, '2026-12-20T12:00:00.000Z'),
    ]
    expect(
      planEdit(
        log,
        1,
        {
          reason: WET,
          from: '2026-12-10T12:00:00.000Z',
          to: '2026-12-11T13:00:00.000Z',
        },
        NOW,
      ),
    ).toEqual([
      {
        kind: OpKind.UPDATE,
        id: 1,
        status: WET,
        changedAt: '2026-12-10T12:00:00.000Z',
      },
      { kind: OpKind.UPDATE, id: 2, changedAt: '2026-12-11T13:00:00.000Z' },
      { kind: OpKind.DELETE, id: 3 },
    ])
    // Still not past the change after those.
    expect(
      refused(() =>
        planEdit(
          log,
          1,
          {
            reason: WET,
            from: '2026-12-10T12:00:00.000Z',
            to: '2026-12-20T12:00:00.000Z',
          },
          NOW,
        ),
      ),
    ).toEqual({ status: 409, message: ClosureProblem.OVERLAP })
  })

  it('moves a start back past the Open set again before it, which goes', () => {
    const log = [
      rec(1, OPEN, '2026-12-10T13:55:00.000Z'),
      rec(2, OPEN, '2026-12-10T15:00:00.000Z'),
      rec(3, WET, '2026-12-10T20:00:00.000Z'),
      rec(4, OPEN, '2026-12-11T12:00:00.000Z'),
    ]
    expect(
      planEdit(
        log,
        3,
        {
          reason: WET,
          from: '2026-12-10T14:30:00.000Z',
          to: '2026-12-11T12:00:00.000Z',
        },
        NOW,
      ),
    ).toEqual([
      {
        kind: OpKind.UPDATE,
        id: 3,
        status: WET,
        changedAt: '2026-12-10T14:30:00.000Z',
      },
      { kind: OpKind.UPDATE, id: 4, changedAt: '2026-12-11T12:00:00.000Z' },
      { kind: OpKind.DELETE, id: 2 },
    ])
    // Still not past the first Open.
    expect(
      refused(() =>
        planEdit(
          log,
          3,
          {
            reason: WET,
            from: '2026-12-10T13:55:00.000Z',
            to: '2026-12-11T12:00:00.000Z',
          },
          NOW,
        ),
      ),
    ).toEqual({ status: 409, message: ClosureProblem.OVERLAP })
  })
})

describe('deleting a closure (user, 2026-12-30)', () => {
  it('leaves the track open in its place when it began the log, so the log still begins then', () => {
    expect(
      planDelete(
        [
          rec(1, WET, '2026-12-10T12:00:00.000Z'),
          rec(2, OPEN, '2026-12-12T12:00:00.000Z'),
        ],
        1,
      ),
    ).toEqual([{ kind: OpKind.UPDATE, id: 1, status: OPEN }])
  })

  it('takes all its changes out', () => {
    expect(planDelete(LOG, 2)).toEqual([
      { kind: OpKind.DELETE, id: 2 },
      { kind: OpKind.DELETE, id: 3 },
    ])
  })

  it('leaves the track open in its place when it followed another closure', () => {
    const log = [
      rec(1, WET, '2026-12-10T12:00:00.000Z'),
      rec(2, WORK, '2026-12-11T12:00:00.000Z'),
      rec(3, WORK, '2026-12-11T13:00:00.000Z'),
      rec(4, OPEN, '2026-12-12T12:00:00.000Z'),
    ]
    expect(planDelete(log, 2)).toEqual([
      { kind: OpKind.UPDATE, id: 2, status: OPEN },
      { kind: OpKind.DELETE, id: 3 },
    ])
  })

  it("won't delete the closure still going on, nor one not in the log", () => {
    expect(refused(() => planDelete(LOG, 5))).toEqual({
      status: 409,
      message: ClosureProblem.STILL_CLOSED,
    })
    expect(refused(() => planDelete(LOG, 6))).toEqual({
      status: 404,
      message: ClosureProblem.NOT_FOUND,
    })
  })
})
