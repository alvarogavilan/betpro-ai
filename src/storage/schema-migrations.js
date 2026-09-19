// FASE O: explicit, deterministic schema versioning for the standalone
// SQLite database. A future change to the storage schema must be added
// here as a new migration - never as an in-place ALTER scattered
// elsewhere - so `npm run db:status` can always report exactly which
// version a given database file is at, and so an old database restored
// on a fresh machine upgrades deterministically instead of breaking.
'use strict';

export const CURRENT_SCHEMA_VERSION = 1;

/**
 * @typedef {Object} Migration
 * @property {number} version - the version this migration produces
 * @property {string} description
 * @property {(db: import('node:sqlite').DatabaseSync) => void} up
 */

/**
 * Ordered list of migrations. Version 1 is the baseline kv_store schema
 * (created directly by SqliteKVNamespace's constructor, not through this
 * list, since it is the schema every existing database already has - there
 * is nothing to "migrate" a fresh database from). Future migrations are
 * appended here, each bumping CURRENT_SCHEMA_VERSION by exactly 1.
 * @type {Migration[]}
 */
export const MIGRATIONS = [
  // Example shape for the next real migration:
  // { version: 2, description: 'add candidate_index table', up(db) { db.exec('CREATE TABLE ...'); } },
];

function ensureSchemaMetaTable(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_meta (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      version INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);
}

function readVersion(db) {
  const row = db.prepare('SELECT version FROM schema_meta WHERE id = 1').get();
  return row ? Number(row.version) : null;
}

function writeVersion(db, version) {
  db.prepare(
    `INSERT INTO schema_meta (id, version, updated_at) VALUES (1, ?, ?)
     ON CONFLICT(id) DO UPDATE SET version = excluded.version, updated_at = excluded.updated_at`
  ).run(version, Date.now());
}

/**
 * Runs any pending migrations against an already-open, writable database
 * that already has the baseline kv_store table. Idempotent: calling this
 * on an up-to-date database is a no-op. Each migration runs inside its own
 * transaction - a failing migration rolls back cleanly rather than leaving
 * the schema half-applied.
 *
 * @param {import('node:sqlite').DatabaseSync} db
 * @returns {{fromVersion: number, toVersion: number, applied: string[]}}
 */
export function runMigrations(db) {
  ensureSchemaMetaTable(db);
  let current = readVersion(db);
  const fromVersion = current === null ? CURRENT_SCHEMA_VERSION : current;
  if (current === null) {
    // A brand-new or pre-versioning database - it already has the
    // version-1 kv_store shape (created directly by the caller), so we
    // record version 1 without running any migration steps.
    writeVersion(db, CURRENT_SCHEMA_VERSION);
    return { fromVersion: CURRENT_SCHEMA_VERSION, toVersion: CURRENT_SCHEMA_VERSION, applied: [] };
  }

  const applied = [];
  const pending = MIGRATIONS.filter((m) => m.version > current).sort((a, b) => a.version - b.version);
  for (const migration of pending) {
    db.exec('BEGIN');
    try {
      migration.up(db);
      writeVersion(db, migration.version);
      db.exec('COMMIT');
      applied.push(`${migration.version}: ${migration.description}`);
      current = migration.version;
    } catch (err) {
      db.exec('ROLLBACK');
      throw new Error(`schema migration to version ${migration.version} failed: ${err?.message || err}`);
    }
  }
  return { fromVersion, toVersion: current, applied };
}

/**
 * Read-only status read - safe against a readonly-opened connection.
 * @param {import('node:sqlite').DatabaseSync} db
 */
export function readSchemaStatus(db) {
  let version = null;
  try {
    version = readVersion(db);
  } catch {
    version = null; // schema_meta table does not exist yet (very old / pre-versioning db)
  }
  return {
    schemaVersion: version,
    currentSchemaVersion: CURRENT_SCHEMA_VERSION,
    migrationStatus: version === null ? 'unversioned' : version === CURRENT_SCHEMA_VERSION ? 'up_to_date' : version < CURRENT_SCHEMA_VERSION ? 'pending_migration' : 'newer_than_code',
  };
}
