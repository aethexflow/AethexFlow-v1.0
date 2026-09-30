import { guarded, jsonResponse } from './_http-guard.mjs';
import { verifyTeamToolAccess } from './_auth-middleware.mjs';
import { createTeamPost, listTeamFeed, teamFeatureFlags } from './_team-tools-store.mjs';

async function handlerInner(req){
  const ctx = await verifyTeamToolAccess(req, 'viewer');
  if(req.method === 'GET'){
    const url = new URL(req.url);
    const feed = await listTeamFeed(ctx.workspace.id, { limit: Number(url.searchParams.get('limit') || 50) });
    return jsonResponse(req,200,{ok:true, workspace:ctx.workspace, membership:ctx.membership, flags:teamFeatureFlags(), feed});
  }
  if(req.method !== 'POST') return jsonResponse(req,405,{ok:false,error:'Method not allowed.'});
  const body = await req.json().catch(()=>null);
  if(!body || typeof body !== 'object') return jsonResponse(req,400,{ok:false,error:'Valid JSON body required.'});
  const post = await createTeamPost({ workspaceId:ctx.workspace.id, actorMembership:ctx.membership, body });
  return jsonResponse(req,200,{ok:true, post});
}
export default async function handler(req){ return guarded(req,handlerInner,{bucket:'team-feed',limit:120,windowSeconds:60}); }
export const config = { path:['/api/team/feed'] };
