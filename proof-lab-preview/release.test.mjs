import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,mkdtemp,rm,cp} from 'node:fs/promises';
import {join,dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {digest,checkPasscode,validateManifest,verifyFile,reviewReceipt,validateReceipt,allChecked} from './review-core.js';
import {planRelease,prepareLocal} from './release-check.mjs';
let dir=dirname(fileURLToPath(import.meta.url)),root=resolve(dir,'..'),raw=await readFile(join(dir,'manifest.json')),m=JSON.parse(raw),h=await digest(raw);
let valid=Object.fromEntries(m.checks.map(c=>[c.id,true]));
test('manifest and exact baseline files',async()=>{assert.equal(validateManifest(m),m);let p=await planRelease(root);assert.equal(p.manifestSha256,h);assert.deepEqual(p.changes,[]);assert.equal(p.reviewVerified,false);let j=JSON.parse(p.candidate['problems.json']);assert.equal(j.problems.length,9);assert.equal(j.release,'0.10')});
test('reject wrong passcode, accept configured one if supplied locally',async()=>{assert.equal(await checkPasscode('invalid-code'),false);if(process.env.PROOF_LAB_TEST_CODE)assert.equal(await checkPasscode(process.env.PROOF_LAB_TEST_CODE),true)});
test('manifest traversal and duplicate or missing file entries denied',()=>{for(let p of [{...m,candidate:{...m.candidate,path:'../proof-lab'}},{...m,candidate:{...m.candidate,files:[m.candidate.files[0],m.candidate.files[0]]}},{...m,releaseId:'../../bad'}])assert.throws(()=>validateManifest(p))});
test('file tampering, invalid or incomplete review record rejected',async()=>{await assert.rejects(verifyFile(m.candidate.files[0],new Uint8Array(3)));assert.throws(()=>reviewReceipt(m,h,{}));let r=reviewReceipt(m,h,valid);assert.equal(validateReceipt(m,h,r),true);assert.throws(()=>validateReceipt(m,'f'.repeat(64),r));assert.throws(()=>validateReceipt(m,h,{...r,checks:r.checks.slice(1)}));assert.throws(()=>validateReceipt(m,h,{...r,releaseId:'different'}));assert.equal(allChecked(m,valid),true)});
test('synthetic candidate: no writes without receipt and explicit command, exact local copy after confirmation',async()=>{let tmp=await mkdtemp(join(dir,'.proof-lab-release-test-'));try{
 let preview=join(tmp,'proof-lab-preview'),p=join(tmp,'proof-lab');await mkdir(preview,{recursive:true});await cp(join(root,'proof-lab'),p,{recursive:true});
 let mm=structuredClone(m);mm.releaseId='test-release';mm.candidate.path='releases/test-release';let dest=join(preview,mm.candidate.path);await mkdir(dest,{recursive:true});
 for(let f of mm.candidate.files){let b=await readFile(join(p,f.name));if(f.name==='index.html')b=Buffer.concat([b,Buffer.from('\n<!-- test candidate -->')]);await writeFile(join(dest,f.name),b);f.bytes=b.length;f.sha256=await digest(b);f.gitBlob=createHash('sha1').update(Buffer.from('blob '+b.length+'\0')).update(b).digest('hex')}
 // Baseline is independent from the candidate.
 let b0=await readFile(join(p,'index.html')),src=JSON.stringify(mm);await writeFile(join(preview,'manifest.json'),src);let rr=reviewReceipt(mm,await digest(src),valid),rp=join(tmp,'receipt.json');await writeFile(rp,JSON.stringify(rr));
 let plan=await planRelease(tmp,rp);assert.deepEqual(plan.changes,['index.html']);assert.deepEqual(await readFile(join(p,'index.html')),b0);
 await assert.rejects(prepareLocal(tmp,null,'本番反映 test-release'));await assert.rejects(prepareLocal(tmp,rp,'wrong'));assert.deepEqual(await readFile(join(p,'index.html')),b0);
 await writeFile(join(p,'index.html'),Buffer.concat([b0,Buffer.from('changed')]));await assert.rejects(prepareLocal(tmp,rp,'本番反映 test-release'));await writeFile(join(p,'index.html'),b0);
 assert.deepEqual(await prepareLocal(tmp,rp,'本番反映 test-release'),['index.html']);assert.deepEqual(await readFile(join(p,'index.html')),await readFile(join(dest,'index.html')));assert.deepEqual(await readFile(join(p,'problems.json')),await readFile(join(dest,'problems.json')));
 }finally{await rm(tmp,{recursive:true,force:true})}});
