"""Bind individual Powertools jobs to already claimed local ledger tasks. Stdlib only."""
import sys,sqlite3,json,re,os,datetime,hashlib,subprocess
from pathlib import Path

sys.path.insert(0,str(Path(__file__).resolve().parent))
from guard import guard

def require(x,msg):
    if not x: raise ValueError(msg)

def invoke(root, *args):
    p=subprocess.run(['/usr/bin/python3','-I',str(Path(__file__).with_name('team.py')),'--root',str(root),*args],capture_output=True,text=True)
    obj=json.loads(p.stdout)
    require(p.returncode==0,obj.get('error','ledger error'))
    return obj

def transact(action,root,info):
    root=root.resolve(strict=True)
    f=root/'.team'/'ledger.sqlite3'
    require(f.is_file() and not f.is_symlink() and f.stat().st_nlink==1 and not f.parent.is_symlink(),'project not initialized')
    for suffix in ('-shm','-journal','-wal'):
        s=Path(str(f)+suffix)
        require(not s.is_symlink() and (not s.exists() or s.stat().st_nlink==1),'unsafe SQLite sidecar')
    with sqlite3.connect(str(f),timeout=4) as db:
        db.execute('BEGIN IMMEDIATE')
        db.execute('PRAGMA trusted_schema=OFF')
        state=json.loads(db.execute('select data from ledger where id=1').fetchone()[0])
        require(state['root']==str(root),'different project path')
        db.execute('CREATE TABLE IF NOT EXISTS links(run TEXT PRIMARY KEY,task TEXT,sid TEXT,started TEXT,meta TEXT,result TEXT)')
        if action=='audit':
            run=info['run']
            require(re.fullmatch('[a-f0-9]{32}',run),'invalid run')
            row=db.execute('select task,status from receipts where run=?',(run,)).fetchone()
            require(row and row[1] in ('done','failed'),'finish the run before scoring')
            item=state['tasks'].get(row[0],{})
            require(item.get('run')==run and item.get('status')==row[1] and
                    item.get('base')==state['revision'] and str(item.get('source','')).strip(),'stale or unsupported evidence')
            proof=db.execute('select meta,result from links where run=?',(run,)).fetchone()
            if item['owner']=='gemini' and not proof:
                return dict(ok=True,provider='gemini',status=row[1])
            require(item['owner']=='codex' and proof and proof[1],'missing worker receipt')
            meta,result=map(json.loads,proof)
            require(result.get('current') and result.get('routeMatch') and result.get('ok'),'no valid completed inference')
            return dict(ok=True,provider='codex',status=row[1],domain=meta['domain'],model=result['model'],version=meta['version'])
        if action=='inbox':
            rows=db.execute('select run,task,sid,started,meta,result from links order by rowid desc limit 40')
            return [dict(run=r,task=t,sid=s,started=at,meta=json.loads(m),receipt=json.loads(e) if e else None) for r,t,s,at,m,e in rows]
        project,task,run=info['ticket'].split()
        require(project==state['project'],'different project')
        item=state['tasks'].get(task)
        require(item,'unknown task')
        sid=info['sessionId']
        now=datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds')
        valid=(item.get('run')==run and item['status']=='running' and item.get('base')==state['revision'])
        if action=='bind':
            require(valid and item['owner']=='codex','not the current running codex task')
            require(not info.get('resume'),'new task needs a fresh worker session')
            require(info.get('permission') in ('read-only','workspace-write'),'supply explicit minimal permissions')
            require(not db.execute('select 1 from links where run=?',(run,)).fetchone(),'already dispatched, check inbox before retry')
            guard(db,state,item,info)
            db.execute('insert into links values(?,?,?,?,?,NULL)',(run,task,sid,now,json.dumps(info)))
            return {'ok':True}
        require(action=='receipt','unexpected operation')
        start=db.execute('select meta from links where run=? and task=? and sid=?',(run,task,sid)).fetchone()
        require(start, 'unknown ticket')
        expected=json.loads(start[0])
        match=info.get('effort')==expected.get('effort') and ('codex::'+(info.get('model') or ''))==expected.get('model')
        valid=bool(valid and match)
        info.update(at=now,current=valid,routeMatch=match)
        n=db.execute('update links set result=? where run=? and task=? and sid=? and result is null',(json.dumps(info),run,task,sid)).rowcount
        require(n==1,'unknown or duplicate response')
        return {'ok':True,'current':valid}

def main():
    os.umask(0o077)
    action=sys.argv[1]
    if action in ('bind','receipt','audit'):
        data=json.load(sys.stdin)
        loc=Path(data.pop('cwd'))
        require(loc.is_absolute(),'cwd must be absolute')
        if action=='audit':invoke(loc,'check')
        return transact(action,loc,data)
    if action=='inbox':
        return transact(action,Path.cwd(),{})
    require(action=='dispatch','use dispatch TASK [simple|normal|complex|critical|frontier] or inbox')
    task=sys.argv[2]
    level=sys.argv[3] if len(sys.argv)>3 else 'normal'
    require(level in ('simple','normal','complex','critical','frontier'),'invalid task level')
    obj=invoke(Path.cwd(),'claim',task,'--owner','codex')
    header='[TEAM {project} {task} {run}]'.format(**obj)
    return dict(header=header,level=level,cwd=str(Path.cwd()),**obj)

if __name__=='__main__':
    try: print(json.dumps(main(),ensure_ascii=False))
    except Exception as exc:
        print(json.dumps(dict(ok=False,error=str(exc)),ensure_ascii=False))
        sys.exit(1)
