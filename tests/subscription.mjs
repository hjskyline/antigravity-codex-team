import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { PassThrough } from 'node:stream';
import { runProbe } from '../plugin/runtime/scripts/probe.mjs';
import { subscriptionRunner } from '../plugin/runtime/scripts/subscription.mjs';

const model = 'mock-local', path = resolve('bin/codex');
const catalog = { available: true, path, catalogSource: 'app-server', models: [
  { model, supportedReasoningEfforts: [{ reasoningEffort: 'medium' }] },
  { model: 'high-only', supportedReasoningEfforts: ['high'] }
] };
const start = { type: 'turn.started' };
const answer = { type: 'item.completed', item: { type: 'agent_message', text: 'B,D,A' } };
const done = { type: 'turn.completed', usage: { input_tokens: 12, output_tokens: 5, cached_input_tokens: 7 } };
const login = async () => ({ stderr: 'Logged in using ChatGPT\n' });
const quota = async () => ({ weekly: { remainingFraction: 0.3 }, fiveHour: { remainingFraction: 0.1 } });
const mocks = { env: {}, login, quota, spawnFn: () => assert.fail('Unexpected process') };

for (const patch of [{ path: 'codex' }, { path: resolve('bin/other') }, { available: false },
  { source: 'remote' }, { catalogSource: 'models-cache' }]) {
  await assert.rejects(subscriptionRunner({ ...catalog, ...patch }, null, mocks), /live local/);
}
for (const key of ['OPENAI_API_KEY', 'codex_api_key', 'OPENAI_BASE_URL', 'CHATGPT_BASE_URL']) {
  await assert.rejects(subscriptionRunner(catalog, null, { ...mocks, env: { [key]: 'secret' } }), /reject API/);
}
for (const stderr of ['Logged in using API key secret', 'Logged in using ChatGPT\nAPI key', '']) {
  await assert.rejects(subscriptionRunner(catalog, null, { ...mocks, login: async () => ({ stderr }) }), /Require ChatGPT/);
}
for (const key of ['fiveHour', 'weekly']) {
  for (const limit of [undefined, { remainingFraction: 0.09999 }, { remainingFraction: NaN },
    { remainingFraction: 1.2 }, { remainingFraction: 1, resetsAt: 1 }]) {
    await assert.rejects(subscriptionRunner(catalog, null, { ...mocks,
      quota: async () => ({ ...await quota(), [key]: limit }) }), /10%/);
  }
}
for (const patch of [{ login: async () => { throw Error('secret'); } }, { quota: async () => null }]) {
  await assert.rejects(subscriptionRunner(catalog, null, { ...mocks, ...patch }), /^Error: Require ChatGPT/);
}

function fakeProcess() {
  const child = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), exitCode: null, signalCode: null
  });
  child.finish = (code = 0) => {
    if (child.exitCode !== null) return;
    child.exitCode = code;
    child.emit('exit', code);
    child.emit('close', code);
  };
  child.kill = () => { child.killed = true; setImmediate(() => child.finish(1)); };
  return child;
}

const calls = [];
const cleanEnv = { PATH: '/bin', NO_COLOR: '1' };
function verify(bin, args, options) {
  calls.push([args[0], options.cwd]);
  assert.equal(bin, path);
  assert.equal(options.shell, false);
  assert.deepEqual(options.env, cleanEnv);
  assert.deepEqual(readdirSync(options.cwd), []);
  assert(args.includes('chatgpt_base_url="https://chatgpt.com/backend-api"'));
  assert(args.includes('model_provider="openai"'));
  assert(!args.some(arg => /forced_login|dangerously/.test(arg)));
}

const run = await subscriptionRunner(catalog, undefined, {
  env: { PATH: '/bin', NODE_OPTIONS: 'unsafe', CODEX_THREAD_ID: 'secret', OTHER: 'secret' },
  login: async (...args) => { verify(...args); return login(); },
  spawnFn(bin, args, options) {
    verify(bin, args, options);
    const child = fakeProcess();
    if (args[0] === 'app-server') {
      // Use the real bridge's quota parser, never a real CLI.
      child.stdin.on('data', chunk => {
        const { method, id } = JSON.parse(chunk);
        if (method === 'notifications/initialized') return;
        assert(['initialize', 'account/rateLimits/read'].includes(method));
        const result = id === 1 ? {} : { rateLimits: {
          limitId: 'codex', primary: { windowDurationMins: 300, usedPercent: 90 },
          secondary: { windowDurationMins: 10080, usedPercent: 90 }
        } };
        setImmediate(() => child.stdout.write(JSON.stringify({ id, result }) + '\n'));
      });
      child.stdin.on('end', () => child.finish());
    } else {
      for (const word of ['exec', '--ephemeral', '--ignore-user-config', 'read-only', 'plugins',
        'shell_tool', 'project_doc_max_bytes=0', 'web_search="disabled"', 'model_reasoning_effort="medium"',
        'service_tier="default"', model]) assert(args.includes(word));
      assert.equal(args.at(-1), '-');
      assert.equal(args[args.indexOf('-C') + 1], options.cwd);
      child.stdin.on('data', chunk => assert.match(chunk.toString(), /Do not use tools/));
      setImmediate(() => {
        const data = [start, answer, done].map(e => JSON.stringify(e)).join('\n');
        child.stdout.write(data.slice(0, 8));
        child.stdout.write(data.slice(8));
        child.finish();
      });
    }
    return child;
  }
});
const probe = (run, options = {}) => runProbe({ model, domain: 'general', run, ...options });
const result = await probe(args => run({ ...args, serviceTier: 'priority', permission: 'full-access', binPath: 'other' }));
assert.equal(result.passed, true);
assert.equal(result.tokens, 17);
assert.deepEqual(calls.map(([command]) => command), ['login', 'app-server', 'exec']);
for (const [, cwd] of calls) assert(!existsSync(cwd));
await assert.rejects(probe(run), /already used/);

for (const bad of [{ model: 'high-only' }, { model: 'not-listed' }, { cwd: process.cwd() },
  { prompt: 'Project text' }, { timeoutMs: 45001 }]) {
  const run = await subscriptionRunner(catalog, undefined, mocks);
  await assert.rejects(probe(args => run({ ...args, ...bad })), /Invalid subscription/);
}
for (const events of [[answer], [done], [answer, done, done], [{ type: 'error' }],
  [answer, { ...done, usage: {} }], ['malformed'], ...['command_execution', 'mcp_tool_call', 'web_search',
    'file_change', 'unknown'].map(type => [{ type: 'item.started', item: { type } }, answer, done])]) {
  const run = await subscriptionRunner(catalog, undefined, { ...mocks, spawnFn() {
    const child = fakeProcess();
    setImmediate(() => {
      child.stdout.write(events.map(e => typeof e === 'string' ? e : JSON.stringify(e)).join('\n') + '\n');
      child.finish();
    });
    return child;
  } });
  await assert.rejects(probe(run), /incomplete|unsafe/);
}

await assert.rejects(subscriptionRunner(catalog, AbortSignal.abort(), mocks), { name: 'AbortError' });
for (const phase of ['login', 'quota']) {
  const controller = new AbortController();
  await assert.rejects(subscriptionRunner(catalog, controller.signal, {
    ...mocks, [phase]: async () => { controller.abort(); return mocks[phase](); }
  }), { name: 'AbortError' });
}
for (const cancel of [true, false]) {
  const controller = new AbortController();
  const child = fakeProcess();
  const run = await subscriptionRunner(catalog, controller.signal, { ...mocks, spawnFn() {
    if (cancel) setImmediate(() => controller.abort());
    return child;
  } });
  await assert.rejects(probe(run, { timeoutMs: cancel ? 1000 : 10 }), cancel ? { name: 'AbortError' } : /timeout/);
  assert(child.killed && child.exitCode === 1);
}
console.log('PASS offline subscription probes: login, quota RPC, isolated CLI, one-shot, tool rejection, abort and timeout');
