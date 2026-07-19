import fs from 'node:fs';
import { publishApprovedToPrivateTelegram, publishApprovedToTelegram } from '../src/marketing/controlled-social-publisher.js';
import { publishApprovedXPost } from '../src/marketing/x-controlled-publisher.js';

const inputPath = process.argv[2] || 'approved-publication.json';
const input = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
const channels = Array.isArray(input.channels) ? input.channels.map((channel) => String(channel).toUpperCase()) : [];
const results = [];

if (channels.includes('TELEGRAM')) results.push(await publishApprovedToTelegram(input, process.env));
if (channels.includes('TELEGRAM_PRIVATE')) results.push(await publishApprovedToPrivateTelegram(input, process.env));
if (channels.includes('X')) results.push(await publishApprovedXPost(input, process.env));

const audit = {
  ok: results.length > 0 && results.every((result) => result.ok === true),
  approvalReference: input.approvalReference || null,
  evidenceReference: input.evidenceReference || null,
  humanReviewApproved: input.humanReviewApproved === true,
  results,
  auditedAt: new Date().toISOString()
};
fs.writeFileSync('social-publication-result.json', JSON.stringify(audit, null, 2));
if (!audit.ok) process.exitCode = 1;