"""Local upgrade evidence only. Reads the application's project DB, never provider auth."""
import hashlib,json,os,sqlite3,sys
import re
from pathlib import Path
root=Path(__file__).resolve().parents[1]
artifacts=root/'artifacts';artifacts.mkdir(exist_ok=True)
source=Path(os.environ['APPDATA'])/'CAD Copilot'/'workspace'/'projects.db'
version=os.environ.get('CAD_COPILOT_UPGRADE_VERSION',json.loads((root/'package.json').read_text())['version'])
assert re.fullmatch(r'[0-9]+\.[0-9]+(?:\.[0-9]+)?',version),'Use a numeric major.minor or major.minor.patch upgrade version.'
backup=artifacts/('pre-'+version+'-upgrade.db')
def open_readonly(path):return sqlite3.connect(path.resolve().as_uri()+'?mode=ro',uri=True)
def records(db):return {id:json.loads(data) for id,data in db.execute('select id,data from projects')}
if sys.argv[1]=='backup':
    if backup.exists():raise RuntimeError('Upgrade backup already exists; preserve the first evidence.')
    with open_readonly(source) as src,sqlite3.connect(backup) as dst:src.backup(dst)
    print(json.dumps(dict(backupCreated=True,projects=len(records(open_readonly(backup))))))
elif sys.argv[1]=='compare':
    with open_readonly(backup) as before,open_readonly(source) as after:
        a,b=records(before),records(after)
        assert a.keys()==b.keys(),'Project membership changed.'
        assert before.execute('select key,data from preferences order by key').fetchall()==after.execute('select key,data from preferences order by key').fetchall(),'Preferences changed.'
        changes={};appended_reads={}
        for id in a:
            changed=[k for k in a[id].keys()|b[id].keys() if a[id].get(k)!=b[id].get(k)]
            if 'operations' in changed and '--allow-startup-reads' in sys.argv:
                previous,current=a[id]['operations'],b[id]['operations']
                assert current[:len(previous)]==previous,'Existing native operation history changed.'
                extra=current[len(previous):]
                readonly={'get_viewport','get_model_state','list_documents','get_selection','get_assembly_structure','inspect_geometry','validate_model','list_project_parts','list_checkpoints'}
                assert extra and all(op['operation'] in readonly for op in extra),'A write was added during installed startup.'
                appended_reads[id]=[op['operation'] for op in extra]
                changed.remove('operations')
            assert set(changed)<={'binding','targetModelId','threadId','preferredCad','updatedAt'},(id,changed)
            if changed:changes[id]=changed
        report=dict(passed=True,projectCount=len(a),preferencesExact=True,conversationsPlansConsentExact=True,identityMigrationFields=changes,backupSha256=hashlib.sha256(backup.read_bytes()).hexdigest())
        report['appendedReadOperations']=appended_reads
        report['existingOperationPrefixesExact']=True
        raw_before=dict(before.execute('select id,data from projects'))
        raw_after=dict(after.execute('select id,data from projects'))
        report['exactProjectPayloads']=sum(raw_before[id]==raw_after[id] for id in raw_before)
        (artifacts/('upgrade-preservation-'+version+'.json')).write_text(json.dumps(report,indent=2))
        print(json.dumps(report))
else:raise ValueError('Use backup or compare.')
