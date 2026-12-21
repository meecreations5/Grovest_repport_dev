import test from 'node:test';
import assert from 'node:assert/strict';
import {excelCalendarDate,readWorkbookTables} from '../../src/lib/financial-core/workbook.mjs';
import {parseTables} from '../../src/lib/financial-core/import.mjs';
import {MANUAL_HEADERS} from '../../src/lib/financial-core/admin-tools.mjs';
const iso='2026-12-14';
const serial=Date.parse(iso)/86400000+25569;
const raw=(rows,date1904=false)=>({read:(_,options)=>{assert.equal(options.cellDates,false);return {SheetNames:['Data'],Sheets:{Data:{}},Workbook:{WBProps:{date1904}}};},utils:{sheet_to_json:()=>rows}});
const buffer=Buffer.from([0x50,0x4b,3,4]);
const manual=['SURAj','','Mutual Fund','Test','QA','0001','Lump Sum',serial,20000,100,200,104,20800,'',''];
test('Excel 1900 calendar conversion handles year/month boundaries and leap-day rules',()=>{assert.equal(excelCalendarDate(serial),iso);assert.equal(excelCalendarDate(60+1),'1900-03-01');assert.throws(()=>excelCalendarDate(60),/Invalid Excel/);assert.equal(excelCalendarDate(1),'1900-01-01');assert.equal(excelCalendarDate(61.5),'1900-03-01');assert.equal(excelCalendarDate(Date.parse('2026-12-01')/86400000+25569),'2026-12-01');});
test('1904 serial conversion honours workbook epoch',()=>{assert.equal(excelCalendarDate(0,true),'1904-01-01');const rows=readWorkbookTables(buffer,raw([MANUAL_HEADERS,[...manual.slice(0,7),serial-1462,...manual.slice(8)]],true));assert.equal(rows[0][1][7],iso);});
test('manual date uses calendar value; non-date fields and zero-padded folios remain unchanged',()=>{const rows=readWorkbookTables(buffer,raw([MANUAL_HEADERS,manual]));const [p]=parseTables(rows,'manual',iso,{SURAJ:'suraj'});assert.equal(p.entries[0].date,iso);assert.equal(p.date,iso);assert.equal(p.account,'0001');assert.equal(p.cost,20000);assert.equal(p.units,200);});
test('missing investment date stays blank; text ISO date and legacy header unchanged',()=>{for(const v of ['',iso]){const rows=readWorkbookTables(buffer,raw([MANUAL_HEADERS.slice(0,13),[...manual.slice(0,7),v,...manual.slice(8,13)]]));const [p]=parseTables(rows,'manual',iso,{SURAJ:'suraj'});if(v==='')assert.equal(p.entries,undefined);else assert.equal(p.entries[0].date,iso);}});
test('Fundbazaar NAV date and transaction date preserve separate actual calendar days',()=>{const headers=['CLIENT','SCHEME','ISIN','FOLIONO','NAVDATE','PURAMT','UNITS','CURRNAV','CURRAMT','TRANTYPE','TRANDATE','PURNAV'];const row=['SURAJ','Test','ISI','0001',serial+1,20000,200,104,20800,'PURCHASE',serial,100];const [p]=parseTables(readWorkbookTables(buffer,raw([headers,row])),'fundbazaar',null,{SURAJ:'suraj'});assert.equal(p.date,'2026-12-15');assert.equal(p.entries[0].date,iso);});
test('ISO-typed OOXML dates preserve lexical day even if SheetJS supplied a shifted serial, with renamed sheet path',()=>{
 const sheet={H2:{t:'n',v:serial-1,w:'13 Dec'}};const content=v=>({content:Buffer.from(v)});
 const files={'_rels/.rels':content('<Relationships><Relationship Id="r" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
 'xl/workbook.xml':content('<workbook><sheets><sheet name="Data &amp; Test" sheetId="2" r:id="rId2"/></sheets></workbook>'),
 'xl/_rels/workbook.xml.rels':content('<Relationships><Relationship Id="rId2" Target="/xl/worksheets/custom.xml" Type="worksheet"/></Relationships>'),
 'xl/worksheets/custom.xml':content('<worksheet><sheetData><row r="2"><c r="G2"/><c r="H2" t="d"><v>2026-12-14T00:00:00.000Z</v></c></row></sheetData></worksheet>')};
 const mock={read:(_,opts)=>{assert.equal(opts.bookFiles,true);return {SheetNames:['Data & Test'],Sheets:{'Data & Test':sheet},files};},utils:{sheet_to_json:s=>[MANUAL_HEADERS,[...manual.slice(0,7),s.H2.v,...manual.slice(8)]]}};
 const [p]=parseTables(readWorkbookTables(buffer,mock),'manual',iso,{SURAJ:'suraj'});assert.equal(p.entries[0].date,iso);assert.equal(sheet.H2.t,'s');
});
test('a corrected statement cannot silently change recorded purchase dates on an unchanged existing balance',async()=>{
 const {assertStablePurchaseDates}=await import('../../src/lib/financial-core/purchase-intelligence.mjs');
 const [p]=parseTables(readWorkbookTables(buffer,raw([MANUAL_HEADERS,manual])),'manual',iso,{SURAJ:'suraj'});
 const old={...p,entries:p.entries.map(e=>({...e,date:'2026-12-13'}))};
 assert.throws(()=>assertStablePurchaseDates(old,p),/reconcile existing transaction dates/);
 assert.doesNotThrow(()=>assertStablePurchaseDates(p,p));
 assert.doesNotThrow(()=>assertStablePurchaseDates(p,{...p,entries:undefined}));
});
