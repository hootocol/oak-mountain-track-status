import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseAst } from 'vite'

/**
 * Which tests a forecast change edited or took away (user, 2026-12-14: a
 * change must "never lose logic that has not been changed"), from each test
 * file before and after it, read as code: every `it(...)`/`test(...)` call in
 * any form (`it.each(...)(...)`, `test.skipIf(...)(...)`, …) by its name,
 * the rest of the file (its set-up, helpers and group names) as one, and test
 * helper files whole. Layout doesn't count. Like the weather cases, it lives
 * outside the folders a forecast change may touch.
 */

export const TestHow = {
  CHANGED: 'changed',
  REMOVED: 'removed or renamed',
} as const
export type TestHow = (typeof TestHow)[keyof typeof TestHow]

export interface TestChange {
  name: string
  how: TestHow
}

/** What the rest of a test file is called in the report. */
export const OUTSIDE_TESTS = 'the set-up shared by its tests'
/** What a test helper file, or a test file that no longer reads, is called. */
export const WHOLE_FILE = 'the whole file'

/** The most tests listed; the rest are counted. */
export const TESTS_SHOWN = 25

const TEST_FILE = /\.test\.tsx?$/
/** Files the tests run with: `src/test/`, `worker/testing/` and the like. */
const HELPER_FILE = /(^|\/)(test|testing)\/[^/]+\.tsx?$/

type Node = { type: string; start: number; end: number } & Record<
  string,
  unknown
>
const isNode = (value: unknown): value is Node =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as Node).type === 'string'

/** `it`, `test`, or a call made from them (`it.each(...)`, `test.skip`). */
function isTestCallee(node: unknown): boolean {
  if (!isNode(node)) return false
  if (node.type === 'Identifier')
    return node.name === 'it' || node.name === 'test'
  if (node.type === 'MemberExpression') return isTestCallee(node.object)
  if (node.type === 'CallExpression') return isTestCallee(node.callee)
  if (node.type === 'TaggedTemplateExpression') return isTestCallee(node.tag)
  return false
}

const squeezed = (text: string) => text.replace(/\s+/g, ' ').trim()

/** Each test's text by name (repeats numbered), and the rest of the file. */
function testsIn(source: string, file: string) {
  const tests = new Map<string, string>()
  const taken: [number, number][] = []
  const visit = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(visit)
    if (!isNode(node)) return
    if (node.type === 'CallExpression' && isTestCallee(node.callee)) {
      const [first] = node.arguments as Node[]
      const named = !first
        ? '(no name)'
        : first.type === 'Literal' && typeof first.value === 'string'
          ? first.value
          : first.type === 'TemplateLiteral'
            ? source.slice(first.start + 1, first.end - 1)
            : source.slice(first.start, first.end)
      let name = squeezed(named)
      for (let n = 2; tests.has(name); n++) name = `${squeezed(named)} (${n})`
      tests.set(name, squeezed(source.slice(node.start, node.end)))
      taken.push([node.start, node.end])
      return
    }
    for (const [key, value] of Object.entries(node))
      if (key !== 'type' && key !== 'start' && key !== 'end') visit(value)
  }
  visit(parseAst(source, { lang: file.endsWith('x') ? 'tsx' : 'ts' }))
  let outside = ''
  let at = 0
  for (const [start, end] of taken) {
    outside += source.slice(at, start)
    at = end
  }
  return { tests, outside: squeezed(outside + source.slice(at)) }
}

/**
 * The tests in a test file's `before` that `after` changed or doesn't have
 * (null: the file is gone), in their order, then its set-up if that changed;
 * tests only added don't count. A helper file, or one that no longer reads
 * as code, is compared whole.
 */
export function testChanges(
  file: string,
  before: string,
  after: string | null,
): TestChange[] {
  const whole = (): TestChange[] =>
    after === null
      ? [{ name: WHOLE_FILE, how: TestHow.REMOVED }]
      : squeezed(before) === squeezed(after)
        ? []
        : [{ name: WHOLE_FILE, how: TestHow.CHANGED }]
  if (!TEST_FILE.test(file)) return whole()
  const was = testsIn(before, file)
  let now: ReturnType<typeof testsIn>
  try {
    now = testsIn(after ?? '', file)
  } catch {
    return whole()
  }
  const changes = [...was.tests].flatMap(([name, text]): TestChange[] => {
    const kept = now.tests.get(name)
    if (kept === undefined) return [{ name, how: TestHow.REMOVED }]
    return kept === text ? [] : [{ name, how: TestHow.CHANGED }]
  })
  if (after !== null && now.outside !== was.outside)
    changes.push({ name: OUTSIDE_TESTS, how: TestHow.CHANGED })
  return changes
}

/**
 * The tests and test helpers the change staged in `cwd`'s git repo edited
 * or took away, against HEAD, by file.
 */
export function stagedTestChanges(cwd: string) {
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 << 20 })
  const files = git(
    'diff',
    '--cached',
    '--name-only',
    '--no-renames',
    '--diff-filter=MD',
    'HEAD',
  )
    .split('\n')
    .filter((file) => TEST_FILE.test(file) || HELPER_FILE.test(file))
  return files.flatMap((file) => {
    const path = join(cwd, file)
    return testChanges(
      file,
      git('show', `HEAD:${file}`),
      existsSync(path) ? readFileSync(path, 'utf8') : null,
    ).map((change) => ({ file, ...change }))
  })
}

/** The tests a change moved, by file, for the operator; markdown. */
export function testsReport(
  changes: readonly (TestChange & { file: string })[],
): string {
  const heading = '**Tests changed or taken away:**'
  if (changes.length === 0)
    return `${heading} none: every test that was there is as it was.`
  const more = changes.length - TESTS_SHOWN
  return [
    `${heading} ${changes.length}. Check each is a rule you asked to change.`,
    '',
    ...changes
      .slice(0, TESTS_SHOWN)
      .map(({ file, name, how }) => `- ${file}: "${name}" (${how})`),
    ...(more > 0 ? ['', `…and ${more} more.`] : []),
  ].join('\n')
}
