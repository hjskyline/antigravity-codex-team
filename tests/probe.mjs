import assert from 'node:assert/strict';
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { challenge, gradeAnswer, runProbe } from '../plugin/runtime/scripts/probe.mjs';

const model = 'mock-local';
const answers = {
  general: 'B,D,A',
  math: '36,6',
  code: '2,1,4,2',
  research: 'A,B,no',
  writing: 'The list of samples is missing two separate entries.'
};

const directories = new Set();
const prompts = new Map();
async function check(domain, text, passed, usage, tokens, timeoutMs) {
  let calls = 0;
  let workdir;
  const result = await runProbe({ model, domain, timeoutMs, run: async args => {
    calls++;
    const { cwd, prompt } = args;
    assert.deepEqual(args, { model, cwd, prompt, timeoutMs: timeoutMs ?? 45000 });
    assert(!directories.has(cwd));
    directories.add(cwd);
    workdir = cwd;
    assert.deepEqual(readdirSync(cwd), []);
    writeFileSync(join(cwd, 'scratch'), 'synthetic');
    assert.equal(prompt, challenge(domain));
    assert(!prompt.includes(answers[domain]));
    if (prompts.has(domain)) assert.equal(prompt, prompts.get(domain));
    prompts.set(domain, prompt);
    return { text, usage, threadId: 'do-not-return' };
  } });
  assert.equal(calls, 1);
  assert.equal(existsSync(workdir), false);
  assert(Number.isSafeInteger(result.durationMs) && result.durationMs >= 0);
  assert.deepEqual(result, { passed, tokens, durationMs: result.durationMs });
}

for (const [domain, answer] of Object.entries(answers)) {
  assert.equal(gradeAnswer(domain, answer + '\n'), true);
  assert.equal(gradeAnswer(domain, answer + '\nmore'), false);
  assert.equal(gradeAnswer(domain, [answer]), false);
  await check(domain, answer + '\n', true, { totalTokens: 25 }, 25);
  await check(domain, answer + '\nmore', false, undefined, null, 8000);
}
assert.throws(() => challenge('__proto__'), /Invalid probe domain/);
assert.throws(() => gradeAnswer('unknown', 'B,D,A'), /Invalid probe domain/);
assert.equal(new Set(prompts.values()).size, 5);
await check('code', 'globalThis.probeExecuted = true', false, { total_tokens: 50 }, 50);
assert.equal(globalThis.probeExecuted, undefined);
await check('math', '36,7', false, { input_tokens: 8, cached_input_tokens: 3, output_tokens: 4 }, 12);
await check('research', 'B,B,no', false, { inputTokens: 11, outputTokens: 2 }, 13);
await check('general', '', false, { totalTokens: -1 }, null);
await check('general', 'B,D,A', true, { inputTokens: Number.MAX_SAFE_INTEGER, outputTokens: 3 }, null);

for (const invalid of [{domain:'other'}, {domain:'__proto__'}, {domain:['math']}, {timeoutMs:0}, {model:''}]) {
  let calls = 0;
  await assert.rejects(runProbe({ model, domain:'general', run: async () => { calls++; }, ...invalid }), /Invalid probe/);
  assert.equal(calls, 0);
}

for (const failure of [new Error('mock timeout'), null]) {
  let cwd;
  let calls = 0;
  await assert.rejects(runProbe({ model, domain:'code', run: async args => {
    calls++;
    cwd = args.cwd;
    writeFileSync(join(cwd, 'scratch'), 'synthetic');
    if (failure) throw failure;
    return {};
  } }), failure ? error => error === failure : /did not return text/);
  assert.equal(calls, 1);
  assert.equal(existsSync(cwd), false);
}
console.log('PASS offline probes: five domains, strict scores, token counts, isolated cleanup and runner failures');
