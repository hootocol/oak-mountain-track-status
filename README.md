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
   tables and publishes the site at a `*.workers.dev` address. To deploy on every push
   instead, connect this GitHub repo to the Worker in the Cloudflare dashboard
   (Workers & Pages, the Worker, Settings, Builds) with build command `npm run build`
   and deploy command `npm run deploy`.
4. **The domain, `bmxtrackstatus.com`:** it has to be on your Cloudflare account. If
   it was registered somewhere else, add it in the Cloudflare dashboard (Add a domain)
   and change its nameservers at the registrar to the two Cloudflare gives you.
   Deploying connects it: `wrangler.jsonc` lists `bmxtrackstatus.com` and
   `www.bmxtrackstatus.com` under `routes`.
5. **Admin sign-in (Cloudflare Access):** in Zero Trust, add a self-hosted application
   for `bmxtrackstatus.com` and `www.bmxtrackstatus.com`, each with two paths,
   `admin` and `admin/*`. Give it a policy that allows
   only your email, signing in with a one-time code. Then:
   - Put the team domain (`https://<team>.cloudflareaccess.com`) and the
     application's AUD tag into `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` in
     `wrangler.jsonc`.
   - Run `npx wrangler secret put ADMIN_EMAILS` and enter your email (several are
     separated by commas). It's a secret so your email stays out of this public repo.
   - Deploy again.
6. **Once the domain works:** add `"workers_dev": false` and `"preview_urls": false`
   to `wrangler.jsonc` and deploy, so the site lives only at your domain.

Until step 5 is done, the admin page refuses everyone on the live site.

## Checks

```bash
npm run test:run
npm run lint
npm run build
```
