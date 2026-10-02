import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTimecode, parseTimestampBatch, buildLayeredFilter, PROFESSIONAL_SHORTS_PRESET } from '../core/shorts-pipeline.mjs';

test('parses common timestamp formats',()=>{
  assert.equal(parseTimecode('01:23'),83);
  assert.equal(parseTimecode('00:01:23.5'),83.5);
  assert.equal(parseTimecode('42.25'),42.25);
});

test('parses multiple short ranges and professional per-clip directives',()=>{
  const rows=parseTimestampBatch('Hook | 00:10 - 00:34 | focus right zoom 1.2\n01:00-01:42 | phone hide');
  assert.equal(rows.length,2);
  assert.equal(rows[0].label,'Hook');
  assert.equal(rows[0].directives.focus,'right');
  assert.equal(rows[0].directives.zoom,1.2);
  assert.equal(rows[1].directives.overlays,false);
});

test('rejects invalid or overlong shorts',()=>{
  assert.throws(()=>parseTimestampBatch('00:20-00:10'),/End must be after start/);
  assert.throws(()=>parseTimestampBatch('00:00-04:00'),/exceeds 180 seconds/);
});

test('builds true 1080x1920 layered composition with source-aware crop',()=>{
  const center=buildLayeredFilter({sourceWidth:1920,sourceHeight:1080,preset:PROFESSIONAL_SHORTS_PRESET,directives:{focus:'center',zoom:1.08}});
  const right=buildLayeredFilter({sourceWidth:1920,sourceHeight:1080,preset:PROFESSIONAL_SHORTS_PRESET,directives:{focus:'right',zoom:1.2}});
  assert.match(center.filter,/scale=1080:1920/);
  assert.match(center.filter,/flags=lanczos/);
  assert.match(center.filter,/unsharp=/);
  assert.equal(center.focus,'center');
  assert.equal(right.focus,'right');
  assert.ok(right.crop.x>center.crop.x);
  assert.ok(right.crop.h<center.crop.h);
});
