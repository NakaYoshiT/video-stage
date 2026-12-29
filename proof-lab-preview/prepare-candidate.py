#!/usr/bin/env python3
"""Prepare a preview-only release from teacher-approved data. Never pushes or changes production."""
import math, argparse, datetime as dt, hashlib, json, pathlib, re, sys, tempfile, os, xml.etree.ElementTree as ET
ROOT=pathlib.Path(__file__).resolve().parent.parent
FILES=('index.html','problems.json')
KEYS={'schemaVersion','release','reasonMaster','notices','problems'}
PKEYS={'id','number','revision','status','title','problem','goal','fig','lines','levels'}
RID=re.compile(r'[a-z0-9][a-z0-9-]{1,79}\Z')
SHA=re.compile(r'[0-9a-f]{40}\Z')
SVG_NS='{http://www.w3.org/2000/svg}'
SVG_ATTRS=set('viewBox preserveAspectRatio width height role aria-label class id x y x1 y1 x2 y2 cx cy r rx ry points d transform fill fill-opacity stroke stroke-width stroke-opacity stroke-dasharray stroke-linecap stroke-linejoin opacity font-size font-family font-weight text-anchor dominant-baseline dx dy vector-effect'.split())
SVG_TAGS=set('svg g line polyline polygon path circle ellipse rect text tspan title desc'.split())
def check(ok,msg):
    if not ok: raise ValueError(msg)
def obj(x,keys,label):
    check(isinstance(x,dict) and set(x)==keys,label+'：項目が不正・未対応です')
def string(x,label,empty=False):
    check(isinstance(x,str) and (empty or x.strip()) and len(x)<=100000,label+'：文字列が不正です')
def strings(x,label):
    check(isinstance(x,list),label+'：配列が必要です')
    for v in x: string(v,label)
    check(len(x)==len(set(x)),label+'：重複があります')
def integer(x): return type(x) is int and x>0
def parse(raw):
    def pairs(xs):
        d={}
        for k,v in xs:
            check(k not in d,'JSONキーが重複しています: '+k);d[k]=v
        return d
    return json.loads(raw,object_pairs_hook=pairs,parse_constant=lambda s: (_ for _ in ()).throw(ValueError('非有限数: '+s)))
def date(x,label):
    check(isinstance(x,str) and re.fullmatch(r'\d{4}-\d{2}-\d{2}',x),label+'：日付が不正')
    dt.date.fromisoformat(x)
def svg(s,label):
    string(s,label)
    check(not re.search(r'<!|<\?|&(?!(?:amp|lt|gt|apos|quot);|#\d+;|#x[0-9a-fA-F]+;)',s),label+'：宣言や外部参照は不可')
    r=ET.fromstring(s)
    check(r.tag==SVG_NS+'svg' and 'viewBox' in r.attrib,label+'：SVG/viewBoxが必要')
    for e in r.iter():
        check(e.tag.startswith(SVG_NS) and e.tag[len(SVG_NS):] in SVG_TAGS,label+'：未許可のSVG要素')
        for k,v in e.attrib.items():
            check(k in SVG_ATTRS,label+'：未許可のSVG属性 '+k)
            check(not re.search(r'url\s*\(|javascript\s*:|data\s*:|https?\s*:|@import|\\',v,re.I),label+'：外部参照禁止')
    check(not r.tail or not r.tail.strip(),label+'：SVG外の内容は禁止')
def validate_links(p,label):
    d=p['figureLinks'];obj(d,{'version','style','items'},label+' 図形連動')
    check(type(d['version']) is int and d['version']==1,label+'：連動版が不正')
    style=d['style'];obj(style,{'color','second','width','opacity','fill'},label+' 強調設定')
    def num(v,lo,hi):return type(v) in (int,float) and math.isfinite(v) and lo<=v<=hi
    for k in ('color','second'):check(isinstance(style[k],str) and re.fullmatch(r'#[0-9a-fA-F]{6}',style[k]),label+'：色が不正')
    for k,lo,hi in [('width',1,10),('opacity',.1,1),('fill',0,.5)]:check(num(style[k],lo,hi),label+'：強調設定が不正')
    keys={f'{i}:{j}' for i,row in enumerate(p['lines']) for j,_ in enumerate(row)}; seen=set()
    check(isinstance(d['items'],list) and len(d['items'])<=len(keys),label+'：連動一覧が不正')
    counts={'point':1,'edge':2,'angle':3,'triangle':3}
    for item in d['items']:
        obj(item,{'key','shapes'},label+' 連動項目');k=item['key']
        check(isinstance(k,str) and k in keys and k not in seen,label+'：対応箇所が不正');seen.add(k)
        check(isinstance(item['shapes'],list) and 0<len(item['shapes'])<=100,label+'：形状一覧が不正')
        for shape in item['shapes']:
            obj(shape,{'kind','pts'},label+' 形状')
            check(shape['kind'] in counts and isinstance(shape['pts'],list) and len(shape['pts'])==counts[shape['kind']],label+'：形状が不正')
            check(all(isinstance(v,list) and len(v)==2 and all(num(x,-100000,100000) for x in v) for v in shape['pts']),label+'：座標が不正')

def validate(data):
    obj(data,KEYS,'承認済みデータ')
    check(type(data['schemaVersion']) is int and data['schemaVersion']==1,'schemaVersion=1のみ対応')
    string(data['release'],'データ版')
    strings(data['reasonMaster'],'共通根拠語群')
    check(isinstance(data['problems'],list) and isinstance(data['notices'],list),'問題・お知らせは配列が必要')
    ids=set();nums=set();reasons=set(data['reasonMaster']);formulas=set()
    for p in data['problems']:
        obj(p,PKEYS|({'figureLinks'} if 'figureLinks' in p else set()),'問題');label=str(p['id'])
        for k in ('id','title','problem','goal'):string(p[k],label+' '+k)
        check(p['id'] not in ids and integer(p['number']) and p['number'] not in nums and integer(p['revision']),label+'：ID/番号/改訂が不正')
        ids.add(p['id']);nums.add(p['number']);check(p['status']=='published',label+'：公開承認済み問題のみ利用可')
        svg(p['fig'],label)
        check(isinstance(p['lines'],list) and p['lines'],label+'：証明が必要')
        candidates={}
        for line in p['lines']:
            check(isinstance(line,list) and line,label+'：証明行が不正')
            for v in line:
                if isinstance(v,str): continue
                obj(v,{'id','a','h','kind'},label+' 空欄候補')
                for k in ('id','a','h'):string(v[k],label+' '+k,k=='h')
                check(v['id'] not in candidates and v['kind'] in ('reason','formula'),label+'：候補ID/分類が不正')
                candidates[v['id']]=v['a'];(reasons if v['kind']=='reason' else formulas).add(v['a'])
        if 'figureLinks' in p: validate_links(p,label)
        obj(p['levels'],{'easy','hard'},label+' 難易度')
        for name,l in p['levels'].items():
            obj(l,{'blanks','words'},label+' '+name)
            strings(l['blanks'],label+' 空欄');strings(l['words'],label+' 語群')
            check(l['blanks'] and all(b in candidates and candidates[b] in l['words'] for b in l['blanks']),label+'：空欄または正解語群が不足')
    check(not reasons&formulas,'根拠と式の分類が衝突しています')
    nids=set()
    for n in data['notices']:
        obj(n,{'id','date','title','body'},'お知らせ')
        for k in ('id','title','body'):string(n[k],'お知らせ '+k,k=='body')
        date(n['date'],'お知らせ');check(n['id'] not in nids,'お知らせID重複');nids.add(n['id'])
    check([p['number'] for p in data['problems']]==sorted(nums),'問題順が番号順ではありません。Studioで確認してください')
    return data
def dump(x): return (json.dumps(x,ensure_ascii=False,indent=2)+'\n').encode('utf-8')
def hash256(b): return hashlib.sha256(b).hexdigest()
def file_info(name,b):
    return {'name':name,'bytes':len(b),'sha256':hash256(b),'gitBlob':hashlib.sha1(f'blob {len(b)}\0'.encode()+b).hexdigest()}
def unpack(raw):
    data=parse(raw)
    if isinstance(data,dict) and data.get('kind')=='proof-lab-preview-request':
        obj(data,{'schemaVersion','kind','studioVersion','createdAt','approvedData','approvedSha256'},'確認候補依頼')
        check(data['schemaVersion']==1,'依頼バージョン不正')
        string(data['studioVersion'],'Studio版');string(data['createdAt'],'作成日時');check(isinstance(data['approvedData'],str) and 0<len(data['approvedData'])<=5_000_000,'承認済みJSONのサイズが不正')
        b=data['approvedData'].encode('utf-8')
        check(hash256(b)==data['approvedSha256'],'承認済みJSONの照合失敗')
        return validate(parse(b)),data['studioVersion']
    return validate(data),None
def embed(base,data):
    pattern=re.compile(r'(<script id="offline-data" type="application/json">)(.*?)(</script>)',re.S)
    text=base.decode('utf-8');matches=list(pattern.finditer(text))
    check(len(matches)==1,'オフラインJSONの埋込位置が一意ではありません')
    # Every less-than is escaped, so arbitrary text cannot close the script tag.
    payload=dump(data).decode().replace('<','\\u003c').replace('>','\\u003e').replace('&','\\u0026')
    out=pattern.sub(lambda m:m[1]+payload+m[3],text)
    check(parse(pattern.search(out)[2])==data,'オフラインデータ照合失敗')
    return out.encode('utf-8')
def prepare(root,input_path,release_id,commit,studio_version,summary,app_version=None,write=False):
    check(isinstance(release_id,str) and RID.fullmatch(release_id),'リリースIDが不正')
    check(isinstance(commit,str) and SHA.fullmatch(commit),'本番GitコミットSHAが不正')
    approved,source_version=unpack(input_path.read_bytes())
    if source_version: check(studio_version==source_version,'Studio版の指定が依頼と異なります')
    preview=root/'proof-lab-preview';prod=root/'proof-lab'
    old={n:(prod/n).read_bytes() for n in FILES}
    baseline=parse(old['problems.json']);validate(baseline)
    current=parse((preview/'manifest.json').read_bytes())
    history=parse((preview/'history.json').read_bytes())
    check(history.get('schemaVersion')==1 and isinstance(history.get('entries'),list),'履歴が不正')
    check(not any(e['releaseId']==release_id for e in history['entries']),'リリースIDは使用済みです')
    dest=preview/'releases'/release_id;check(not dest.exists(),'既存リリースの上書きは禁止')
    # A linked-data import must preserve the already reviewed candidate engine.
    engine=old['index.html'];version=baseline['release']
    if approved['release']=='0.21' or any('figureLinks' in p for p in approved['problems']):
        check(current['appVersion']=='0.21','v0.21の候補エンジンが必要です')
        check(current['candidate']['path']=='releases/'+current['releaseId'] and RID.fullmatch(current['releaseId']),'候補パスが不正')
        engine=(preview/current['candidate']['path']/'index.html').read_bytes()
        check(file_info('index.html',engine)==next(f for f in current['candidate']['files'] if f['name']=='index.html'),'候補エンジンの照合失敗')
        version='0.21'
    check(app_version is None or app_version==version,'エンジン版の指定が不正')
    check(baseline!=approved,'本番と同じデータです。新候補は不要です')
    new={'problems.json':dump(approved),'index.html':embed(engine,approved)}
    m={'schemaVersion':1,'releaseId':release_id,'studioVersion':studio_version,'appVersion':version,'preparedOn':dt.datetime.now(dt.timezone(dt.timedelta(hours=9))).date().isoformat(),'summary':summary,'baseline':{'commit':commit,'files':[file_info(n,old[n]) for n in FILES]},'candidate':{'path':'releases/'+release_id,'files':[file_info(n,new[n]) for n in FILES]},'checks':current['checks']}
    raw=dump(m);history['entries'].append({'releaseId':release_id,'kind':'candidate','recordedOn':m['preparedOn'],'manifestSha256':hash256(raw)})
    result={'releaseId':release_id,'problems':len(approved['problems']),'notices':len(approved['notices']),'manifestSha256':hash256(raw),'files':m['candidate']['files'],'written':write,'productionWritten':False,'automaticDeploy':False}
    if write:
        # Stage all files in a new directory; no Git or production writes.
        dest.mkdir(parents=False,exist_ok=False)
        try:
            for n,b in new.items():(dest/n).write_bytes(b)
            (dest/'manifest.json').write_bytes(raw)
            for n,b in new.items():check((dest/n).read_bytes()==b,'候補保存照合失敗')
            # Manifest points to complete immutable candidate; history is appended first.
            for path,b in [(preview/'history.json',dump(history)),(preview/'manifest.json',raw)]:
                fd,tmp=tempfile.mkstemp(dir=preview,prefix='.candidate-')
                with os.fdopen(fd,'wb') as f:f.write(b)
                os.replace(tmp,path)
        except Exception:
            # Leave the isolated archive for inspection; do not overwrite an existing release.
            raise
    return result
def main():
    p=argparse.ArgumentParser();p.add_argument('approved_json',type=pathlib.Path);p.add_argument('--id',required=True);p.add_argument('--baseline-commit',required=True);p.add_argument('--studio-version',required=True);p.add_argument('--summary',required=True);p.add_argument('--write-preview',action='store_true');a=p.parse_args()
    print(json.dumps(prepare(ROOT,a.approved_json,a.id,a.baseline_commit,a.studio_version,a.summary,write=a.write_preview),ensure_ascii=False,indent=2))
if __name__=='__main__':
    try:main()
    except (ValueError,OSError,ET.ParseError,KeyError,TypeError) as e:print('候補準備を中止: '+str(e),file=sys.stderr);sys.exit(1)
