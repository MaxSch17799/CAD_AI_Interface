import hashlib,json,sys,tempfile,unittest,uuid
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from reference_files import resolve_step

class ReferenceFilesTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.workspace=Path(self.tmp.name).resolve();self.project=str(uuid.uuid4());self.key=str(uuid.uuid4());self.root=self.workspace/self.project/'references';self.root.mkdir(parents=True)
    def write(self,text):
        data=('ISO-10303-21;\n'+text+'\nEND-ISO-10303-21;').encode()
        path=self.root/(self.key+'.step');path.write_bytes(data)
        asset=dict(id=self.key,kind='step',filename=path.name,bytes=len(data),sha256=hashlib.sha256(data).hexdigest())
        (self.root/'references.json').write_text(json.dumps([asset]))
        return path
    def test_scoped_verified_single_product(self):
        path=self.write("#1=PRODUCT('Part','','',());")
        self.assertEqual(resolve_step(self.workspace,self.project,self.key)[1],path)
        with self.assertRaises((ValueError,OSError)):resolve_step(self.workspace,str(uuid.uuid4()),self.key)
        path.write_text('tampered')
        with self.assertRaises(ValueError):resolve_step(self.workspace,self.project,self.key)
    def test_assembly_rejected_before_native_import(self):
        for content in ["#1=PRODUCT('Part','','',());#2=NEXT_ASSEMBLY_USAGE_OCCURRENCE('','','',#1,#1,$);","#1=PRODUCT('Part','','',());#2=PRODUCT('Part2','','',());","#1=MAPPED_ITEM(#2,#3);"]:
            self.write(content)
            with self.assertRaises(ValueError):resolve_step(self.workspace,self.project,self.key)

if __name__=='__main__':unittest.main()
