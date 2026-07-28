#!/usr/bin/env node
import { readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { spawnSync } from 'node:child_process';

export function collect(dir){
  const files=[];
  for(const entry of readdirSync(dir)){
    const path=join(dir,entry);
    if(statSync(path).isDirectory())files.push(...collect(path));
    else if(entry.endsWith('.test.js'))files.push(path);
  }
  return files;
}

// Both `test/` (singular, legacy) and `tests/` (current) hold real, git-tracked suites --
// `npm run check:syntax` already validates both directories. This runner previously only
// collected `tests/`, so `test/`'s 41 files (including every combination-pick review lane test)
// never actually executed via `npm test` / CI's "Validate Pull Request" job.
export function collectAllTestFiles(){
  return [...collect('tests'),...collect('test')].sort();
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const files=collectAllTestFiles();
  for(const file of files){
    const result=spawnSync(process.execPath,['--test',file],{
      encoding:'utf8',
      maxBuffer:50*1024*1024
    });
    if(result.status!==0){
      const failed=relative(process.cwd(),file);
      const report=[
        `FAILED_TEST_FILE=${failed}`,
        `EXIT_STATUS=${result.status ?? 'null'}`,
        result.signal ? `SIGNAL=${result.signal}` : '',
        result.error ? `SPAWN_ERROR=${result.error.message}` : '',
        result.stdout||'',
        result.stderr||''
      ].filter(Boolean).join('\n');
      writeFileSync('/tmp/betpro-test-failure.txt',report);
      console.error(`FAILED_TEST_FILE=${failed}`);
      process.exit(result.status||1);
    }
  }
  console.log(`All ${files.length} test files passed in isolated processes.`);
}
