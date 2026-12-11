#!/usr/bin/env node
/**
 * Builds compact static JSON indexes from published Markdown sermons in content/sermons/:
 *   - data/sermons-index.json   (compact metadata + clean excerpts for instant page loads)
 *   - data/sermons-search.json  (deduplicated full-text keyword corpus, lazy-loaded on search)
 *
 * Visibility rules enforced strictly at build time:
 *   1. Sermons with `draft: true` are excluded.
 *   2. Sermons with a future `publishAt` timestamp (America/New_York) are excluded until live.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseChurchTimestamp } from './time-utils.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const SERMONS_DIR = path.join(ROOT, 'content/sermons');
const SITE_CONFIG_PATH = path.join(ROOT, 'data/site-config.json');
const INDEX_OUT = path.join(ROOT, 'data/sermons-index.json');
const SEARCH_OUT = path.join(ROOT, 'data/sermons-search.json');

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'with', 'this', 'from', 'have', 'not', 'but', 'are', 'was',
  'were', 'they', 'their', 'them', 'there', 'then', 'than', 'what', 'when', 'where', 'which',
  'who', 'whom', 'will', 'would', 'could', 'should', 'been', 'being', 'has', 'had', 'does',
  'did', 'doing', 'his', 'her', 'hers', 'him', 'our', 'ours', 'your', 'yours', 'you', 'its',
  'into', 'onto', 'upon', 'over', 'under', 'about', 'after', 'before', 'between', 'through',
  'during', 'above', 'below', 'each', 'more', 'most', 'other', 'some', 'such', 'only', 'own',
  'same', 'very', 'just', 'also', 'here', 'because', 'while', 'even', 'these', 'those', 'all',
  'any', 'both', 'can', 'how', 'may', 'now', 'one', 'out', 'two', 'way', 'well', 'much',
]);

function unquoteYaml(val) {
  const s = String(val ?? '').trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    if (s.startsWith('"')) {
      try {
        return JSON.parse(s);
      } catch {
        return s.slice(1, -1);
      }
    }
    return s.slice(1, -1).replace(/''/g, "'");
  }
  return s;
}

export function normalizePastedText(str) {
  return String(str || '')
    .replace(/\r\n/g, '\n')
    .replace(/\u2028/g, '\n')
    .replace(/\u2029/g, '\n\n')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\u00A0/g, ' ');
}

export function parsePublishTimestamp(value) {
  return parseChurchTimestamp(value, { endOfDay: false });
}

export function parseFrontmatter(content) {
  const normalized = normalizePastedText(content);
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) {
    return { data: {}, body: normalized.trim() };
  }

  const rawYaml = match[1];
  const body = match[2].trim();
  const data = {};
  const lines = rawYaml.split('\n');

  let currentArrayKey = null;

  for (const line of lines) {
    if (!line.trim() || line.trim().startsWith('#')) continue;

    const listMatch = line.match(/^\s*-\s+(.*)$/);
    if (listMatch && currentArrayKey) {
      data[currentArrayKey].push(unquoteYaml(listMatch[1]));
      continue;
    }

    currentArrayKey = null;
    const kvMatch = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!kvMatch) continue;

    const key = kvMatch[1];
    const val = kvMatch[2].trim();

    if (val === '') {
      data[key] = [];
      currentArrayKey = key;
    } else if (val === '[]') {
      data[key] = [];
    } else if (val.startsWith('[') && val.endsWith(']')) {
      const inner = val.slice(1, -1).trim();
      data[key] = inner ? inner.split(',').map((item) => unquoteYaml(item)) : [];
    } else if (val === 'true' || val === 'false') {
      data[key] = val === 'true';
    } else if (/^\d+$/.test(val)) {
      data[key] = Number(val);
    } else {
      data[key] = unquoteYaml(val);
    }
  }

  return { data, body };
}

function markdownToPlainText(md) {
  return normalizePastedText(md)
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/^[-*+]\s+/gm, '')
    .replace(/^\d+\.\s+/gm, '')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractCleanExcerpt(bodyMd, customExcerpt) {
  if (customExcerpt && String(customExcerpt).trim()) {
    return normalizePastedText(customExcerpt).trim();
  }

  const blocks = normalizePastedText(bodyMd)
    .split(/\n{2,}/)
    .map((b) => markdownToPlainText(b))
    .filter(Boolean);

  const meaningful = [];
  for (const text of blocks) {
    if (/^Sermon preached on /i.test(text) && /Copyright/i.test(text)) continue;
    if (/^Unless otherwise noted, quotations are from/i.test(text)) continue;
    meaningful.push(text);
    if (meaningful.join(' ').length > 210) break;
  }

  const joined = meaningful.join(' ').trim() || blocks[0] || '';
  return joined.length > 220 ? `${joined.slice(0, 217).replace(/\s+\S*$/, '')}…` : joined;
}

function buildCompactSearchEntry(title, books, bodyMd) {
  const cleanedBlocks = normalizePastedText(bodyMd)
    .split(/\n{2,}/)
    .map((b) => markdownToPlainText(b))
    .filter((text) => {
      if (!text) return false;
      if (/^Sermon preached on /i.test(text) && /Copyright/i.test(text)) return false;
      if (/^Unless otherwise noted, quotations are from/i.test(text)) return false;
      return true;
    })
    .join(' ');

  const source = `${title} ${books.join(' ')} ${cleanedBlocks}`.toLowerCase();
  const tokens = source.match(/[a-z0-9]+(?:['’-][a-z0-9]+|:[0-9]+(?:-[0-9]+)?)*/g) || [];
  const unique = new Set();
  for (const tok of tokens) {
    const clean = tok.replace(/^['’-]+|['’-]+$/g, '');
    if (clean.length < 2) continue;
    if (clean.length <= 2 && !/\d/.test(clean)) continue;
    if (STOP_WORDS.has(clean)) continue;
    unique.add(clean);
  }
  return Array.from(unique).join(' ');
}

function estimateReadMinutes(plainText) {
  const words = plainText ? plainText.split(/\s+/).length : 0;
  return Math.max(1, Math.round(words / 220));
}

function normalizeDate(rawDate, filename) {
  const str = String(rawDate || '').trim();
  const isoMatch = str.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) return isoMatch[1];

  const fileMatch = filename.match(/^(\d{4}-\d{2}-\d{2})/);
  if (fileMatch) return fileMatch[1];

  return '1970-01-01';
}

function getDefaultPreacher() {
  try {
    const cfg = JSON.parse(fs.readFileSync(SITE_CONFIG_PATH, 'utf8'));
    return String(cfg.pastor?.displayName || '').trim();
  } catch {
    return '';
  }
}

export function buildSermonsData({ sermonsDir = SERMONS_DIR, now = new Date() } = {}) {
  if (!fs.existsSync(sermonsDir)) {
    fs.mkdirSync(sermonsDir, { recursive: true });
  }

  const defaultPreacher = getDefaultPreacher();
  const files = fs
    .readdirSync(sermonsDir)
    .filter((f) => f.endsWith('.md') && !f.startsWith('_'))
    .sort();

  const sermons = [];
  const searchCorpus = {};
  const uniqueBooks = new Set();
  let skippedDrafts = 0;
  let skippedScheduled = 0;

  for (const filename of files) {
    const fullPath = path.join(sermonsDir, filename);
    const raw = fs.readFileSync(fullPath, 'utf8');
    const { data, body } = parseFrontmatter(raw);

    if (data.draft === true) {
      skippedDrafts++;
      continue;
    }

    const publishAtDate = parsePublishTimestamp(data.publishAt);
    if (publishAtDate && now < publishAtDate) {
      skippedScheduled++;
      continue;
    }

    const slug = filename.replace(/\.md$/, '');
    const date = normalizeDate(data.date, filename);
    const title = normalizePastedText(data.title || slug).trim();
    const preacher = normalizePastedText(data.preacher || defaultPreacher).trim();
    const books = Array.isArray(data.books)
      ? Array.from(new Set(data.books.map((b) => (b === 'Psalm' ? 'Psalms' : String(b).trim())).filter(Boolean)))
      : [];

    for (const b of books) uniqueBooks.add(b);

    const plainText = markdownToPlainText(body);
    const excerpt = extractCleanExcerpt(body, data.excerpt);
    const readMins = estimateReadMinutes(plainText);

    const entry = {
      slug,
      title,
      date,
      preacher,
      books,
      excerpt,
      readMins,
    };

    if (publishAtDate) {
      entry.publishAt = publishAtDate.toISOString();
    }

    sermons.push(entry);
    searchCorpus[slug] = buildCompactSearchEntry(title, books, body);
  }

  // Sort reverse chronologically (newest first)
  sermons.sort((a, b) => {
    if (b.date !== a.date) return b.date.localeCompare(a.date);
    return b.slug.localeCompare(a.slug);
  });

  return {
    indexPayload: {
      generatedAt: now.toISOString(),
      total: sermons.length,
      sermons,
    },
    searchCorpus,
    stats: {
      published: sermons.length,
      skippedDrafts,
      skippedScheduled,
      booksCount: uniqueBooks.size,
    },
  };
}

function main() {
  const args = process.argv.slice(2);
  const nowArg = args.find((a) => a.startsWith('--now='));
  const dirArg = args.find((a) => a.startsWith('--dir='));
  const outIndexArg = args.find((a) => a.startsWith('--out-index='));
  const outSearchArg = args.find((a) => a.startsWith('--out-search='));

  const now = nowArg ? new Date(nowArg.slice('--now='.length)) : new Date();
  if (Number.isNaN(now.getTime())) {
    console.error('Invalid --now timestamp.');
    process.exit(1);
  }

  const sermonsDir = dirArg ? path.resolve(dirArg.slice('--dir='.length)) : SERMONS_DIR;
  const indexOut = outIndexArg ? path.resolve(outIndexArg.slice('--out-index='.length)) : INDEX_OUT;
  const searchOut = outSearchArg ? path.resolve(outSearchArg.slice('--out-search='.length)) : SEARCH_OUT;

  const { indexPayload, searchCorpus, stats } = buildSermonsData({ sermonsDir, now });

  fs.mkdirSync(path.dirname(indexOut), { recursive: true });

  // Compare sermon data (excluding generatedAt) so scheduled runs never rewrite on no-op
  let indexChanged = true;
  if (fs.existsSync(indexOut)) {
    try {
      const prev = JSON.parse(fs.readFileSync(indexOut, 'utf8'));
      const prevComparable = JSON.stringify({ total: prev.total, sermons: prev.sermons });
      const nextComparable = JSON.stringify({ total: indexPayload.total, sermons: indexPayload.sermons });
      indexChanged = prevComparable !== nextComparable;
    } catch {
      indexChanged = true;
    }
  }

  const nextSearchJson = JSON.stringify(searchCorpus);
  let searchChanged = true;
  if (fs.existsSync(searchOut)) {
    try {
      searchChanged = fs.readFileSync(searchOut, 'utf8') !== nextSearchJson;
    } catch {
      searchChanged = true;
    }
  }

  if (indexChanged) {
    fs.writeFileSync(indexOut, JSON.stringify(indexPayload), 'utf8');
  }
  if (searchChanged) {
    fs.writeFileSync(searchOut, nextSearchJson, 'utf8');
  }

  const indexKb = (fs.statSync(indexOut).size / 1024).toFixed(1);
  const searchKb = (fs.statSync(searchOut).size / 1024).toFixed(1);
  console.log(
    `Built sermons index: ${stats.published} published (${stats.booksCount} books), ` +
    `${stats.skippedDrafts} draft(s) hidden, ${stats.skippedScheduled} future-scheduled hidden.`
  );
  console.log(`  - ${path.relative(ROOT, indexOut)}: ${indexKb} KB (${indexChanged ? 'updated' : 'unchanged'})`);
  console.log(`  - ${path.relative(ROOT, searchOut)}: ${searchKb} KB (${searchChanged ? 'updated' : 'unchanged'})`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main();
}
