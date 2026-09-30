import json
import os

import boto3
from botocore.exceptions import ClientError

from memory_engine import AethexMemoryEngine

s3 = boto3.client('s3')
BUCKET_NAME = os.environ.get('AETHEX_MEMORY_BUCKET', 'aethexflow-memory-store')


def _missing_key(error: ClientError) -> bool:
    return error.response.get('Error', {}).get('Code') in {'NoSuchKey', '404'}


def lambda_handler(event, context):
    session_id = event.get('session_id', 'default_session')
    user_input = event.get('user_input', '')
    ai_response = event.get('ai_response', '')
    tokens_used = int(event.get('tokens_used', 0) or 0)

    state_key = f'sessions/{session_id}/session_state.json'
    memory_key = f'sessions/{session_id}/MEMORY.md'

    try:
        state_obj = s3.get_object(Bucket=BUCKET_NAME, Key=state_key)
        session_state = json.loads(state_obj['Body'].read().decode('utf-8'))
    except ClientError as exc:
        if not _missing_key(exc):
            raise
        session_state = {'session_id': session_id, 'working_buffer': [], 'buffer_token_count': 0}

    try:
        memory_obj = s3.get_object(Bucket=BUCKET_NAME, Key=memory_key)
        memory_md = memory_obj['Body'].read().decode('utf-8')
    except ClientError as exc:
        if not _missing_key(exc):
            raise
        memory_md = '# AethexFlow AI Long-Term Memory\n\n## Core Context & Facts\n'

    engine = AethexMemoryEngine(session_state, memory_md)
    engine.ingest_turn(user_input, ai_response, tokens_used)
    consolidation_result = engine.consolidate()

    if engine.dirty:
        s3.put_object(Bucket=BUCKET_NAME, Key=state_key, Body=json.dumps(engine.state, indent=2), ContentType='application/json')
        s3.put_object(Bucket=BUCKET_NAME, Key=memory_key, Body=engine.memory_md, ContentType='text/markdown')

    return {
        'statusCode': 200,
        'body': json.dumps({
            'message': 'Memory turn processed successfully',
            'consolidation': consolidation_result,
            'current_token_count': engine.state.get('buffer_token_count', 0),
        }),
    }
