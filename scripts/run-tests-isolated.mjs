#!/usr/bin/env node
import { readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { spawnSync } from 'node:child_process';

function collect(dir){
  const files=[];
  for(const entry of readdirSync(dir)){
    const path=join(dir,entry);
    if(statSync(path).isDirectory())files.push(...collect(path));
    else if(entry.endsWith('.test.js'))files.push(path);
  }
  return files;
}

const files=collect('tests').sort();
const failures=[];
for(const file of files){
  const result=spawnSync(process.execPath,['--test',file],{
    encoding:'utf8',
    maxBuffer:50*1024*1024
  });
  if(result.status!==0){
    const failed=relative(process.cwd(),file);
    failures.push([
      `FAILED_TEST_FILE=${failed}`,
      `EXIT_STATUS=${result.status ?? 'null'}`,
      result.signal ? `SIGNAL=${result.signal}` : '',
      result.error ? `SPAWN_ERROR=${result.error.message}` : '',
      result.stdout||'',
      result.stderr||''
    ].filter(Boolean).join('\n'));
    console.error(`FAILED_TEST_FILE=${failed}`);
  }
}

if(failures.length){
  writeFileSync('/tmp/betpro-test-failure.txt',failures.join('\n\n===== NEXT FAILURE =====\n\n'));
  console.error(`FAILED_TEST_FILES=${failures.length}`);
  process.exit(1);
}

console.log(`All ${files.length} test files passed in isolated processes.`);
