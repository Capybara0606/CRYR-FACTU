import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeInvoices,parseSummaryRate} from './domain.js';
const invoice=(currency,price,status)=>({currency,lines:[{qty:1,price}],status});
test('all summary views include every invoice without changing its currency',()=>{
 const invoices=[invoice('EUR',100,'paid'),invoice('USD',50,'pending')];
 const before=JSON.stringify(invoices);
 const both=summarizeInvoices(invoices,'BOTH',1.25);
 assert.deepEqual(both.amounts,{all:{EUR:140,USD:175},paid:{EUR:100,USD:125},pending:{EUR:40,USD:50}});
 assert.deepEqual(summarizeInvoices(invoices,'EUR',1.25).amounts.all,{EUR:140});
 assert.deepEqual(summarizeInvoices(invoices,'USD',1.25).amounts.all,{USD:175});
 assert.equal(JSON.stringify(invoices),before);
});
test('missing rate never reports a partial value as a combined total',()=>{
 const invoices=[invoice('EUR',100,'paid'),invoice('USD',50,'pending')];
 assert.equal(summarizeInvoices(invoices,'USD').amounts.all.USD,null);
 assert.equal(summarizeInvoices(invoices,'EUR').amounts.all.EUR,null);
 assert.equal(summarizeInvoices([invoices[1]],'USD').amounts.all.USD,50);
});
test('invoice cents are summed before conversion and rounding',()=>{
 assert.equal(summarizeInvoices([invoice('EUR',0.01,'paid'),invoice('EUR',0.01,'paid')],'USD',1.4).amounts.all.USD,0.03);
});
test('provider payload accepts only a dated positive EUR to USD quote',()=>{
 assert.deepEqual(parseSummaryRate({base:'EUR',quote:'USD',rate:1.125,date:'2026-12-07'}),{rate:1.125,date:'2026-12-07'});
 assert.throws(()=>parseSummaryRate({base:'USD',quote:'EUR',rate:1.125,date:'2026-12-07'}));
 assert.throws(()=>parseSummaryRate({base:'EUR',quote:'USD',rate:0,date:'2026-12-07'}));
});
