// Makes the site's key for alerts (D28), a P-256 key as JSON on one line,
// and hands it straight to Cloudflare or .dev.vars: it's a secret, so it is
// never printed and never goes in git. Make it once: a new key stops every
// phone's alerts until it turns them on again.
//
//   Live site:  node scripts/alert-key.mjs        (runs wrangler secret put;
//               sign in with `npx wrangler login` first)
//   Local dev:  node scripts/alert-key.mjs --dev  (sets it in .dev.vars)
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

const pair = await crypto.subtle.generateKey(
  { name: 'ECDSA', namedCurve: 'P-256' },
  true,
  ['sign'],
)
const { kty, crv, x, y, d } = await crypto.subtle.exportKey(
  'jwk',
  pair.privateKey,
)
const key = JSON.stringify({ kty, crv, x, y, d })

if (process.argv.includes('--dev')) {
  const file = '.dev.vars'
  const kept = existsSync(file)
    ? readFileSync(file, 'utf8')
        .split('\n')
        .filter((line) => !line.startsWith('VAPID_KEY='))
        .join('\n')
        .trimEnd()
    : ''
  writeFileSync(file, `${kept}\nVAPID_KEY='${key}'\n`)
  console.log('Set a local alert key in .dev.vars.')
} else {
  // Into wrangler's input, never onto the screen.
  const wrangler = spawn('npx wrangler secret put VAPID_KEY', {
    shell: true,
    stdio: ['pipe', 'inherit', 'inherit'],
  })
  // If wrangler fails to start, its own error says so; never mention the key.
  wrangler.stdin.on('error', () => {})
  wrangler.stdin.end(key)
  wrangler.on('exit', (code) => process.exit(code ?? 1))
}
