import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes} from 'node:crypto';
import {registry} from '../plugin/runtime/scripts/registry.mjs';
import {selectRoute,report} from '../plugin/runtime/scripts/strategy.mjs';
import {policy,assertCatalog} from '../plugin/runtime/scripts/models.mjs';
import {createExternalAgentMcpServer} from '../plugin/runtime/scripts/external-agent-mcp.mjs';
import {writeFileSync,mkdirSync} from 'node:fs';

const root=mkdtempSync(join(tmpdir(),'v4-test-'));
const config={...policy,evaluationEnabled:true};
const old=policy.primary, fresh='gpt-next-orbit', gem='Gemini New';
const entry=(model,levels=['medium','high','xhigh','max'])=>({model,supportedReasoningEfforts:levels});
let clock=1777000000000;
const now=()=>clock;
const main={available:true,catalogSource:'app-server',defaultModel:old,models:[entry(old),entry(policy.simple),entry(fresh),{...entry('gpt-test-hidden'),hidden:true}]};
const review={provider:'codex',model:fresh,tier:'quality',domain:'math',source:'https://developers.openai.com/codex/models/',summary:'Synthetic offline reference only'};
const run=()=>randomBytes(16).toString('hex');
const regs=[];
function open(folder='db'){const r=registry(join(root,folder),config,now);regs.push(r);return r;}
try {
 const db=open(), second=open();
 assert.equal(db.observe('codex',main).length,3);
 assert.deepEqual(second.observe('codex',main),[]);
 assert.throws(()=>db.reserve(review));
 for(const source of ['https://openai.com.attacker.test/docs','https://x@openai.com/models','https://openai.com/?x=hi','http://openai.com/docs'])
   assert.throws(()=>db.review({...review,source}));
 const select=(l='normal',d='math')=>selectRoute(main,l,'',d,db.read()).model;
 assert.equal(select(),old);
 assert.equal(select('simple'),policy.simple);
 assert.throws(()=>assertCatalog(main,'gpt-test-hidden','medium'));
 assert.throws(()=>assertCatalog(main,fresh,'ultra'));
 assert.throws(()=>select('frontier'));
 db.review(review);
 assert.equal(select(),old);
 const a=db.reserve(review);
 assert.throws(()=>second.reserve(review));
 assert.throws(()=>db.complete('gemini',a.id,gem,{answer:'42'}));
 db.complete('codex',a.id,fresh,{passed:true,durationMs:81,tokens:60});
 assert.throws(()=>db.complete('codex',a.id,fresh,{passed:true}));
 assert.equal(select(),fresh);
 assert.equal(select('normal','research'),old);
 assert.equal(select('critical'),old);
 for (const verdict of ['pass','pass']) {
   const input={...review,run:run(),verdict};clock++;
   assert.equal(db.record(input,true).duplicate,false);assert.equal(second.record(input,true).duplicate,true);
 }
 assert.equal(select('critical'),fresh);
 for (const verdict of ['rework','fail']) {clock++;db.record({...review,run:run(),verdict},true);}
 assert.equal(select(),old);
 const snap=()=>report(second.read(),main,config,'math',clock);
 assert.equal(snap().models.find(m=>m.model===fresh).reason,'performance');
 db.observe('gemini',[gem,'Gemini Neon','Gemini Helium']);
 const g={...review,model:gem,provider:'gemini',source:'https://antigravity.google/docs/models/'};
 assert.throws(()=>db.review({...g,source:review.source}));
 db.review(g);
 const probe=db.reserve(g);
 assert.throws(()=>db.reserve({...g,domain:'code'}));
 db.complete('gemini',probe.id,gem,{answer:'36,6'});
 assert.equal(snap().geminiRecommendations.normal.model,gem);
 assert.equal(snap().geminiRecommendations.complex.model,'Gemini Neon');
 clock+=86400001;
 assert.throws(()=>db.reserve(g));
 const gc=db.reserve({...g,domain:'code'});
 clock+=601000;
 assert.throws(()=>db.complete('gemini',gc.id,gem,{answer:'2,1,4,2'}));
 assert.equal(second.observe('codex',{...main,catalogSource:'models-cache',models:[]}).length,0);
 assert.equal(select(),old);
 const changed={...main,models:[entry(fresh,['medium'])]};
 db.observe('codex',changed);
 assert.equal(report(db.read(),changed,config,'math',clock).routes.normal,null);
 assert.throws(()=>selectRoute(changed,'normal','','math',db.read()));
 assert.throws(()=>db.record({...review,run:run(),verdict:'pass',version:a.version},true));
 assert.throws(()=>db.complete('codex',a.id,fresh,{passed:true}));
 second.observe('codex',main);
 assert.equal(select(),old);
 assert.equal(snap().needsReview[0].model,fresh);
 assert.throws(()=>db.observe('gemini',['Claude Sonnet']));
 const dataDir=join(root,'mock-data');mkdirSync(dataDir);
 writeFileSync(join(dataDir,'settings.json'),JSON.stringify({externalSubagents:true,externalWorkerTarget:'codex::default',externalPermission:'read-only'}));
 let calls=0;
 const app=createExternalAgentMcpServer({service:{},dataDir,modelDir:join(root,'mcp'),teamConfig:config,
  teamCatalog:async()=>main,now,teamRunner:async()=>async({prompt})=>{
    calls++;assert(!prompt.includes('PRIVATE'));return {text:'36,6',usage:{total_tokens:123}};
  },writeMessage:()=>{}});
 async function tool(name,args={}){return JSON.parse((await app.handleToolCall({name:'team_'+name,arguments:args},new AbortController().signal)).content[0].text);}
 assert.equal((await tool('status')).routes.normal.model,old);
 assert.equal((await tool('evaluate',review)).ok,false);
 assert((await tool('review_model',review)).ok);
 assert.equal((await tool('evaluate',{...review,prompt:'PRIVATE'})).passed,true);
 assert.equal((await tool('evaluate',review)).ok,false);
 assert.equal(calls,1);
 assert.equal((await tool('status',{domain:'math'})).routes.normal.model,fresh);
 assert.equal((await tool('model_history',review)).probes.math.tokens,123);
 assert((await tool('observe_gemini',{models:[gem,'Gemini Neon']})).ok);
 assert((await tool('review_model',g)).ok);
 const q=await tool('evaluate',g);
 assert(q.prompt && !q.prompt.includes('36,6'));
 assert.equal((await tool('grade_gemini',{id:q.id,model:gem,answer:'wrong'})).passed,false);
 assert.equal((await tool('grade_gemini',{id:q.id,model:gem,answer:'36,6'})).ok,false);
 assert.equal((await tool('status',{domain:'math'})).geminiRecommendations.normal.model,'Gemini Neon');
 assert.equal(readFileSync(join(root,'mcp','models-v4.sqlite3')).includes('PRIVATE'),false);
 console.log('PASS catalog drift, two writers, review, evaluation limits, domain promotion, gated critical work, fallback, Gemini grading, MCP API');
}finally{for(const db of regs)db.close();rmSync(root,{recursive:true,force:true});}
