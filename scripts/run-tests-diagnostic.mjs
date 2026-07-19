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

const priority=/(telegram|shadow|review|live)/i;
const files=collect('tests').sort((a,b)=>Number(priority.test(b))-Number(priority.test(a))||a.localeCompare(b));
for(const file of files){
  const display=relative(process.cwd(),file);
  const result=spawnSync(process.execPath,['--test',file],{encoding:'utf8'});
  if(result.status!==0){
    const report=[`FAILED_TEST_FILE=${display}`,result.stdout||'',result.stderr||''].join('\n');
    writeFileSync('/tmp/betpro-test-failure.txt',report);
    console.error(`FAILED_TEST_FILE=${display}`);
    process.exit(result.status||1);
  }
}
console.log(`All ${files.length} test files passed.`);
