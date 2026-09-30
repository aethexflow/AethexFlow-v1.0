# AethexFlow Local Companion Cloud Connectivity

Netlify cannot directly call a laptop or desktop service behind NAT. The supported zero-cost pattern is **local polling**:

1. Set `AETHEX_CLOUD_BASE_URL=https://aethexflow.online`.
2. Set the same strong `AETHEX_LOCAL_COMPANION_KEY` in Netlify and on the local machine.
3. Run `npm run cloud:poll` inside `local-companion`.
4. Cloud jobs are accepted quickly by `/api/render/jobs` and the local companion polls `/api/local-companion/sync`.

For advanced deployments, a Cloudflare Tunnel or ngrok endpoint can point the cloud to your queue API, but polling is safer for laptops and avoids exposing local ports.
