import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { buildLcovRecord, createLcovReport, scriptPathForUrl } from '../scripts/v8-coverage-to-lcov.mjs';
import * as coverageBudgetModule from '../scripts/check-coverage-budgets.mjs';
const {parseLcov,summarizeCoverage,evaluateCoverageBudgets}=coverageBudgetModule;

test('V8 URL mapping accepts repository Node and loopback browser scripts only',()=>{
  const root='/workspace/orvanta';
  assert.equal(scriptPathForUrl('file:///workspace/orvanta/src/game.js',root),'src/game.js');
  assert.equal(scriptPathForUrl('http://127.0.0.1:3000/js/core.js?v=abc',root),'public/js/core.js');
  assert.equal(scriptPathForUrl('http://localhost:3000/js/trade.js',root),'public/js/trade.js');
  assert.equal(scriptPathForUrl('https://attacker.example/js/core.js',root),null);
  assert.equal(scriptPathForUrl('file:///workspace/orvanta/tests/game.test.js',root),null);
  assert.equal(scriptPathForUrl('file:///workspace/orvanta/node_modules/pkg/index.js',root),null);
  assert.equal(scriptPathForUrl('http://127.0.0.1:3000/js/%2e%2e%2F..%2Fsrc/game.js',root),null,'encoded slash traversal must not escape public/js');
  assert.equal(scriptPathForUrl('http://127.0.0.1:3000/js/%2e%2e%2F..%2Fscripts/check.mjs',root),null,'browser URLs cannot resolve server-side scripts');
});

test('LCOV preserves an unexecuted nested branch instead of crediting the enclosing function',()=>{
  const source=[
    'function choose(flag) {',
    '  if (flag) {',
    '    return "yes";',
    '  }',
    '  return "no";',
    '}',
    'choose(true);'
  ].join('\n');
  const yesStart=source.indexOf('return "yes"');
  const noStart=source.indexOf('return "no"');
  const functions=[{ranges:[
    {startOffset:0,endOffset:source.length,count:1},
    {startOffset:yesStart,endOffset:yesStart+'return "yes";'.length,count:1},
    {startOffset:noStart,endOffset:noStart+'return "no";'.length,count:0}
  ]}];
  const report=buildLcovRecord('src/choose.js',source,functions);
  assert.match(report,/SF:src\/choose\.js/);
  assert.match(report,/DA:3,1/);
  assert.match(report,/DA:5,0/);
  assert.match(report,/LF:\d+/);
});

test('LCOV merges Node and browser V8 records into stable repository-relative paths',async()=>{
  const root=await mkdtemp(join(tmpdir(),'orvanta-coverage-'));
  try{
    const nodeDir=join(root,'coverage','v8-node');
    const sourceDir=join(root,'src');
    const browserDir=join(root,'public','js');
    await mkdir(nodeDir,{recursive:true});
    await mkdir(sourceDir,{recursive:true});
    await mkdir(browserDir,{recursive:true});
    const serverSource='export function serverAction(){\n  return 42;\n}\nserverAction();\n';
    const browserSource='function draw(){\n  return 7;\n}\ndraw();\n';
    await writeFile(join(sourceDir,'server.js'),serverSource);
    await writeFile(join(browserDir,'app.js'),browserSource);
    const serverStart=serverSource.indexOf('export');
    const drawStart=browserSource.indexOf('function');
    await writeFile(join(nodeDir,'coverage-1.json'),JSON.stringify({result:[{url:new URL('src/server.js', 'file://'+root+'/').href,functions:[{ranges:[{startOffset:serverStart,endOffset:serverSource.length,count:1}]}]}]}));
    const browserStart=browserSource.indexOf('return');
    const browserReport={result:[{url:'http://127.0.0.1:3000/js/app.js?build=test',functions:[{ranges:[{startOffset:drawStart,endOffset:browserSource.length,count:1},{startOffset:browserStart,endOffset:browserStart+'return 7;'.length,count:1}]}]}]};
    const browserPath=join(root,'artifacts','browser-v8.json');
    await mkdir(join(root,'artifacts'),{recursive:true});
    await writeFile(browserPath,JSON.stringify(browserReport));
    const result=await createLcovReport({nodeCoverageDir:nodeDir,browserCoveragePath:browserPath,outputPath:'artifacts/coverage/lcov.info',root});
    assert.equal(result.files,2);
    assert.ok(result.lines>=4);
    const lcov=await readFile(join(root,'artifacts','coverage','lcov.info'),'utf8');
    assert.ok(lcov.includes('SF:src/server.js'));
    assert.ok(lcov.includes('SF:public/js/app.js'));
    assert.ok(lcov.includes('LH:'));
    await assert.rejects(()=>createLcovReport({nodeCoverageDir:nodeDir,browserCoveragePath:browserPath,outputPath:'../../escape.lcov',root}),/inside the project root/);
  }finally{
    await rm(root,{recursive:true,force:true});
  }
});


test('coverage budgets aggregate LCOV by application area and enforce minimums',()=>{
  const sample=[
    'TN:','SF:public/js/trade.js','DA:1,1','DA:2,1','DA:3,0','LF:3','LH:2','end_of_record',
    'TN:','SF:src/trade.js','DA:1,1','DA:2,0','LF:2','LH:1','end_of_record',
    'TN:','SF:scripts/e2e.js','DA:1,1','DA:2,0','LF:2','LH:1','end_of_record'
  ].join('\n');
  const summary=summarizeCoverage(parseLcov(sample));
  assert.deepEqual(summary.overall,{files:3,hit:4,total:7,percent:57.14});
  assert.equal(summary.directories['public/js'].percent,66.67);
  const budgets={overall:50,directories:{'public/js':65,src:50,scripts:75}};
  const result=evaluateCoverageBudgets(summary,budgets);
  assert.equal(result.passed,false);
  assert.ok(result.failures.some(message=>message.includes('scripts coverage')));
});

test('coverage budget parser rejects empty, duplicate, out-of-scope and impossible LCOV records',()=>{
  const {parseLcov}=coverageBudgetModule;
  assert.throws(()=>parseLcov(''),/empty/);
  assert.throws(()=>parseLcov('SF:tests/example.test.js\nLF:1\nLH:1\nend_of_record'),/outside approved/);
  assert.throws(()=>parseLcov('SF:src/a.js\nLF:1\nLH:2\nend_of_record'),/invalid line totals/);
  assert.throws(()=>parseLcov('SF:src/a.js\nLF:1\nLH:1\nend_of_record\nSF:src/a.js\nLF:1\nLH:1\nend_of_record'),/duplicate/);
});
