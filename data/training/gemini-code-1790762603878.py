import json
import re
import os
from typing import Dict, Any, List, Optional
from datetime import datetime

# Threshold configuration for serverless lifecycle
MAX_BUFFER_TURNS = 10
MAX_BUFFER_TOKENS = 3000
DECAY_HALF_LIFE_TURNS = 20

class AethexMemoryEngine:
    def __init__(self, session_state: Dict[str, Any], memory_md_content: str):
        self.state = session_state
        self.memory_md = memory_md_content
        self.dirty = False

    def should_consolidate(() -> bool:
        """Determines if working buffer needs compaction."""
        turns_count = len(self.state.get("working_buffer", []))
        estimated_tokens = self.state.get("buffer_token_count", 0)
        return turns_count >= MAX_BUFFER_TURNS or estimated_tokens >= MAX_BUFFER_TOKENS

    def ingest_turn(self, user_prompt: str, ai_response: str, tokens_used: int) -> None:
        """Appends a turn to the working buffer and increments counters."""
        turn_data = {
            "turn_id": len(self.state.get("working_buffer", [])) + 1,
            "timestamp": datetime.utcnow().isoformat() + "Z",
            "user": user_prompt,
            "assistant": ai_response,
            "tokens": tokens_used
        }
        
        if "working_buffer" not in self.state:
            self.state["working_buffer"] = []
            
        self.state["working_buffer"].append(turn_data)
        self.state["buffer_token_count"] = self.state.get("buffer_token_count", 0) + tokens_used
        self.dirty = True

    def extract_key_facts(self, turn: Dict[str, Any]) -> List[Dict[str, str]]:
        """
        Parses turn text for high-value entities, system parameters, or directives.
        Integrates with LLM tool-call JSON extraction or deterministic regex patterns.
        """
        extracted = []
        user_text = turn.get("user", "")
        
        # Rule-based extraction for explicit key-value parameters
        pref_matches = re.findall(r"(?:remember|note|config):\s*([^.\n]+)", user_text, re.IGNORECASE)
        for match in pref_matches:
            extracted.append({
                "category": "user_preference",
                "fact": match.strip(),
                "confidence": 1.0
            })
            
        return extracted

    def update_memory_md(self, new_facts: List[Dict[str, str]]) -> str:
        """Appends verified facts into MEMORY.md under appropriate sections without duplication."""
        if not new_facts:
            return self.memory_md

        lines = self.memory_md.split("\n")
        updated_lines = []
        in_facts_section = False
        existing_facts = set()

        # Simple line-by-line deduplication check
        for line in lines:
            if line.strip().startswith("## Core Context & Facts"):
                in_facts_section = True
            elif line.strip().startswith("##") and in_facts_section:
                in_facts_section = False
                
            if in_facts_section and line.strip().startswith("- "):
                existing_facts.add(line.strip()[2:].lower())
            updated_lines.append(line)

        # Append new unique facts
        new_entries = []
        for fact_obj in new_facts:
            fact_str = f"{fact_obj['category'].upper()}: {fact_obj['fact']}"
            if fact_str.lower() not in existing_facts:
                new_entries.append(f"- [{datetime.utcnow().strftime('%Y-%m-%d')}] {fact_str}")

        if new_entries:
            # Locate position to insert
            inserted = False
            final_lines = []
            for line in updated_lines:
                final_lines.append(line)
                if line.strip().startswith("## Core Context & Facts") and not inserted:
                    final_lines.extend(new_entries)
                    inserted = True
            
            if not inserted:
                final_lines.append("\n## Core Context & Facts")
                final_lines.extend(new_entries)
                
            self.memory_md = "\n".join(final_lines)
            
        return self.memory_md

    def consolidate(self, llm_summarizer_fn=None) -> Dict[str, Any]:
        """
        Consolidates working memory:
        1. Extracts facts into MEMORY.md.
        2. Summarizes working buffer into high-level context.
        3. Flushes working buffer to reset token footprint.
        """
        if not self.should_consolidate():
            return {"status": "skipped", "reason": "Thresholds not met"}

        buffer = self.state.get("working_buffer", [])
        all_new_facts = []

        for turn in buffer:
            facts = self.extract_key_facts(turn)
            all_new_facts.extend(facts)

        # Update MEMORY.md string
        self.update_memory_md(all_new_facts)

        # Compress buffer into conversation summary
        if llm_summarizer_fn and callable(llm_summarizer_fn):
            summary_patch = llm_summarizer_fn(buffer)
        else:
            # Fallback deterministic summary
            summary_patch = f"Processed {len(buffer)} turns up to {buffer[-1]['timestamp']}."

        existing_summary = self.state.get("session_summary", "")
        self.state["session_summary"] = f"{existing_summary}\n{summary_patch}".strip()

        # Clear working buffer
        self.state["working_buffer"] = []
        self.state["buffer_token_count"] = 0
        self.state["last_consolidated_at"] = datetime.utcnow().isoformat() + "Z"
        self.dirty = True

        return {
            "status": "consolidated",
            "extracted_facts_count": len(all_new_facts),
            "new_buffer_count": 0
        }