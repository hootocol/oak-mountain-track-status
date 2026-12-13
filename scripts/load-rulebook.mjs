// Loads the USA BMX rulebook into the database, for riders' rules questions
// (PLAN D31). The rulebook is USA BMX's, so it stays out of this public repo:
// keep the PDF in private/ (ignored by git) and load it from there.
//
//   node scripts/load-rulebook.mjs private/2026-rulebook.pdf 2026 --local
//   node scripts/load-rulebook.mjs private/2026-rulebook.pdf 2026 --remote
//
// A PDF is read with pdftotext (it comes with Git for Windows; poppler-utils
// elsewhere); a .txt file is taken as it is. Questions use the newest edition.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const [file, edition, where] = process.argv.slice(2)
if (
  !file ||
  !/^\d{4}$/.test(edition ?? '') ||
  !['--local', '--remote'].includes(where)
) {
  console.error(
    'Usage: node scripts/load-rulebook.mjs <rulebook.pdf|.txt> <year> --local|--remote',
  )
  process.exit(1)
}

const raw = file.toLowerCase().endsWith('.pdf')
  ? execFileSync('pdftotext', ['-enc', 'UTF-8', file, '-'], {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    })
  : readFileSync(file, 'utf8')

// Fewer tokens for the same words: no page breaks, dot leaders or runs of spaces.
const text = raw
  .replace(/\f/g, '\n')
  .replace(/\.{4,}/g, ' ')
  .replace(/[ \t]+/g, ' ')
  .replace(/\n\s*\n+/g, '\n\n')
  .trim()

// D1 takes statements up to 100 KB; parts this size leave room for the SQL.
const PART = 40_000
// Split by letter, not by UTF-16 unit, so no emoji or symbol is cut in two.
const letters = Array.from(text)
const parts = []
for (let at = 0; at < letters.length; at += PART)
  parts.push(letters.slice(at, at + PART).join(''))

const quote = (s) => `'${s.replace(/'/g, "''")}'`
const statements = [
  `DELETE FROM rulebook_part WHERE edition = ${quote(edition)};`,
  ...parts.map(
    (body, i) =>
      `INSERT INTO rulebook_part (edition, part, body) VALUES (${quote(edition)}, ${i + 1}, ${quote(body)});`,
  ),
]
// Text of mostly accented or other non-ASCII letters could pass 100 KB.
const LIMIT_BYTES = 95_000
if (statements.some((s) => Buffer.byteLength(s) > LIMIT_BYTES)) {
  console.error('A part is too big for D1. Make PART smaller and try again.')
  process.exit(1)
}

const dir = mkdtempSync(join(tmpdir(), 'rulebook-'))
const sqlFile = join(dir, 'rulebook.sql')
writeFileSync(sqlFile, statements.join('\n'))
// On Windows npx runs through the shell, where a path with spaces needs quotes.
const windows = process.platform === 'win32'
try {
  execFileSync(
    'npx',
    [
      'wrangler',
      'd1',
      'execute',
      'DB',
      where,
      '--file',
      windows ? `"${sqlFile}"` : sqlFile,
    ],
    { stdio: 'inherit', shell: windows },
  )
} finally {
  rmSync(dir, { recursive: true, force: true })
}
console.log(
  `Loaded the ${edition} rulebook: ${text.split(/\s+/).length} words in ${parts.length} parts.`,
)
