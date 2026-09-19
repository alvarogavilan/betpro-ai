#!/usr/bin/env node
// FASE F: npm run test:independence
// Runs the independence test suite for real, and writes
// docs/INDEPENDENCE_AUDIT.md declaring "Cloudflare production dependency:
// ZERO" ONLY if every test genuinely passed. If anything fails, the doc
// is regenerated to say exactly that instead - this script never asserts
// independence it hasn't just verified.
'use strict';

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const TEST_FILE = 'test/standalone/independence.test.js';
const AUDIT_DOC_PATH = path.join(REPO_ROOT, 'docs', 'INDEPENDENCE_AUDIT.md');

function main() {
  console.log(`=== FASE F: running ${TEST_FILE} ===\n`);
  const result = spawnSync(process.execPath, ['--test', TEST_FILE], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  });
  console.log(result.stdout);
  if (result.stderr) console.error(result.stderr);

  const passed = result.status === 0;
  const summaryMatch = result.stdout.match(/# pass (\d+)[\s\S]*?# fail (\d+)/);
  const passCount = summaryMatch ? Number(summaryMatch[1]) : null;
  const failCount = summaryMatch ? Number(summaryMatch[2]) : null;

  const generatedAt = new Date().toISOString();
  const doc = passed
    ? `# BetPro AI — Independence Audit

Generated automatically by \`npm run test:independence\` at ${generatedAt}.
This file is regenerated on every run - it is evidence, not a hand-written
claim. Its content reflects exactly what ${TEST_FILE} verified on this run.

## Result

**Cloudflare production dependency: ZERO**

All ${passCount} tests in \`${TEST_FILE}\` passed (0 failed). Specifically verified:

- \`src/standalone/**\`, \`src/storage/**\`, and \`src/core/**\` (the standalone
  server's own code) contain zero real dependencies on \`wrangler\`,
  \`cloudflare:\`, \`DurableObject\`/\`DurableObjectState\`, \`KVNamespace\`,
  \`CF_VERSION_METADATA\`, \`caches.default\`, or a Cloudflare \`scheduled()\`
  entrypoint. Comments and the one runtime-detector file's own
  string-literal name lookups (which check for these globals' *absence*,
  not a dependency on them) are excluded - see the test file for the exact
  rationale and the check that this exclusion isn't itself abused.
- \`worker.js\` - the one shared file the standalone server imports - does
  not itself import the Durable Object class or wrangler.
- \`src/standalone/server.js\` calls \`worker.fetch()\` only, never
  \`worker.scheduled()\`.
- The entire standalone import graph has zero npm package dependencies
  (only Node built-ins and relative imports).
- \`package.json\` keeps \`wrangler\`/\`esbuild\` out of \`"dependencies"\` -
  \`npm install --omit=dev\` never installs them.
- The \`Dockerfile\` runs no \`npm install\` step at all.
- The server actually starts and serves \`/health\` with \`node_modules\`
  entirely absent and a blank environment (no \`CF_*\`/\`WRANGLER_*\` vars).

## Honest scope note

\`worker.js\` is reused **unmodified** from the Cloudflare deployment (an
explicit constraint of this migration: the sports-intelligence code is not
rewritten). It therefore still *contains* a \`Bet365LiveStreamDurableObject\`
class definition and a \`scheduled()\` handler as dead code - they are
never imported by \`worker.js\`'s own module graph (verified above), only
pulled in by the separate, Cloudflare-only entrypoint chain
(\`src/runtime/live-prematch-entrypoint-v81.js\`) that the standalone server
never touches. "Zero dependency" describes the standalone server's actual
productive startup and request-handling graph, not the historical
presence of Cloudflare-era code elsewhere in the repository (which remains,
deliberately, while the Cloudflare billing dispute #02331941 is open).

## Reproduce this

\`\`\`bash
npm run test:independence
\`\`\`
`
    : `# BetPro AI — Independence Audit

Generated automatically by \`npm run test:independence\` at ${generatedAt}.

## Result

**FAILED - Cloudflare production dependency could NOT be verified as zero.**

${failCount ?? '(unknown)'} of the independence tests in \`${TEST_FILE}\` failed
on this run. This document deliberately does NOT claim zero dependency
while any check is failing - re-run \`npm run test:independence\` after
fixing the underlying issue to regenerate a passing audit.

Raw test output:

\`\`\`
${result.stdout}
${result.stderr || ''}
\`\`\`
`;

  fs.mkdirSync(path.dirname(AUDIT_DOC_PATH), { recursive: true });
  fs.writeFileSync(AUDIT_DOC_PATH, doc);
  console.log(`\n${passed ? 'PASS' : 'FAIL'}: independence audit written to docs/INDEPENDENCE_AUDIT.md`);
  if (!passed) process.exitCode = 1;
}

main();
