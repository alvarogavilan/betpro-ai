#!/usr/bin/env node
// FASE I: scripts/rotate-backups.mjs
//
// Portable backup rotation - no cloud upload, no external scheduler
// dependency. Runs the real backup-standalone.mjs logic to take a fresh
// backup, then prunes old ones under a simple retention policy:
//   hourly: keep the last 24
//   daily:  keep the last 14 (one per calendar day, oldest-of-day kept)
//   weekly: keep the last 8 (one per ISO week, oldest-of-week kept)
//
// Designed to be invoked by any external scheduler without modification:
//   cron (Linux):    0 * * * * cd /path/to/betpro-ai && node scripts/rotate-backups.mjs
//   systemd timer:   ExecStart=/usr/bin/node /path/to/betpro-ai/scripts/rotate-backups.mjs
//   launchd (macOS): ProgramArguments -> node, scripts/rotate-backups.mjs
// This script does NOT install or register any of those itself - no cron
// is programmed by running it, per the "no programar todavía cron
// externo" constraint.
//
// Never uploads anywhere. See docs/STANDALONE_PRODUCTION.md "Moving
// backups off this machine" for how an operator copies them to USB/NAS/
// another server afterward - none of those destinations is required.
'use strict';

import fs from 'node:fs';
import path from 'node:path';
import { SqliteKVNamespace } from '../src/storage/sqlite-kv-namespace.js';

const HOURLY_KEEP = positiveInt(process.env.BETPRO_BACKUP_HOURLY_KEEP, 24);
const DAILY_KEEP = positiveInt(process.env.BETPRO_BACKUP_DAILY_KEEP, 14);
const WEEKLY_KEEP = positiveInt(process.env.BETPRO_BACKUP_WEEKLY_KEEP, 8);

function positiveInt(raw, fallback) {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

function isoWeekKey(date) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function dayKey(date) {
  return date.toISOString().slice(0, 10);
}

function takeBackup(dbPath, backupDir) {
  const store = new SqliteKVNamespace(dbPath, { readonly: false });
  const integrity = store.integrityCheck();
  if (!integrity.ok) {
    store.close();
    throw new Error(`refusing to back up: source db failed integrity_check: ${JSON.stringify(integrity.issues)}`);
  }
  const destPath = path.join(backupDir, `betpro-standalone-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.sqlite`);
  store.backupTo(destPath);
  store.close();
  return destPath;
}

function listBackups(backupDir) {
  if (!fs.existsSync(backupDir)) return [];
  return fs
    .readdirSync(backupDir)
    .filter((name) => name.endsWith('.sqlite'))
    .map((name) => {
      const p = path.join(backupDir, name);
      return { path: p, name, mtimeMs: fs.statSync(p).mtimeMs };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs); // newest first
}

/**
 * NEVER deletes the most recent backup, no matter what - even if every
 * retention bucket is exhausted, at least one backup always survives.
 */
function computeRetained(backups) {
  if (!backups.length) return new Set();
  const retained = new Set([backups[0].path]); // always keep the newest

  const hourly = backups.slice(0, HOURLY_KEEP);
  for (const b of hourly) retained.add(b.path);

  const seenDays = new Set();
  for (const b of backups) {
    const key = dayKey(new Date(b.mtimeMs));
    if (!seenDays.has(key) && seenDays.size < DAILY_KEEP) {
      seenDays.add(key);
      retained.add(b.path);
    }
  }

  const seenWeeks = new Set();
  for (const b of backups) {
    const key = isoWeekKey(new Date(b.mtimeMs));
    if (!seenWeeks.has(key) && seenWeeks.size < WEEKLY_KEEP) {
      seenWeeks.add(key);
      retained.add(b.path);
    }
  }

  return retained;
}

function main() {
  const dbPath = process.env.BETPRO_SQLITE_PATH || path.resolve(process.cwd(), 'data/betpro-standalone.sqlite');
  const backupDir = process.env.BETPRO_BACKUP_DIR || path.resolve(process.cwd(), 'backups');

  console.log(`=== rotate-backups: ${new Date().toISOString()} ===`);
  if (!fs.existsSync(dbPath)) {
    console.log(`no database at ${dbPath} yet - nothing to back up.`);
    return;
  }

  const newBackup = takeBackup(dbPath, backupDir);
  console.log(`new backup: ${newBackup}`);

  const backups = listBackups(backupDir);
  const retained = computeRetained(backups);
  let deleted = 0;
  for (const b of backups) {
    if (!retained.has(b.path)) {
      fs.rmSync(b.path, { force: true });
      deleted += 1;
      console.log(`pruned: ${b.name}`);
    }
  }
  console.log(`retained ${retained.size} backup(s), pruned ${deleted}, policy: hourly=${HOURLY_KEEP} daily=${DAILY_KEEP} weekly=${WEEKLY_KEEP}`);
}

main();
