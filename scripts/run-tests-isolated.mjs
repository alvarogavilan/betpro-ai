#!/usr/bin/env node
import { readdirSync, statSync } from 'node:fs';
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
for(const file of files){
  const result=spawnSync(process.execPath,['--test',file],{encoding:'utf8'});
  if(result.status!==0){
    console.error(`FAILED_TEST_FILE=${relative(process.cwd(),file)}`);
    if(result.stdout)console.error(result.stdout);
    if(result.stderr)console.error(result.stderr);
    process.exit(result.status||1);
  }
}
console.log(`All ${files.length} test files passed in isolated processes.`);
