import crypto from 'node:crypto';
import { encryptToken } from './_token-vault.mjs';

const env = n => String(globalThis.Netlify?.env?.get?.(n) || process.env[n] || '');
const memory = globalThis.__AETHEX_TEAM_TOOLS_QA_STORE || (globalThis.__AETHEX_TEAM_TOOLS_QA_STORE = new Map());
const STORE = 'aethex-team-tools-v1';
const now = () => new Date().toISOString();
const slugify = value => String(value||'').trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/(^-|-$)/g,'').slice(0,80);
const validRoles = new Set(['owner','admin','developer','viewer']);
const roleRank = { viewer:1, developer:2, admin:3, owner:4 };
const memberKey = (workspaceId,userId)=>`workspace/${workspaceId}/member/${userId}.json`;
const workspaceKey = id=>`workspace/${id}.json`;
const userWorkspaceKey = userId=>`user/${userId}/workspace.json`;
const inviteKey = (workspaceId,email)=>`workspace/${workspaceId}/invite/${crypto.createHash('sha256').update(String(email||'').toLowerCase()).digest('hex')}.json`;
const toolKey = (workspaceId,toolId)=>`workspace/${workspaceId}/tool/${toolId}.json`;
const toolIndexKey = workspaceId=>`workspace/${workspaceId}/tools/index.json`;
const feedKey = (workspaceId,postId)=>`workspace/${workspaceId}/feed/${postId}.json`;
const feedIndexKey = workspaceId=>`workspace/${workspaceId}/feed/index.json`;
const paymentGatewayKey = workspaceId=>`workspace/${workspaceId}/payment-gateway.json`;

function qa(){ return env('QA_TEAM_TOOLS_STORE')==='memory' || env('QA_ACCOUNT_STORE')==='memory'; }
async function store(){ const { getStore } = await import('@netlify/blobs'); return getStore({ name: STORE, consistency:'strong' }); }
async function getJSON(key){ if(qa()) return structuredClone(memory.get(key)||null); return (await store()).get(key,{type:'json',consistency:'strong'}); }
async function setJSON(key,value){ if(qa()){ memory.set(key,structuredClone(value)); return value; } await (await store()).setJSON(key,value); return value; }
async function deleteKey(key){ if(qa()){ memory.delete(key); return; } await (await store()).delete(key); }

export function teamFeatureFlags(){
  return {
    teamWorkspacesEnabled: env('FEATURE_TEAM_WORKSPACES_ENABLED') !== 'false',
    customToolBuilderEnabled: env('FEATURE_CUSTOM_TOOL_BUILDER_ENABLED') !== 'false',
    approvalRequired: env('FEATURE_TEAM_TOOL_APPROVAL_REQUIRED') !== 'false',
    teamInteractionsEnabled: env('FEATURE_TEAM_INTERACTIONS_ENABLED') !== 'false',
    maxTeamMembersDefault: Number(env('MAX_TEAM_MEMBERS_DEFAULT') || 5),
    maxCustomToolsPerTeam: Number(env('MAX_CUSTOM_TOOLS_PER_TEAM') || 10),
    sandboxTimeoutMs: Number(env('AETHEX_TOOL_SANDBOX_TIMEOUT_MS') || 15000),
    allowedBuilderRoles: (env('ALLOWED_TOOL_BUILDER_ROLES') || 'owner,admin,developer').split(',').map(x=>x.trim()).filter(Boolean),
  };
}

export function hasRole(role, requiredRole='viewer'){
  return (roleRank[role] || 0) >= (roleRank[requiredRole] || 0);
}

export function assertFeature(flagName){
  const flags = teamFeatureFlags();
  if(flagName === 'team' && !flags.teamWorkspacesEnabled){ const e = new Error('Team workspaces disabled by Owner.'); e.statusCode=403; throw e; }
  if(flagName === 'builder' && !flags.customToolBuilderEnabled){ const e = new Error('Custom Tool Builder disabled by Owner.'); e.statusCode=403; throw e; }
  if(flagName === 'interactions' && !flags.teamInteractionsEnabled){ const e = new Error('Team interactions disabled by Owner.'); e.statusCode=403; throw e; }
  return flags;
}

export async function ensureWorkspaceForAccount(account){
  assertFeature('team');
  let existing = await getJSON(userWorkspaceKey(account.id));
  if(existing?.workspaceId){
    const workspace = await getJSON(workspaceKey(existing.workspaceId));
    const membership = await getJSON(memberKey(existing.workspaceId,account.id));
    if(workspace && membership) return { workspace, membership };
  }
  const flags = teamFeatureFlags();
  const workspace = { id: crypto.randomUUID(), ownerId: account.id, name: `${account.email || 'AethexFlow'} Workspace`, planType:'team_standard', maxSeats: flags.maxTeamMembersDefault, createdAt: now(), updatedAt: now() };
  const membership = { id: crypto.randomUUID(), workspaceId: workspace.id, userId: account.id, email: account.email, role:'owner', invitedAt: now(), joinedAt: now(), createdAt: now(), updatedAt: now() };
  await setJSON(workspaceKey(workspace.id), workspace);
  await setJSON(memberKey(workspace.id, account.id), membership);
  await setJSON(userWorkspaceKey(account.id), { workspaceId: workspace.id, role:'owner', updatedAt:now() });
  await setJSON(toolIndexKey(workspace.id), []);
  return { workspace, membership };
}

export async function getWorkspaceContext(account){
  return ensureWorkspaceForAccount(account);
}

export function ownerTeamAccount(){
  const email = env('AETHEX_OWNER_EMAIL') || env('OWNER_EMAIL') || env('ADMIN_EMAIL') || 'owner@aethexflow.local';
  const id = env('AETHEX_OWNER_ACCOUNT_ID') || `owner-admin-${crypto.createHash('sha256').update(String(email).toLowerCase()).digest('hex').slice(0,24)}`;
  return { id, email, name:'AethexFlow Owner', role:'owner', plan:'owner', authProviders:['owner-session'] };
}

export async function getOwnerWorkspaceContext(){
  return ensureWorkspaceForAccount(ownerTeamAccount());
}

export async function listMembers(workspaceId){
  if(qa()){
    return [...memory.entries()].filter(([k])=>k.startsWith(`workspace/${workspaceId}/member/`)||k.startsWith(`workspace/${workspaceId}/invite/`)).map(([,v])=>structuredClone(v));
  }
  const s = await store();
  const out = [];
  for(const prefix of [`workspace/${workspaceId}/member/`,`workspace/${workspaceId}/invite/`]){
    const listing = await s.list({ prefix });
    for(const item of listing.blobs||[]){ const v = await s.get(item.key,{type:'json'}); if(v) out.push(v); }
  }
  return out.sort((a,b)=>String(a.email||'').localeCompare(String(b.email||'')));
}

export async function upsertMember({ workspaceId, actorMembership, email, userId='', role='viewer' }){
  assertFeature('team');
  if(!hasRole(actorMembership.role,'admin')){ const e = new Error('Access Denied: admin role required to manage team members.'); e.statusCode=403; throw e; }
  const cleanRole = validRoles.has(role) ? role : 'viewer';
  if(cleanRole === 'owner' && actorMembership.role !== 'owner'){ const e = new Error('Only workspace owner can assign owner role.'); e.statusCode=403; throw e; }
  const members = await listMembers(workspaceId);
  const workspace = await getJSON(workspaceKey(workspaceId));
  const joinedCount = members.filter(m=>m.userId && m.joinedAt).length;
  if(joinedCount >= Number(workspace?.maxSeats || teamFeatureFlags().maxTeamMembersDefault) && !members.some(m=>m.userId===userId || String(m.email||'').toLowerCase()===String(email||'').toLowerCase())){ const e = new Error('Team seat limit reached.'); e.statusCode=403; throw e; }
  const record = { id: crypto.randomUUID(), workspaceId, userId: userId || null, email: String(email||'').trim().toLowerCase(), role: cleanRole, invitedAt: now(), joinedAt: userId ? now() : null, updatedAt: now() };
  if(!record.email){ const e = new Error('Member email is required.'); e.statusCode=400; throw e; }
  const key = userId ? memberKey(workspaceId,userId) : inviteKey(workspaceId,record.email);
  const prior = await getJSON(key);
  const next = { ...(prior||{}), ...record, id: prior?.id || record.id, invitedAt: prior?.invitedAt || record.invitedAt };
  await setJSON(key,next);
  if(userId) await setJSON(userWorkspaceKey(userId), { workspaceId, role: cleanRole, updatedAt:now() });
  return next;
}

export async function removeMember({ workspaceId, actorMembership, email='', userId='' }){
  assertFeature('team');
  if(!hasRole(actorMembership.role,'admin')){ const e = new Error('Access Denied: admin role required to remove team members.'); e.statusCode=403; throw e; }
  const cleanEmail = String(email||'').trim().toLowerCase();
  const members = await listMembers(workspaceId);
  const target = members.find(m => (userId && m.userId === userId) || (cleanEmail && String(m.email||'').toLowerCase() === cleanEmail));
  if(!target){ const e = new Error('Team member/invite not found.'); e.statusCode=404; throw e; }
  if(target.role === 'owner' || target.userId === actorMembership.userId){ const e = new Error('Owner/self membership cannot be removed from this console.'); e.statusCode=403; throw e; }
  const key = target.userId ? memberKey(workspaceId,target.userId) : inviteKey(workspaceId,target.email);
  await deleteKey(key);
  if(target.userId){
    const pointer = await getJSON(userWorkspaceKey(target.userId));
    if(pointer?.workspaceId === workspaceId) await deleteKey(userWorkspaceKey(target.userId));
  }
  return { removed:true, workspaceId, email:target.email, userId:target.userId || null, role:target.role };
}


export async function getPaymentGateway(workspaceId){
  const g = await getJSON(paymentGatewayKey(workspaceId));
  if(!g) return { provider:'none', status:'off', connected:false, safeLabel:'No team-owner payment gateway linked yet.' };
  return { ...g, credentialEnc: undefined, secretEnc: undefined, connected: g.status === 'working' };
}

export async function setPaymentGateway({ workspaceId, actorMembership, body }){
  assertFeature('team');
  if(!hasRole(actorMembership.role,'owner')){ const e = new Error('Access Denied: only team owner can connect the team payment gateway.'); e.statusCode=403; throw e; }
  const provider = String(body.provider || 'lemon_squeezy').trim().slice(0,80);
  const accountEmail = String(body.accountEmail || body.email || '').trim().toLowerCase().slice(0,254);
  const checkoutUrl = String(body.checkoutUrl || body.checkout_url || '').trim().slice(0,500);
  const status = ['working','waiting','off','bug'].includes(String(body.status||'')) ? String(body.status) : (checkoutUrl ? 'waiting' : 'off');
  const secret = String(body.secret || body.apiKey || body.api_key || '').trim();
  const prior = await getJSON(paymentGatewayKey(workspaceId));
  const next = {
    ...(prior || {}),
    provider,
    accountEmail,
    checkoutUrl,
    status,
    safeLabel: provider === 'none' ? 'No gateway linked.' : `${provider}${accountEmail ? ' · '+accountEmail : ''}`,
    credentialEnc: secret ? encryptToken(secret, `team-payment-gateway:${workspaceId}:${provider}`) : prior?.credentialEnc || null,
    updatedAt: now(),
  };
  await setJSON(paymentGatewayKey(workspaceId), next);
  return { ...next, credentialEnc: undefined, secretEnc: undefined, connected: status === 'working' };
}

export async function listTools(workspaceId,{ publicOnly=false }={}){
  const ids = await getJSON(toolIndexKey(workspaceId)) || [];
  const tools = [];
  for(const id of ids){ const t = await getJSON(toolKey(workspaceId,id)); if(t && (!publicOnly || t.accessLevel === 'public_approved')) tools.push(t); }
  return tools.sort((a,b)=>String(b.updatedAt||'').localeCompare(String(a.updatedAt||'')));
}

export function validateToolDefinition(input){
  const definition = input && typeof input === 'object' ? input : {};
  const kind = String(definition.kind || 'prompt').toLowerCase();
  if(!['prompt','api_schema','form'].includes(kind)){ const e = new Error('Only prompt, api_schema, and form team tools are allowed.'); e.statusCode=400; throw e; }
  const payload = JSON.stringify(definition);
  if(payload.length > 50000){ const e = new Error('Tool definition is too large.'); e.statusCode=413; throw e; }
  if(/\b(eval|Function\(|child_process|process\.env|fs\.|net\.|tls\.|import\()/i.test(payload)){ const e = new Error('Tool definition contains blocked executable code patterns.'); e.statusCode=400; throw e; }
  return definition;
}

export async function createOrUpdateTool({ workspaceId, actorMembership, body }){
  assertFeature('builder');
  const flags = teamFeatureFlags();
  if(!flags.allowedBuilderRoles.includes(actorMembership.role)){ const e = new Error('Access Denied: this role cannot create tools.'); e.statusCode=403; throw e; }
  const name = String(body.toolName || body.tool_name || '').trim().slice(0,120);
  if(!name){ const e = new Error('toolName is required.'); e.statusCode=400; throw e; }
  const tools = await listTools(workspaceId);
  if(!body.id && tools.length >= flags.maxCustomToolsPerTeam){ const e = new Error('Team custom tool limit reached.'); e.statusCode=403; throw e; }
  const id = body.id || crypto.randomUUID();
  const slug = slugify(body.toolSlug || body.tool_slug || name) || id;
  const definition = validateToolDefinition(body.executionScript || body.execution_script || { kind:'prompt', promptTemplate:'' });
  const requested = String(body.accessLevel || body.access_level || 'team_only');
  const accessLevel = requested === 'public_approved' && flags.approvalRequired && actorMembership.role !== 'owner' && actorMembership.role !== 'admin' ? 'public_pending' : (['private_member','team_only','public_pending','public_approved'].includes(requested) ? requested : 'team_only');
  const prior = await getJSON(toolKey(workspaceId,id));
  const next = { id, workspaceId, createdBy: prior?.createdBy || actorMembership.userId, toolName:name, toolSlug:slug, executionScript:definition, accessLevel, isActive: body.isActive !== false, createdAt: prior?.createdAt || now(), updatedAt: now(), approvalRequired: flags.approvalRequired };
  await setJSON(toolKey(workspaceId,id), next);
  if(!tools.some(t=>t.id===id)) await setJSON(toolIndexKey(workspaceId), [id, ...tools.map(t=>t.id)]);
  return next;
}

export async function getTool(workspaceId, toolIdOrSlug){
  const tools = await listTools(workspaceId);
  return tools.find(t=>t.id===toolIdOrSlug || t.toolSlug===toolIdOrSlug) || null;
}

export function runSafeTeamTool(tool, input = {}){
  if(!tool?.isActive){ const e = new Error('Tool is inactive.'); e.statusCode=403; throw e; }
  const def = validateToolDefinition(tool.executionScript || {});
  const vars = input && typeof input === 'object' ? input : {};
  if(def.kind === 'prompt'){
    const template = String(def.promptTemplate || def.prompt || '');
    const resolved = template.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_,key)=>String(vars[key] ?? ''));
    return { kind:'prompt', output:{ prompt: resolved, variables: vars }, executed:false, sandbox:'template-only' };
  }
  return { kind:def.kind, output:{ definition:def, input:vars }, executed:false, sandbox:'schema-only' };
}

export async function approveTool({ workspaceId, actorMembership, toolId, accessLevel='public_approved' }){
  if(!hasRole(actorMembership.role,'admin')){ const e = new Error('Access Denied: admin role required to approve tools.'); e.statusCode=403; throw e; }
  const tool = await getTool(workspaceId, toolId);
  if(!tool){ const e = new Error('Tool not found.'); e.statusCode=404; throw e; }
  tool.accessLevel = accessLevel;
  tool.updatedAt = now();
  await setJSON(toolKey(workspaceId, tool.id), tool);
  return tool;
}



export async function listTeamFeed(workspaceId,{ limit=50 }={}){
  assertFeature('team');
  assertFeature('interactions');
  const ids = await getJSON(feedIndexKey(workspaceId)) || [];
  const posts = [];
  for(const id of ids.slice(0,Math.max(1,Math.min(100,Number(limit)||50)))){
    const post = await getJSON(feedKey(workspaceId,id));
    if(post) posts.push(post);
  }
  return posts.sort((a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||'')));
}

export async function createTeamPost({ workspaceId, actorMembership, body }){
  assertFeature('team');
  assertFeature('interactions');
  if(!hasRole(actorMembership.role,'viewer')){ const e = new Error('Access Denied: team membership required.'); e.statusCode=403; throw e; }
  const text = String(body.text || body.message || '').trim();
  if(!text){ const e = new Error('Team message text is required.'); e.statusCode=400; throw e; }
  if(text.length > 4000){ const e = new Error('Team message is too long.'); e.statusCode=413; throw e; }
  if(/(-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\b(?:sk|AIza|ghp|github_pat|xox[baprs]|hf_)[-A-Za-z0-9_]{12,}\b|\bpassword\s*[:=]\s*\S{6,})/i.test(text)){
    const e = new Error('Sensitive-looking secret detected. Team message blocked.'); e.statusCode=409; throw e;
  }
  const type = ['message','announcement','tool_discussion','approval_note'].includes(String(body.type||'')) ? String(body.type) : 'message';
  const id = crypto.randomUUID();
  const post = {
    id,
    workspaceId,
    authorId: actorMembership.userId,
    authorEmail: actorMembership.email,
    authorRole: actorMembership.role,
    type,
    toolId: body.toolId || body.tool_id || null,
    text,
    mentions: Array.isArray(body.mentions) ? body.mentions.map(x=>String(x).slice(0,120)).slice(0,20) : [],
    createdAt: now(),
    updatedAt: now(),
  };
  const ids = await getJSON(feedIndexKey(workspaceId)) || [];
  await setJSON(feedKey(workspaceId,id), post);
  await setJSON(feedIndexKey(workspaceId), [id, ...ids.filter(x=>x!==id)].slice(0,500));
  return post;
}

export function __clearQaTeamToolsStore(){ memory.clear(); }
