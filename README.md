# Canton New Life Presbyterian Church (PCA) — Website Prototype

A modern, mobile-friendly, **100% CMS-driven static website** built for **GitHub Pages (`github.io`)** — completely self-contained with zero runtime dependency on WordPress.com.

- **All 693 historical sermons** have been ported from `cantonnewlifepastor.wordpress.com` into individual Markdown files under `content/sermons/`.
- **Authorized church personnel** sign into `/admin` (Sveltia CMS) with **GitHub login** to:
  - Post, edit, or delete **Sermons** using a **WYSIWYG rich-text editor** and 66-book Bible selector
  - Edit the **About / Church Introduction** using a **WYSIWYG rich-text editor** (`content/about.md`)
  - Post **Upcoming Service Announcements** with exact expiration date & time (`data/announcements.json`)
  - Update **Pastor info, contact details, address, and service times** (`data/site-config.json`)
- **Two automated GitHub Actions workflows** keep the site effortless:
  - `.github/workflows/build-sermons-index.yml` automatically rebuilds `data/sermons-index.json` & `data/sermons-search.json` whenever a sermon is added/edited/deleted in `/admin`.
  - `.github/workflows/prune-announcements.yml` runs hourly and **permanently deletes** expired announcements from `data/announcements.json`.

---

## Pages & Features

- **About (`index.html`)**: Dynamically renders the WYSIWYG church introduction (`content/about.md`), denomination, address, Sunday service times, pastor details, embedded Google Map & directions, expiring announcements banner, and 3 newest sermons.
- **Sermons (`sermons.html`)**: Instant client-side filtering across all 693+ sermons powered by `data/sermons-index.json` (~44 KB gzipped) + lazy-loaded full-text search (`data/sermons-search.json`):
  - Multi-keyword full-text search
  - Multi-book Bible filter (Canonical Biblical order or A–Z, Old/New Testament tabs, sermon counts per book)
  - Interactive two-click Calendar Date Range picker (1st click = **From**, 2nd click = **To**)
  - Sort order (Newest First / Oldest First), numbered pagination, and distraction-free Sermon Reader modal (`sermons.html?sermon=<slug>`)
- **Give (`give.html`)**: 100% fee-free online giving via **Zeffy** (configurable URL and optional inline Zeffy iframe embed in `/admin` under **Church, Service & Pastor Info → Online Giving (Zeffy)**), plus in-person/mail giving instructions.
- **Contact (`contact.html`)**: Name, Email/Phone (at least one required), and Message with multi-layer anti-AI/anti-spam protection (dual honeypots, distorted `<canvas>` visual code with zero DOM plaintext, tactile Slide-to-Verify gesture check, silent SHA-256 Proof-of-Work, trusted keystroke & dwell-time checks, cooldown rate limit, and optional Cloudflare Turnstile).
- **Admin Portal (`admin/index.html`)**: Sveltia CMS dashboard secured by GitHub login.

---

## Setting Up Authorized Editing (`/admin` with GitHub Login)

### 1. Restrict Who Can Edit (Authorization)
1. Push this folder to a GitHub repository.
2. Under **Settings → Collaborators**, invite **only** authorized church personnel (e.g., Pastor Larry and designated elders/admins) with **Write** access.
3. Require **Two-Factor Authentication (2FA)** on each authorized GitHub account.
4. *(Recommended)* Under **Settings → Branches**, protect `main`.

> GitHub enforces permissions at the API level — public visitors cannot edit or publish anything through `/admin`.

### 2. Verify `admin/config.yml`
`admin/config.yml` is pre-configured for `cantonnewlife/cantonnewlife.github.io` (`https://cantonnewlife.github.io`):
```yaml
backend:
  name: github
  repo: cantonnewlife/cantonnewlife.github.io
  branch: main
  # Uncomment after deploying the optional Cloudflare OAuth Worker:
  # base_url: https://church-cms-auth.YOUR_SUBDOMAIN.workers.dev
```

### 3. Enable One-Click "Sign in with GitHub" on `https://cantonnewlife.github.io/admin/`
- **Option A — One-Click GitHub OAuth (Recommended for non-technical editors):**
  1. Create a GitHub OAuth App (**Settings → Developer settings → OAuth Apps → New OAuth App**) with Homepage URL `https://cantonnewlife.github.io` and Callback URL `https://<your-worker>.workers.dev/callback`.
  2. Deploy `admin/oauth-worker/worker.js` to a free [Cloudflare Worker](https://workers.cloudflare.com/) and add secrets: `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, and (optionally) `ALLOWED_ORIGIN` (`https://cantonnewlife.github.io`, which is already the default).
  3. Set `base_url` in `admin/config.yml` to your Worker URL.
- **Option B — Direct GitHub Token (Zero extra services):**
  Sveltia CMS also accepts a Fine-Grained GitHub Personal Access Token scoped to this repository's `Contents (Read & Write)` permission.

---

## Automated Workflows & Local Scripts

- **Rebuild sermon search index locally:** `node scripts/build-sermons-index.mjs` *(runs automatically on GitHub Actions whenever `content/sermons/**` changes)*
- **Prune expired announcements locally:** `node scripts/prune-announcements.mjs --dry-run` *(runs automatically every hour on GitHub Actions in `America/New_York` Eastern Time)*

---

## Connecting the Contact Form to Pastor Larry's Email

Edit in `/admin` (**Church Pages & Settings → Church, Service & Pastor Info → Contact Form & Anti-Spam Settings**) or in `data/site-config.json`:
- **Web3Forms (Free, Recommended):** Get a free Access Key at https://web3forms.com/ pointed to Pastor Larry's email, set `provider` to `web3forms`, and paste `web3formsAccessKey`.
- **Formspree:** Create a form at https://formspree.io/, set `provider` to `formspree`, and paste `endpoint`.

---

## Blocking AI Crawlers & Bots

- `robots.txt` explicitly blocks major AI/LLM crawlers (`GPTBot`, `ClaudeBot`, `Google-Extended`, `CCBot`, `Bytespider`, `PerplexityBot`, `Meta-ExternalAgent`, `Applebot-Extended`, etc.) and disallows all crawlers (`User-agent: * / Disallow: /`).
- Every HTML page (including `/admin/index.html`) sets `noindex, nofollow, noarchive, nosnippet, noimageindex, noai, noimageai` and `tdm-reservation: 1`.
- `.well-known/tdmrep.json` + `.nojekyll` declare W3C Text & Data Mining opt-out.
- Phone numbers and emails are absent from raw static HTML and hydrated dynamically at runtime.
- *Optional upgrade:* Routing a custom domain (such as `cantonnewlife.org`) through **Cloudflare's free plan** adds network-level **Block AI Scrapers** and **Bot Fight Mode**.

---

## Deploying to GitHub Pages

1. Push this folder to `https://github.com/cantonnewlife/cantonnewlife.github.io`.
2. Go to **Settings → Pages → Build and deployment**:
   - **Recommended:** Choose **GitHub Actions** (uses `.github/workflows/deploy-public-site.yml`, which strips drafts and future-scheduled sermons before deploying).
   - Or choose **Deploy from a branch** (`main` / `/ (root)`).
3. Verify **Settings → Actions → General → Workflow permissions** allows workflows to commit (`permissions: contents: write` is already declared in the workflows).

---

## Registering & Pointing `cantonnewlife.org` to GitHub Pages

### Step 1: Register (or Manage/Transfer) `cantonnewlife.org`
- **If registering fresh:** Register `cantonnewlife.org` at a reputable registrar with free WHOIS privacy and transparent renewal pricing — **Cloudflare Registrar** (at-cost wholesale pricing, ~$10/yr for `.org`, and pairs directly with free Cloudflare AI bot protection), **Porkbun**, or **Namecheap**.
- **If `cantonnewlife.org` is already registered** (e.g., through WordPress.com Domains or an existing registrar): You do **not** have to register it again — simply sign into the existing registrar's DNS settings (or unlock and transfer the domain to Cloudflare Registrar using the EPP/Auth code if you want to consolidate management and lower annual fees).

### Step 2: Configure DNS Records for GitHub Pages
In your domain's DNS management panel, remove any old `A` / `CNAME` records pointing to WordPress.com, and add the following official GitHub Pages DNS records:

| Type | Name / Host | Value / Target | Purpose |
| :--- | :--- | :--- | :--- |
| `A` | `@` | `185.199.108.153` | Apex domain (`cantonnewlife.org`) |
| `A` | `@` | `185.199.109.153` | Apex domain (`cantonnewlife.org`) |
| `A` | `@` | `185.199.110.153` | Apex domain (`cantonnewlife.org`) |
| `A` | `@` | `185.199.111.153` | Apex domain (`cantonnewlife.org`) |
| `AAAA` *(optional)* | `@` | `2606:50c0:8000::153` | IPv6 for apex domain |
| `AAAA` *(optional)* | `@` | `2606:50c0:8001::153` | IPv6 for apex domain |
| `AAAA` *(optional)* | `@` | `2606:50c0:8002::153` | IPv6 for apex domain |
| `AAAA` *(optional)* | `@` | `2606:50c0:8003::153` | IPv6 for apex domain |
| `CNAME` | `www` | `cantonnewlife.github.io` | Redirects `www.cantonnewlife.org` to `cantonnewlife.org` |

> **Tip if using Cloudflare DNS:** Leave the proxy toggle set to **DNS only (gray cloud)** while completing Step 3 so GitHub can verify DNS and issue your TLS certificate cleanly. Once HTTPS is active, you may turn on **Proxied (orange cloud)** with Cloudflare **SSL/TLS mode = Full (strict)** to enable Cloudflare's free **Block AI Scrapers** and **Bot Fight Mode**.

### Step 3: Attach the Custom Domain in GitHub Pages
1. Open `https://github.com/cantonnewlife/cantonnewlife.github.io/settings/pages`.
2. Under **Custom domain**, enter `cantonnewlife.org` and click **Save**.
   - GitHub automatically creates a `CNAME` file in the repository root (if deploying via GitHub Actions, commit a root `CNAME` file containing `cantonnewlife.org` — `scripts/build-public-site.mjs` copies it into `dist/` automatically).
3. Wait for the **DNS check successful** badge (usually 5–30 minutes, occasionally up to 24 hours for global propagation).
4. Check **Enforce HTTPS** once GitHub finishes provisioning the free Let's Encrypt SSL certificate.
5. *(Recommended)* Verify your domain ownership under **GitHub Account / Org Settings → Pages → Verified domains** so no other GitHub account can claim `cantonnewlife.org`.

### Step 4: Update CMS & OAuth URLs After Switching to `cantonnewlife.org`
Once `https://cantonnewlife.org` is live over HTTPS:
1. In `admin/config.yml`, update `site_url` and `display_url` from `https://cantonnewlife.github.io` to `https://cantonnewlife.org`.
2. In your GitHub OAuth App settings, update **Homepage URL** to `https://cantonnewlife.org`.
3. In your Cloudflare OAuth Worker (`admin/oauth-worker/worker.js`), set the `ALLOWED_ORIGIN` secret to `https://cantonnewlife.org`.

---

## Credits

This website was created with assistance from **Google Gemini**.
