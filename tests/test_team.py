import concurrent.futures
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

HERE=Path(__file__).resolve().parents[1]/'plugin'/'bin'
class TestLedger(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name)
        self.project=self.go('init','--limit','2')['project']

    def invoke(self,*args):
        r=subprocess.run([sys.executable,str(HERE/'team.py'),'--root',str(self.root),*args],capture_output=True,text=True)
        self.assertEqual(r.stderr,'')
        data=json.loads(r.stdout)
        self.assertEqual(r.returncode,0 if data['ok'] else 1)
        return data

    def go(self,*args):
        val=self.invoke(*args)
        self.assertTrue(val['ok'],val)
        return val

    def err(self,*args):
        self.assertFalse(self.invoke(*args)['ok'])

    def finish(self,task,run):
        return ['finish',task,'--run',run,'--project',self.project,'--result','ok','--source','核查']

    def test_concurrent(self):
        for t in ['T1','T2','T3']:
            self.go('add',t,'desc')
        with concurrent.futures.ThreadPoolExecutor(4) as pool:
            claimed=list(pool.map(lambda _: self.invoke('claim','T1'),range(4)))
        self.assertEqual(sum(x['ok'] for x in claimed),1)
        self.go('claim','T2')
        self.err('claim','T3')
        self.err('add','T2','重复')
        self.assertIn('T1',(self.root/'.team/STATE.md').read_text())

    def test_retries(self):
        self.go('add','A','demo','--owner','codex')
        self.err('claim','A','--owner','gemini')
        run=self.go('claim','A')['run']
        args=self.finish('A',run)
        self.err(*args,'--project','wrong')
        self.err(*args,'--run','missing')
        self.go('retry','A')
        run2=self.go('claim','A')['run']
        self.assertEqual(self.go(*args)['status'],'stale')
        self.assertTrue(self.go(*args)['duplicate'])
        self.err(*args,'--result','conflict')
        self.assertEqual(self.go(*self.finish('A',run2))['status'],'done')
        self.assertIn('quarantine',[e['action'] for e in self.go('history','--task','A')['events']])

    def test_deps(self):
        f=self.root/'data.csv'
        f.write_text('A')
        self.go('add','A','desc','--file','data.csv')
        self.go('add','B','desc','--dep','A')
        self.err('claim','B')
        self.go(*self.finish('A',self.go('claim','A')['run']))
        self.go('note','evidence','P<0.05','--dep','A','--source','table1')
        b=self.go('claim','B')['run']
        f.write_text('B')
        self.assertEqual(self.go(*self.finish('B',b))['status'],'stale')
        data=self.go('status')
        self.assertTrue(data['notes'][0]['stale'])
        self.assertEqual([t['status'] for t in data['tasks']],['stale','stale'])
        self.err('retry','B')
        self.go('retry','A')

    def test_feedback(self):
        self.go('add','A','desc')
        a=self.go('claim','A')['run']
        self.go('note','message','hello')
        self.assertEqual(self.go('--expect-revision','0','note','feedback','切换数据集')['revision'],1)
        self.err('--expect-revision','0','note','decision','过期')
        self.assertEqual(self.go(*self.finish('A',a))['status'],'stale')
        self.err('note','evidence','no source')

    def test_outside(self):
        (self.root/'link').symlink_to(HERE/'team.py')
        for f in ['link','../team.py','.team/STATE.md',str(HERE/'team.py')]:
            self.err('add','bad','desc','--file',f)
        self.go('add','A','desc')
        a=self.go('claim','A')['run']
        self.assertEqual(self.go(*self.finish('A',a),'--failed')['status'],'failed')
        self.go('retry','A')
        self.go('invalidate','A','取消')
        self.assertEqual(self.go('status')['tasks'][0]['status'],'stale')

if __name__=='__main__': unittest.main()
