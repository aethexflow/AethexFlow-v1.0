AethexFlow R6.5 ka complete, verified, single-file **Master System, Workflows, Memory & Council Knowledge Pack** tayyar hai. Is me aapki demand ke mutabiq **Honesty & Anti-Manipulation Mandate, Complete Architecture, Team Tools, Organic Growth (Zero Ads), Database Schema, Missing Workflows, Redaction Rules, aur Owner Council Control (/admin/council)** sab 100% integrate kar diye gaye hain.

Is file ko apne project repo me `data/training/aethexflow_master_knowledge_pack.md` ke naam se save karein aur `/admin/train-ai` se import / index karayein.

# AETHEXFLOW R6.5 MASTER SYSTEM, MEMORY & WORKFLOW PACK

JSON

```
{
  "version": "6.5.0",
  "snapshot_id": "snap_master_aethexflow_2026_v2",
  "system_name": "AethexFlow Platform + Owner Command Center",
  "verification_status": "verified_facts_zero_fluff",
  "owner_access": "full_owner_control_enabled"
}

```

## SECTION 1: STRICT SYSTEM MANDATE & HONESTY PROTOCOL

1. **Zero-Manipulation & Absolute Honesty Mandate**

   - **Rule:** System outputs me zero excuses, zero unverified claims, zero fake metrics, zero overconfidence, aur zero lazy approximations allowed hain.

   - **Execution:** Direct ground-truth state report karein (`HEALTHY`, `DEGRADED`, or `BLOCKED`). Jab bhi koi environment variable, route, ya bucket missing ho, direct exact root cause aur `safe_hint` render karein.




2. **Boundary Enforcement & Security**

   - **Public Platform (`aethexflow.online`):** Guest & Registered users for AI Workspace, Tools, Library, and Chat.

   - **Owner Command Center (`/admin/*`):** Strictly restricted to Owner session.

   - **Aethex Council (`/admin/council`):** Accessible exclusively by the Owner inside the Owner Command Center via isolated secure proxy bridge. Private system prompts, raw secrets, and agent tokens must NEVER leak to public client JS bundles.




## SECTION 2: COMPLETE SYSTEM WORKFLOWS & OPERATIONAL REALITIES

### Workflow 1: High-Risk Action Execution

```
[Owner clicks High-Risk Action in Fix Center / Script Manager]
       ↓
Type 'CONFIRM'
       ↓
Generate Single-Use CSRF / Action Token
       ↓
Validate Owner Session + Master Key
       ↓
Execute Dry-Run Probe Check
       ↓
Create DB / Storage Snapshot Backup
       ↓
Run Target Action / Script
       ↓
Emit Redacted Audit Log to `ops_actions` Table

```

### Workflow 2: Update Engine Pipeline (Serverless Ephemeral Fix)

- **Reality:** Netlify Serverless Functions have an ephemeral filesystem; local ZIP extraction on serverless is strictly prohibited.

- **Workflow:**

  1. Update ZIP uploaded via `/admin/updates`

  2. Direct stream upload to **Supabase Private Bucket** (`updates_archive`)

  3. Static Security Scan (Secret check, No-Agency copy check, No-Council leak check)

  4. Trigger **GitHub Actions Pipeline / Netlify Build Hook**

  5. Deployment builds in isolated environment & deploys to Edge CDN

  6. Health Probe smoke test verifies live status




### Workflow 3: Local Companion Offloading

- **Reality:** Heavy tasks (FFmpeg rendering, local directory scanning, local scripts) timeout on serverless functions.

- **Workflow:**

  1. Cloud API enqueues job in `script_runs` table with status `pending`

  2. Local Companion polls `GET /api/companion/jobs` using **HMAC-SHA256 signature**

  3. Local Companion executes shell command on local machine

  4. Local Companion posts result to `POST /api/companion/jobs/:id/result`

  5. Owner Command Center live dashboard updates instantly




### Workflow 4: Storage Degradation & Auto-Recovery

- **Reality:** Storage service outages must not crash the public workspace.

- **Workflow:**

  1. Storage write/read probe fails

  2. System switches status to `DEGRADED`

  3. Client seamlessly falls back to browser **IndexedDB / Local Storage**

  4. Fix Center flags issue: `fix:supabase-storage-policy` / `fix:library-bucket-check`

  5. Once fixed, trigger `fix:sync-local-to-cloud-library` to sync offline items




## SECTION 3: OWNER COUNCIL INTEGRATION (`/admin/council`)

- **Access Control:** Exclusive Owner access via Tab #9 in Owner Command Center (`/admin/council`).

- **Execution Architecture:** Direct API/WS proxy calls via `/api/ops/council/bridge` guarded by `AETHEX_MASTER_KEY` and Owner session middleware.

- **Owner Controls:**

  - **Multi-Agent Command Line:** Direct prompt/instruction dispatch to Council agents.

  - **Agent Health & Memory Monitor:** Live state tracking for private agents.

  - **Automation Execution:** Trigger Council fixes, updates, and analysis scripts directly from the admin interface.




## SECTION 4: TEAM WORKSPACE & CUSTOM TOOL BUILDER CONFIG

### 1. Required Environment Variables (`.env`)

Code snippet

```
# SITE & AUTH
SITE_URL=https://aethexflow.online
JWT_SECRET=replace-with-strong-random-session-secret
COOKIE_DOMAIN=aethexflow.online

GOOGLE_CLIENT_ID=your_google_client_id
GOOGLE_CLIENT_SECRET=your_google_client_secret
GOOGLE_REDIRECT_URI=https://YOUR-DOMAIN.example/api/auth/google/callback

# SUPABASE
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=your_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key

# OWNER & COUNCIL KEYS
AETHEX_MASTER_KEY=replace-with-strong-owner-master-key
AETHEX_LOCAL_COMPANION_KEY=replace-with-strong-companion-hmac-key
AETHEX_COUNCIL_API_URL=http://localhost:8080/v1/council
AETHEX_COUNCIL_BRIDGE_KEY=replace-with-strong-council-bridge-key

# FEATURE FLAGS & TEAM TOOL BUILDER
FEATURE_TEAM_WORKSPACES_ENABLED=true
FEATURE_CUSTOM_TOOL_BUILDER_ENABLED=true
MAX_TEAM_MEMBERS_DEFAULT=5
MAX_CUSTOM_TOOLS_PER_TEAM=10
AETHEX_TEAM_TOOL_RUNNER_SECRET=replace-with-strong-team-tool-runner-secret
AETHEX_TOOL_SANDBOX_TIMEOUT_MS=15000
ALLOWED_TOOL_BUILDER_ROLES=owner,admin,developer

```

### 2. Team Tool Sandbox Execution Lifecycle

1. Team Member creates tool -> saved in `team_custom_tools` with `access_level='team_only'`.

2. Tool execution runs inside isolated Netlify Function runner gated by `FEATURE_CUSTOM_TOOL_BUILDER_ENABLED`.

3. If public store listing is requested, tool status shifts to `public_pending`.

4. **Owner Review:** Owner approves tool from `/admin/control-panel` before public listing in AethexFlow Store.




## SECTION 5: ORGANIC GROWTH & CONVERSION ENGINE (ZERO-ADS)

1. **Programmatic Tool SEO**

   - Every public tool has a dedicated pre-rendered path (`aethexflow.online/tools/[tool-slug]`).

   - Embedded **JSON-LD WebApplication schema** and dynamic **OpenGraph meta tags**.

   - **1-Click Guest Execution** without forced login friction to ensure low bounce rate and sub-1.5s LCP.




2. **Product-Led Growth (PLG) Viral Loops**

   - Free tier outputs include automated footer watermark:

     *`Generated using AethexFlow.online - Try for free`*

   - Shared workflow links (`aethexflow.online/s/[id]`) display CTA: **"Fork & Edit this Workflow for Free"**.

   - **Paywall Trigger:** Lemon Squeezy payment modal opens when hitting token caps, high-speed API limits, or team seat invites.




## SECTION 6: COMPLETE SYSTEM DATABASE SCHEMA (SUPABASE)

SQL

```
-- 1. Users & Profiles
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  name TEXT,
  avatar_url TEXT,
  role TEXT DEFAULT 'user', -- owner, admin, user
  google_id TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  last_login_at TIMESTAMPTZ
);

-- 2. Connected Accounts
CREATE TABLE connected_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  provider_user_id TEXT,
  email TEXT,
  scopes TEXT[],
  access_token_enc TEXT,
  refresh_token_enc TEXT,
  expires_at TIMESTAMPTZ,
  status TEXT DEFAULT 'active',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Workspaces & Members
CREATE TABLE workspaces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  plan_type TEXT DEFAULT 'team_standard',
  max_seats INT DEFAULT 5,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE workspace_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  role TEXT CHECK (role IN ('owner', 'admin', 'developer', 'viewer')) DEFAULT 'viewer',
  invited_at TIMESTAMPTZ DEFAULT NOW(),
  joined_at TIMESTAMPTZ,
  UNIQUE(workspace_id, user_id)
);

-- 4. Custom Tools Registry
CREATE TABLE team_custom_tools (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  created_by UUID REFERENCES users(id),
  tool_name TEXT NOT NULL,
  tool_slug TEXT NOT NULL,
  execution_script JSONB NOT NULL,
  access_level TEXT CHECK (access_level IN ('private_member', 'team_only', 'public_pending', 'public_approved')) DEFAULT 'team_only',
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. User Assets
CREATE TABLE user_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  mime_type TEXT,
  storage_path TEXT NOT NULL,
  source TEXT DEFAULT 'upload',
  size_bytes BIGINT,
  status TEXT DEFAULT 'active',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. Diagnostics & Audit Logs
CREATE TABLE ops_checks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  check_id TEXT NOT NULL,
  status TEXT NOT NULL,
  severity TEXT NOT NULL,
  result JSONB NOT NULL, -- Strictly redacted!
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE ops_actions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  action_id TEXT NOT NULL,
  actor_id UUID REFERENCES users(id),
  risk TEXT NOT NULL,
  status TEXT NOT NULL,
  input JSONB,
  output JSONB,
  rollback_id TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 7. Training & RAG Vector Data
CREATE TABLE training_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  status TEXT DEFAULT 'active',
  confidence TEXT DEFAULT 'high_confidence',
  source TEXT DEFAULT 'owner_knowledge_pack',
  version INT DEFAULT 1,
  metadata JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE training_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  version TEXT NOT NULL,
  item_count INT NOT NULL,
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  manifest JSONB
);

CREATE TABLE script_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  script_id TEXT NOT NULL,
  runner TEXT NOT NULL,
  risk TEXT NOT NULL,
  status TEXT DEFAULT 'pending',
  logs JSONB,
  started_at TIMESTAMPTZ DEFAULT NOW(),
  finished_at TIMESTAMPTZ
);

```

## SECTION 7: LOG REDACTION & SANITIZATION RULE

- **Mandate:** Raw API keys, JWT secrets, DB passwords, and bearer tokens must never be written to logs or returned in frontend API responses.

- **Redacted Probe Output Sample:**

JSON

```
{
  "id": "probe:supabase-storage",
  "label": "Supabase Storage",
  "status": "blocked",
  "severity": "high",
  "reason": "bucket_missing_or_policy_denied",
  "secret_present": true,
  "safe_hint": "Check user_assets bucket and RLS policy in Supabase dashboard",
  "last_checked": "2026-09-24T13:00:00+05:00"
}

```