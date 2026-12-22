import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const AREAS=['public/js','src','scripts'];

export function parseLcov(source){
  if(typeof source!=='string'||!source.trim())throw new Error('LCOV report is empty.');
  const records=[];
  const seen=new Set();
  for(const block of source.split('end_of_record')){
    const lines=block.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
    if(!lines.length)continue;
    const fileLine=lines.find(line=>line.startsWith('SF:'));
    if(!fileLine)continue;
    const file=fileLine.slice(3);
    if(!AREAS.some(area=>file.startsWith(area+'/')))throw new Error('LCOV contains a file outside approved source areas: '+file);
    if(seen.has(file))throw new Error('LCOV contains a duplicate source record: '+file);
    seen.add(file);
    const lfLines=lines.filter(line=>line.startsWith('LF:'));
    const lhLines=lines.filter(line=>line.startsWith('LH:'));
    if(lfLines.length!==1||lhLines.length!==1)throw new Error('LCOV source record must contain exactly one LF and LH: '+file);
    const total=Number(lfLines[0].slice(3));
    const hit=Number(lhLines[0].slice(3));
    if(!Number.isInteger(total)||!Number.isInteger(hit)||total<=0||hit<0||hit>total){
      throw new Error('LCOV source record has invalid line totals: '+file);
    }
    records.push({file,total,hit});
  }
  if(!records.length)throw new Error('LCOV contains no approved JavaScript source records.');
  return records;
}

function coveragePercent(hit,total){
  return total?Number((hit/total*100).toFixed(2)):0;
}

export function summarizeCoverage(records){
  const summary={overall:{files:records.length,hit:0,total:0,percent:0},directories:{}};
  for(const area of AREAS)summary.directories[area]={files:0,hit:0,total:0,percent:0};
  for(const record of records){
    summary.overall.hit+=record.hit;
    summary.overall.total+=record.total;
    const area=AREAS.find(item=>record.file.startsWith(item+'/'));
    const scope=summary.directories[area];
    scope.files+=1;
    scope.hit+=record.hit;
    scope.total+=record.total;
  }
  summary.overall.percent=coveragePercent(summary.overall.hit,summary.overall.total);
  for(const scope of Object.values(summary.directories))scope.percent=coveragePercent(scope.hit,scope.total);
  return summary;
}

export function evaluateCoverageBudgets(summary,budgets){
  const failures=[];
  const checks=[{name:'overall',actual:summary.overall.percent,minimum:budgets.overall}];
  for(const [directory,minimum] of Object.entries(budgets.directories||{})){
    const actual=summary.directories[directory];
    if(!actual)failures.push('Unknown coverage budget directory: '+directory);
    else if(actual.files===0)failures.push('Coverage is missing for source area '+directory+'.');
    else checks.push({name:directory,actual:actual.percent,minimum});
  }
  for(const {name,actual,minimum} of checks){
    if(!Number.isFinite(minimum)||minimum<0||minimum>100)failures.push('Invalid minimum coverage budget for '+name+'.');
    else if(actual<minimum)failures.push(name+' coverage '+actual.toFixed(2)+'% is below its '+minimum.toFixed(2)+'% budget.');
  }
  return {passed:failures.length===0,checks,failures};
}

async function main(){
  const [lcovPath='artifacts/coverage/lcov.info',budgetPath='coverage-budgets.json']=process.argv.slice(2);
  const [lcovText,budgetText]=await Promise.all([
    readFile(resolve(lcovPath),'utf8'),
    readFile(resolve(budgetPath),'utf8')
  ]);
  const summary=summarizeCoverage(parseLcov(lcovText));
  const result=evaluateCoverageBudgets(summary,JSON.parse(budgetText));
  console.log('ORVANTA COVERAGE SUMMARY '+JSON.stringify(summary));
  for(const check of result.checks){
    console.log((check.actual>=check.minimum?'PASS ':'FAIL ')+check.name+': '+check.actual.toFixed(2)+'% (minimum '+check.minimum.toFixed(2)+'%)');
  }
  if(!result.passed){
    for(const failure of result.failures)console.error(failure);
    process.exitCode=1;
  }
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(new URL(import.meta.url).pathname))await main();
