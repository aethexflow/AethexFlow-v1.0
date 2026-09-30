-- AethexFlow R6.9 team member interaction layer.
-- Team panel only. Owner Council remains isolated under /admin/council.

CREATE TABLE IF NOT EXISTS public.team_activity_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  author_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  type TEXT CHECK (type IN ('message', 'announcement', 'tool_discussion', 'approval_note')) DEFAULT 'message',
  tool_id UUID,
  body TEXT NOT NULL,
  mentions TEXT[] DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS team_activity_posts_workspace_idx
  ON public.team_activity_posts(workspace_id, created_at DESC);

ALTER TABLE public.team_activity_posts ENABLE ROW LEVEL SECURITY;

CREATE POLICY IF NOT EXISTS team_activity_posts_select_own_workspace
  ON public.team_activity_posts FOR SELECT
  USING (
    workspace_id IN (
      SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid()
    )
  );

CREATE POLICY IF NOT EXISTS team_activity_posts_insert_own_workspace
  ON public.team_activity_posts FOR INSERT
  WITH CHECK (
    workspace_id IN (
      SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid()
    )
  );
