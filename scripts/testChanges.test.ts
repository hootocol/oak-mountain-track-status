import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  OUTSIDE_TESTS,
  TESTS_SHOWN,
  TestHow,
  WHOLE_FILE,
  stagedTestChanges,
  testChanges,
  testsReport,
} from './testChanges'

// Which of the site's tests a forecast change edited or took away, shown to
// the operator with what it changes (user, 2026-12-14): a test of a rule they
// didn't ask to change shouldn't move.
describe('the tests a change edited or took away', () => {
  const FILE = 'shared/rain.test.ts'
  const before = [
    "import { close } from './rain'",
    '',
    'const at = (n: number) => n * 2',
    '',
    "describe('rain', () => {",
    "  it('closes at 0.2 in', () => {",
    '    expect(close(0.2)).toBe(true)',
    '  })',
    '',
    '  it("keeps Dec 14\'s note", () => {',
    '    expect(note()).toBe(1)',
    '  })',
    '',
    '  it(`dries in a day`, () => {',
    '    expect(dry()).toBe(1)',
    '  })',
    '',
    '  it.each([1, 2])(`counts %s day`, (n: number) => {',
    '    expect(at(n)).toBe(n * 2)',
    '  })',
    '',
    '  test.skipIf(slow)("waits", () => {})',
    '})',
  ].join('\n')
  const changes = (after: string | null, file = FILE) =>
    testChanges(file, before, after)

  it('finds none when every test is as it was, however it is laid out', () => {
    expect(changes(before)).toEqual([])
    expect(changes(before.replace(/ {4}/g, '      '))).toEqual([])
    expect(
      changes(
        before.replace(
          '    expect(close(0.2)).toBe(true)',
          '\n    expect(close(0.2)).toBe(true)\n',
        ),
      ),
    ).toEqual([])
  })

  it('finds a test whose body changed, and one taken away or renamed', () => {
    const after = before
      .replace('expect(close(0.2))', 'expect(close(0.3))')
      .replace('`dries in a day`', '`dries in two days`')
    expect(changes(after)).toEqual([
      { name: 'closes at 0.2 in', how: TestHow.CHANGED },
      { name: 'dries in a day', how: TestHow.REMOVED },
    ])
  })

  it('reads tests in every form: a table of cases, and one run only sometimes', () => {
    expect(changes(before.replace('[1, 2]', '[1]'))).toEqual([
      { name: 'counts %s day', how: TestHow.CHANGED },
    ])
    expect(changes(before.replace('skipIf(slow)', 'skip'))).toEqual([
      { name: 'waits', how: TestHow.CHANGED },
    ])
  })

  it('finds a change to the set-up the tests share, and to a group name', () => {
    expect(changes(before.replace('n * 2\n', 'n * 3\n'))).toEqual([
      { name: OUTSIDE_TESTS, how: TestHow.CHANGED },
    ])
    expect(
      changes(before.replace("describe('rain'", "describe('wet'")),
    ).toEqual([{ name: OUTSIDE_TESTS, how: TestHow.CHANGED }])
  })

  it("doesn't count a test added", () => {
    const after = before.replace(
      '  test.skipIf',
      "  it('counts wind', () => {\n    expect(wind()).toBe(1)\n  })\n\n  test.skipIf",
    )
    expect(changes(after)).toEqual([])
  })

  it('takes every test away when the file is gone', () => {
    expect(changes(null).map(({ how }) => how)).toEqual(
      Array(5).fill(TestHow.REMOVED),
    )
  })

  it("compares a helper file, or one that doesn't read as code, whole", () => {
    const helper = 'src/test/fakeApi.ts'
    expect(testChanges(helper, 'a\n', 'a')).toEqual([])
    expect(testChanges(helper, 'a', 'b')).toEqual([
      { name: WHOLE_FILE, how: TestHow.CHANGED },
    ])
    expect(testChanges(helper, 'a', null)).toEqual([
      { name: WHOLE_FILE, how: TestHow.REMOVED },
    ])
    expect(changes(`${before}\n})`)).toEqual([
      { name: WHOLE_FILE, how: TestHow.CHANGED },
    ])
  })

  it('says which, by file, for the operator, or that none moved', () => {
    expect(testsReport([])).toBe(
      '**Tests changed or taken away:** none: every test that was there is as it was.',
    )
    expect(
      testsReport([{ file: FILE, name: 'closes at 0.2 in', how: 'changed' }]),
    ).toBe(
      [
        '**Tests changed or taken away:** 1. Check each is a rule you asked to change.',
        '',
        `- ${FILE}: "closes at 0.2 in" (changed)`,
      ].join('\n'),
    )
  })

  it('lists at most so many, and says how many more', () => {
    const many = Array.from({ length: TESTS_SHOWN + 3 }, (_, n) => ({
      file: FILE,
      name: `test ${n}`,
      how: TestHow.REMOVED,
    }))
    const report = testsReport(many)
    expect(report.split('\n').filter((l) => l.startsWith('- '))).toHaveLength(
      TESTS_SHOWN,
    )
    expect(report).toContain('…and 3 more.')
  })

  it('reads the change staged in a git repo, against what was committed', () => {
    const repo = mkdtempSync(join(tmpdir(), 'test-changes-'))
    const git = (...args: string[]) =>
      execFileSync('git', args, { cwd: repo, encoding: 'utf8' })
    try {
      git('init', '-q')
      git('config', 'user.email', 'test@example.com')
      git('config', 'user.name', 'test')
      mkdirSync(join(repo, 'shared'))
      mkdirSync(join(repo, 'src', 'test'), { recursive: true })
      writeFileSync(join(repo, FILE), before)
      writeFileSync(join(repo, 'shared', 'gone.test.ts'), "it('a', () => {})")
      writeFileSync(join(repo, 'shared', 'rain.ts'), 'export const a = 1')
      writeFileSync(join(repo, 'src', 'test', 'setup.ts'), 'export {}')
      git('add', '-A')
      git('commit', '-q', '-m', 'before')
      writeFileSync(
        join(repo, FILE),
        before.replace('close(0.2))', 'close(0.3))'),
      )
      writeFileSync(join(repo, 'shared', 'rain.ts'), 'export const a = 2')
      writeFileSync(join(repo, 'src', 'test', 'setup.ts'), 'export const b = 1')
      writeFileSync(join(repo, 'shared', 'new.test.ts'), "it('b', () => {})")
      rmSync(join(repo, 'shared', 'gone.test.ts'))
      git('add', '-A')
      expect(stagedTestChanges(repo)).toEqual([
        { file: 'shared/gone.test.ts', name: 'a', how: TestHow.REMOVED },
        { file: FILE, name: 'closes at 0.2 in', how: TestHow.CHANGED },
        { file: 'src/test/setup.ts', name: WHOLE_FILE, how: TestHow.CHANGED },
      ])
    } finally {
      rmSync(repo, { recursive: true, force: true })
    }
  })
})
