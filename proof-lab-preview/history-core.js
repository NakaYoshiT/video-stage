// Pure release comparison and history validation. No publishing or mutation.
import {FILE_NAMES,digest,validateManifest,verifyFile} from './review-core.js';
const idPattern=/^[a-z0-9][a-z0-9-]{1,79}$/;
const shaPattern=/^[0-9a-f]{64}$/;
const commitPattern=/^[0-9a-f]{40}$/;
export const decodeJson=b=>JSON.parse(new TextDecoder().decode(b));
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const equal=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
const labels={number:'番号',revision:'改訂番号',status:'公開状態',title:'タイトル',problem:'問題文',goal:'結論',fig:'図形',lines:'証明・空欄候補',levels:'難易度・語群'};
function keyed(items){
 if(!Array.isArray(items))throw Error('データ一覧が不正です');
 const m=new Map();for(const x of items){if(!x||typeof x.id!=='string'||!x.id||m.has(x.id))throw Error('IDが不正または重複しています');m.set(x.id,x)}return m;
}
function compareList(a,b,fieldLabels={}){
 const old=keyed(a),next=keyed(b),out=[];
 for(const [id,x] of old)if(!next.has(id))out.push({id,type:'removed',before:x.title||id,oldNumber:x.number});
 for(const [id,y] of next){
  const x=old.get(id);
  if(!x){out.push({id,type:'added',after:y.title||id,newNumber:y.number});continue}
  const fields=[...new Set([...Object.keys(x),...Object.keys(y)])].filter(k=>!equal(x[k],y[k])).map(k=>fieldLabels[k]||k);
  if(fields.length)out.push({id,type:'changed',before:x.title||id,after:y.title||id,oldNumber:x.number,newNumber:y.number,fields});
 }return out;
}
export function compareData(live,candidate){
 if(live?.schemaVersion!==1||candidate?.schemaVersion!==1)throw Error('問題データの形式が異なります');
 return {beforeCount:live.problems.length,afterCount:candidate.problems.length,problems:compareList(live.problems,candidate.problems,labels),notices:compareList(live.notices,candidate.notices,{date:'日付',title:'タイトル',body:'本文'}),reasonMasterChanged:!equal(live.reasonMaster,candidate.reasonMaster),dataVersionBefore:live.release,dataVersionAfter:candidate.release};
}
export async function compareRelease(m,live,candidate){
 validateManifest(m);
 const files=await Promise.all(FILE_NAMES.map(async name=>{
  const old=live[name],next=candidate[name];if(!old||!next)throw Error('比較ファイル不足: '+name);
  const base=m.baseline.files.find(f=>f.name===name),cand=m.candidate.files.find(f=>f.name===name);
  await verifyFile(cand,next);
  const currentHash=await digest(old);
  return {name,baselineMatches:old.byteLength===base.bytes&&currentHash===base.sha256,changed:old.byteLength!==cand.bytes||currentHash!==cand.sha256,currentSha256:currentHash,currentBytes:old.byteLength,candidateSha256:cand.sha256};
 }));
 return {files,baselineMatches:files.every(f=>f.baselineMatches),data:compareData(decodeJson(live['problems.json']),decodeJson(candidate['problems.json']))};
}
export function validateHistory(h){
 if(!h||h.schemaVersion!==1||!Array.isArray(h.entries)||h.entries.length>1000)throw Error('履歴形式が不正です');
 const seen=new Set();
 for(const e of h.entries){
  if(!e||typeof e.releaseId!=='string'||!idPattern.test(e.releaseId)||seen.has(e.releaseId)||typeof e.manifestSha256!=='string'||!shaPattern.test(e.manifestSha256)||!['candidate','production-baseline','promoted'].includes(e.kind)||typeof e.recordedOn!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(e.recordedOn)|| (e.kind!=='candidate'&&(typeof e.productionCommit!=='string'||!commitPattern.test(e.productionCommit))))throw Error('履歴項目が不正です');
  seen.add(e.releaseId);
 }return h;
}
export async function verifyArchive(entry,raw,files){
 if(await digest(raw)!==entry.manifestSha256)throw Error('履歴マニフェストの照合に失敗しました');
 const m=validateManifest(decodeJson(raw));
 if(m.releaseId!==entry.releaseId)throw Error('履歴リリースIDが不一致です');
 for(const f of m.candidate.files)await verifyFile(f,files[f.name]);
 if(entry.kind==='production-baseline'&&(m.baseline.commit!==entry.productionCommit||!m.candidate.files.every(f=>{let b=m.baseline.files.find(x=>x.name===f.name);return b.sha256===f.sha256&&b.gitBlob===f.gitBlob&&b.bytes===f.bytes})))throw Error('本番基準版の照合に失敗しました');
 return m;
}
// A rollback request is only an informational plan; it must be rechecked and explicitly authorized.
export function rollbackRequest(entry,m,comparison){
 if(!['production-baseline','promoted'].includes(entry.kind)||entry.releaseId!==m.releaseId)throw Error('本番履歴に登録された版のみ復元候補にできます');
 if(!comparison.files.some(f=>f.changed))throw Error('現在の本番と同じ版です。復元は不要です');
 return {schemaVersion:1,kind:'proof-lab-rollback-request-not-authorized',releaseId:m.releaseId,productionCommit:entry.productionCommit,manifestSha256:entry.manifestSha256,targetFiles:m.candidate.files,currentFiles:comparison.files.map(f=>({name:f.name,sha256:f.currentSha256,bytes:f.currentBytes})),createdAt:new Date().toISOString()};
}
