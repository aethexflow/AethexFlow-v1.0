import test from 'node:test';import assert from 'node:assert/strict';
import {publicQuery} from '../core/privacy.mjs';
import {interpret,safeUrl} from '../core/router.mjs';
import {siteSearch} from '../core/site-search.mjs';
test('Local Mini does not send personal data to public search sites',()=>{
 for(const q of ['my email alice@example.com','my password is abc','api_key=long-secret-value','میرا پاسورڈ secret123','my private document'])assert.equal(publicQuery(q).ok,false,q);
 assert.equal(publicQuery('official node 22 docs').ok,true);
 assert.equal(interpret('search my email alice@example.com').kind,'blocked');
 assert.equal(siteSearch('search youtube for my private invoice').kind,'blocked');
});
test('Automatic navigation refuses credential-bearing URL query strings',()=>{
 assert.equal(safeUrl('https://example.com/?token=secret'),null);
 assert.equal(safeUrl('https://example.com/?api_key=secret'),null);
 assert.equal(safeUrl('https://example.com/'), 'https://example.com/');
});
