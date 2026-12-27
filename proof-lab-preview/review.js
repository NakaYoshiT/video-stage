import {SESSION_KEY,checkPasscode,digest,validateManifest,verifyFile,allChecked,reviewReceipt} from './review-core.js';
const $=id=>document.getElementById(id);
let gateVersion=SESSION_KEY,manifest=null,manifestDigest=null,checks={},reviewPath='',verified=false,loading=0;
const session={get(){try{return sessionStorage.getItem(gateVersion)==='ok'}catch{return false}},set(){try{sessionStorage.setItem(gateVersion,'ok')}catch{}},clear(){try{sessionStorage.removeItem(gateVersion)}catch{}}};
function readChecks(){try{return JSON.parse(localStorage.getItem('proof-lab-preview:checks:'+manifest.releaseId+':'+manifestDigest)||'{}')}catch{return {}}}
function saveChecks(){try{localStorage.setItem('proof-lab-preview:checks:'+manifest.releaseId+':'+manifestDigest,JSON.stringify(checks))}catch{}}
function drawChecks(){
 $('checkList').replaceChildren();
 for(let c of manifest.checks){let l=document.createElement('label'),i=document.createElement('input');i.type='checkbox';i.checked=checks[c.id]===true;i.addEventListener('change',()=>{checks[c.id]=i.checked;saveChecks();updateProgress()});l.append(i,document.createTextNode(c.label));$('checkList').append(l)}
 updateProgress();
}
function updateProgress(){$('progress').textContent=manifest.checks.filter(c=>checks[c.id]===true).length+' / '+manifest.checks.length;$('receipt').disabled=!verified||!allChecked(manifest,checks)}
const fetchBytes=async path=>{let r=await fetch(path,{cache:'no-store',credentials:'same-origin'});if(!r.ok)throw Error('ファイルが取得できません：'+path);return r.arrayBuffer()};
async function loadReview(){
 let token=++loading;verified=false;$('reviewControls').hidden=true;$('app').removeAttribute('src');$('error').hidden=true;$('integrity').textContent='検証中';$('integrity').classList.remove('ok');
 try{
  let b=await fetchBytes('./manifest.json');let m=validateManifest(JSON.parse(new TextDecoder().decode(b)));let h=await digest(b);
  await Promise.all(m.candidate.files.map(async f=>verifyFile(f,await fetchBytes('./'+m.candidate.path+'/'+f.name))));
  if(token!==loading||$('review').hidden)return;
  manifest=m;manifestDigest=h;verified=true;reviewPath='./'+m.candidate.path+'/index.html';
  $('releaseTitle').textContent='確認版 '+m.appVersion;$('summary').textContent=m.summary;$('candidateVersion').textContent='v'+m.appVersion;$('releaseId').textContent=m.releaseId;$('prepared').textContent='準備日 '+m.preparedOn;$('baselineVersion').textContent='基準コミット '+m.baseline.commit.slice(0,7);
  $('integrity').textContent='候補ファイル照合 OK';$('integrity').classList.add('ok');$('error').hidden=true;$('reviewControls').hidden=false;
  $('direct').href=reviewPath;$('app').src=reviewPath;$('hashes').textContent='確認版の識別値（SHA-256）\n'+h+'\n\n'+m.candidate.files.map(f=>f.name+'\n'+f.sha256).join('\n\n');checks=readChecks();drawChecks();device('auto');
 }catch(e){if(token!==loading)return;$('reviewControls').hidden=true;$('error').hidden=false;$('error').textContent='確認版の読み込みに失敗しました。ページを再読み込みしてください。 '+e.message;$('integrity').textContent='検証失敗'}
}
function showReview(){$('gate').hidden=true;$('review').hidden=false;$('logout').hidden=false;$('code').value='';loadReview()}
function lock(){loading++;verified=false;session.clear();$('app').removeAttribute('src');$('reviewControls').hidden=true;$('review').hidden=true;$('logout').hidden=true;$('gate').hidden=false;$('gateStatus').textContent='';$('code').value='';$('code').focus()}
$('gateForm').addEventListener('submit',async e=>{e.preventDefault();$('unlock').disabled=true;try{if(await checkPasscode($('code').value)){session.set();showReview()}else{$('gateStatus').textContent='合言葉が違います。';$('code').select()}}catch{$('gateStatus').textContent='HTTPSで確認環境を開いてください。'}finally{$('unlock').disabled=false}});
$('logout').onclick=lock;
const sizes={pc:[1280,800],'ipad-landscape':[1024,768],'ipad-portrait':[768,1024],phone:[390,844]};
function device(name){let f=$('app');for(let b of document.querySelectorAll('[data-device]')){b.classList.toggle('active',b.dataset.device===name);b.setAttribute('aria-pressed',String(b.dataset.device===name))}if(name==='auto'){f.style.width='100%';f.style.height='max(650px,80vh)'}else{let [w,h]=sizes[name];f.style.width=w+'px';f.style.height=h+'px'}}
for(let b of document.querySelectorAll('[data-device]'))b.onclick=()=>device(b.dataset.device);
$('refresh').onclick=()=>{if(verified){$('app').src=reviewPath}};
$('reset').onclick=()=>{if(!manifest)return;checks={};saveChecks();drawChecks();$('receiptStatus').textContent='確認項目をリセットしました。'};
$('receipt').onclick=()=>{try{if(!verified)throw Error('候補ファイルを検証してください');let r=reviewReceipt(manifest,manifestDigest,checks),blob=new Blob([JSON.stringify(r,null,2)+'\n'],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='proof-lab-review-'+manifest.releaseId+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);$('receiptStatus').textContent='確認記録を作成しました。本番は未更新です。'}catch(e){$('receiptStatus').textContent=e.message}};
if(session.get())showReview();else lock();
