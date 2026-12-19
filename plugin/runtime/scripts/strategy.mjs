import { requireThat as check, domains, live, visible, allowed, policy } from './models.mjs';
export const grades=Object.freeze({simple:'medium',normal:'medium',complex:'high',critical:'xhigh',frontier:'max'});

function median(values) {
  const a=values.filter(Number.isFinite).sort((x,y)=>x-y);
  return a.length ? a[Math.floor(a.length/2)] : null;
}
function evaluate(m,domain) {
  const probe=m.probes[domain];
  const recent=m.outcomes.filter(o=>o.domain===domain).slice(-12);
  const last=recent.filter(o=>!probe||o.at>=probe.at).slice(-3);
  const failures=last.filter(o=>o.verdict!=='pass').length;
  const metrics=m.metrics.filter(v=>v.domain===domain).slice(-12);
  const pass=recent.filter(o=>o.verdict==='pass').length;
  const fail=recent.filter(o=>o.verdict==='fail').length;
  const rework=recent.length-pass-fail;
  const tier=m.review?.tier||m.baseline;
  const reason=tier==='skip'?'excluded':!tier?'review':probe?.passed===false?'probe-failed':
    failures>=2?'performance':!m.baseline&&!probe?.passed?'untested':null;
  // A probe can qualify a model for a reversible trial. Consequential work
  // additionally requires real acceptances, never mere process exits.
  const established=!!m.baseline || (pass>=2 && failures===0 && pass/recent.length>=0.75);
  const score=(2+pass)/(4+recent.length);
  return {model:m.model,tier,version:m.version,reason,established,score,pass,fail,rework,
    probe:probe||null,medianMs:median(metrics.map(v=>v.durationMs)),medianTokens:median(metrics.map(v=>v.tokens)),
    metrics:metrics.length};
}
export function rank(state,cat,provider,domain='general',at=Date.now()){
  check(domains.includes(domain),'Unknown domain');
  const candidates=[];
  for(const m of Object.values(state.models)){
    if(!m.active||m.provider!==provider)continue;
    const row=evaluate(m,domain);
    if(provider==='codex'){
      const item=cat?.models?.find(o=>visible(o)&&o.model===m.model);
      const cached=cat?.catalogSource==='models-cache' && cat.defaultModel===m.model && m.model===policy.primary;
      if(!item||!cat.available||(!live(cat)&&!cached)) continue;
      row.allowed=allowed(item).filter(e=>row.tier!=='light'||e==='medium');
      if(JSON.stringify(allowed(item))!==m.signature) row.reason='catalog-changed';
    } else if(at-m.observedAt>30*86400000) row.reason='refresh-catalog';
    candidates.push(row);
  }
  return candidates.sort((a,b)=> b.score-a.score ||
    Number(!!b.probe?.passed)-Number(!!a.probe?.passed) ||
    (a.metrics>=3 && b.metrics>=3 ? ((a.medianTokens??Infinity)-(b.medianTokens??Infinity) ||
       (a.medianMs??Infinity)-(b.medianMs??Infinity)) : 0));
}
function best(options,level){
  const strong=level!=='simple';
  const rows=options.filter(m=>!m.reason && (!m.allowed||m.allowed.includes(grades[level])) &&
    (['normal','simple'].includes(level)||m.established));
  return (!strong && rows.find(m=>m.tier==='light')) || rows.find(m=>m.tier==='quality');
}
export function routesFor(rows) {
  return Object.fromEntries(Object.entries(grades).map(([level,effort])=>{
    const pick=best(rows,level);
    return [level,pick?{model:pick.model,tier:pick.tier,...(pick.allowed?{effort}:{})}:null];
  }));
}
export function selectRoute(cat,level='normal',reason='',domain='general',state){
  check(typeof level==='string'&&Object.hasOwn(grades,level),'Unknown level');
  if(level==='frontier')check(typeof reason==='string'&&reason.trim().length>=8,'Max requires an explicit reason');
  const selected=best(rank(state,cat,'codex',domain),level);
  check(selected,'No eligible same-tier route. Check team_status. No cross-provider fallback.');
  return {model:selected.model,version:selected.version,effort:grades[level],level,domain,tier:selected.tier};
}
export function report(state,cat,config,domain='general',at=Date.now()) {
  const c=rank(state,cat,'codex',domain,at),g=rank(state,cat,'gemini',domain,at);
  const routes=routesFor(c);
  const pending=Object.values(state.models).filter(m=>m.active && !m.review && !m.baseline)
    .map(({model,provider})=>({model,provider}));
  const used=state.attempts.filter(a=>a.at>at-86400000).length;
  const compact=rows=>rows.map(({version,score,...r})=>r);
  return {domain,routes,primaryModel:routes.normal?.model||null,simpleModel:routes.simple?.model||null,
    geminiRecommendations:routesFor(g),geminiObservedAt:state.geminiObservedAt||null,
    needsReview:pending,changes:state.changes.slice(-10),
    budget:{enabled:config.evaluationEnabled,rolling24hLimit:config.dailyLimit,attempts:used},
    models:compact(c),gemini:compact(g),error:routes.normal?'':'No verified normal route'};
}
const string={type:'string'};
const provider={...string,enum:['codex','gemini']};
const model={...string,maxLength:96};
const domain={...string,enum:domains};
const spec=(name,description,properties,required=Object.keys(properties))=>({name,description,inputSchema:{type:'object',properties,required,additionalProperties:false}});
export const adaptiveTools=[
  spec('team_observe_gemini','Record the complete currently visible Gemini picker labels. No guessed IDs.',{models:{type:'array',items:model,minItems:1,maxItems:128}}),
  spec('team_review_model','Record a coordinator-verified vendor source and capability group. No private material.',{provider,model,tier:{...string,enum:['quality','light','skip']},source:{...string,maxLength:300},summary:{...string,maxLength:300}}),
  spec('team_evaluate','Spend one bounded probe slot for a reviewed model. Codex uses a subscription check. Gemini returns a task for a verified native worker.',{provider,model,domain}),
  spec('team_grade_gemini','Submit the exact answer only when the native worker identity matches independent platform evidence.',{id:string,model,answer:{...string,maxLength:500}}),
  spec('team_feedback','Record an evidence-based verdict after finish. Codex identity comes from the receipt. Gemini needs exact observed model and domain.',{cwd:string,run:string,verdict:{...string,enum:['pass','fail','rework']},provider,model,domain},['cwd','run','verdict']),
  spec('team_model_history','Inspect reviews, per-domain outcomes and probe status without sending data to a model.',{provider,model})
];
export function configureTools(source){
  return source.filter(t=>t.name!=='external_ask').map(t=>{
    if(t.name==='external_list_workers')return {name:'team_status',description:'Inspect domain routes, catalog changes, evaluation budget, history and Gemini recommendations. No inference.',inputSchema:{type:'object',properties:{domain},additionalProperties:false}};
    const o=structuredClone(t);
    o.name='team_'+t.name;
    if(t.name==='external_worker_run'){
      const props=o.inputSchema.properties;
      for(const k of ['target','reasoningEffort','serviceTier','ephemeral','contextWindow','maxSteps','images'])delete props[k];
      props.domain=domain;
      props.level={type:'string',enum:Object.keys(grades),description:'simple scoped check, normal routine, complex multi-step, critical difficult, frontier exceptional only.'};
      props.reason={type:'string',description:'New evidence or different test on retry. For frontier state why Max is justified.',maxLength:500};
      props.permission={type:'string',enum:['read-only','workspace-write']};
      props.sessionId={type:'string',description:'Only for waitOnly, no cross-task resume.'};
      props.prompt={type:'string',description:'First line exact [TEAM …] header returned by relay dispatch, followed by task instructions.'};
      o.description='Run one ticketed Codex task in the active project. Use absolute cwd, explicit permission, level, prompt. For completed-task changes use a new ticket. Wait via team_external_wait_workers, never re-launch to poll.';
    }
    return o;
  });
}
