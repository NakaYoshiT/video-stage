import copy, importlib.util, json, pathlib, shutil, tempfile, unittest, hashlib, re
HERE=pathlib.Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('prep',HERE/'prepare-candidate.py');prep=importlib.util.module_from_spec(spec);spec.loader.exec_module(prep)
class CandidateTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.root=pathlib.Path(self.tmp.name)
        shutil.copytree(HERE.parent/'proof-lab',self.root/'proof-lab')
        p=self.root/'proof-lab-preview';p.mkdir()
        for n in ['manifest.json','history.json']:shutil.copyfile(HERE/n,p/n)
        shutil.copytree(HERE/'releases',p/'releases')
        self.live={n:(self.root/'proof-lab'/n).read_bytes() for n in prep.FILES}
        self.data=prep.parse(self.live['problems.json']);self.changed=copy.deepcopy(self.data)
        self.changed['problems'][0]['title']+='（テスト）'
        self.input=self.root/'approved.json'
    def tearDown(self):self.tmp.cleanup()
    def call(self,data=None,write=False,id='test-candidate'):
        self.input.write_bytes(prep.dump(self.changed if data is None else data))
        return prep.prepare(self.root,self.input,id,'a'*40,'0.20','テスト',write=write)
    def assertLive(self):
        for n,b in self.live.items():self.assertEqual((self.root/'proof-lab'/n).read_bytes(),b)
    def test_existing_all_nine(self):self.assertEqual(len(prep.validate(self.data)['problems']),9)
    def test_dry_run(self):
        p=self.call();self.assertFalse(p['written']);self.assertFalse((self.root/'proof-lab-preview/releases/test-candidate').exists());self.assertLive()
    def test_write_exact_snapshot_and_history(self):
        p=self.call(write=True);dest=self.root/'proof-lab-preview/releases/test-candidate';m=prep.parse((dest/'manifest.json').read_bytes())
        self.assertEqual((dest/'manifest.json').read_bytes(),(dest.parent.parent/'manifest.json').read_bytes())
        self.assertEqual(prep.parse((dest/'problems.json').read_bytes()),self.changed)
        for n in prep.FILES:self.assertEqual(prep.file_info(n,(dest/n).read_bytes()),next(f for f in m['candidate']['files'] if f['name']==n))
        payload=re.search(r'<script id="offline-data" type="application/json">(.*?)</script>',(dest/'index.html').read_text(),re.S)[1];self.assertEqual(prep.parse(payload),self.changed)
        self.assertEqual(prep.parse((dest.parent.parent/'history.json').read_bytes())['entries'][-1]['manifestSha256'],p['manifestSha256'])
        with self.assertRaises(ValueError):self.call(write=True)
        self.assertLive()
    def test_no_op_and_path(self):
        for data,id in [(self.data,'test-candidate'),(self.changed,'../unsafe')]:
            with self.assertRaises(ValueError):self.call(data,id=id)
        self.assertLive()
    def test_unsafe_schema_and_svg(self):
        for change in [lambda d:d.update(drafts=[]),lambda d:d['problems'][0].update(status='draft'),lambda d:d['problems'][0].update(fig='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1" onload="alert(1)"/>'),lambda d:d['problems'][0].update(fig='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><script>bad</script></svg>'),lambda d:d['problems'][0].update(fig='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><path fill="url(https://x)" d="M0 0"/></svg>'),lambda d:d['problems'][0]['levels']['easy'].update(words=[]),lambda d:d['problems'][1].update(number=d['problems'][0]['number']),lambda d:d['reasonMaster'].append('AO＝BO')]:
            d=copy.deepcopy(self.changed);change(d)
            with self.assertRaises(ValueError):self.call(d)
        self.assertLive()
    def test_envelope_and_tampering(self):
        s=prep.dump(self.changed).decode();e={'schemaVersion':1,'kind':'proof-lab-preview-request','studioVersion':'0.20','createdAt':'2026-12-28T00:00:00Z','approvedData':s,'approvedSha256':prep.hash256(s.encode())}
        self.assertEqual(prep.unpack(prep.dump(e)),(self.changed,'0.20'))
        e['approvedSha256']='f'*64
        with self.assertRaises(ValueError):prep.unpack(prep.dump(e))
    def test_script_termination_and_independent_blanks(self):
        d=copy.deepcopy(self.changed);d['notices'][0]['body']='</script><script>alert(1)</script>';p=d['problems'][0];p['levels']['hard']['blanks']=['b1'];p['levels']['easy']['blanks']=['b2'];prep.validate(d)
        out=prep.embed(self.live['index.html'],d);self.assertNotIn(b'</script><script>alert(1)',out)
        payload=re.search(rb'<script id="offline-data" type="application/json">(.*?)</script>',out,re.S)[1];self.assertEqual(prep.parse(payload),d)
if __name__=='__main__':unittest.main()
