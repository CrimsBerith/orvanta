import { spawn } from 'node:child_process';
import { mkdir, rm } from 'node:fs/promises';
import { resolve } from 'node:path';

const root=process.cwd();
const coverageDir=resolve(root,'coverage','v8-node');
await rm(coverageDir,{recursive:true,force:true});
await mkdir(coverageDir,{recursive:true});

const child=spawn(process.execPath,['--test'],{
  cwd:root,
  env:{...process.env,NODE_V8_COVERAGE:coverageDir},
  stdio:'inherit'
});
const exitCode=await new Promise((resolveExit,reject)=>{
  child.once('error',reject);
  child.once('close',(code,signal)=>resolveExit(code??(signal?1:0)));
});
process.exitCode=exitCode;
