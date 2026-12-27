import {SESSION_KEY,checkPasscode,digest,validateManifest,verifyFile,allChecked,reviewReceipt} from './review-core.js';
import {decodeJson,compareRelease,validateHistory,verifyArchive,rollbackRequest} from './history-core.js';
const $=id=>document.getElementById(id);
let gateVersion=SESSION_KEY,manifestUrl=null,manifest=null,manifestDigest=null,checks={},reviewPath='',verified=false,loading=0,baselineOK=false,candidateBytes=null,compareToken=0,archiveToken=0;
const session={get(){try{return sessionStorage.getItem(gateVersion)==='ok'}catch{return false}},set(){try{sessionStorage.setItem(gateVersion,'ok')}catch{}},clear(){try{sessionStorage.removeItem(gateVersion)}catch{}}};
function readChecks(){try{return JSON.parse(localStorage.getItem('proof-lab-preview:checks:'+manifest.releaseId+':'+manifestDigest)||'{}')}catch{return {}}}
function saveChecks(){try{localStorage.setItem('proof-lab-preview:checks:'+manifest.releaseId+':'+manifestDigest,JSON.stringify(checks))}catch{}}
function drawChecks(){
 $('checkList').replaceChildren();
 for(let c of manifest.checks){let l=document.createElement('label'),i=document.createElement('input');i.type='checkbox';i.checked=checks[c.id]===true;i.addEventListener('change',()=>{checks[c.id]=i.checked;saveChecks();updateProgress()});l.append(i,document.createTextNode(c.label));$('checkList').append(l)}
 updateProgress();
}
function updateProgress(){$('progress').textContent=manifest.checks.filter(c=>checks[c.id]===true).length+' / '+manifest.checks.length;$('receipt').disabled=!verified||!baselineOK||!allChecked(manifest,checks)}
const fetchBytes=async path=>{let r=await fetch(path,{cache:'no-store',credentials:'same-origin'});if(!r.ok)throw Error('ファイルが取得できません：'+path);return r.arrayBuffer()};
async function loadReview(){
 let token=++loading;verified=false;baselineOK=false;candidateBytes=null;compareToken++;archiveToken++;$('reviewControls').hidden=true;$('app').removeAttribute('src');$('error').hidden=true;$('integrity').textContent='検証中';$('integrity').classList.remove('ok');
 try{
  let b=await fetchBytes('./manifest.json');let m=validateManifest(JSON.parse(new TextDecoder().decode(b)));let h=await digest(b);
  let files=Object.fromEntries(await Promise.all(m.candidate.files.map(async f=>{let bytes=await fetchBytes('./'+m.candidate.path+'/'+f.name);await verifyFile(f,bytes);return [f.name,bytes]})));
  if(token!==loading||$('review').hidden)return;
  manifest=m;manifestDigest=h;candidateBytes=files;verified=true;reviewPath='./'+m.candidate.path+'/index.html';
  $('releaseTitle').textContent='確認版 '+m.appVersion;$('summary').textContent=m.summary;$('candidateVersion').textContent='v'+m.appVersion;$('releaseId').textContent=m.releaseId;$('prepared').textContent='準備日 '+m.preparedOn;$('baselineVersion').textContent='基準コミット '+m.baseline.commit.slice(0,7);
  $('integrity').textContent='候補ファイル照合 OK';$('integrity').classList.add('ok');$('error').hidden=true;$('reviewControls').hidden=false;
  if(manifestUrl)URL.revokeObjectURL(manifestUrl);manifestUrl=URL.createObjectURL(new Blob([b],{type:'application/json'}));$('manifestDownload').href=manifestUrl;$('manifestDownload').download='proof-lab-manifest-'+m.releaseId+'.json';$('dataDownload').href='./'+m.candidate.path+'/problems.json';$('direct').href=reviewPath;$('app').src=reviewPath;$('hashes').textContent='確認版の識別値（SHA-256）\n'+h+'\n\n'+m.candidate.files.map(f=>f.name+'\n'+f.sha256).join('\n\n');checks=readChecks();drawChecks();device('auto');refreshComparison();loadHistory(token);
 }catch(e){if(token!==loading)return;$('reviewControls').hidden=true;$('error').hidden=false;$('error').textContent='確認版の読み込みに失敗しました。ページを再読み込みしてください。 '+e.message;$('integrity').textContent='検証失敗'}
}
function showReview(){$('gate').hidden=true;$('review').hidden=false;$('logout').hidden=false;$('code').value='';loadReview()}
function lock(){if(manifestUrl){URL.revokeObjectURL(manifestUrl);manifestUrl=null;}loading++;compareToken++;archiveToken++;verified=false;baselineOK=false;candidateBytes=null;session.clear();$('app').removeAttribute('src');$('reviewControls').hidden=true;$('review').hidden=true;$('logout').hidden=true;$('gate').hidden=false;$('gateStatus').textContent='';$('code').value='';$('code').focus()}
$('gateForm').addEventListener('submit',async e=>{e.preventDefault();$('unlock').disabled=true;try{if(await checkPasscode($('code').value)){session.set();showReview()}else{$('gateStatus').textContent='合言葉が違います。';$('code').select()}}catch{$('gateStatus').textContent='HTTPSで確認環境を開いてください。'}finally{$('unlock').disabled=false}});
$('logout').onclick=lock;
const sizes={pc:[1280,800],'ipad-landscape':[1024,768],'ipad-portrait':[768,1024],phone:[390,844]};
function device(name){let f=$('app');for(let b of document.querySelectorAll('[data-device]')){b.classList.toggle('active',b.dataset.device===name);b.setAttribute('aria-pressed',String(b.dataset.device===name))}if(name==='auto'){f.style.width='100%';f.style.height='max(650px,80vh)'}else{let [w,h]=sizes[name];f.style.width=w+'px';f.style.height=h+'px'}}
for(let b of document.querySelectorAll('[data-device]'))b.onclick=()=>device(b.dataset.device);
$('refresh').onclick=()=>{if(verified){$('app').src=reviewPath}};
$('reset').onclick=()=>{if(!manifest)return;checks={};saveChecks();drawChecks();$('receiptStatus').textContent='確認項目をリセットしました。'};
function downloadJson(data,name){let blob=new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000)}
const readFiles=async (path,names)=>Object.fromEntries(await Promise.all(names.map(async n=>[n,await fetchBytes(path+'/'+n)])));
const readProduction=()=>readFiles('../proof-lab',['index.html','problems.json']);
function el(tag,value,cls){let e=document.createElement(tag);if(value!==undefined)e.textContent=value;if(cls)e.className=cls;return e}
function renderData(dest,data){
 dest.replaceChildren(el('p','公開問題 '+data.beforeCount+'問 → '+data.afterCount+'問 ／ データ版 '+data.dataVersionBefore+' → '+data.dataVersionAfter));
 for(let [title,items] of [['問題の変更',data.problems],['お知らせの変更',data.notices]]){
  dest.append(el('strong',title+'（'+items.length+'件）'));
  let list=el('ul',undefined,'diff-list');
  if(!items.length)list.append(el('li','変更なし'));
  for(let x of items){let label={added:'追加',removed:'削除',changed:'変更'}[x.type],num=x.oldNumber!==undefined||x.newNumber!==undefined?(' 問題'+(x.oldNumber??'—')+' → '+(x.newNumber??'—')):'';list.append(el('li',label+num+'：'+(x.after||x.before)+' ['+x.id+']'+(x.fields?' ／ '+x.fields.join('・'):'')))}
  dest.append(list);
 }
 dest.append(el('p','共通根拠語群：'+(data.reasonMasterChanged?'変更あり':'変更なし')));
}
function renderFiles(dest,comparison,includeBaseline=true){
 dest.replaceChildren();for(let f of comparison.files){let row=el('div',undefined,'diff-row');row.append(el('strong',f.name),el('span',f.changed?'変更あり':'同一','diff-tag'+(f.changed?' changed':'')));if(includeBaseline&&!f.baselineMatches)row.append(el('span','基準不一致','diff-tag danger'));dest.append(row)}
}
async function refreshComparison(){
 if(!verified)return false;let token=++compareToken,m=manifest,c=candidateBytes;baselineOK=false;updateProgress();$('compareStatus').classList.remove('bad');$('compareStatus').textContent='本番ファイルを照合中…';$('diffFiles').replaceChildren();$('diffContent').replaceChildren();$('diffDetails').hidden=true;
 try{
  let live=await readProduction(),result=await compareRelease(m,live,c);
  if(token!==compareToken||!verified)return false;
  baselineOK=result.baselineMatches;renderFiles($('diffFiles'),result);renderData($('diffContent'),result.data);$('diffDetails').hidden=false;
  $('compareStatus').textContent=baselineOK?(result.files.some(f=>f.changed)?'本番基準一致。候補との差分があります。':'現在の本番と候補は同一です。'):'本番が基準から変更されています。確認記録の作成を停止しました。新しい候補が必要です。';
  $('compareStatus').classList.toggle('bad',!baselineOK);updateProgress();return baselineOK;
 }catch(e){if(token===compareToken&&verified){$('compareStatus').textContent='本番との照合に失敗しました。確認記録は作成できません。 '+e.message;$('compareStatus').classList.add('bad');updateProgress()}return false}
}
$('compareRefresh').onclick=refreshComparison;
$('receipt').onclick=async()=>{let token=loading,m=manifest,h=manifestDigest;try{if(!verified||!allChecked(m,checks))throw Error('確認項目をすべて確認してください');if(!await refreshComparison()||token!==loading||m!==manifest||!verified)return;let r=reviewReceipt(m,h,checks);downloadJson(r,'proof-lab-review-'+m.releaseId+'.json');$('receiptStatus').textContent='確認記録を作成しました。本番は未更新です。'}catch(e){$('receiptStatus').textContent=e.message}};
async function loadHistory(token){
 $('historyList').replaceChildren();$('archiveDetail').hidden=true;$('historyStatus').textContent='履歴を取得中…';
 try{
  let h=validateHistory(decodeJson(await fetchBytes('./history.json')));
  if(token!==loading||!verified)return;
  $('historyStatus').textContent=h.entries.length+'件の記録。復元候補は実際の本番履歴に登録された版だけです。';
  for(let entry of [...h.entries].reverse()){
   let row=el('div',undefined,'history-row'),info=el('div'),button=el('button','照合・比較','secondary');
   info.append(el('strong',entry.releaseId),el('small',entry.recordedOn+' ／ '+({candidate:'確認候補',promoted:'本番反映済み','production-baseline':'本番の基準版'}[entry.kind])+(entry.releaseId===manifest.releaseId?' ／ 現在の確認版':'')));
   button.onclick=()=>showArchive(entry);row.append(info,button);$('historyList').append(row);
  }
 }catch(e){if(token===loading&&verified)$('historyStatus').textContent='履歴を読み込めません。 '+e.message}
}
async function showArchive(entry){
 let token=++archiveToken;let m=null,stored=null;
 $('archiveDetail').hidden=false;$('archiveTitle').textContent=entry.releaseId;$('archiveStatus').textContent='旧版を照合中…';$('archiveDiff').replaceChildren();$('archiveOpen').hidden=true;$('rollbackRequest').disabled=true;$('rollbackRequest').onclick=null;
 try{
  const path='./releases/'+entry.releaseId;
  const raw=await fetchBytes(path+'/manifest.json');stored=await readFiles(path,['index.html','problems.json']);m=await verifyArchive(entry,raw,stored);
  const diff=await compareRelease(m,await readProduction(),stored);
  if(token!==archiveToken||!verified)return;
  $('archiveStatus').textContent='旧版の照合 OK ／ 生徒用 v'+m.appVersion;
  $('archiveOpen').href=path+'/index.html';$('archiveOpen').hidden=false;
  renderFiles($('archiveDiff'),diff,false);let content=el('div');renderData(content,diff.data);$('archiveDiff').append(content);
  if(entry.kind!=='candidate'&&diff.files.some(f=>f.changed)){
   $('rollbackRequest').disabled=false;$('rollbackRequest').onclick=async()=>{
    $('rollbackRequest').disabled=true;
    try{let fresh=await compareRelease(m,await readProduction(),stored);if(token!==archiveToken||!verified)return;let request=rollbackRequest(entry,m,fresh);downloadJson(request,'proof-lab-rollback-'+entry.releaseId+'.json');$('archiveStatus').textContent='復元依頼を作成しました。本番は未変更です。ChatGPTに渡して明示的に復元を依頼してください。'}catch(e){if(token===archiveToken)$('archiveStatus').textContent=e.message}finally{if(token===archiveToken&&verified)$('rollbackRequest').disabled=false}
   };
  }else if(entry.kind==='candidate')$('archiveStatus').textContent+='。未昇格の候補なので復元依頼は作成できません。';else $('archiveStatus').textContent+='。現在の本番と同一のため復元不要です。';
 }catch(e){if(token===archiveToken&&verified)$('archiveStatus').textContent='旧版の照合に失敗しました。 '+e.message}
}
if(session.get())showReview();else lock();
