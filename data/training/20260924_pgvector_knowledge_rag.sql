-- AethexFlow durable knowledge semantic retrieval layer.
-- Public AethexFlow AI and private Aethex Council must use separate projects or
-- at minimum separate workspace_id partitions. Do not merge their data.

CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS public.knowledge_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL,
  source_kind TEXT NOT NULL DEFAULT 'user_document',
  source_title TEXT NOT NULL,
  source_url TEXT,
  source_hash TEXT NOT NULL,
  language TEXT DEFAULT 'mixed',
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (workspace_id, source_hash)
);

CREATE TABLE IF NOT EXISTS public.knowledge_chunks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES public.knowledge_documents(id) ON DELETE CASCADE,
  workspace_id UUID NOT NULL,
  chunk_index INTEGER NOT NULL,
  page_label TEXT,
  heading TEXT,
  content TEXT NOT NULL CHECK (char_length(content) BETWEEN 20 AND 8000),
  content_hash TEXT NOT NULL,
  token_estimate INTEGER DEFAULT 0,
  embedding_model TEXT NOT NULL DEFAULT 'nomic-embed-text',
  embedding vector(768),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (document_id, chunk_index),
  UNIQUE (workspace_id, content_hash)
);

CREATE INDEX IF NOT EXISTS knowledge_documents_workspace_idx
  ON public.knowledge_documents (workspace_id, created_at DESC);

CREATE INDEX IF NOT EXISTS knowledge_chunks_workspace_doc_idx
  ON public.knowledge_chunks (workspace_id, document_id, chunk_index);

CREATE INDEX IF NOT EXISTS knowledge_chunks_embedding_cosine_idx
  ON public.knowledge_chunks USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100)
  WHERE embedding IS NOT NULL;

ALTER TABLE public.knowledge_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.knowledge_chunks ENABLE ROW LEVEL SECURITY;

CREATE POLICY IF NOT EXISTS knowledge_documents_select_own_workspace
  ON public.knowledge_documents FOR SELECT
  USING (workspace_id IN (SELECT workspace_id FROM public.profiles WHERE id = auth.uid()));

CREATE POLICY IF NOT EXISTS knowledge_chunks_select_own_workspace
  ON public.knowledge_chunks FOR SELECT
  USING (workspace_id IN (SELECT workspace_id FROM public.profiles WHERE id = auth.uid()));

CREATE OR REPLACE FUNCTION public.match_knowledge_chunks(
  query_embedding vector(768),
  match_workspace_id UUID,
  match_count INT DEFAULT 8,
  min_similarity FLOAT DEFAULT 0.25
)
RETURNS TABLE (
  chunk_id UUID,
  document_id UUID,
  source_title TEXT,
  source_url TEXT,
  page_label TEXT,
  heading TEXT,
  content TEXT,
  similarity FLOAT
)
LANGUAGE sql
STABLE
SECURITY INVOKER
AS $$
  SELECT
    kc.id AS chunk_id,
    kc.document_id,
    kd.source_title,
    kd.source_url,
    kc.page_label,
    kc.heading,
    kc.content,
    1 - (kc.embedding <=> query_embedding) AS similarity
  FROM public.knowledge_chunks kc
  JOIN public.knowledge_documents kd ON kd.id = kc.document_id
  WHERE kc.workspace_id = match_workspace_id
    AND kc.embedding IS NOT NULL
    AND 1 - (kc.embedding <=> query_embedding) >= min_similarity
  ORDER BY kc.embedding <=> query_embedding
  LIMIT LEAST(match_count, 30);
$$;
