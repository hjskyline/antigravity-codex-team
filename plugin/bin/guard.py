"""Budget guard for relay.bind. Run under BEGIN IMMEDIATE before inserting links.meta.
No commits or external state. A successful INSERT consumes a slot, not a receipt.
"""
import hashlib
import json
import re
import unicodedata

MAX_ATTEMPTS = 3


def _key(text):
    # Used for prose comparisons only. Do not canonicalize file paths or source code.
    text = unicodedata.normalize('NFKC', text).casefold()
    return ''.join(c for c in text if c.isalnum())


def _hash(value):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True,
                                     separators=(',', ':')).encode('utf-8')).hexdigest()


def _retry_reason(value):
    if not isinstance(value, str):
        raise ValueError('重试须说明本轮新增证据或改变的验证方法')
    key = _key(value)
    # Avoid accepting only an attempt number, a model setting, or a stock retry phrase.
    body = re.sub(r'^(?:第?[0-9一二三]+(?:次|轮)|重试|再试|再跑|继续|请|重新|重复|再次|'
                  r'换个|验证|复核|改用|切换|调到|升档|加大|推理|力度|档位|新证据|'
                  r'新方法|新思路|换方法|retry|again|please|try|rerun|'
                  r'[0-9]|xhigh|high|medium|low|max|ultra)+', '', key)
    if len(body) < 4 or not any(c.isalpha() for c in body) or len(set(body)) < 3:
        raise ValueError('请写明本轮新增证据、改变的方法或已修正的条件，单纯换档或重复派单无效')
    return _hash(key)


def guard(db, state, item, info):
    """Validate one proposal, annotate info for links.meta, return info or raise ValueError.

    The caller validates project, worker, active run, and permission. promptHash is
    computed upstream on the normalized prompt without the variable ticket header.
    """
    project, task, run = info['ticket'].split()
    if (project, task, run) != (state['project'], item['task'], item['run']):
        raise ValueError('派单与当前任务不匹配')
    prompt = info.get('promptHash')
    if not isinstance(prompt, str) or not re.fullmatch(r'[0-9A-Fa-f]{64}', prompt):
        raise ValueError('缺少有效的 promptHash')
    # Intentionally include pre-upgrade and failed attempts. New sessions, changing
    # runtime settings and receiving a late result must not reset the same task.
    rows = db.execute('SELECT run,meta FROM links WHERE task=? LIMIT ?',
                      (task, MAX_ATTEMPTS)).fetchall()
    if any(r[0] == run for r in rows):
        raise ValueError('同一 run 已派发，请查收回执')
    if len(rows) >= MAX_ATTEMPTS:
        raise ValueError('本任务已派发 3 次，请汇总分歧与证据。只有用户明确继续后才另建任务')
    deps = {}
    for name in item.get('deps', []):
        dep = state['tasks'][name]
        deps[name] = [dep.get(k) for k in ('files','outputs','result','source')]
    fingerprint = _hash([project, task, _key(item.get('text','')), item.get('files',{}), deps])
    retry_hash = None
    if rows:
        previous = [json.loads(meta or '{}') for _, meta in rows]
        same = any(m.get('promptHash') == prompt.lower() and
                   m.get('inputHash', fingerprint) == fingerprint for m in previous)
        if same and not info.get('reason'):
            raise ValueError('任务输入和提示未变，请复用原结果，或说明本次新证据或新方法')
        retry_hash = _retry_reason(info.get('reason'))
        for m in previous:
            if (m.get('retryHash') == retry_hash or
                    (m.get('reason') and _hash(_key(m['reason'])) == retry_hash)):
                raise ValueError('本任务已使用相同重试理由，请核查已有结果')
    info.update(attempt=len(rows)+1, inputHash=fingerprint,
                promptHash=prompt.lower(), retryHash=retry_hash)
    return info
