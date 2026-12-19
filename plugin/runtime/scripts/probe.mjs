import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';

// Fixed, synthetic tasks. Keep the answer key out of the runner's input.
const cases = {
  general: {
    task: 'A queue starts A,B,C,D (front first). Move the first item to the back, remove C, then append E. List the first three items, comma-separated without spaces.',
    answer: 'B,D,A'
  },
  math: {
    task: 'How many permutations of ABCDE have A before B and C and D nonadjacent? How many of these start with E? Give two decimal integers in that order, separated by a comma without spaces.',
    answer: '36,6'
  },
  code: {
    task: 'Trace this JavaScript mentally. Give the exact string returned by the last expression, without quotes.\nlet n = 0; const f = (x = ++n) => x + n; [f(), f(0), f(undefined), n].join(",")',
    answer: '2,1,4,2'
  },
  research: {
    task: 'Observational study, successes/trials. Site 1: A 9/10, B 5/5. Site 2: A 1/5, B 3/10. Which arm has the higher pooled success rate (A/B)? Which arm leads within both sites (A/B)? Do these data alone establish causality (yes/no)? Give the three answers in order, comma-separated without spaces.',
    answer: 'A,B,no'
  },
  writing: {
    task: 'Copyedit this sentence by correcting only subject-verb agreement and spelling. Preserve all other wording and punctuation. Omit the enclosing quotes.\n"The list of samples are missing two seperate entries."',
    answer: 'The list of samples is missing two separate entries.'
  }
};

function tokenCount(usage) {
  const valid = value => Number.isSafeInteger(value) && value >= 0;
  const total = usage?.totalTokens ?? usage?.total_tokens;
  if (valid(total)) return total;
  const input = usage?.inputTokens ?? usage?.input_tokens;
  const output = usage?.outputTokens ?? usage?.output_tokens;
  if (!valid(input) || !valid(output) || !valid(input + output)) return null;
  return input + output; // Cached input is already included.
}

function caseFor(domain) {
  if (typeof domain !== 'string' || !Object.hasOwn(cases, domain)) throw new TypeError('Invalid probe domain');
  return cases[domain];
}

export function challenge(domain) {
  return 'Use only the text below. Do not use tools, files or the network. Return only the requested answer on one line, without Markdown or explanation.\n' + caseFor(domain).task;
}

export function gradeAnswer(domain, text) {
  const { answer } = caseFor(domain);
  return typeof text === 'string' && text.trim() === answer;
}

export async function runProbe({ model, domain, run, timeoutMs = 45000 }) {
  const prompt = challenge(domain);
  if (typeof model !== 'string' || !model.trim() || typeof run !== 'function') throw new TypeError('Invalid probe runner or model');
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0) throw new RangeError('Invalid probe timeout');

  const cwd = await mkdtemp(join(tmpdir(), 'team-probe-'));
  try {
    const start = performance.now();
    // The runner owns the process and must terminate it on timeout before settling.
    const result = await run({ model, prompt, cwd, timeoutMs });
    const durationMs = Math.round(performance.now() - start);
    if (typeof result?.text !== 'string') throw new TypeError('Probe runner did not return text');
    return { passed: gradeAnswer(domain, result.text), durationMs, tokens: tokenCount(result.usage) };
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}
