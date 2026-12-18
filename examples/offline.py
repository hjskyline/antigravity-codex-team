"""Offline demo / 离线示例. All writes stay in a temporary project."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile

TEAM = Path(__file__).resolve().parents[1] / 'plugin' / 'bin' / 'team.py'


def demo(root):
    def team(*args):
        output = subprocess.check_output(
            [sys.executable, '-I', str(TEAM), *args], cwd=root, text=True)
        return json.loads(output)

    path = root / 'scores.txt'
    path.write_text('2\n4\n')
    project = team('init')['project']
    team('note', 'goal', 'Compute the mean / 计算均值')
    team('add', 'T1', 'Mean of scores / 样本均值', '--file', path.name, '--owner', 'local')
    run = team('claim', 'T1', '--owner', 'local')['run']
    values = [int(s) for s in path.read_text().splitlines()]
    mean = sum(values) / len(values)
    status = team('finish', 'T1', '--project', project, '--run', run,
                  '--result', str(mean), '--source', 'sum(scores) / count(scores)')['status']
    assert status == 'done' and mean == 3
    team('note', 'evidence', 'Mean = 3', '--source', path.name, '--dep', 'T1')
    print('T1 done / 已完成 · mean =', mean)
    path.write_text('2\n4\n9\n')
    after = team('check')
    assert after['tasks'][0]['status'] == 'stale' and after['notes'][-1]['stale']
    print('Input changed / 输入已改变 · T1 → stale · evidence → stale / 证据待复核')


if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as tmp:
        demo(Path(tmp))
