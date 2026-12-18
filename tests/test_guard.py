import hashlib
import json
import sqlite3
import unittest
from plugin.bin.guard import guard


class GuardTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(':memory:')
        self.addCleanup(self.db.close)
        self.db.execute('CREATE TABLE links(run TEXT PRIMARY KEY,task TEXT,sid TEXT,started TEXT,meta TEXT,result TEXT)')
        self.state = {'project':'p','tasks':{}}

    def submit(self, run, reason=None, task='a', prompt='analyse x', filehash='v1', effort='high'):
        item = dict(task=task, run=run, text='analyze', files={'x.csv':filehash})
        info = dict(ticket='p '+task+' '+run, reason=reason, effort=effort,
                    promptHash=hashlib.sha256(prompt.encode()).hexdigest())
        self.db.execute('BEGIN IMMEDIATE')
        try:
            guard(self.db,self.state,item,info)
            self.assertTrue(self.db.in_transaction)
            self.db.execute('INSERT INTO links(run,task,meta) VALUES(?,?,?)',(run,task,json.dumps(info)))
            self.db.commit()
        except Exception:
            self.db.rollback()
            raise
        return info

    def test_duplicates_and_bound(self):
        first=self.submit('r1')
        self.assertEqual(first['attempt'],1)
        for why in [None, '重试', '改用XHigh','try again', '再试一次','新方法','123123']:
            with self.assertRaises(ValueError):
                self.submit('r2',why,effort='xhigh')
        second=self.submit('r2','用数据表Ｂ中的留出样本交叉检查')
        self.assertEqual(first['inputHash'],second['inputHash'])
        with self.assertRaisesRegex(ValueError,'相同重试理由'):
            self.submit('r3',' 用 数据表b中的留出样本，交叉检查！',prompt='recheck')
        self.assertEqual(self.submit('r3','使用全新环境重测序列化行为')['attempt'],3)
        with self.assertRaisesRegex(ValueError,'3 次'):
            self.submit('r4','更改测试输入文件后重新检查',filehash='v3')
        self.assertEqual(self.submit('r5',task='b')['attempt'],1)

    def test_inputs_and_incomplete(self):
        first=self.submit('s')
        with self.assertRaises(ValueError):
            self.submit('s','重新对照新的样本')
        with self.assertRaises(ValueError):
            self.submit('s2',prompt='totally different',filehash='v2')
        new=self.submit('s2','改用经过脱敏的文件重新运行',filehash='v2')
        self.assertNotEqual(first['inputHash'],new['inputHash'])

    def test_upgrade_in_place(self):
        self.db.execute("INSERT INTO links(run,task,meta) VALUES('old','a','{}')")
        self.db.commit()
        with self.assertRaises(ValueError):
            self.submit('r')
        self.assertEqual(self.submit('r','已修复此前的依赖缺失错误')['attempt'],2)

if __name__ == '__main__':
    unittest.main()
