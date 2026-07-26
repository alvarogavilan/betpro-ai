import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

export function validateSummary(summary = {}) {
  const reasons = Array.isArray(summary?.validation?.reasons) ? summary.validation.reasons : [];
  return { ok: reasons.length === 0, reasons };
}

function runCli() {
  const path = process.argv[2] || 'public-production-status-summary.json';
  let summary = {};
  try { summary = JSON.parse(fs.readFileSync(path, 'utf8')); }
  catch (err) {
    console.error(`OBSERVABILITY_VALIDATION_FAILED: unable to read/parse ${path}: ${err?.message || err}`);
    process.exitCode = 1;
    return;
  }
  const { ok, reasons } = validateSummary(summary);
  if (!ok) {
    console.error(`OBSERVABILITY_VALIDATION_FAILED: ${reasons.join(', ')}`);
    process.exitCode = 1;
    return;
  }
  console.log('OBSERVABILITY_VALIDATION_OK');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) runCli();
