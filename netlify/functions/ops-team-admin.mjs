import { guarded, jsonResponse } from './_http-guard.mjs';
import { ownerAuthorized } from './_owner-auth-esm.mjs';
import {
  approveTool,
  createOrUpdateTool,
  createTeamPost,
  getOwnerWorkspaceContext,
  getPaymentGateway,
  getTool,
  listMembers,
  listTeamFeed,
  listTools,
  ownerTeamAccount,
  removeMember,
  runSafeTeamTool,
  setPaymentGateway,
  teamFeatureFlags,
  upsertMember,
} from './_team-tools-store.mjs';

function requireOwner(req){
  if(!ownerAuthorized(req)){
    const err = new Error('Owner session required for admin Team Console.');
    err.statusCode = 401;
    throw err;
  }
}

async function teamSnapshot(req){
  requireOwner(req);
  const account = ownerTeamAccount();
  const { workspace, membership } = await getOwnerWorkspaceContext();
  const [members, tools, feed, paymentGateway] = await Promise.all([
    listMembers(workspace.id),
    listTools(workspace.id),
    listTeamFeed(workspace.id, { limit: 80 }),
    getPaymentGateway(workspace.id),
  ]);
  return jsonResponse(req, 200, {
    ok:true,
    mode:'owner-admin-team-console',
    boundary:'admin-isolated-team-access-no-council-data',
    ownerAccount:{ id:account.id, email:account.email },
    workspace,
    membership,
    members,
    tools,
    feed,
    flags:teamFeatureFlags(),
    paymentGateway,
  });
}

async function runAction(req){
  requireOwner(req);
  const body = await req.json().catch(()=>null);
  if(!body || typeof body !== 'object') return jsonResponse(req,400,{ok:false,error:'Valid JSON body required.'});
  const { workspace, membership } = await getOwnerWorkspaceContext();
  const action = String(body.action || '').trim();
  if(action === 'post'){
    const post = await createTeamPost({ workspaceId:workspace.id, actorMembership:membership, body:{ type:body.type || 'announcement', text:body.text || body.message || '', mentions:body.mentions || [], toolId:body.toolId || null } });
    return jsonResponse(req,200,{ok:true, post});
  }
  if(action === 'invite'){
    const member = await upsertMember({ workspaceId:workspace.id, actorMembership:membership, email:body.email, userId:body.userId || body.user_id || '', role:body.role || 'viewer' });
    return jsonResponse(req,200,{ok:true, member});
  }
  if(action === 'removeMember'){
    const removed = await removeMember({ workspaceId:workspace.id, actorMembership:membership, email:body.email, userId:body.userId || body.user_id || '' });
    return jsonResponse(req,200,{ok:true, removed});
  }
  if(action === 'createTool'){
    const tool = await createOrUpdateTool({ workspaceId:workspace.id, actorMembership:membership, body });
    return jsonResponse(req,200,{ok:true, tool});
  }
  if(action === 'approveTool'){
    const tool = await approveTool({ workspaceId:workspace.id, actorMembership:membership, toolId:body.toolId || body.id, accessLevel:body.accessLevel || 'public_approved' });
    return jsonResponse(req,200,{ok:true, tool});
  }
  if(action === 'paymentGateway'){
    const paymentGateway = await setPaymentGateway({ workspaceId:workspace.id, actorMembership:membership, body });
    return jsonResponse(req,200,{ok:true, paymentGateway});
  }
  if(action === 'runTool'){
    const tool = await getTool(workspace.id, body.toolId || body.toolSlug || body.slug);
    if(!tool) return jsonResponse(req,404,{ok:false,error:'Tool not found.'});
    const result = runSafeTeamTool(tool, body.input || {});
    return jsonResponse(req,200,{ok:true, tool:{id:tool.id, slug:tool.toolSlug, name:tool.toolName, accessLevel:tool.accessLevel}, result});
  }
  return jsonResponse(req,400,{ok:false,error:'Unsupported owner team action.'});
}

async function handlerInner(req){
  if(req.method === 'GET') return teamSnapshot(req);
  if(req.method === 'POST') return runAction(req);
  return jsonResponse(req,405,{ok:false,error:'Method not allowed.'});
}

export default async function handler(req){
  return guarded(req, handlerInner, { bucket:'ops-team-admin', limit:120, windowSeconds:60 });
}

export const config = { path:['/api/ops/team'] };
