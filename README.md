# Oak Mountain Track Status

Is the Oak Mountain BMX track open? One page that answers it: the track status, the
races coming up, the weather at the track, and how to find it. The track operator
updates it from an admin page on his phone.

Runs on Cloudflare's free tier: a Worker serves the site and a small API, and the data
lives in a D1 database. See [docs/PLAN.md](docs/PLAN.md) for what it does and why.

## Run it on your computer

```bash
npm install
cp .dev.vars.example .dev.vars   # signs you in to the admin page on localhost
npm run db:migrate:local
npm run dev
```

Open the address Vite prints. The admin page is `/admin`.

## Going live

You need a free Cloudflare account. These are one-time steps.

1. **Sign in from this computer:** `npx wrangler login`.
2. **Create the database:** `npx wrangler d1 create oak-mountain-track-status`. Copy
   the `database_id` it prints into `wrangler.jsonc`, in place of the zeros.
3. **Deploy:** `npm run build`, then `npm run deploy`. This sets up the database
   tables and publishes the site. To deploy on every push
   instead, connect this GitHub repo to the Worker in the Cloudflare dashboard
   (Workers & Pages, the Worker, Settings, Builds) with build command `npm run build`
   and deploy command `npm run deploy`.
4. **The domain, `bmxtrackstatus.com`:** it has to be on your Cloudflare account. If
   it was registered somewhere else, add it in the Cloudflare dashboard (Add a domain)
   and change its nameservers at the registrar to the two Cloudflare gives you.
   Deploying connects it: `wrangler.jsonc` lists `bmxtrackstatus.com` and
   `www.bmxtrackstatus.com` under `routes`.
5. **Admin sign-in (Cloudflare Access):** in Zero Trust, add a self-hosted application
   with the public hostname `bmxtrackstatus.com` and the path `admin`; a path also
   covers everything under it, so the admin API is included. Add
   `www.bmxtrackstatus.com` with the same path too if the dashboard lets you (without
   it, the admin page on www just refuses everyone). Give it a policy that allows
   only your email, signing in with a one-time code. Then:
   - Put the team domain (`https://<team>.cloudflareaccess.com`) and the
     application's AUD tag into `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` in
     `wrangler.jsonc`.
   - Run `npx wrangler secret put ADMIN_EMAILS` and enter your email (several are
     separated by commas). It's a secret so your email stays out of this public repo.
   - Deploy again.

Until step 5 is done, the admin page refuses everyone on the live site.

6. **Rider questions (PLAN D31):** create an API key in the Anthropic Console
   (console.anthropic.com, API keys), and set a monthly spend limit there (Limits).
   Then:
   - Run `npx wrangler secret put ANTHROPIC_API_KEY` and paste the key.
   - Save the current USA BMX rulebook PDF (usabmx.com, Riders, Rulebook) in
     `private/`, which git ignores, and load it:
     `node scripts/load-rulebook.mjs private/2026-rulebook.pdf 2026 --remote`. Do the
     same each year with the new edition.

   Until the key is set, the question box answers "Questions aren't turned on yet."
   For local questions, put `ANTHROPIC_API_KEY=...` in `.dev.vars` and load the
   rulebook with `--local`.

7. **The photo library (PLAN D39):** turn on R2 in the Cloudflare dashboard (R2
   Object Storage). Its first 10 GB are free, and the library stops at 9 GB. Then:
   - Run `npx wrangler r2 bucket create oak-mountain-track-media`.
   - Bind it in `wrangler.jsonc` as `MEDIA`
     (`"r2_buckets": [{ "binding": "MEDIA", "bucket_name": "oak-mountain-track-media" }]`)
     and deploy.

   Until it's bound, the admin page's Photos tab says the library isn't turned on yet.

## Checks

```bash
npm run test:run
npm run lint
npm run build
```
