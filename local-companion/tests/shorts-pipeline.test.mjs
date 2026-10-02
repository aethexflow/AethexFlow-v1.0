import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTimecode, parseTimestampBatch, buildLayeredFilter, STREAMYARD_SHORTS_PRESET } from '../core/shorts-pipeline.mjs';

test('parses common timestamp formats',()=>{
  assert.equal(parseTimecode('01:23'),83);
  assert.equal(parseTimecode('00:01:23.5'),83.5);
  assert.equal(parseTimecode('42.25'),42.25);
});

test('parses multiple short ranges with optional labels',()=>{
  const rows=parseTimestampBatch('Hook | 00:10 - 00:34\n01:00-01:42 | CTA clip');
  assert.equal(rows.length,2);
  assert.deepEqual(rows.map(x=>[x.label,x.start,x.end]),[
    ['Hook',10,34],
    ['CTA clip',60,102],
  ]);
});

test('rejects invalid or overlong shorts',()=>{
  assert.throws(()=>parseTimestampBatch('00:20-00:10'),/End must be after start/);
  assert.throws(()=>parseTimestampBatch('00:00-04:00'),/exceeds 180 seconds/);
});

test('builds true 1080x1920 layered composition and preserves CTA as independent crop',()=>{
  const plan=buildLayeredFilter({sourceWidth:1920,sourceHeight:1080,preset:STREAMYARD_SHORTS_PRESET});
  assert.match(plan.filter,/scale=1080:1920/);
  assert.match(plan.filter,/\[cta\]/);
  assert.match(plan.filter,/overlay=\(W-w\)\/2:/);
  assert.ok(plan.cta.x>plan.main.x);
  assert.ok(plan.ctaY>1200);
});
