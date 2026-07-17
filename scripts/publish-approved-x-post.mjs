import fs from 'node:fs';
import { publishApprovedXPost } from '../src/marketing/x-controlled-publisher.js';

function readInput() {
  const path = process.argv[2] || 'x-approved-publication.json';
  return JSON.parse(fs.readFileSync(path, 'utf8'));
}

const result = await publishApprovedXPost(readInput(), process.env);
fs.writeFileSync('x-publication-result.json', JSON.stringify(result, null, 2));
if (!result.ok) process.exitCode = 1;
