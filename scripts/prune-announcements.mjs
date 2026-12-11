#!/usr/bin/env node
/**
 * Automatically deletes obsolete announcements from data/announcements.json
 * once their expiresAt timestamp (evaluated in America/New_York) has passed.
 *
 * Usage:
 *   node scripts/prune-announcements.mjs
 *   node scripts/prune-announcements.mjs --dry-run
 *   node scripts/prune-announcements.mjs --now=2026-12-26T12:00:00-05:00 --dry-run
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseChurchTimestamp } from './time-utils.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_FILE = path.resolve(__dirname, '../data/announcements.json');

export function parseExpiration(value) {
  return parseChurchTimestamp(value, { endOfDay: true });
}

function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const nowArg = args.find((a) => a.startsWith('--now='));
  const fileArg = args.find((a) => a.startsWith('--file='));

  const targetFile = fileArg ? path.resolve(fileArg.slice('--file='.length)) : DEFAULT_FILE;
  const now = nowArg ? new Date(nowArg.slice('--now='.length)) : new Date();

  if (Number.isNaN(now.getTime())) {
    console.error('Invalid --now timestamp provided.');
    process.exit(1);
  }

  if (!fs.existsSync(targetFile)) {
    console.error(`File not found: ${targetFile}`);
    process.exit(1);
  }

  const raw = fs.readFileSync(targetFile, 'utf8');
  const data = JSON.parse(raw);
  const original = Array.isArray(data.announcements) ? data.announcements : [];

  const kept = [];
  const removed = [];

  for (const item of original) {
    const expDate = parseExpiration(item?.expiresAt);
    if (expDate && now >= expDate) {
      removed.push({ id: item.id || '(no-id)', title: item.title || '(untitled)', expiresAt: item.expiresAt });
    } else {
      kept.push(item);
    }
  }

  console.log(`Checked ${original.length} announcement(s) against ${now.toISOString()}.`);

  if (removed.length === 0) {
    console.log('No expired announcements to remove.');
    return;
  }

  console.log(`Pruning ${removed.length} expired announcement(s):`);
  for (const r of removed) {
    console.log(`  - [${r.id}] "${r.title}" (expired at ${r.expiresAt})`);
  }

  if (dryRun) {
    console.log('Dry run enabled — file was not modified.');
    return;
  }

  const updated = { ...data, announcements: kept };
  fs.writeFileSync(targetFile, `${JSON.stringify(updated, null, 2)}\n`, 'utf8');
  console.log(`Updated ${path.relative(process.cwd(), targetFile)} (${kept.length} active/upcoming remaining).`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main();
}
