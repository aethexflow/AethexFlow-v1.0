# AethexFlow AI Memory File Architecture & State Persistence Specification

In stateless, event-driven serverless environments (such as AWS Lambda, Cloudflare Workers, or Vercel Edge Functions), Large Language Models and autonomous agents lack native persistent memory across execution runs. To deliver coherent multi-turn interactions, autonomous multi-step reasoning, and continuous user context without incurring exorbitant token costs or latency penalties, **AethexFlow AI** implements a unified **AI Memory File System**.

This document details the file structures, JSON schemas, memory hierarchy, checkpointing algorithms, and privacy controls governing AethexFlow’s persistent context layer.

---

## 1. Architectural Memory Hierarchy

AethexFlow categorizes memory into three distinct operational tiers, each backed by specific storage targets and rehydration mechanics:

```
+-----------------------------------------------------------------------+
|                       AethexFlow Memory Hierarchy                     |
+-----------------------------------------------------------------------+
| 1. Within-Invocation Memory (Ephemeral Execution Buffer / Scratchpad) |
|    Storage: Local In-Memory (RAM / WASM Heap)                         |
|    Lifetime: Single Serverless Call (Milliseconds to Minutes)         |
+-----------------------------------------------------------------------+
                                   | Checkpoint on Suspend
                                   v
+-----------------------------------------------------------------------+
| 2. Across-Turn Session State (Active Task Context / `session_state.json`) |
|    Storage: Low-Latency KV Store (Redis / Upstash / AWS ElastiCache)  |
|    Lifetime: Active Session (Minutes to Hours)                        |
+-----------------------------------------------------------------------+
                                   | Periodic Consolidation
                                   v
+-----------------------------------------------------------------------+
| 3. Across-Session Persistent Memory (`MEMORY.md` & Vector Store)      |
|    Storage: S3 / Encrypted Object Store & Vector DB (Pinecone/Milvus) |
|    Lifetime: Permanent / User-Managed Lifecycle                       |
+-----------------------------------------------------------------------+
```

### Memory Tier Metrics

| Memory Tier | Primary Purpose | Storage Medium | Max Allocation | Access Latency Target |
| :--- | :--- | :--- | :--- | :--- |
| **Within-Invocation** | Execution scratchpad, local variable bindings, tool arguments | Process Memory / Heap | Up to 10 GB | $< 1\text{ ms}$ |
| **Across-Turn Session** | Active conversation log, step state machine, tool callback queue | Redis / Distributed KV Store | 256 KB per turn | $< 5\text{ ms}$ |
| **Across-Session Persistent** | Episodic memory, project knowledge, core preferences, `MEMORY.md` | Object Store + Vector Index | Unbounded | $< 50\text{ ms}$ |

---

## 2. Machine-Readable State File (`session_state.json`)

During active execution turns, AethexFlow writes and updates a strict, machine-readable JSON payload representing the current operational state of the session. This file is written to the low-latency KV store at the termination of each step or when a tool suspension occurs.

```json
{
  "$schema": "https://aethexflow.ai/schemas/v1/session_state.json",
  "sessionId": "sess_98f4a12c-3b0e-4e89-8d11-fa0819712a21",
  "tenantId": "org_aethex_enterprise",
  "agentId": "agent_code_reviewer_v3",
  "updatedAt": "2026-09-30T14:45:00.000Z",
  "turnIndex": 14,
  "tokenBudget": {
    "maxContextTokens": 128000,
    "allocatedPromptTokens": 68450,
    "cumulativeSessionTokens": 412090
  },
  "clientMemory": [
    {
      "role": "user",
      "timestamp": "2026-09-30T14:40:12Z",
      "content": "Analyze the attached codebase and output a refactored API endpoint."
    },
    {
      "role": "assistant",
      "timestamp": "2026-09-30T14:40:15Z",
      "content": "I am initiating workspace analysis. Triggered repository parser."
    }
  ],
  "persistentAgentMemory": {
    "goals": [
      "Parse multi-file repository structure",
      "Identify high-latency database queries",
      "Generate optimized REST endpoint code"
    ],
    "completedSteps": [
      {
        "stepId": 1,
        "action": "#11 PDF/Text Parser",
        "outputSummary": "Parsed 14 source files successfully.",
        "status": "COMPLETED"
      },
      {
        "stepId": 2,
        "action": "#45 SQL Query Formatter & Analyzer",
        "outputSummary": "Identified missing index on orders table.",
        "status": "COMPLETED"
      }
    ],
    "pendingCallback": {
      "callbackId": "call_async_882041",
      "expectedTool": "#81 Vector Database Query",
      "registeredAt": "2026-09-30T14:44:59Z",
      "timeoutSeconds": 120
    },
    "scratchpad": {
      "identifiedBottleneck": "Query execution time > 450ms on join",
      "targetIndexField": "customer_id"
    }
  },
  "contextPointers": {
    "activeVectorNamespace": "vec_org_aethex_repo_v1",
    "memoryMarkdownUri": "s3://aethexflow-memory-vault/org_aethex_enterprise/MEMORY.md"
  }
}
```

---

## 3. Human-Readable Workspace Memory (`MEMORY.md`)

For long-term, cross-session continuity, AethexFlow serializes key episodic facts, workspace configuration, user preferences, and project context into a standardized markdown memory file (`MEMORY.md`). This file can be reviewed, manually edited, or synced across developer workspaces.

```markdown
# AethexFlow AI Workspace Persistent Memory File (`MEMORY.md`)

*Last Synchronized: 2026-09-30 14:45:00 UTC*  
*Vault Identifier: `vault_enterprise_sec_9912`*

---

## 1. System & User Preferences
*   **Target Runtime Environment:** AWS Lambda (Node.js 20.x runtime)
*   **Code Style Rules:** Strict TypeScript, ES Module syntax, ESLint airbnb configuration.
*   **Database Engine:** PostgreSQL 16 managed via Prisma ORM.
*   **Preferred API Response Format:** RESTful JSON with standardized `{ success, data, error }` wrapper.
*   **PII Policy:** Level 3 Strict Masking (Auto-redact email, SSN, IP address before storage).

## 2. Project Architecture Snapshot
*   **Core Repository:** `aethexflow-core-services`
*   **Primary Database Indexing Strategy:** B-tree indexes on foreign key associations; GIN indexes for JSONB fields.
*   **Active Serverless Capabilities Active:**
    *   `#11 PDF to Text Parser`
    *   `#17 PII Redactor`
    *   `#45 JSON Beautifier & Validator`
    *   `#81 Vector Database Query`

## 3. Episodic Knowledge & Key Decisional History
*   **[2026-09-15] Migration to FAME Middleware:** Replaced synchronous step function polling with asynchronous suspend/resume dual-bridge callbacks, reducing execution idle billing by 72%.
*   **[2026-09-22] Query Optimization:** Resolved latency issues in customer dashboard query by indexing `tenant_id` and `created_at`.
*   **[2026-09-29] Multi-Modal Baseline:** Integrated vision models for automated document EXIF and optical character extraction.

## 4. Unresolved Context & Active Working Notes
*   *Note:* The refactoring of the billing service webhook (`#73 Stripe Payment Link Generator`) is currently pending sandbox integration test validation.
```

---

## 4. Memory Lifecycle Engine & Consolidation Rules

Because context windows are finite and expensive, AethexFlow executes an automated **Memory Consolidation & Pruning Engine** during multi-turn workflows.

```
                    +--------------------------------+
                    |  New Interaction / Tool Output |
                    +--------------------------------+
                                    |
                                    v
                  +-----------------------------------+
                  | Is Context Window > 75% Capacity? |
                  +-----------------------------------+
                               /         \
                             YES          NO
                             /             \
                            v               v
            +----------------------+   +-----------------------+
            | Trigger Summarization|   | Append to Active      |
            | & Pruning Pipeline   |   | Session State Buffer  |
            +----------------------+   +-----------------------+
                       |
                       v
    +-------------------------------------+
    | 1. Run Entity & Fact Extractor      |
    | 2. Append new facts to `MEMORY.md`  |
    | 3. Truncate raw historical turns    |
    | 4. Update KV `session_state.json`   |
    +-------------------------------------+
```

### Consolidation Mathematical Formulation

Let $C_{\text{total}}$ represent the total allocated token capacity of the context window. The context utilization ratio $U(t)$ at turn $t$ is computed as:

$$U(t) = \frac{T_{\text{client}}(t) + T_{\text{agent}}(t) + T_{\text{system}}}{C_{\text{total}}}$$

Where:
* $T_{\text{client}}(t)$ is the token count of the visible client chat log.
* $T_{\text{agent}}(t)$ is the token count of persistent tool outputs, execution traces, and raw JSON payloads.
* $T_{\text{system}}$ is the static system instruction and prompt template token footprint.

**Trigger Conditions:**
1. If $U(t) \ge 0.75$, the consolidation engine triggers **In-Flight Context Compression**.
2. Tool execution outputs $T_{\text{agent}}(t)$ exceeding $4,000$ tokens are immediately summarized into a high-density $250$-token abstract before storage in `session_state.json`.
3. Critical architecture decisions and user-defined constraints are extracted using Named Entity Recognition (NER) and appended to `MEMORY.md`.

---

## 5. Security, Isolation, and Privacy Protocols

To guarantee strict compliance and enterprise data protection, the AI Memory File System implements multi-layered privacy controls:

1. **Zero-Knowledge Ephemeral Encryption:**
   * All `session_state.json` payloads written to distributed storage are encrypted using AES-256-GCM with customer-managed keys (AWS KMS / HashiCorp Vault).
2. **Automated PII Redaction:**
   * Before writing any memory entry to `MEMORY.md` or `session_state.json`, text streams pass through the `#17 PII Redactor` capability, stripping sensitive entities (credit cards, SSNs, phone numbers, secret API keys).
3. **Session TTL & Cold Pruning:**
   * Unused `session_state.json` files automatically expire after a configurable Time-To-Live (default: $86,400\text{ seconds}$ / $24\text{ hours}$).
   * Memory files stored in object vaults enforce tenant-level isolation via Row-Level Security (RLS) policies and strict IAM role boundary checks.