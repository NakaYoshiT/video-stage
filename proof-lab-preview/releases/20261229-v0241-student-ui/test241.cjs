const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const path=require('path');const here=__dirname;const oldPath=fs.existsSync(path.join(here,'old.html'))?path.join(here,'old.html'):path.join(here,'../20261229-v024-student-ui/index.html');const html=fs.readFileSync(path.join(here,'index.html'),'utf8'),old=fs.readFileSync(oldPath,'utf8'),data=JSON.parse(fs.readFileSync(path.join(here,'problems.json'),'utf8'));
const script=h=>h.match(/<script>\n([\s\S]*)<\/script>/)[1];
new vm.Script(script(html));assert.deepEqual(JSON.parse(html.match(/<script id="offline-data" type="application\/json">([\s\S]*?)<\/script>/)[1]),data);
assert.equal(data.problems.length,10);
const src=script(html),oldSrc=script(old);
const extract=(s,from,to)=>s.slice(s.indexOf(from),s.indexOf(to,s.indexOf(from)));
const core=extract(src,'const allProblems=','function showHome')+extract(src,'const kind=','// v0.21')+extract(src,'const link22NS=','function link22Style');
assert.equal(extract(src,'function link22Eligible','function link22Style'),extract(oldSrc,'function link22Eligible','function link22Style'));
const helpers=extract(src,'const clamp241=','let prefKey241=')+extract(src,'function nextBlank241','function focusSlot241');
const fake={values:[],checked:false};let ctx=vm.createContext({data,document:{getElementById:()=>({})},innerWidth:1180,innerHeight:820});vm.runInContext(core+helpers,ctx);const E=s=>vm.runInContext(s,ctx);
let patterns=0,slots=0,swaps=0,gates=0,mismatches=0;
for(let i=0;i<data.problems.length;i++)for(const lv of ['hard','easy']){
 E('idx='+i+';level='+JSON.stringify(lv));let p=data.problems[i];const hidden=new Set(p.lines.flatMap((r,j)=>r.map((a,k)=>typeof a==='object'&&p.levels[lv].blanks.includes(a.id)?j+':'+k:null).filter(Boolean)));const entries=()=>JSON.parse(E('JSON.stringify(link22Entries(allProblems[idx],state()))'));const visibleOnly=()=>assert(entries().every(e=>!hidden.has(e.key)));
 assert.equal(E('state().slots.length'),hidden.size);visibleOnly();let n=E('state().slots.length');
 for(let j=0;j<n;j++){
  assert.equal(E('nextBlank241(state(),'+(j-1)+')'),j);
  assert(E('state().pool.includes(state().slots['+j+'].a)'));
  E('state().undo241=state().values.slice()');
  assert(E('applyPlacement(state(),'+j+',state().slots['+j+'].a)'));visibleOnly();
  assert(E('clearPlacement(state(),'+j+')'));assert.equal(E('state().values['+j+']'),null);
  assert(E('applyPlacement(state(),'+j+',state().slots['+j+'].a)'));slots++;
  const wrong=E('state().pool.find(w=>kind(w)!==kind(state().slots['+j+'].a))');
  if(wrong){assert(!E('applyPlacement(state(),'+j+','+JSON.stringify(wrong)+')'));mismatches++}
 }
 assert.equal(E('nextBlank241(state(),0)'),null);E('state().checked=true');assert(entries().every(e=>!hidden.has(e.key)||E('state().checked')));gates++;
 for(let a=0;a<n;a++){const j=E('state().slots.findIndex((x,i)=>i!=='+a+'&&kind(x.a)===kind(state().slots['+a+'].a))');if(j>=0){E('state().undo241=state().values.slice()');assert(E('applyPlacement(state(),'+j+',state().values['+a+'],'+a+')'));assert.equal(E('state().checked'),false);visibleOnly();E('state().values=state().undo241.slice();state().undo241=null;state().checked=false');swaps++;break}}
 E('state().checked=true;state().values[0]="誤答"');assert(entries().every(e=>e.slot!==0));E('state().checked=false');visibleOnly();patterns++;
}
assert.equal(E('sanitize241({left:999,upper:-5,font:999,auto:false,density:"bad"}).left'),60);
assert.equal(E('sanitize241({left:999,upper:-5,font:999,auto:false,density:"bad"}).upper'),25);
assert.equal(E('sanitize241({left:999,upper:-5,font:999,auto:false,density:"bad"}).font'),130);
assert.equal(E('sanitize241({auto:false}).auto'),false);
assert.equal(E('sanitize241(null).density'),'auto');
assert.equal(E('orient241()'),'tablet-land');
let ids=[...html.slice(0,html.indexOf('<script id="offline-data"')).matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(ids).size,ids.length);
for(let m of src.matchAll(/\$\('([^']+)'\)/g))assert(ids.includes(m[1]),'missing ID '+m[1]);
assert(!html.includes('id="mode24"'));assert(html.includes('id="proofScroll241"'));assert(html.includes('id="splitLR241"'));
console.log({patterns,slots,swaps,gates,mismatches,syntax:'PASS',data:'PASS',prefs:'PASS',domIds:'PASS'});
