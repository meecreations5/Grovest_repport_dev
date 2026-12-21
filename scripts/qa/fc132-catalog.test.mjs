import test from 'node:test';import assert from 'node:assert/strict';import {DEFAULT_CATALOG,validateCatalog,checkClassification,optionsFor} from '../../src/lib/financial-core/catalog.mjs';
test('default catalog validates',()=>assert.deepEqual(validateCatalog(DEFAULT_CATALOG),DEFAULT_CATALOG));
test('product identities immutable',()=>{const c=structuredClone(DEFAULT_CATALOG);c.products[0].id='Different';assert.throws(()=>validateCatalog(c));});
test('disabled product blocks new holdings but not existing valuations',()=>{const c=structuredClone(DEFAULT_CATALOG);c.products[0].enabled=false;const r={product:'Mutual Fund',mode:'SIP',source:'fundbazaar'};assert.throws(()=>checkClassification(r,c));assert.equal(checkClassification(r,c,r),r);});
test('fundbazaar limited to mutual funds',()=>assert.throws(()=>checkClassification({product:'PMS',mode:'Lump Sum',source:'fundbazaar'})));
test('disabled options omitted unless current',()=>{const c=structuredClone(DEFAULT_CATALOG);c.products[0].enabled=false;assert.equal(optionsFor(c,'products').some(x=>x[0]==='Mutual Fund'),false);assert.equal(optionsFor(c,'products','Mutual Fund').some(x=>x[0]==='Mutual Fund'),true);});
