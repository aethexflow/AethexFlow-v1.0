import { guarded, jsonResponse } from './_http-guard.mjs';
import { verifyTeamToolAccess } from './_auth-middleware.mjs';
import { getTool, runSafeTeamTool, teamFeatureFlags } from './_team-tools-store.mjs';

function runnerSecret(req){ return req.headers.get('x-aethex-team-runner') || req.headers.get('x-team-tool-runner') || ''; }
async function handlerInner(req){
  if(req.method !== 'POST') return jsonResponse(req,405,{ok:false,error:'Method not allowed.'});
  const ctx = await verifyTeamToolAccess(req,'viewer');
  const body = await req.json().catch(()=>null);
  if(!body || typeof body !== 'object') return jsonResponse(req,400,{ok:false,error:'Valid JSON body required.'});
  const tool = await getTool(ctx.workspace.id, body.toolId || body.toolSlug || body.slug);
  if(!tool) return jsonResponse(req,404,{ok:false,error:'Tool not found.'});
  if(tool.accessLevel === 'private_member' && tool.createdBy !== ctx.account.id) return jsonResponse(req,403,{ok:false,error:'Private member tool is not accessible.'});
  if(['public_pending'].includes(tool.accessLevel) && !['owner','admin','developer'].includes(ctx.membership.role)) return jsonResponse(req,403,{ok:false,error:'Tool is awaiting approval.'});
  const configuredRunnerSecret = process.env.AETHEX_TEAM_TOOL_RUNNER_SECRET || '';
  if(body.serviceExecution === true && (!configuredRunnerSecret || runnerSecret(req) !== configuredRunnerSecret)) return jsonResponse(req,401,{ok:false,error:'Invalid team tool runner secret.'});
  const started = Date.now();
  const result = runSafeTeamTool(tool, body.input || {});
  const elapsedMs = Date.now() - started;
  const timeoutMs = teamFeatureFlags().sandboxTimeoutMs;
  return jsonResponse(req,200,{ok:true, tool:{id:tool.id, slug:tool.toolSlug, name:tool.toolName, accessLevel:tool.accessLevel}, result, elapsedMs, timeoutMs});
}
export default async function handler(req){ return guarded(req,handlerInner,{bucket:'team-tool-runner',limit:120,windowSeconds:60}); }
export const config = { path:['/api/team/tools/run'] };
