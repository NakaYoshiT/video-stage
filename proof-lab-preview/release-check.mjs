// Local-only release planning. This file never commits, pushes, or deploys anything.
import {readFile,writeFile,mkdir,rename,rm} from 'node:fs/promises';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {validateManifest,verifyFile,validateReceipt,digest} from './review-core.js';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),preview=join(root,'proof-lab-preview'),prod=join(root,'proof-lab');
const blobHash=b=>createHash('sha1').update(Buffer.from('blob '+b.byteLength+'\0')).update(b).digest('hex');
export async function planRelease(baseDir=root,receiptPath=null){
 const prev=join(baseDir,'proof-lab-preview'), live=join(baseDir,'proof-lab'), raw=await readFile(join(prev,'manifest.json')),manifest=validateManifest(JSON.parse(raw.toString('utf8'))),manifestSha256=await digest(raw);
 const candidate={},production={};for(let f of manifest.candidate.files){let bytes=await readFile(join(prev,manifest.candidate.path,f.name));await verifyFile(f,bytes);if(blobHash(bytes)!==f.gitBlob)throw Error('候補 Git blob が不一致: '+f.name);candidate[f.name]=bytes}
 for(let f of manifest.baseline.files){let bytes=await readFile(join(live,f.name));await verifyFile(f,bytes);if(blobHash(bytes)!==f.gitBlob)throw Error('本番 Git blob が不一致: '+f.name);production[f.name]=bytes}
 if(receiptPath)validateReceipt(manifest,manifestSha256,JSON.parse(await readFile(receiptPath,'utf8')));
 return {manifest,manifestSha256,candidate,production,reviewVerified:!!receiptPath,changes:manifest.candidate.files.filter(f=>!candidate[f.name].equals(production[f.name])).map(f=>f.name)};
}
export async function prepareLocal(baseDir,receiptPath,confirmation){
 if(!receiptPath)throw Error('確認記録が必要です');const plan=await planRelease(baseDir,receiptPath);
 if(confirmation!=='本番反映 '+plan.manifest.releaseId)throw Error('リリースIDを含む明示的な確認文字列が必要です');
 // Re-read and confirm the exact file hashes before any replacement. No push.
 const checked=await planRelease(baseDir,receiptPath);if(checked.manifestSha256!==plan.manifestSha256)throw Error('確認後にマニフェストが変更されています');
 const live=join(baseDir,'proof-lab');let temps=[];
 try{for(let name of checked.changes){let tmp=join(live,'.'+name+'.proof-lab-review.tmp');await writeFile(tmp,checked.candidate[name],{flag:'wx'});temps.push([tmp,join(live,name)])}for(let [tmp,dest] of temps)await rename(tmp,dest)}
 finally{await Promise.all(temps.map(([tmp])=>rm(tmp,{force:true})))}
 return checked.changes;
}
async function cli(){
 const args=process.argv.slice(2),mode=args[0]||'verify';let receiptPath=args[1]?resolve(args[1]):null;
 if(mode==='verify'||mode==='plan'){
  if(mode==='plan'&&!receiptPath)throw Error('使用法: node proof-lab-preview/release-check.mjs plan 確認記録.json');
  let p=await planRelease(root,receiptPath);console.log(JSON.stringify({releaseId:p.manifest.releaseId,manifestSha256:p.manifestSha256,baseline:p.manifest.baseline.commit,candidateFiles:p.manifest.candidate.files,changes:p.changes,reviewVerified:p.reviewVerified,written:false,automaticDeploy:false},null,2));
 }else if(mode==='prepare-local'){
  if(args.length!==3)throw Error('使用法: node proof-lab-preview/release-check.mjs prepare-local 確認記録.json "本番反映 リリースID"');
  let changed=await prepareLocal(root,receiptPath,args[2]);console.log(JSON.stringify({preparedLocalFiles:changed.map(n=>'proof-lab/'+n),pushed:false,warning:'ローカル準備のみ。まだGitHub・本番は変更していません。'},null,2));
 }else throw Error('verify / plan / prepare-local のいずれかを指定してください');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))cli().catch(e=>{console.error(e.message);process.exitCode=1});
