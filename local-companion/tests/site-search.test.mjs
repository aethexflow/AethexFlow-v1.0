import test from 'node:test';import assert from 'node:assert/strict';import {interpret} from '../core/router.mjs';
for (const [request,site,q] of [
 ['search youtube for python tutorials','youtube','python tutorials'],
 ['youtube pe funny cats search karo','youtube','funny cats'],
 ['search github for vite templates','github','vite templates'],
 ['google maps par lahore hospitals search karo','maps','lahore hospitals'],
 ['search wikipedia for astronomy','wikipedia','astronomy']
])test(`site search ${site}: ${q}`,()=>{let p=interpret(request);assert.equal(p.kind,'command');assert.equal(p.type,'navigate');assert.equal(p.args.site,site);assert.equal(p.args.query,q);assert.ok(p.args.url.startsWith('https://'));});
test('no site search without an explicit search command',()=>{const p=interpret('youtube kholo');assert.equal(p.args.url,'https://www.youtube.com')});
