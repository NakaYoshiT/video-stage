// Read-only local CLI. No local production file edits, no git operations.
import {readFile} from 'node:fs/promises';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {validateHistory,verifyArchive,compareRelease,rollbackRequest} from './history-core.js';
import {FILE_NAMES} from './review-core.js';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
export async function planRollback(baseDir,id){
 const prev=join(baseDir,'proof-lab-preview'),live=join(baseDir,'proof-lab');
 const history=validateHistory(JSON.parse(await readFile(join(prev,'history.json'),'utf8')));
 const entry=history.entries.find(e=>e.releaseId===id);
 if(!entry||entry.kind==='candidate')throw Error('本番履歴に登録された版を指定してください');
 const archive=join(prev,'releases',entry.releaseId);
 const readPair=async dir=>Object.fromEntries(await Promise.all(FILE_NAMES.map(async name=>[name,await readFile(join(dir,name))])));
 const target=await readPair(archive),current=await readPair(live),m=await verifyArchive(entry,await readFile(join(archive,'manifest.json')),target);
 for(const f of m.candidate.files){const b=target[f.name],blob=createHash('sha1').update(Buffer.from('blob '+b.length+'\0')).update(b).digest('hex');if(blob!==f.gitBlob)throw Error('Git blob が不一致: '+f.name)}
 const comparison=await compareRelease(m,current,target);
 return {releaseId:id,productionCommit:entry.productionCommit,comparison,request:comparison.files.some(f=>f.changed)?rollbackRequest(entry,m,comparison):null,written:false,automaticDeploy:false};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))planRollback(root,process.argv[2]).then(x=>console.log(JSON.stringify(x,null,2))).catch(e=>{console.error(e.message);process.exitCode=1});
