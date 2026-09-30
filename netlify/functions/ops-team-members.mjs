import { guarded, jsonResponse } from './_http-guard.mjs';
import { verifyTeamToolAccess } from './_auth-middleware.mjs';
import { getPaymentGateway, listMembers, upsertMember, teamFeatureFlags } from './_team-tools-store.mjs';

async function handlerInner(req){
  const ctx = await verifyTeamToolAccess(req, req.method === 'GET' ? 'viewer' : 'admin');
  if(req.method === 'GET'){
    const [members, paymentGateway] = await Promise.all([listMembers(ctx.workspace.id), getPaymentGateway(ctx.workspace.id)]);
    return jsonResponse(req,200,{ok:true, workspace:ctx.workspace, membership:ctx.membership, flags:teamFeatureFlags(), members, paymentGateway});
  }
  if(req.method !== 'POST') return jsonResponse(req,405,{ok:false,error:'Method not allowed.'});
  const body = await req.json().catch(()=>null);
  if(!body || typeof body !== 'object') return jsonResponse(req,400,{ok:false,error:'Valid JSON body required.'});
  const member = await upsertMember({ workspaceId:ctx.workspace.id, actorMembership:ctx.membership, email:body.email, userId:body.userId || body.user_id || '', role:body.role || 'viewer' });
  return jsonResponse(req,200,{ok:true, member});
}
export default async function handler(req){ return guarded(req,handlerInner,{bucket:'team-members',limit:60,windowSeconds:60}); }
export const config = { path:['/api/team/members'] };
