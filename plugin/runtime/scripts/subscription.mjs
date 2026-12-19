import { execFile, spawn } from 'node:child_process';
import { lstat, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { queryCodexAppServer } from '../lib/codex-bridge.mjs';
import { manageWorkerTermination } from '../lib/worker-process.mjs';
import { allowed, codexId, domains, live, visible } from './models.mjs';
import { challenge } from './probe.mjs';

const prompts = new Set(domains.map(challenge));

// Only exec supports --ignore-user-config. Pin the provider and endpoint
// for the two CLI metadata commands too. Never read or copy auth.json.
const common = [
  '-c', 'model_provider="openai"',
  '-c', 'chatgpt_base_url="https://chatgpt.com/backend-api"',
  '-c', 'project_doc_max_bytes=0', '-c', 'web_search="disabled"',
  '--disable', 'plugins', '--disable', 'apps', '--disable', 'hooks',
  '--disable', 'memories', '--disable', 'shell_tool', '--disable', 'multi_agent'
];
const allowedEnv = /^(HOME|USERPROFILE|PATH|PATHEXT|SYSTEMROOT|LOCALAPPDATA|APPDATA|TMPDIR|TMP|TEMP|LANG|LC_ALL|CODEX_HOME|HTTPS?_PROXY|ALL_PROXY|NO_PROXY)$/i;
const overrides = /^(OPENAI_(API_KEY|BASE_URL|API_BASE|API_HOST|AUTH_TOKEN)|CODEX_(API_KEY|ACCESS_TOKEN|AUTH_TOKEN|BASE_URL|API_BASE|MODEL_PROVIDER|CHATGPT_BASE_URL)|CHATGPT_BASE_URL)$/i;

function subscriptionEnv(source) {
  const env = { NO_COLOR: '1' };
  for (const [key, value] of Object.entries(source)) {
    if (!value) continue;
    if (overrides.test(key)) throw Error('Subscription probes reject API credentials and endpoint overrides');
    if (/^(CODEX_HOME|HOME|USERPROFILE)$/i.test(key) && !isAbsolute(value)) throw Error('Invalid home directory');
    if (allowedEnv.test(key)) env[key] = value;
  }
  return env;
}

async function checkSubscription({ binPath, env, signal, login, quota, spawnFn }) {
  signal?.throwIfAborted();
  const cwd = await mkdtemp(join(tmpdir(), 'team-subscription-'));
  try {
    signal?.throwIfAborted();
    const result = await login(binPath, ['login', 'status', ...common],
      { env, cwd, signal, timeout: 5000, killSignal: 'SIGKILL', maxBuffer: 16384, windowsHide: true, shell: false });
    signal?.throwIfAborted();
    const lines = [result.stdout, result.stderr].join('\n').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    // Some sandboxed installs warn about PATH aliases on every command.
    const status = lines.filter(line => !line.startsWith('WARNING: proceeding, even though we could not create PATH aliases:'));
    if (status.length !== 1 || status[0] !== 'Logged in using ChatGPT') throw Error();
    const limits = await quota({
      binPath, env, quotaOnly: true, timeoutMs: 8000,
      spawnFn: (file, args, options) => spawnFn(file, [...args, ...common], {
        ...options, cwd, env, signal, killSignal: 'SIGKILL'
      })
    });
    signal?.throwIfAborted();
    for (const key of ['fiveHour', 'weekly']) {
      const { remainingFraction: remaining, resetsAt } = limits?.[key] ?? {};
      // 1 - 90 / 100 is just below 0.1 in binary floating point.
      if (!Number.isFinite(remaining) || remaining < 1 - 90 / 100 || remaining > 1 ||
          (resetsAt != null && (!Number.isFinite(resetsAt) || resetsAt * 1000 <= Date.now()))) throw Error();
    }
  } catch {
    signal?.throwIfAborted();
    // Login failures can include key fragments. Never forward child diagnostics.
    throw Error('Require ChatGPT login and at least 10% live Codex quota in both five-hour and weekly windows');
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

// Accept only one completed, tool-free turn. Abort on a tool start, before
// waiting for its output. Never persist or return CLI events or diagnostics.
function execute({ binPath, env, signal, spawnFn }, { model, prompt, cwd, timeoutMs }) {
  signal?.throwIfAborted();
  const args = ['exec', '--json', '--ephemeral', '--ignore-user-config', '--skip-git-repo-check',
    '-s', 'read-only', '-C', cwd, ...common, '-c', 'approval_policy="never"',
    '-c', 'model_reasoning_effort="medium"', '-c', 'service_tier="default"', '-m', model, '-'];
  return new Promise((resolveRun, reject) => {
    const child = spawnFn(binPath, args, { cwd, env, shell: false, windowsHide: true,
      detached: process.platform !== 'win32', stdio: ['pipe', 'pipe', 'ignore'] });
    let failure, text, usage, buffer = '', size = 0, closed = false;
    const worker = manageWorkerTermination(child, finish);
    function stop(reason) {
      failure ??= reason;
      if (!closed) worker.terminate();
    }
    const abort = () => stop(new DOMException('Probe cancelled', 'AbortError'));
    const invalid = () => stop(Error('Incomplete or unsafe Codex probe'));
    const timer = setTimeout(() => stop(Error('Codex probe timeout')), timeoutMs);
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) abort();
    function line(raw) {
      if (failure || !raw.trim()) return;
      let event;
      try { event = JSON.parse(raw); } catch { return invalid(); }
      if (usage) return invalid();
      switch (event?.type) {
        case 'thread.started':
        case 'turn.started': return;
        case 'item.started':
        case 'item.updated':
        case 'item.completed':
          if (!['reasoning', 'agent_message'].includes(event.item?.type)) return invalid();
          if (event.type === 'item.completed' && event.item.type === 'agent_message') {
            if (text || typeof event.item.text !== 'string' || !event.item.text.trim()) return invalid();
            text = event.item.text.trim();
          }
          return;
        case 'turn.completed': {
          const { input_tokens: inputTokens, output_tokens: outputTokens } = event.usage ?? {};
          if (!text || ![inputTokens, outputTokens].every(n => Number.isSafeInteger(n) && n > 0) ||
              !Number.isSafeInteger(inputTokens + outputTokens)) return invalid();
          usage = { inputTokens, outputTokens };
          return;
        }
        default: invalid();
      }
    }
    function finish(code) {
      if (closed) return;
      closed = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      if (buffer) line(buffer);
      worker.dispose();
      if (failure || code !== 0 || !usage) reject(failure ?? Error('Codex probe failed or incomplete'));
      else resolveRun({ text, usage });
    }
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      size += chunk.length;
      if (failure) return;
      if (size > 256 * 1024) return invalid();
      const lines = (buffer + chunk).split('\n');
      buffer = lines.pop();
      for (const raw of lines) line(raw);
    });
    child.once('error', invalid);
    child.once('close', finish);
    child.stdout.once('error', invalid);
    child.stdin.once('error', invalid);
    child.stdin.end(prompt);
  });
}

export async function subscriptionRunner(catalog, signal, {
  env: source = process.env, login = promisify(execFile), quota = queryCodexAppServer, spawnFn = spawn
} = {}) {
  const binPath = catalog?.path;
  if (!live(catalog) || !Array.isArray(catalog.models) ||
      (catalog.source && !['codex-cli', 'codex-desktop'].includes(catalog.source)) ||
      typeof binPath !== 'string' || !isAbsolute(binPath) || !/^codex(?:\.exe)?$/i.test(basename(binPath))) {
    throw Error('Require a live local Codex catalog and absolute Codex executable path');
  }
  const models = new Set(catalog.models.filter(m => visible(m) && codexId(m.model) &&
    allowed(m).includes('medium')).map(m => m.model));
  if (!models.size) throw Error('Missing confirmed Medium model');
  const context = { binPath, env: subscriptionEnv(source), signal: signal ?? undefined, login, quota, spawnFn };
  await checkSubscription(context);
  const checkedAt = Date.now();
  let used = false;
  return async function run({ model, prompt, cwd, timeoutMs }) {
    signal?.throwIfAborted();
    if (used || Date.now() - checkedAt > 30000) throw Error('Subscription preflight expired or already used');
    used = true;
    if (!models.has(model) || !prompts.has(prompt) || !Number.isSafeInteger(timeoutMs) ||
        timeoutMs <= 0 || timeoutMs > 45000 || typeof cwd !== 'string' || !isAbsolute(cwd) ||
        dirname(cwd) !== resolve(tmpdir()) || !/^team-probe-[\w-]+$/.test(basename(cwd)) ||
        !(await lstat(cwd)).isDirectory() || (await readdir(cwd)).length) throw Error('Invalid subscription probe');
    return execute(context, { model, prompt, cwd, timeoutMs });
  };
}
