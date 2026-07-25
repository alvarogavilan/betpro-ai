import fs from 'node:fs';

const path = 'docs/bible/PROGRAM_COVERAGE.json';
const staleAfterDays = Number(process.env.BETPRO_BIBLE_STALE_AFTER_DAYS || 30);
const now = process.env.BETPRO_BIBLE_CHECK_DATE
  ? new Date(process.env.BETPRO_BIBLE_CHECK_DATE)
  : new Date();

const report = JSON.parse(fs.readFileSync(path, 'utf8'));
const allowedStatuses = new Set([
  'NOT_STARTED',
  'IN_PROGRESS',
  'COMPLETE',
  'ARCHITECTURE_COMPLETE',
  'BLOCKED'
]);

const errors = [];
const staleSections = [];

if (report?.rules?.picksRemainP0 !== true) {
  errors.push('PICKS_MUST_REMAIN_P0');
}
if (report?.rules?.bet365Required !== true) {
  errors.push('BET365_MUST_REMAIN_REQUIRED');
}
if (report?.rules?.humanReviewRequired !== true) {
  errors.push('HUMAN_REVIEW_MUST_REMAIN_REQUIRED');
}

for (const section of report.sections || []) {
  if (!section.id || !section.title) errors.push('SECTION_ID_AND_TITLE_REQUIRED');
  if (!allowedStatuses.has(section.status)) errors.push(`INVALID_STATUS:${section.id}`);
  if (!Number.isInteger(section.completed) || !Number.isInteger(section.total)) {
    errors.push(`INVALID_COUNTS:${section.id}`);
    continue;
  }
  if (section.completed < 0 || section.total < 0 || section.completed > section.total) {
    errors.push(`IMPOSSIBLE_COUNTS:${section.id}`);
  }
  if (section.status === 'COMPLETE' && section.completed !== section.total) {
    errors.push(`COMPLETE_SECTION_HAS_OPEN_ITEMS:${section.id}`);
  }
  if (section.status === 'COMPLETE' && (section.remaining || []).length > 0) {
    errors.push(`COMPLETE_SECTION_HAS_REMAINING_TEXT:${section.id}`);
  }

  const reviewed = new Date(`${section.reviewedAt}T00:00:00Z`);
  const ageDays = Math.floor((now - reviewed) / 86400000);
  if (!Number.isFinite(ageDays) || ageDays < 0) {
    errors.push(`INVALID_REVIEW_DATE:${section.id}`);
  } else if (ageDays > staleAfterDays) {
    staleSections.push({ id: section.id, ageDays, reviewedAt: section.reviewedAt });
  }
}

const summary = {
  ok: errors.length === 0,
  checkedAt: now.toISOString(),
  staleAfterDays,
  sections: report.sections?.length || 0,
  complete: (report.sections || []).filter(section => section.status === 'COMPLETE').length,
  staleSections,
  errors
};

console.log(JSON.stringify(summary, null, 2));
if (errors.length) process.exit(1);
if (staleSections.length) process.exitCode = 2;
