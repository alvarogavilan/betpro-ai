import fs from 'node:fs';
import { publishApprovedXPost } from '../src/marketing/x-controlled-publisher.js';

function readInput() {
  const path = process.argv[2] || 'x-approved-publication.json';
  return JSON.parse(fs.readFileSync(path, 'utf8'));
}

function printable(result = {}) {
  return {
    ok: result.ok === true,
    state: result.state || null,
    httpStatus: Number(result.httpStatus || 0) || null,
    blockers: Array.isArray(result.blockers) ? result.blockers : [],
    error: result.error ?? null,
    postId: result.postId || null,
    externalEffectsExecuted: result.externalEffectsExecuted === true,
    auditedAt: result.auditedAt || result.publishedAt || null
  };
}

try {
  const result = await publishApprovedXPost(readInput(), process.env);
  fs.writeFileSync('x-publication-result.json', JSON.stringify(result, null, 2));

  const summary = printable(result);
  console.log('X publication result:');
  console.log(JSON.stringify(summary, null, 2));

  if (!result.ok) {
    console.error(`::error title=X publication failed::${JSON.stringify(summary)}`);
    process.exitCode = 1;
  }
} catch (error) {
  const failure = {
    ok: false,
    state: 'X_PUBLICATION_SCRIPT_FAILED',
    blockers: ['X_PUBLICATION_SCRIPT_ERROR'],
    error: String(error?.stack || error?.message || error),
    externalEffectsExecuted: false,
    auditedAt: new Date().toISOString()
  };
  fs.writeFileSync('x-publication-result.json', JSON.stringify(failure, null, 2));
  console.error('X publication script failure:');
  console.error(JSON.stringify(failure, null, 2));
  console.error(`::error title=X publication script failed::${failure.error.replace(/\r?\n/g, ' ')}`);
  process.exitCode = 1;
}
