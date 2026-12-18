// The team endpoint exposes no user-supplied provider, billing tier or raw effort.
export const grades = Object.freeze({simple:'medium', normal:'medium', complex:'high', critical:'xhigh', frontier:'max'});
import { PRIMARY, SIMPLE } from './models.mjs';
export function selectRoute(catalog,level='normal',reason=''){
  if(!Object.hasOwn(grades,level))throw Error('选择 simple / normal / complex / critical / frontier');
  if(level==='frontier' && (typeof reason!=='string'||reason.trim().length<8))
    throw Error('Max 仅用于明确的攻坚问题，请说明已有验证和仍待解决的问题');
  const supports=(name,e)=>catalog?.available && (catalog.models||[]).some(m=>m.model===name && m.supportedReasoningEfforts?.some(v=>(v.reasoningEffort||v)===e));
  const effort=grades[level];
  const solLive=!!SIMPLE && ['app-server','debug-models'].includes(catalog?.catalogSource) && supports(SIMPLE,'medium');
  const model=(level==='simple' && solLive)?SIMPLE:PRIMARY;
  if(!supports(model,effort)) throw Error('当前本地目录没有确认支持 '+model+' '+effort+'，不擅自提高档位');
  return {model,effort,solLive,level};
}
export function configureTools(source){
  return source.filter(t=>t.name!=='external_ask').map(t=>{
    if(t.name==='external_list_workers')return {name:'team_status',description:'Check local Codex team route, effort range and readiness. Does not call a model.',inputSchema:{type:'object',properties:{},additionalProperties:false}};
    const o=structuredClone(t);
    o.name='team_'+t.name;
    if(t.name==='external_worker_run'){
      const props=o.inputSchema.properties;
      for(const k of ['target','reasoningEffort','serviceTier','ephemeral','contextWindow','maxSteps','images'])delete props[k];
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
