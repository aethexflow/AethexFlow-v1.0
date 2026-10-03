import json
import boto3
from memory_engine import AethexMemoryEngine

s3 = boto3.client('s3')
BUCKET_NAME = "aethexflow-memory-store"

def lambda_handler(event, context):
    session_id = event.get("session_id", "default_session")
    user_input = event.get("user_input", "")
    ai_response = event.get("ai_response", "")
    tokens_used = event.get("tokens_used", 0)

    # 1. Fetch Session State and MEMORY.md
    state_key = f"sessions/{session_id}/session_state.json"
    memory_key = f"sessions/{session_id}/MEMORY.md"

    try:
        state_obj = s3.get_object(Bucket=BUCKET_NAME, Key=state_key)
        session_state = json.loads(state_obj['Body'].read().decode('utf-8'))
    except s3.exceptions.NoSuchKey:
        session_state = {"session_id": session_id, "working_buffer": [], "buffer_token_count": 0}

    try:
        memory_obj = s3.get_object(Bucket=BUCKET_NAME, Key=memory_key)
        memory_md = memory_obj['Body'].read().decode('utf-8')
    except s3.exceptions.NoSuchKey:
        memory_md = "# AethexFlow AI Long-Term Memory\n\n## Core Context & Facts\n"

    # 2. Instantiate Engine & Ingest Turn
    engine = AethexMemoryEngine(session_state, memory_md)
    engine.ingest_turn(user_input, ai_response, tokens_used)

    # 3. Check and Execute Consolidation
    consolidation_result = engine.consolidate()

    # 4. Write back updated state if changed
    if engine.dirty:
        s3.put_object(
            Bucket=BUCKET_NAME,
            Key=state_key,
            Body=json.dumps(engine.state, indent=2),
            ContentType='application/json'
        )
        s3.put_object(
            Bucket=BUCKET_NAME,
            Key=memory_key,
            Body=engine.memory_md,
            ContentType='text/markdown'
        )

    return {
        "statusCode": 200,
        "body": json.dumps({
            "message": "Memory turn processed successfully",
            "consolidation": consolidation_result,
            "current_token_count": engine.state["buffer_token_count"]
        })
    }