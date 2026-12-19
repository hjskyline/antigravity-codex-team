import {live,domains,requireThat as check} from './models.mjs';
import {report} from './strategy.mjs';
import {challenge,runProbe} from './probe.mjs';

export async function adapt(name,args,{store,catalog,config,enabled,runner,signal,ledger,now}){
  const {model,provider,domain}=args;
  if(name==='team_observe_gemini'){
    return {ok:true,changes:store.observe('gemini',args.models)};
  }
  if(name==='team_grade_gemini'){
    check(typeof args.answer==='string'&&args.answer.length<=500,'Invalid answer');
    return store.complete('gemini',args.id,model,{answer:args.answer});
  }
  if(name==='team_feedback'){
    check(typeof args.cwd==='string' && /^[a-f0-9]{32}$/.test(args.run),'Invalid run or directory');
    const receipt=ledger('audit',{cwd:args.cwd,run:args.run});
    check((provider??'codex')===receipt.provider,'Worker mismatch');
    if(receipt.provider==='gemini'){
      check(domains.includes(domain)&&store.read().models['gemini:'+model]?.active,'Confirm actual Gemini identity');
      receipt.model=model;receipt.domain=domain;
    }
    check(receipt.status==='done'||args.verdict!=='pass','Failed task cannot pass');
    return store.record({...receipt,run:args.run,verdict:args.verdict},true);
  }
  if(name==='team_model_history'){
    const state=store.read(),item=state.models[provider+':'+model];
    check(item?.provider===provider&&item.model===model,'Unknown model');
    return {ok:true,active:item.active,review:item.review,probes:item.probes,previous:item.previous,
      outcomes:item.outcomes.slice(-12),metrics:item.metrics.slice(-12),
      recentAttempts:state.attempts.filter(a=>a.provider===provider&&a.model===model).map(({domain,status,at})=>({domain,status,at}))};
  }
  const cat=await catalog({});
  store.observe('codex',cat);
  if(name==='team_status')return report(store.read(),cat,config,domain,now());
  check(provider==='gemini'||(provider==='codex'&&live(cat)),'Live catalog required');
  if(name==='team_review_model')return store.review(args);
  check(name==='team_evaluate'&&config.evaluationEnabled,'Benchmarks disabled by operator');
  check(domains.includes(domain),'Specify domain');
  if(provider==='gemini'){
    const {id}=store.reserve(args);
    return {ok:true,id,model,domain,prompt:challenge(domain),expiresInSeconds:600};
  }
  check(enabled,'Codex delegation disabled');
  // Both the preliminary check and the atomic reservation use the same rules.
  store.preflight(args);
  const run=await runner(cat,signal);
  const {id}=store.reserve(args);
  try{
    const result=await runProbe({model,domain,run});
    return store.complete('codex',id,model,result);
  }catch(e){
    try{store.complete('codex',id,model,null);}catch{}
    throw Error('Probe unavailable or interrupted. Counted against budget, not scored.');
  }
}
