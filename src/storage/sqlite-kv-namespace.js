// Portable, Cloudflare-independent storage adapter.
//
// Implements the same shape the existing 176+ files across src/ already
// call against `env.LIVE_KV` (`get`, `put`, `delete`, `list`) - see
// docs/STANDALONE_PRODUCTION.md for the FASE 1 audit this was built from.
// None of those files are touched by this module: every one of them keeps
// calling `env.LIVE_KV.get/put/delete/list(...)` exactly as before - only
// what `env.LIVE_KV` *is* changes, from a Cloudflare KVNamespace binding to
// an instance of this class, backed by SQLite instead of Cloudflare's
// network.
//
// Uses Node's built-in `node:sqlite` (stable enough for this since Node
// 22.5, still flagged experimental by Node itself) rather than an external
// dependency like better-sqlite3, specifically so this runs on any Linux
// host with plain Node >=22 and no native-module compile step — the whole
// point of getting off Cloudflare is not trading one hosting dependency for
// a fragile native-binding one.
'use strict';

import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { runMigrations, readSchemaStatus } from './schema-migrations.js';

const DEFAULT_LIST_LIMIT = 1000;

function nowMs() {
  return Date.now();
}

/**
 * A Cloudflare Workers KV-compatible namespace backed by a local SQLite
 * file. Same method shapes the existing codebase already calls:
 *   get(key, {type:'json'}?) -> string | object | null
 *   put(key, value, {expirationTtl}?) -> void
 *   delete(key) -> void
 *   list({prefix, limit, cursor}?) -> {keys:[{name, expiration}], list_complete, cursor}
 */
class SqliteKVNamespace {
  constructor(dbPath, { readonly = false } = {}) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.dbPath = dbPath;
    this.readonly = readonly;
    this.db = new DatabaseSync(dbPath, { readOnly: readonly });
    // busy_timeout: if a backup (VACUUM INTO) or another connection briefly
    // holds a lock, retry for up to 5s instead of failing the request
    // immediately - a write during a backup should wait, not error out.
    this.db.exec('PRAGMA busy_timeout = 5000;');
    if (!readonly) {
      this.db.exec('PRAGMA journal_mode = WAL;');
      this.db.exec('PRAGMA synchronous = NORMAL;');
      this.db.exec(`
        CREATE TABLE IF NOT EXISTS kv_store (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL,
          expires_at INTEGER,
          updated_at INTEGER NOT NULL
        );
      `);
      this.db.exec('CREATE INDEX IF NOT EXISTS kv_store_expires_at_idx ON kv_store(expires_at);');
      this.migration = runMigrations(this.db);
    } else {
      this.migration = null;
    }
    this._stmtGet = this.db.prepare('SELECT value, expires_at FROM kv_store WHERE key = ?');
    this._stmtPut = this.db.prepare(
      `INSERT INTO kv_store (key, value, expires_at, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, expires_at = excluded.expires_at, updated_at = excluded.updated_at`
    );
    this._stmtDelete = this.db.prepare('DELETE FROM kv_store WHERE key = ?');
    this._stmtPruneOne = this.db.prepare('DELETE FROM kv_store WHERE key = ? AND expires_at IS NOT NULL AND expires_at <= ?');
  }

  /** @param {string} key @param {{type?: 'text'|'json'}} [options] */
  async get(key, options) {
    if (typeof key !== 'string' || !key) return null;
    const row = this._stmtGet.get(key);
    if (!row) return null;
    if (row.expires_at !== null && row.expires_at !== undefined && Number(row.expires_at) <= nowMs()) {
      // Lazy-delete the expired row - but only when this namespace can
      // write. A readonly-opened namespace (backup/export tooling) must
      // never attempt a write; it just treats the row as absent in memory.
      if (!this.readonly) this._stmtDelete.run(key);
      return null;
    }
    const wantsJson = options === 'json' || (options && typeof options === 'object' && options.type === 'json');
    if (!wantsJson) return row.value;
    try {
      return JSON.parse(row.value);
    } catch {
      return null;
    }
  }

  /** @param {string} key @param {string} value @param {{expirationTtl?: number, expiration?: number}} [options] */
  async put(key, value, options = {}) {
    if (typeof key !== 'string' || !key) throw new TypeError('SqliteKVNamespace.put requires a non-empty string key');
    const stringValue = typeof value === 'string' ? value : String(value ?? '');
    let expiresAt = null;
    if (options && Number.isFinite(Number(options.expirationTtl))) {
      expiresAt = nowMs() + Number(options.expirationTtl) * 1000;
    } else if (options && Number.isFinite(Number(options.expiration))) {
      // Cloudflare's `expiration` is an absolute Unix time in SECONDS.
      expiresAt = Number(options.expiration) * 1000;
    }
    this._stmtPut.run(key, stringValue, expiresAt, nowMs());
  }

  /** @param {string} key */
  async delete(key) {
    if (typeof key !== 'string' || !key) return;
    this._stmtDelete.run(key);
  }

  /** @param {{prefix?: string, limit?: number, cursor?: string}} [options] */
  async list(options = {}) {
    const prefix = typeof options.prefix === 'string' ? options.prefix : '';
    const limit = Number.isInteger(options.limit) && options.limit > 0 ? Math.min(options.limit, DEFAULT_LIST_LIMIT) : DEFAULT_LIST_LIMIT;
    const offset = Number.isInteger(Number(options.cursor)) ? Math.max(0, Number(options.cursor)) : 0;
    const now = nowMs();
    // Prune expired rows under this prefix lazily, so list() never returns
    // stale keys - real KV expires lazily too, this just makes it explicit
    // and keeps the table from growing unbounded with dead TTL rows.
    // Skipped entirely when this namespace is readonly (backup/export
    // tooling): filter expired rows out in memory instead of writing.
    if (!this.readonly) {
      this.db
        .prepare('DELETE FROM kv_store WHERE key LIKE ? ESCAPE \'\\\' AND expires_at IS NOT NULL AND expires_at <= ?')
        .run(`${escapeLike(prefix)}%`, now);
    }
    const rawRows = this.db
      .prepare('SELECT key, expires_at FROM kv_store WHERE key LIKE ? ESCAPE \'\\\' ORDER BY key LIMIT ? OFFSET ?')
      .all(`${escapeLike(prefix)}%`, limit + 1, offset);
    // listComplete/cursor are computed from rawRows (pre-filter) so
    // pagination stays correct across the underlying table even when some
    // rows in this window are filtered out for expiry below.
    const listComplete = rawRows.length <= limit;
    const rows = this.readonly
      ? rawRows.filter((row) => row.expires_at === null || row.expires_at === undefined || Number(row.expires_at) > now)
      : rawRows;
    const page = rows.slice(0, limit);
    return {
      keys: page.map((row) => ({
        name: row.key,
        expiration: row.expires_at ? Math.floor(Number(row.expires_at) / 1000) : undefined,
      })),
      list_complete: listComplete,
      cursor: listComplete ? undefined : String(offset + limit),
    };
  }

  /** Total row count, ignoring expiry - diagnostic only, not part of the KV interface. */
  size() {
    return this.db.prepare('SELECT COUNT(*) AS n FROM kv_store').get().n;
  }

  /**
   * Read-only liveness probe - proves the database file is open and
   * queryable without writing a row. Use this for /ready, never put().
   */
  ping() {
    return this.db.prepare('SELECT 1 AS ok').get()?.ok === 1;
  }

  /**
   * Runs SQLite's own consistency check. Returns {ok:true} when the
   * database is structurally sound, {ok:false, issues:[...]} otherwise.
   * Read-only - does not write anything.
   */
  integrityCheck() {
    const rows = this.db.prepare('PRAGMA integrity_check').all();
    const issues = rows.map((row) => row.integrity_check).filter((line) => line !== 'ok');
    return { ok: issues.length === 0, issues };
  }

  /** Read-only schema version/migration status - safe on a readonly connection (P0-13-style: no write). */
  schemaStatus() {
    return readSchemaStatus(this.db);
  }

  /**
   * Writes a consistent, point-in-time copy of this database to destPath
   * using SQLite's own VACUUM INTO - safe to run against a live database
   * under concurrent reads/writes (WAL mode), no need to stop the server.
   * destPath must not already exist (VACUUM INTO refuses to overwrite).
   */
  backupTo(destPath) {
    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    if (fs.existsSync(destPath)) {
      throw new Error(`SqliteKVNamespace.backupTo: destination already exists: ${destPath}`);
    }
    this.db.prepare('VACUUM INTO ?').run(destPath);
    return destPath;
  }

  close() {
    try {
      this._stmtGet = null;
      this._stmtPut = null;
      this._stmtDelete = null;
      this._stmtPruneOne = null;
      this.db.close();
    } catch {
      // already closed - not an error for our purposes.
    }
  }
}

function escapeLike(value) {
  return String(value ?? '').replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export { SqliteKVNamespace };
