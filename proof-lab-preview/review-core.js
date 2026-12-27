export const GATE_HASH='324f7ccc3668ed7c4a8b3d49ed86b089bf9cafbed61717d035671a66eab9243d';
export const SESSION_KEY='proof-lab-preview:gate-v1';
export const FILE_NAMES=['index.html','problems.json'];
const hex=(v)=>[...new Uint8Array(v)].map(n=>n.toString(16).padStart(2,'0')).join('');
export async function digest(bytes){return hex(await crypto.subtle.digest('SHA-256',typeof bytes==='string'?new TextEncoder().encode(bytes):bytes))}
export async function checkPasscode(value){return (await digest(String(value).trim()))===GATE_HASH}
const isHash=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s);
function fileList(files){if(!Array.isArray(files)||files.length!==FILE_NAMES.length)throw Error('ファイル一覧が不正です');for(let n of FILE_NAMES){let f=files.find(x=>x?.name===n);if(!f||!isHash(f.sha256)||!Number.isSafeInteger(f.bytes)||f.bytes<=0||!(/^[0-9a-f]{40}$/.test(f.gitBlob)))throw Error('ファイル情報が不正です: '+n)}return files}
export function validateManifest(m){
 if(!m||m.schemaVersion!==1||!(/^[a-z0-9][a-z0-9-]{1,79}$/.test(m.releaseId))||m.candidate?.path!=='releases/'+m.releaseId||!(/^[0-9a-f]{40}$/.test(m.baseline?.commit))||typeof m.summary!=='string'||typeof m.appVersion!=='string'||typeof m.studioVersion!=='string')throw Error('確認版の情報が不正です');
 fileList(m.candidate.files);fileList(m.baseline.files);
 if(!Array.isArray(m.checks)||m.checks.length<1||m.checks.length>20||new Set(m.checks.map(c=>c?.id)).size!==m.checks.length||m.checks.some(c=>!c||!(/^[a-z0-9-]+$/.test(c.id))||typeof c.label!=='string'||!c.label))throw Error('確認項目が不正です');return m;
}
export async function verifyFile(file,bytes){if(bytes.byteLength!==file.bytes||(await digest(bytes))!==file.sha256)throw Error(file.name+' の内容が確認版の記録と一致しません');return true}
export function allChecked(m,checks){return m.checks.every(c=>checks[c.id]===true)}
export function reviewReceipt(m,manifestDigest,checks,now=new Date()){
 validateManifest(m);if(!isHash(manifestDigest)||!allChecked(m,checks))throw Error('確認項目をすべて確認してください');
 return {schemaVersion:1,kind:'proof-lab-review-receipt',decision:'reviewed-ok-not-published',releaseId:m.releaseId,manifestSha256:manifestDigest,reviewedAt:now.toISOString(),candidateFiles:m.candidate.files,baseline:m.baseline,checks:m.checks.map(c=>({id:c.id,checked:true}))};
}
export function validateReceipt(m,manifestDigest,r){
 if(!r||r.schemaVersion!==1||r.kind!=='proof-lab-review-receipt'||r.decision!=='reviewed-ok-not-published'||r.releaseId!==m.releaseId||r.manifestSha256!==manifestDigest||!Number.isFinite(Date.parse(r.reviewedAt)))throw Error('確認記録がこのリリースと一致しません');
 if(JSON.stringify(r.candidateFiles)!==JSON.stringify(m.candidate.files)||JSON.stringify(r.baseline)!==JSON.stringify(m.baseline))throw Error('確認記録のファイル情報が一致しません');
 if(!Array.isArray(r.checks)||r.checks.length!==m.checks.length||new Set(r.checks.map(c=>c.id)).size!==r.checks.length||!m.checks.every(c=>r.checks.some(k=>k.id===c.id&&k.checked===true)))throw Error('確認記録の確認項目が不足しています');return true;
}
