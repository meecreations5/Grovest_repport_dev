import {date,planPosition} from './engine.mjs';
// First observed positions are opening registrations, not inferred cash flows.
export function classifyUpload(current,row,commencement){
 if(current){
  // Re-upload the exact opening snapshot to enrich source evidence without cash flow.
  if(current.date===row.date&&current.cost===row.cost&&current.units===row.units&&current.nav===row.nav&&current.value===row.value&&current.source===row.source){return {kind:'valuation',position:{...current,...row}};}
  return {kind:'valuation',position:planPosition(current,row,'valuation',commencement)};
 }

 return {kind:'opening',position:planPosition(null,row,'opening',commencement)};
}
export function validateCommencement(raw,today){const value=date(raw);if(value>date(today))throw Error('Financial commencement cannot be in the future');return value;}
