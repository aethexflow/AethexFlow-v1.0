import {ownerAuthorized} from './_owner-auth-esm.mjs';
import {env} from './_runtime-secrets.mjs';

const BOOTSTRAP=Object.freeze([
 ['AETHEX_MASTER_KEY','encryption','Vault encryption root; set once at the hosting provider.'],
 ['ADMIN_PASSWORD','access','Initial owner login; may subsequently be replaced in API Connections.'],
 ['ADMIN_SESSION_SECRET','access','Owner session signing root.'],
 ['ACCOUNT_SESSION_SECRET','access','Public account session signing root.'],
 ['CONNECTOR_SESSION_SECRET','access','Connected-account session isolation.'],
 ['SUPABASE_URL','database','Durable public database endpoint.'],
 ['SUPABASE_SECRET_KEY','database','Server-only privileged database credential; legacy SERVICE_ROLE_KEY alias accepted.'],
 ['SUPABASE_PUBLISHABLE_KEY','database','Public database publishable key if the selected browser flow uses one.'],
 ['AETHEX_PUBLIC_SITE_URL','site','Canonical public origin.'],
 ['AETHEX_AUTH_FROM_EMAIL','email','Verified sender identity for authentication emails.'],
 ['AETHEX_GOOGLE_REDIRECT_URI','auth','Production Google OAuth redirect; legacy GOOGLE_REDIRECT_URI alias accepted.'],
 ['OWNER_RECOVERY_SECRET','recovery','Owner recovery bootstrap, if enabled.'],
 ['AETHEX_UPDATE_ALLOW_PRODUCTION_DEPLOY','release','Explicit source-publishing flag; OFF by default.'],
]);
const aliases={SUPABASE_SECRET_KEY:['SUPABASE_SERVICE_ROLE_KEY'],AETHEX_GOOGLE_REDIRECT_URI:['GOOGLE_REDIRECT_URI']};
const out=(status,data)=>Response.json(data,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
export default async function handler(req){
 if(!ownerAuthorized(req))return out(401,{ok:false,error:'Owner authentication required.'});
 if(req.method!=='GET')return out(405,{ok:false,error:'Read-only diagnostic; use the appropriate owner control to change settings.'});
 const essential=new Set(['AETHEX_MASTER_KEY','ADMIN_PASSWORD','SUPABASE_URL','SUPABASE_SECRET_KEY','SUPABASE_PUBLISHABLE_KEY','AETHEX_PUBLIC_SITE_URL']);
 const sessionDerived=new Set(['ADMIN_SESSION_SECRET','ACCOUNT_SESSION_SECRET','CONNECTOR_SESSION_SECRET']);
 const bootstrap=BOOTSTRAP.map(([name,group,purpose])=>{const host=[name,...(aliases[name]||[])].some(n=>Boolean(env(n)));const derived=!host&&sessionDerived.has(name)&&Boolean(env('AETHEX_MASTER_KEY'));return {name,group,purpose,configured:host||derived,derived,required:essential.has(name),editable:false,location:'Netlify Project > Environment variables'};});
 let managed={ready:false,items:[],status:'unavailable'};
 try{const {secretStatus}=await import('./_owner-secret-vault.mjs');const s=await secretStatus();managed={ready:s.ready,items:s.items.map(({name,configured,source,updatedAt})=>({name,configured,source,updatedAt})),status:'ok'};}catch{managed.status='vault-status-unavailable'}
 return out(200,{ok:true,bootstrap,managed,configuration:{editableVia:'Owner > Website & App / Provider Policy',storedServerSide:true},limitations:['Host bootstrap secrets cannot be written through this endpoint.','Saving an API key in Owner vault does not rewrite the immutable Netlify environment.','Changes to deployed source and functions require a reviewed deployment.']});
}
export const config={path:'/api/owner/environment',rateLimit:{windowLimit:30,windowSize:60,aggregateBy:['ip','domain']}};
