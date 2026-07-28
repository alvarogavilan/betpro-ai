import assert from 'node:assert/strict';
import test from 'node:test';
import { collectAllTestFiles, collect } from '../../scripts/run-tests-isolated.mjs';

// Diagnosis: npm test (scripts/run-tests-isolated.mjs, also what CI's "Validate Pull Request"
// job runs) only ever collected from tests/ (plural). The repo also has a git-tracked test/
// (singular) directory with 41 real suites -- including every combination-pick review lane test
// -- that npm run check:syntax already validates but npm test silently never executed.

test('collects test files from both the legacy test/ directory and the current tests/ directory', () => {
  const files = collectAllTestFiles();
  assert.ok(
    files.some(file => file.startsWith('test/')),
    'must include files from the legacy test/ (singular) directory -- real, git-tracked suites must not be silently skipped'
  );
  assert.ok(
    files.some(file => file.startsWith('tests/')),
    'must include files from the current tests/ (plural) directory'
  );
});

test('collect() only picks up *.test.js files', () => {
  const files = collect('tests');
  assert.ok(files.length > 0);
  assert.ok(files.every(file => file.endsWith('.test.js')));
});
