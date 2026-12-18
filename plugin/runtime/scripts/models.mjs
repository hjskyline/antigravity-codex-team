// Operator policy lives in the plugin, never in the caller's project or prompt.
import { readFileSync } from 'node:fs';

export function validateModels({primary, simple}) {
  const valid = value => typeof value === 'string' && /^[a-z0-9][a-z0-9._-]{0,95}$/.test(value);
  if (!valid(primary) || (simple !== null && (!valid(simple) || primary === simple))) {
    throw Error('Invalid models.json: use distinct local Codex IDs, or null for simple.');
  }
  return Object.freeze({PRIMARY: primary, SIMPLE: simple});
}

const file = new URL('../../models.json', import.meta.url);
export const {PRIMARY, SIMPLE} = validateModels(JSON.parse(readFileSync(file, 'utf8')));
