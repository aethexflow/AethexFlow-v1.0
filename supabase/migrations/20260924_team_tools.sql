-- AethexFlow team workspaces and custom tool builder.
-- This migration is scoped to public AethexFlow team/workspace features only.
-- It does not merge Aethex Council or owner-private systems into the public product.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.workspaces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID REFERENCES public.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  plan_type TEXT DEFAULT 'team_standard',
  max_seats INT DEFAULT 5 CHECK (max_seats > 0 AND max_seats <= 500),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.workspace_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.users(id) ON DELETE CASCADE,
  email TEXT,
  role TEXT CHECK (role IN ('owner', 'admin', 'developer', 'viewer')) DEFAULT 'viewer',
  invited_at TIMESTAMPTZ DEFAULT NOW(),
  joined_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(workspace_id, user_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS workspace_members_unique_invited_email
  ON public.workspace_members(workspace_id, lower(email))
  WHERE user_id IS NULL AND email IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.team_custom_tools (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  created_by UUID REFERENCES public.users(id),
  tool_name TEXT NOT NULL,
  tool_slug TEXT NOT NULL,
  execution_script JSONB NOT NULL,
  access_level TEXT CHECK (access_level IN ('private_member', 'team_only', 'public_pending', 'public_approved')) DEFAULT 'team_only',
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(workspace_id, tool_slug)
);

CREATE INDEX IF NOT EXISTS team_custom_tools_workspace_idx ON public.team_custom_tools(workspace_id);
CREATE INDEX IF NOT EXISTS team_custom_tools_access_idx ON public.team_custom_tools(access_level, is_active);

ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_custom_tools ENABLE ROW LEVEL SECURITY;

-- App runtime normally uses server-side service credentials. RLS is enabled to fail closed
-- until project-specific Supabase Auth policies are explicitly attached.
