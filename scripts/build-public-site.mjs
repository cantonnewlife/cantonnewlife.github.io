#!/usr/bin/env node
/**
 * Builds a clean, publish-safe `dist/` directory from the source repository.
 *
 * Security & Privacy guarantees for dist/:
 *   - Draft sermons (`draft: true`) are NEVER copied into dist/
 *   - Future-scheduled sermons (`publishAt > now`) are NEVER copied into dist/
 *   - Expired announcements (`expiresAt <= now`) are NEVER included in dist/data/announcements.json
 *   - Server/helper scripts (scripts/, admin/oauth-worker/, .github/) are excluded
 *
 * Works seamlessly with:
 *   1. Cloudflare Pages connected directly to a PRIVATE GitHub repo (Build: `node scripts/build-public-site.mjs`, Output: `dist`)
 *   2. GitHub Pages via GitHub Actions (`.github/workflows/deploy-public-site.yml`)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSermonsData } from './build-sermons-index.mjs';
import { parseExpiration } from './prune-announcements.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

function copyRecursive(src, dest, skipNames = new Set()) {
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      if (skipNames.has(entry)) continue;
      copyRecursive(path.join(src, entry), path.join(dest, entry), skipNames);
    }
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

function main() {
  const args = process.argv.slice(2);
  const nowArg = args.find((a) => a.startsWith('--now='));
  const now = nowArg ? new Date(nowArg.slice('--now='.length)) : new Date();

  if (Number.isNaN(now.getTime())) {
    console.error('Invalid --now timestamp.');
    process.exit(1);
  }

  // Clean output directory
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });

  // 1. Copy static root files (including CNAME if configured for cantonnewlife.org)
  const rootFiles = ['index.html', 'sermons.html', 'give.html', 'contact.html', 'robots.txt', '.nojekyll', 'CNAME'];
  for (const file of rootFiles) {
    const src = path.join(ROOT, file);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(DIST, file));
    }
  }

  // 2. Copy static asset/code directories (skip oauth-worker server code)
  copyRecursive(path.join(ROOT, 'css'), path.join(DIST, 'css'));
  copyRecursive(path.join(ROOT, 'js'), path.join(DIST, 'js'));
  copyRecursive(path.join(ROOT, 'assets'), path.join(DIST, 'assets'));
  copyRecursive(path.join(ROOT, '.well-known'), path.join(DIST, '.well-known'));
  copyRecursive(path.join(ROOT, 'admin'), path.join(DIST, 'admin'), new Set(['oauth-worker']));

  // 3. Copy About Markdown
  fs.mkdirSync(path.join(DIST, 'content/sermons'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'content/about.md'), path.join(DIST, 'content/about.md'));

  // 4. Copy site-config.json
  fs.mkdirSync(path.join(DIST, 'data'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'data/site-config.json'), path.join(DIST, 'data/site-config.json'));

  // 5. Filter expired announcements before writing dist/data/announcements.json
  const rawAnn = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/announcements.json'), 'utf8'));
  const keptAnnouncements = (rawAnn.announcements || []).filter((item) => {
    const exp = parseExpiration(item?.expiresAt);
    return !(exp && now >= exp);
  });
  fs.writeFileSync(
    path.join(DIST, 'data/announcements.json'),
    `${JSON.stringify({ announcements: keptAnnouncements }, null, 2)}\n`,
    'utf8'
  );

  // 6. Build sermons index & copy ONLY published (non-draft, non-future) sermon Markdown files
  const { indexPayload, searchCorpus, stats } = buildSermonsData({
    sermonsDir: path.join(ROOT, 'content/sermons'),
    now,
  });

  for (const sermon of indexPayload.sermons) {
    const relPath = `content/sermons/${sermon.slug}.md`;
    fs.copyFileSync(path.join(ROOT, relPath), path.join(DIST, relPath));
  }

  fs.writeFileSync(path.join(DIST, 'data/sermons-index.json'), JSON.stringify(indexPayload), 'utf8');
  fs.writeFileSync(path.join(DIST, 'data/sermons-search.json'), JSON.stringify(searchCorpus), 'utf8');

  console.log(`Built publish-safe dist/ at ${now.toISOString()}:`);
  console.log(`  - Published sermons copied: ${stats.published}`);
  console.log(`  - Drafts omitted from dist/: ${stats.skippedDrafts}`);
  console.log(`  - Future-scheduled omitted from dist/: ${stats.skippedScheduled}`);
  console.log(`  - Active/upcoming announcements: ${keptAnnouncements.length}`);
}

main();
