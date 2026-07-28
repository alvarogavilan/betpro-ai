import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const ROOTS = [
  'docs/bible',
  'docs/football-intelligence-bible',
  'docs/football-intelligence',
];

const TEXT_EXTENSIONS = new Set(['.json', '.md']);
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const PATH_REFERENCE_PATTERN = /docs\/(?:bible|football-intelligence-bible|football-intelligence)\/[A-Za-z0-9._\-/]+(?:\.json|\.md)/g;
const CANONICAL_ID_PATTERN = /^betpro\.(football|decision|governance)\.[a-z0-9]+(?:[.-][a-z0-9]+)*$/;

async function walk(directory) {
  if (!existsSync(directory)) return [];
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];

  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const entryPath = path.posix.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await walk(entryPath));
    else if (entry.isFile() && TEXT_EXTENSIONS.has(path.extname(entry.name))) files.push(entryPath);
  }

  return files;
}

function firstString(...values) {
  return values.find((value) => typeof value === 'string' && value.trim().length > 0) ?? null;
}

function inferKind(filePath, document) {
  if (filePath.endsWith('.md')) return 'NARRATIVE_SPEC';
  const title = String(document?.title ?? document?.purpose ?? document?.contract ?? '').toLowerCase();
  if (filePath.includes('/registry/')) return 'REGISTRY';
  if (filePath.includes('/schemas/') || document?.$schema) return 'SCHEMA_OR_CONTRACT';
  if (filePath.includes('ontology')) return 'ONTOLOGY';
  if (filePath.includes('catalog') || title.includes('catalog')) return 'CATALOG';
  if (filePath.includes('protocol') || title.includes('protocol')) return 'PROTOCOL';
  if (filePath.includes('manifest') || title.includes('manifest')) return 'MANIFEST';
  return 'CONTRACT';
}

function extractCanonicalId(document) {
  const explicit = firstString(document?.canonicalId, document?.['x-canonical-id']);
  if (explicit) return explicit;

  const id = firstString(document?.$id, document?.id, document?.contract, document?.registryId);
  if (!id) return null;
  if (id.startsWith('betpro://')) return id;
  if (CANONICAL_ID_PATTERN.test(id)) return id;
  return null;
}

function normalizeReferencedPath(reference) {
  return reference.replace(/[),.;:'"`]+$/g, '');
}

const files = (await Promise.all(ROOTS.map(walk))).flat().sort();
const knownPaths = new Set(files);
const records = [];
const errors = [];
const warnings = [];
const canonicalOwners = new Map();

for (const filePath of files) {
  const content = await readFile(filePath, 'utf8');
  const controlCharacters = [...content.matchAll(CONTROL_CHARACTER_PATTERN)];
  if (controlCharacters.length > 0) {
    errors.push(`${filePath}: contains ${controlCharacters.length} forbidden control character(s)`);
  }

  let document = null;
  if (filePath.endsWith('.json')) {
    try {
      document = JSON.parse(content);
    } catch (error) {
      errors.push(`${filePath}: invalid JSON (${error.message})`);
    }
  }

  const canonicalId = document ? extractCanonicalId(document) : null;
  if (canonicalId) {
    const owners = canonicalOwners.get(canonicalId) ?? [];
    owners.push(filePath);
    canonicalOwners.set(canonicalId, owners);
  }

  const references = [...new Set((content.match(PATH_REFERENCE_PATTERN) ?? []).map(normalizeReferencedPath))].sort();
  const missingReferences = references.filter((reference) => !knownPaths.has(reference));
  for (const reference of missingReferences) {
    warnings.push(`${filePath}: referenced path is not present in the governed corpus: ${reference}`);
  }

  records.push({
    path: filePath,
    root: ROOTS.find((root) => filePath === root || filePath.startsWith(`${root}/`)) ?? null,
    kind: inferKind(filePath, document),
    format: path.extname(filePath).slice(1),
    sha256: createHash('sha256').update(content).digest('hex'),
    canonicalId,
    version: document ? firstString(document.version, document.contractVersion, document.schemaVersion) : null,
    status: document ? firstString(document.status, document.state) : null,
    references,
  });
}

for (const [canonicalId, owners] of [...canonicalOwners.entries()].sort(([a], [b]) => a.localeCompare(b))) {
  if (owners.length > 1) {
    errors.push(`duplicate canonical identity ${canonicalId}: ${owners.join(', ')}`);
  }
}

const rootCounts = Object.fromEntries(ROOTS.map((root) => [root, records.filter((record) => record.root === root).length]));
const jsonCount = records.filter((record) => record.format === 'json').length;
const markdownCount = records.filter((record) => record.format === 'md').length;
const canonicalIdentityCount = records.filter((record) => record.canonicalId).length;

const report = {
  audit: 'football-intelligence-bible',
  version: '1.0.0',
  runtimeAuthority: false,
  generatedFromWorkingTree: true,
  summary: {
    files: records.length,
    jsonFiles: jsonCount,
    markdownFiles: markdownCount,
    filesWithCanonicalIdentity: canonicalIdentityCount,
    rootCounts,
    errors: errors.length,
    warnings: warnings.length,
  },
  errors,
  warnings,
};

console.log(JSON.stringify(report, null, 2));

if (records.length === 0) {
  console.error('Football Intelligence Bible audit found no governed files.');
  process.exitCode = 1;
} else if (errors.length > 0) {
  process.exitCode = 1;
}
