import { readdir, readFile, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, extname, relative, resolve, sep } from 'node:path';

function isInside(root,path){
  const rel=relative(root,path);
  return rel!==''&&!rel.startsWith('..'+sep)&&rel!=='..';
}

export function scriptPathForUrl(rawUrl,root=process.cwd()){
  if(typeof rawUrl!=='string'||!rawUrl)return null;
  const projectRoot=resolve(root);
  let absolutePath;
  try{
    if(rawUrl.startsWith('file:')){
      absolutePath=resolve(fileURLToPath(new URL(rawUrl)));
    }else if(rawUrl.startsWith('http:')||rawUrl.startsWith('https:')){
      const url=new URL(rawUrl);
      if(!['127.0.0.1','localhost','::1'].includes(url.hostname))return null;
      const pathname=decodeURIComponent(url.pathname);
      if(!pathname.startsWith('/js/'))return null;
      const publicJsRoot=resolve(projectRoot,'public','js');
      absolutePath=resolve(publicJsRoot,pathname.slice('/js/'.length));
      if(!isInside(publicJsRoot,absolutePath))return null;
    }else{
      return null;
    }
  }catch{
    return null;
  }
  if(!isInside(projectRoot,absolutePath))return null;
  const rel=relative(projectRoot,absolutePath).split(sep).join('/');
  if(!/^(src|public\/js|scripts)\//.test(rel))return null;
  if(!['.js','.mjs','.cjs'].includes(extname(rel)))return null;
  return rel;
}

function rangesFor(functions){
  return (Array.isArray(functions)?functions:[])
    .flatMap(fn=>Array.isArray(fn.ranges)?fn.ranges:[])
    .filter(range=>Number.isFinite(range.startOffset)&&Number.isFinite(range.endOffset)&&range.endOffset>range.startOffset&&Number.isFinite(range.count));
}

function innermostCount(offset,ranges){
  let smallest=Infinity;
  let count=0;
  let found=false;
  for(const range of ranges){
    if(range.startOffset>offset||range.endOffset<=offset)continue;
    const width=range.endOffset-range.startOffset;
    if(width<smallest){
      smallest=width;
      count=range.count;
      found=true;
    }else if(width===smallest){
      count=Math.max(count,range.count);
    }
  }
  return found?count:null;
}

export function buildLcovRecord(filePath,source,functions){
  const ranges=rangesFor(functions);
  if(!ranges.length)return '';
  const lines=source.split('\n');
  const data=[];
  let offset=0;
  for(let index=0;index<lines.length;index++){
    const line=lines[index].replace(/\r$/,'');
    const trimmed=line.trim();
    const lineStart=offset;
    const lineEnd=lineStart+line.length;
    offset+=lines[index].length+1;
    if(!trimmed||trimmed.startsWith('//')||trimmed.startsWith('/*')||trimmed.startsWith('*')||trimmed.startsWith('*/')||trimmed.startsWith('#!'))continue;
    if(/^[{}()[\],;]+$/.test(trimmed))continue;

    let first=-1,last=-1;
    for(let pos=0;pos<line.length;pos++){
      if(!/\s/.test(line[pos])){if(first<0)first=pos;last=pos;}
    }
    if(first<0)continue;
    const firstCount=innermostCount(lineStart+first,ranges);
    const lastCount=innermostCount(lineStart+last,ranges);
    if(firstCount===null&&lastCount===null)continue;
    const hit=Math.max(firstCount??0,lastCount??0);
    data.push([index+1,hit]);
  }
  if(!data.length)return '';
  const hitLines=data.filter(([,count])=>count>0).length;
  return [
    'TN:',
    'SF:'+filePath,
    ...data.map(([line,count])=>'DA:'+line+','+count),
    'LF:'+data.length,
    'LH:'+hitLines,
    'end_of_record',
    ''
  ].join('\n');
}

async function walkJsonFiles(directory){
  let entries;
  try{entries=await readdir(directory,{withFileTypes:true});}
  catch(error){if(error.code==='ENOENT')return[];throw error;}
  const files=[];
  for(const entry of entries){
    const path=resolve(directory,entry.name);
    if(entry.isDirectory())files.push(...await walkJsonFiles(path));
    else if(entry.isFile()&&entry.name.endsWith('.json'))files.push(path);
  }
  return files;
}

async function readNodeScripts(directory){
  const scripts=[];
  for(const path of await walkJsonFiles(directory)){
    const payload=JSON.parse(await readFile(path,'utf8'));
    if(Array.isArray(payload.result))scripts.push(...payload.result);
  }
  return scripts;
}

export async function createLcovReport({nodeCoverageDir,browserCoveragePath,outputPath,root=process.cwd()}){
  const projectRoot=resolve(root);
  const scripts=await readNodeScripts(resolve(projectRoot,nodeCoverageDir));
  const browserPayload=JSON.parse(await readFile(resolve(projectRoot,browserCoveragePath),'utf8'));
  if(!Array.isArray(browserPayload.result))throw new Error('Browser coverage file must contain a V8 result array.');
  scripts.push(...browserPayload.result);

  const merged=new Map();
  for(const script of scripts){
    const filePath=scriptPathForUrl(script.url,projectRoot);
    if(!filePath)continue;
    let source;
    try{source=await readFile(resolve(projectRoot,filePath),'utf8');}
    catch(error){if(error.code==='ENOENT')continue;throw error;}
    const record=buildLcovRecord(filePath,source,script.functions);
    if(!record)continue;
    const lineMap=merged.get(filePath)||new Map();
    for(const match of record.matchAll(/^DA:(\d+),(\d+)$/gm)){
      const line=Number(match[1]),count=Number(match[2]);
      lineMap.set(line,Math.max(lineMap.get(line)||0,count));
    }
    merged.set(filePath,lineMap);
  }

  if(!merged.size)throw new Error('No repository JavaScript coverage was found in Node or browser V8 reports.');
  const output=[];
  let totalLines=0,coveredLines=0;
  for(const [filePath,lineMap] of [...merged.entries()].sort(([a],[b])=>a.localeCompare(b))){
    const entries=[...lineMap.entries()].sort(([a],[b])=>a-b);
    const hit=entries.filter(([,count])=>count>0).length;
    totalLines+=entries.length;
    coveredLines+=hit;
    output.push(['TN:','SF:'+filePath,...entries.map(([line,count])=>'DA:'+line+','+count),'LF:'+entries.length,'LH:'+hit,'end_of_record',''].join('\n'));
  }
  const target=resolve(projectRoot,outputPath);
  if(!isInside(projectRoot,target))throw new Error('LCOV output path must stay inside the project root.');
  await mkdir(dirname(target),{recursive:true});
  await writeFile(target,output.join(''),'utf8');
  return {files:merged.size,lines:totalLines,coveredLines,coveragePercent:totalLines?Number((coveredLines/totalLines*100).toFixed(2)):0,path:relative(projectRoot,target).split(sep).join('/')};
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [nodeCoverageDir,browserCoveragePath,outputPath]=process.argv.slice(2);
  if(!nodeCoverageDir||!browserCoveragePath||!outputPath){
    throw new Error('Usage: node scripts/v8-coverage-to-lcov.mjs <node-v8-dir> <browser-v8.json> <output-lcov.info>');
  }
  const result=await createLcovReport({nodeCoverageDir,browserCoveragePath,outputPath});
  console.log('ORVANTA LCOV COVERAGE '+JSON.stringify(result));
}
