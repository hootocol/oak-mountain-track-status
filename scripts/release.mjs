// Every deploy is a release with its own notes (user, 2026-12-13; CLAUDE.md).
// Run by `npm run deploy` before anything is built or deployed: it refuses a
// version already released from another commit, or changes not committed,
// then tags the commit vX.Y.Z and pushes the tag, so every release that goes
// live can be rolled back to. Deploying a tagged commit again (a roll back)
// is allowed.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const fail = (message) => {
  console.error(`\nRelease check: ${message}\n`)
  process.exit(1)
}

const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const releases = readFileSync('shared/releases.ts', 'utf8')
const newest = /version: '(\d+\.\d+\.\d+)'/.exec(releases)?.[1]
if (newest !== version)
  fail(
    `package.json is ${version} but the newest release in shared/releases.ts is ${newest}.`,
  )
const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'))
if (lock.version !== version || lock.packages?.['']?.version !== version)
  fail(`package-lock.json isn't at ${version} too.`)
const tag = `v${version}`
const head = git('rev-parse', 'HEAD')

if (git('status', '--porcelain') !== '')
  fail('commit everything first: a release is a commit.')
let tagged = null
try {
  tagged = execFileSync(
    'git',
    ['rev-parse', '-q', '--verify', `refs/tags/${tag}^{commit}`],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
  ).trim()
} catch {
  // Not released yet.
}
if (tagged !== null && tagged !== head)
  fail(
    `${version} was already released (${tagged.slice(0, 7)}). Add a release to shared/releases.ts, with notes, and set its version in package.json.`,
  )
// Tagged and pushed before it's deployed, so it can always be rolled back to.
if (tagged === null) git('tag', '-a', tag, '-m', `Release ${version}`)
git('push', 'origin', tag)
console.log(`Release ${version}: tagged ${tag} and pushed; deploying.`)
