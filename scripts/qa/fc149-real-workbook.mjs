// Run after npm ci, under Asia/Kolkata and America/New_York as well as UTC.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {readWorkbookTables} from '../../src/lib/financial-core/workbook.mjs';
import {parseTables} from '../../src/lib/financial-core/import.mjs';
const fixture=name=>fs.readFileSync(new URL('./fixtures/fc149/'+name,import.meta.url));
const mapping={'GV TEST INVESTOR':'qa'};
const manual=parseTables(readWorkbookTables(fixture('manual-iso-date.xlsx'),XLSX),'manual','2026-12-14',mapping);
assert.equal(manual[0].entries[0].date,'2026-12-14');
const fb=parseTables(readWorkbookTables(fixture('fundbazaar-iso-dates.xlsx'),XLSX),'fundbazaar',null,mapping);
assert.equal(fb[0].date,'2026-12-14');
assert.deepEqual(fb[0].entries.map(e=>e.date).sort(),['2026-12-11','2026-12-14']);
// Excel native numeric dates created by SheetJS (1900 calendar).
const wb=XLSX.utils.book_new(),sheet=XLSX.utils.aoa_to_sheet([['INVESTOR NAME','INVESTMENT TYPE','INVESTMENT DATE'],['QA','Mutual Fund',46370]]);
XLSX.utils.book_append_sheet(wb,sheet,'Manual');const rows=readWorkbookTables(XLSX.write(wb,{type:'buffer',bookType:'xlsx'}),XLSX);
assert.equal(rows[0][1][2],new Date((46370-25569)*86400000).toISOString().slice(0,10));
console.log('PASS actual Excel workbooks, typed ISO dates, serial dates and Fundbazaar dates in '+Intl.DateTimeFormat().resolvedOptions().timeZone);
