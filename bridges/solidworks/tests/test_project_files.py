import json
from pathlib import Path
import sys
import tempfile
import unittest
import uuid
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from project_files import ProjectFiles

class ProjectFilesTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.workspace=Path(self.temp.name).resolve()
        self.project=str(uuid.uuid4());self.repo=ProjectFiles(self.workspace,self.project)
    def tearDown(self):self.temp.cleanup()
    def asset(self,kind='working',name='part.sldprt',model_id=None):
        folder={'working':'exports','checkpoint':'exports/.checkpoints','revision':'exports/.revisions'}[kind]
        path=self.repo.root/folder/name;path.write_bytes(b'native synthetic test bytes')
        return self.repo.register(path,kind,model_id,'Test'),path
    def test_restart_and_immutable_integrity(self):
        working,_=self.asset();snapshot,path=self.asset('checkpoint',model_id=working['modelId'])
        reopened=ProjectFiles(self.workspace,self.project)
        self.assertEqual(reopened.resolve(snapshot['id'])[1],path)
        path.write_bytes(b'changed')
        with self.assertRaisesRegex(ValueError,'integrity'):reopened.resolve(snapshot['id'])
        self.assertFalse(reopened.list(kinds=['checkpoint'])[0]['available'])
    def test_working_identity_persists_but_cross_project_ids_fail(self):
        asset,path=self.asset();path.write_bytes(b'new native state')
        changed=self.repo.register(path,'working',label='Saved')
        self.assertEqual(asset['id'],changed['id']);self.assertEqual(asset['modelId'],changed['modelId'])
        other=ProjectFiles(self.workspace,str(uuid.uuid4()))
        with self.assertRaises(ValueError):other.resolve(asset['id'])
    def test_bad_paths_duplicates_and_hardlinks_are_rejected(self):
        asset,path=self.asset()
        for filename in ['../outside.sldprt','C:/outside.sldprt','exports/part.sldprt:stream','exports/../part.sldprt']:
            with self.assertRaises(ValueError):self.repo.path(filename,'working',False)
        twin=path.with_name('linked.sldprt')
        try:
            import os;os.link(path,twin)
            with self.assertRaises(ValueError):self.repo.register(twin,'working')
            twin.unlink()
        except OSError:pass
        data=json.loads(self.repo.manifest.read_text());data['files'].append(dict(asset));self.repo.manifest.write_text(json.dumps(data))
        with self.assertRaisesRegex(ValueError,'Duplicate'):self.repo.read()
    def test_failed_manifest_commit_preserves_previous_revision(self):
        asset,_=self.asset();before=self.repo.manifest.read_bytes()
        with patch('project_files.os.replace',side_effect=OSError('injected failure')):
            with self.assertRaises(OSError):self.asset('revision',model_id=asset['modelId'])
        self.assertEqual(self.repo.manifest.read_bytes(),before)
        self.assertEqual(len(self.repo.read()),1)
    def test_missing_recovery_file_is_reported_unavailable(self):
        item,path=self.asset('checkpoint');path.unlink()
        rows=self.repo.list(kinds=['checkpoint'])
        self.assertEqual(rows[0]['id'],item['id']);self.assertFalse(rows[0]['available'])

if __name__=='__main__':unittest.main()
