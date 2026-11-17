// Execute pinned Management source, not Business Suite calculations.
// Synthetic data only; VM dependencies exclude network, credentials, OCR and real databases.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {runInNewContext} from 'node:vm';
const {transformSync}=createRequire(import.meta.url)('esbuild');
const revision='f8da43c294545cd3f04bcc063fc9c84ad64223c3';
if(process.argv.length!==3)throw Error('Supply the pinned local Management source path.');
const source=resolve(process.argv[2]);
if(execFileSync('git',['-C',source,'rev-parse','HEAD'],{encoding:'utf8'}).trim()!==revision)throw Error('Unexpected Management reference.');
const inputText=readFileSync(new URL('../tests/fixtures/management-engine-input.json',import.meta.url),'utf8').replace(/\r\n/g,'\n');
const fixture=JSON.parse(inputText),catalog=structuredClone(fixture.catalog),invoices=structuredClone(fixture.invoices);
const mirrored=new Map(),calls=[];
const hashes={};
const read=path=>{const data=execFileSync('git',['-C',source,'show',revision+':'+path],{encoding:'utf8'});hashes[path]=createHash('sha256').update(data).digest('hex');return data;};
class FixtureDate extends Date{constructor(...args){super(...(args.length?args:[fixture.now]));}static now(){return Date.parse(fixture.now);}}
async function zoho(path,pdf=false){
 if(pdf)throw Error('No OCR/PDF in synthetic reference capture.');calls.push(path);
 if(path.startsWith('invoices?')){
  const url=new URL('https://synthetic.invalid/'+path),page=Number(url.searchParams.get('page')),perPage=Number(url.searchParams.get('per_page'));
  const sorted=[...invoices].sort((a,b)=>b.date.localeCompare(a.date)||b.invoice_id.localeCompare(a.invoice_id));
  return {invoices:sorted.slice((page-1)*perPage,page*perPage),page_context:{has_more_page:page*perPage<sorted.length}};
 }
 if(path.startsWith('invoices/')){const row=invoices.find(i=>i.invoice_id===path.slice(9));if(row)return {invoice:row};}
 if(path.startsWith('items/'))return {item:{sku:catalog.itemLookups[path.slice(6)]??''}};
 throw Error('Unexpected reference provider operation.');
}
function sql(parts,...values){
 if(Array.isArray(parts)&&!Object.hasOwn(parts,'raw'))return parts;
 const q=parts.join('?');
 if(q.startsWith('UPDATE sync_state SET locked_until=NOW()'))return [{id:1}];
 if(q.startsWith('SELECT item_id,sku FROM item_costs'))return catalog.items;
 if(q.startsWith('SELECT sku,cost FROM products'))return catalog.products.filter(r=>values[0].includes(r.sku));
 if(q.startsWith('SELECT item_id,cost FROM item_costs'))return catalog.items.filter(r=>values[0].includes(r.item_id));
 if(q.startsWith('SELECT match_key,cost FROM named_costs'))return catalog.names.filter(r=>values[0].includes(r.match_key));
 if(q.startsWith('SELECT reference,cost FROM invoice_line_costs'))return catalog.lines.filter(r=>values[0].includes(r.reference));
 if(q.startsWith('SELECT modified,ocr_status')){const row=mirrored.get(values[0]);return row?[row]:[];}
 if(q.startsWith('INSERT INTO invoices(')){
  const [id,number,customer,date,currency,sales,cost,modified,ocr_status,,lines,sales_rep,status]=values;
  mirrored.set(id,{id,number,customer,date,currency,sales,cost,modified,ocr_status,lines,sales_rep,status,sales_basis:'invoice_total'});return [];
 }
 if(q.startsWith('DELETE FROM invoices')){mirrored.delete(values[0]);return [];}
 if(/^(?:CREATE TABLE IF NOT EXISTS|ALTER TABLE invoices|UPDATE sync_state SET)/.test(q))return [];
 throw Error('Unexpected synthetic reference SQL.');
}
sql.json=value=>value;
const modules=new Map([['./db',{init:async()=>{},db:()=>sql}],['./zoho',{zoho}],['./ocr',{extractInvoice:()=>{throw Error('OCR forbidden.');}}]]);
const allowed=new Set(['./sync','./costs','./product-match','./invoice-sales','./invoice-filters','./sync-policy']);
function execute(text,file,sandbox={}){
 const {code}=transformSync(text,{loader:'ts',format:'cjs',sourcefile:file});
 const module={exports:{}};
 runInNewContext(code,{module,exports:module.exports,require:load,Date:FixtureDate,process:{env:{}},...sandbox},{filename:file,timeout:1000});
 return module.exports;
}
function load(name){
 if(!modules.has(name)){if(!allowed.has(name))throw Error('Unreviewed reference dependency.');modules.set(name,execute(read('lib/'+name.slice(2)+'.ts'),'lib/'+name.slice(2)+'.ts'));}
 return modules.get(name);
}
const {matchesInvoiceFilters,invoiceStatus}=load('./invoice-filters'),{calculateCost}=load('./costs');
const calculations=read('app/ui.tsx').match(/const sales=rows\.reduce[\s\S]+?(?=const money=)/)?.[0];
if(!calculations)throw Error('Pinned dashboard calculation not found.');
const summarize=rows=>execute(calculations+'module.exports={sales,knownSales,cost,profit,margin,count:rows.length,matchedCount:complete.length};','app/ui.tsx',{rows});
const phases=[];
for(const phase of fixture.phases){
 for(const update of phase.updates){const row=invoices.find(i=>i.invoice_id===update.id);Object.assign(row,update.changes);if(update.lineChanges)Object.assign(row.line_items[0],update.lineChanges);}
 if(phase.skuCostChange){
  catalog.products.find(p=>p.sku===phase.skuCostChange.sku).cost=phase.skuCostChange.cost;
  for(const row of mirrored.values())row.cost=await calculateCost(row.lines);
 }else await load('./sync').sync();
 const rows=[...mirrored.values()].sort((a,b)=>a.id.localeCompare(b.id));
 const currencies=[...new Set(rows.map(r=>r.currency))].sort();
 const filters=Object.fromEntries(['all','open','closed'].map(filter=>{
  const selected=rows.filter(r=>matchesInvoiceFilters(r,fixture.start,fixture.end,'',filter));
  return [filter,{ids:selected.map(r=>r.id),count:selected.length,openCount:selected.filter(r=>invoiceStatus(r.status)==='open').length,
   closedCount:selected.filter(r=>invoiceStatus(r.status)==='paid').length,unknownCount:selected.filter(r=>invoiceStatus(r.status)==='unknown').length,
   summaries:currencies.filter(currency=>selected.some(r=>r.currency===currency)).map(currency=>({currency,...summarize(selected.filter(r=>r.currency===currency))}))}];
 }));
 const buckets=new Map();
 for(const row of rows){const key=row.date+':'+row.currency,prior=buckets.get(key)??{date:row.date,currency:row.currency,count:0,sales:0};prior.count++;prior.sales+=row.sales;buckets.set(key,prior);}
 phases.push({name:phase.name,filters,rows:rows.map(({id,date,currency,sales,cost,lines,status,sales_rep})=>({id,date,currency,sales,cost,
  profit:cost===null?null:sales-cost,margin:cost===null?null:sales?(sales-cost)/sales*100:0,lines,status:status??'',salespersonName:sales_rep})),
  buckets:[...buckets.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.currency.localeCompare(b.currency)).map(r=>({...r,sales:r.sales.toFixed(2)}))});
}
const invoiceSalesCases=['12.50',0,' ',null,'not-a-total','1'.repeat(400)].map(input=>{try{return {input,valid:true,value:load('./invoice-sales').invoiceSales({total:input})};}catch{return {input,valid:false};}});
console.log(JSON.stringify({revision,invoiceSalesCases,inputDigest:createHash('sha256').update(inputText).digest('hex'),sourceDigests:hashes,phases,
 providerReads:calls.length,itemReads:calls.filter(p=>p.startsWith('items/')),scenarioCount:fixture.cases.length},null,2));
