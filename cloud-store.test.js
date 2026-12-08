import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CloudStore} from './cloud-store.js';
import {invoiceEmailHtml,invoicePlainText} from './invoice-export.js';
const data=()=>({version:1,company:{name:'Kiru',currency:'EUR',tax:10},clients:[],services:[],invoices:[]});
function server(){let record=null,revision=0;const calls=[];return {calls,get value(){return record;},fetcher:async(url,options)=>{calls.push({url,options});const etag=`"v${revision}"`;if(options.method==='GET')return new Response(JSON.stringify(record),{headers:{etag}});if(options.headers['if-match']!==etag)return new Response('conflict',{status:412});record=JSON.parse(options.body);revision++;return new Response(JSON.stringify(record),{headers:{etag:`"v${revision}"`}});}};}
function client(s,uid='owner'){return new CloudStore({baseUrl:'https://example.test',user:{uid,getIdToken:async()=>'test-only'},fetcher:s.fetcher});}
test('no se escribe sin leer primero desde el servidor',async()=>{const s=server();await assert.rejects(client(s).save(data()),{code:'NOT_LOADED'});assert.equal(s.calls.length,0);});
test('datos vacíos y arrays sobreviven a guardado y lectura desde otro equipo',async()=>{const s=server(),a=client(s);assert.equal(await a.load(),null);await a.save(data());const b=client(s);assert.deepEqual(await b.load(),data());assert.equal(s.value.revision,1);assert.equal(s.calls[0].options.cache,'no-store');assert.match(s.calls[0].url.pathname,/users\/owner.json$/);});
test('un equipo obsoleto no sobrescribe cambios de otro',async()=>{const s=server(),a=client(s),b=client(s);await a.load();await b.load();const changed=data();changed.company.name='Nuevo';await a.save(changed);await assert.rejects(b.save(data()),{code:'CONFLICT'});assert.equal(JSON.parse(s.value.payload).company.name,'Nuevo');});
test('historial mantiene 20 versiones anteriores y permite restaurar',async()=>{const s=server(),a=client(s);for(let i=0;i<24;i++){await a.load();const d=data();d.company.name='Versión '+i;await a.save(d);}await a.load();assert.equal(a.versions().length,20);const old=a.version(19);assert.equal(old.company.name,'Versión 22');await a.save(old);await a.load();assert.equal(JSON.parse(s.value.payload).company.name,'Versión 22');assert.equal(a.version(19).company.name,'Versión 23');});
test('errores de permiso no se tratan como cuenta vacía',async()=>{const a=client({fetcher:async()=>new Response('denied',{status:401})});await assert.rejects(a.load(),{code:'PERMISSION'});assert.equal(a.etag,null);});
test('fallo de red no produce confirmación falsa ni cola offline',async()=>{const s=server(),a=client(s);await a.load();a.fetcher=async()=>{throw Error('offline');};await assert.rejects(a.save(data()),{code:'UNCERTAIN'});assert.equal(s.value,null);assert.equal(a.record,null);});
test('rechaza datos corruptos del servidor sin sobrescribirlos',async()=>{const a=client({fetcher:async()=>new Response(JSON.stringify({schema:1,payload:'{}'}),{headers:{etag:'"x"'}})});await assert.rejects(a.load(),{code:'INVALID'});assert.equal(a.etag,null);});
test('ruta por cuenta y token actualizado en cada petición',async()=>{const s=server();let tokens=0;const a=new CloudStore({baseUrl:'https://example.test',user:{uid:'owner-two',getIdToken:async()=>`token-${++tokens}`},fetcher:s.fetcher});await a.load();await a.save(data());assert.equal(s.calls[0].url.searchParams.get('auth'),'token-1');assert.equal(s.calls[1].url.searchParams.get('auth'),'token-2');assert.match(s.calls[0].url.pathname,/users\/owner-two.json$/);});

test('guarda facturas EUR y USD juntas y exporta cada importe en su moneda',async()=>{
  const s=server(),a=client(s),db=data();
  const original={id:'eur-original',number:'0001',company:db.company,client:{name:'Cliente'},issued:'2026-12-08',due:'2026-12-08',currency:'EUR',status:'pending',tax:0,discount:0,lines:[{name:'Edición',qty:1,price:90}]};
  const usd={...structuredClone(original),id:'usd-nueva',number:'0002',currency:'USD',lines:[{name:'Edición',qty:1,price:125}]};
  db.invoices=[original,usd];
  await a.load();await a.save(db);
  const saved=await client(s).load();
  assert.deepEqual(saved.invoices,[original,usd]);
  assert.equal(saved.company.currency,'EUR');
  assert.match(invoicePlainText(saved.invoices[0]),/TOTAL: 90,00\s+€/);
  assert.match(invoicePlainText(saved.invoices[1]),/TOTAL: 125,00\s+US\$/);
  assert.match(invoiceEmailHtml(saved.invoices[1]),/125,00\s+US\$/);
});
