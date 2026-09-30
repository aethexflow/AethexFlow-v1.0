async function safety(capability){const m=await import('./_safety-store.mjs');return m.enforceCapability(capability)}
module.exports={safety};
