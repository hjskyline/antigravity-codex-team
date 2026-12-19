// Local per-user registry. Serialize short read/modify/write transactions, never inference.
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, lstatSync, chmodSync } from 'node:fs';
import { join } from 'node:path';
import { requireThat as check, domains, live, visible, codexId, geminiId, allowed } from './models.mjs';
import { gradeAnswer } from './probe.mjs';

const DAY=86400000;
const keyOf=(provider,model)=>provider+':'+model;
const hash=value=>createHash('sha256').update(value).digest('hex');
const origins={
  codex:['developers.openai.com','learn.chatgpt.com','openai.com','help.openai.com','platform.openai.com'],
  gemini:['antigravity.google','ai.google.dev','blog.google','deepmind.google','support.google.com','developers.googleblog.com']
};
export function registry(dir,config,now=Date.now){
  mkdirSync(dir,{recursive:true,mode:0o700});
  const file=join(dir,'models-v4.sqlite3');
  const folder=lstatSync(dir), existing=lstatSync(file,{throwIfNoEntry:false});
  check(folder.isDirectory() && folder.uid===process.getuid() && !(folder.mode&0o022) &&
    (!existing || (existing.isFile() && existing.nlink===1 && existing.uid===process.getuid())), 'Unsafe model registry');
  const db=new DatabaseSync(file);
  chmodSync(file,0o600);
  db.exec('PRAGMA busy_timeout=4000; PRAGMA trusted_schema=OFF; CREATE TABLE IF NOT EXISTS registry (id INTEGER PRIMARY KEY, data TEXT NOT NULL)');
  function transaction(fn){
    db.exec('BEGIN IMMEDIATE');
    try{
      const old=db.prepare('SELECT data FROM registry WHERE id=1').get();
      const s=old?JSON.parse(old.data):{models:{},attempts:[],changes:[],seen:{}};
      const output=fn(s,now());
      const data=JSON.stringify(s);
      if(data!==old?.data)db.prepare('INSERT OR REPLACE INTO registry VALUES (1, ?)').run(data);
      db.exec('COMMIT');
      return output;
    }catch(e){db.exec('ROLLBACK');throw e;}
  }
  function get(s,provider,model){
    check(provider==='codex'?codexId(model):provider==='gemini' && geminiId(model),'Invalid provider or model');
    const entry=s.models[keyOf(provider,model)];
    check(entry?.active,'Model not in the observed catalog');
    return entry;
  }
  function observe(provider,catalog){
    const codex=provider==='codex';
    if(codex && !live(catalog))return [];
    const entries=codex?catalog.models.filter(m=>visible(m)&&codexId(m.model))
      .map(m=>({model:m.model,efforts:allowed(m)})):catalog;
    check(Array.isArray(entries)&&entries.length<=128&&(codex||entries.every(geminiId)),'Invalid catalog');
    if(!codex)check(entries.length>0,'Do not submit an unknown Gemini catalog');
    return transaction((s,at)=>{
      if(!codex) s.geminiObservedAt=at;
      const present=new Set(),changes=[];
      for(const item of entries){
        const model=codex?item.model:item;
        const key=keyOf(provider,model);
        const signature=JSON.stringify(codex?item.efforts:[]);
        present.add(key);
        const old=s.models[key];
        const baseline=codex ? (model===config.primary?'quality':model===config.simple?'light':null)
          : (config.geminiQuality.includes(model)?'quality':config.geminiLight.includes(model)?'light':null);
        const compatible=old?.signature===signature && old.baseline===baseline;
        if(compatible && old.active){
          if(!codex)old.observedAt=at;
          continue;
        }
        // Preserve prior evidence for audit, never silently import it into a new profile.
        const previous=old ? [...(old.previous||[]),{signature:old.signature,review:old.review,
          probes:old.probes, outcomes:old.outcomes.slice(-12),endedAt:at}].slice(-3) : [];
        // A capability change invalidates the old review and per-domain scores.
        const entry={provider,model,previous,active:true,signature,version:randomUUID(),baseline,
          review:null,probes:{},outcomes:[],metrics:[],observedAt:at};
        if(compatible) Object.assign(entry,old,{active:true,observedAt:at});
        s.models[key]=entry;
        changes.push({provider,model,at,kind:!old?'added':!old.active?'returned':'changed'});
      }
      for(const [key,m] of Object.entries(s.models)){
        if(m.provider===provider&&m.active&&!present.has(key)){
          m.active=false;changes.push({provider,model:m.model,at,kind:'removed'});
        }
      }
      s.changes=[...s.changes,...changes].slice(-48);
      return changes;
    });
  }
  function review({provider,model,source,summary,tier}){
    return transaction((s,at)=>{
      const m=get(s,provider,model);
      const u=new URL(source);
      check(u.protocol==='https:' && origins[provider].includes(u.hostname) && !u.username && !u.password &&
        !u.port && !u.search && !u.hash && u.pathname.length>1 && u.href.length<=300,'An official documentation URL is required');
      check(['quality','light','skip'].includes(tier)&&typeof summary==='string'&&summary.trim().length>=8&&summary.length<=300,'Review needs a tier and a short public rationale');
      check(!m.baseline || tier===m.baseline || tier==='skip','Cannot reclassify an operator baseline');
      check(!m.review || m.review.tier===tier || tier==='skip','Changing a recorded tier requires operator review');
      m.review={source:u.href,summary:summary.trim(),tier,at};
      return {ok:true,provider,model,tier};
    });
  }
  function reserve({provider,model,domain},dry=false){
    check(config.evaluationEnabled && domains.includes(domain),'Evaluation disabled or domain unknown');
    return transaction((s,at)=>{
      const m=get(s,provider,model);
      check(m.review && m.review.tier!=='skip','Review the official source first');
      check(provider!=='codex'||JSON.parse(m.signature).includes('medium'),'Medium unavailable');
      check(at-m.observedAt<DAY*30 || provider==='codex','Refresh the Gemini catalog');
      s.attempts=s.attempts.filter(a=>a.at>at-7*DAY);
      check(s.attempts.filter(a=>a.at>at-DAY).length<config.dailyLimit,'Rolling evaluation budget exhausted');
      check(!s.attempts.some(a=>a.provider===provider&&a.model===model&&a.domain===domain),'Already attempted in the last seven days');
      if(dry)return;
      const attempt={provider,model,domain,id:randomUUID(),at,version:m.version,status:'pending'};
      s.attempts.push(attempt);
      return attempt;
    });
  }
  function complete(provider,id,model,result){
    return transaction((s,at)=>{
      const a=s.attempts.find(a=>a.id===id);
      const m=get(s,provider,model);
      check(a?.status==='pending'&&a.provider===provider&&a.model===model&&a.version===m.version&&at-a.at<600000,'Unknown, expired or duplicate evaluation');
      if(!result){a.status='error';return;}
      const score=provider==='gemini'?{passed:gradeAnswer(a.domain,result.answer),durationMs:at-a.at,tokens:null}:result;
      check(typeof score.passed==='boolean','Missing evaluation result');
      a.status=score.passed?'passed':'failed';
      m.probes[a.domain]={...score,at};
      return {ok:true,model,domain:a.domain,...score};
    });
  }
  function record({provider,model,run,domain,verdict,durationMs,tokens,version},feedback=false){
    return transaction((s,at)=>{
      const m=get(s,provider,model);
      check(!version||version===m.version,'Stale model capabilities');
      check(domains.includes(domain)&&/^[a-f0-9]{32}$/.test(run),'Missing domain or run');
      const key=hash((feedback?'f':'m')+run);
      if(s.seen[key])return {ok:true,duplicate:true};
      if(feedback)check(['pass','fail','rework'].includes(verdict),'Invalid verdict');
      const number=v=>Number.isSafeInteger(v)&&v>0?v:null;
      const data=feedback?{domain,verdict,at}:{domain,durationMs:number(durationMs),tokens:number(tokens),at};
      const items=feedback?m.outcomes:m.metrics;
      items.push(data);
      if(items.length>200)items.shift();
      s.seen[key]=true;
      return {ok:true,duplicate:false};
    });
  }
  return {observe,review,reserve,preflight:a=>reserve(a,true),complete,record,read:()=>transaction(s=>s),close:()=>db.close()};
}
