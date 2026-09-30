import { guarded, jsonResponse } from './_http-guard.mjs';
import { verifyTeamToolAccess } from './_auth-middleware.mjs';
import { createOrUpdateTool, listTools, approveTool, teamFeatureFlags } from './_team-tools-store.mjs';

async function handlerInner(req){
  const ctx = await verifyTeamToolAccess(req, req.method === 'GET' ? 'viewer' : 'developer');
  if(req.method === 'GET'){
    return jsonResponse(req,200,{ok:true, workspace:ctx.workspace, membership:ctx.membership, flags:teamFeatureFlags(), tools:await listTools(ctx.workspace.id)});
  }
  if(req.method !== 'POST') return jsonResponse(req,405,{ok:false,error:'Method not allowed.'});
  const body = await req.json().catch(()=>null);
  if(!body || typeof body !== 'object') return jsonResponse(req,400,{ok:false,error:'Valid JSON body required.'});
  if(body.action === 'approve'){
    const tool = await approveTool({ workspaceId:ctx.workspace.id, actorMembership:ctx.membership, toolId:body.toolId || body.id, accessLevel:body.accessLevel || 'public_approved' });
    return jsonResponse(req,200,{ok:true, tool});
  }
  const tool = await createOrUpdateTool({ workspaceId:ctx.workspace.id, actorMembership:ctx.membership, body });
  return jsonResponse(req,200,{ok:true, tool});
}
export default async function handler(req){ return guarded(req,handlerInner,{bucket:'team-tool-create',limit:80,windowSeconds:60}); }
export const config = { path:['/api/team/tools'] };
