import { getOwnerRuntimeConfig,publicConfigView } from './_owner-runtime-config.mjs';
export default async()=>{const config=publicConfigView(await getOwnerRuntimeConfig());return new Response(JSON.stringify({ok:true,config}),{headers:{'content-type':'application/json; charset=utf-8','cache-control':'public,max-age=60'}})};
export const config={path:'/api/public-config'};
