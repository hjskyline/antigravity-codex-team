// Operator settings only. No provider, command or policy can come from a task.
import { readFileSync } from 'node:fs';

export const codexId = id => typeof id === 'string' &&
  /^[a-z0-9][a-z0-9._-]{0,95}$/.test(id) &&
  !/(?:^|[._-])(?:reserve|default|review|deprecated|internal|auto|test)(?:$|[._-])/.test(id);
export const geminiId = id => typeof id === 'string' &&
  /^Gemini [a-zA-Z0-9][a-zA-Z0-9 .()_-]{0,79}$/.test(id) && id.trim() === id;
export const domains = ['general','math','code','research','writing'];
export const efforts = ['medium','high','xhigh','max'];
export function requireThat(ok, msg) { if (!ok) throw Error(msg); }
export function validateModels({primary, simple, geminiQuality=[], geminiLight=[], evaluationEnabled=false, dailyLimit=2}) {
  requireThat(codexId(primary) && (simple === null || (codexId(simple) && primary !== simple)),
    'Use distinct exact local Codex IDs, or null for simple.');
  requireThat([geminiQuality,geminiLight].every(g=>Array.isArray(g)&&g.every(geminiId)) &&
    !geminiLight.some(id=>geminiQuality.includes(id)), 'Invalid Gemini preferences');
  requireThat(typeof evaluationEnabled==='boolean' && Number.isInteger(dailyLimit) && dailyLimit>=0 && dailyLimit<=2,
    'Invalid evaluation limits');
  return Object.freeze({primary,simple,geminiQuality,geminiLight,evaluationEnabled,dailyLimit});
}
export const policy = validateModels(JSON.parse(readFileSync(new URL('../../models.json',import.meta.url),'utf8')));
export const live = cat => cat?.available && ['app-server','debug-models'].includes(cat.catalogSource);
export const visible = m => !!m && !m.hidden && !m.deprecated && !m.isDeprecated && !m.is_deprecated &&
  !['hide','hidden','deprecated','disabled','unavailable'].includes(String(m.visibility).toLowerCase()) &&
  !['deprecated','disabled','unavailable','retired'].includes(String(m.status).toLowerCase());
export function allowed(m){
  return efforts.filter(e=>m?.supportedReasoningEfforts?.some(v=>(v?.reasoningEffort||v)===e));
}
export function assertCatalog(cat,model,effort) {
  const validSource=live(cat) || (cat?.available && cat.catalogSource==='models-cache' &&
    model===cat.defaultModel && model===policy.primary);
  requireThat(validSource && codexId(model) && cat.models?.some(m=>
    visible(m) && m.model===model && allowed(m).includes(effort)), 'Unconfirmed Codex model or effort');
  requireThat(model!==policy.simple || effort==='medium','Secondary model only for simple tasks');
}
