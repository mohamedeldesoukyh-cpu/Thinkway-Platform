import {formatDocumentNumberForDisplay} from '@/lib/documents/format-document-number';
import {decodeHtmlEntities} from '@/lib/text/decode-html-entities';
import {costDisplayStatus,supplierInvoiceNote} from './cost-invoice-documentation';
import {partyCode} from './party-code';

export type GroupedCost = {id:string;number:string|null;supplier_number:string|null;vendor_code:string;vendor_name:string;document_date:string;net:number;tax:number;currency:string;status:string;supplier_invoice_not_expected?:boolean;supplier_invoice_expectation_reason?:string|null;supplier_invoice_expectation_at?:string|null;client_code?:string|null;client_id?:string|null;client_name?:string|null;campaign_id?:string|null;campaign_name?:string|null;campaign_number?:string|null};
export function groupCostInvoices<T extends GroupedCost>(rows:T[]){
 const clients=new Map<string,{id:string;name:string;code:string|null;campaigns:Map<string,{id:string|null;name:string;number:string|null;rows:T[]}>}>();
 for(const row of rows){
  const clientKey=row.client_id??'unlinked';
  if(!clients.has(clientKey))clients.set(clientKey,{id:clientKey,name:normalizeCostName(row.client_name??'No linked client'),code:row.client_code??null,campaigns:new Map()});
  const client=clients.get(clientKey)!;const key=row.campaign_id??'unlinked';
  if(!client.campaigns.has(key))client.campaigns.set(key,{id:row.campaign_id??null,name:row.campaign_name??'No linked campaign',number:row.campaign_number??null,rows:[]});
  client.campaigns.get(key)!.rows.push(row);
 }
 return [...clients.values()];
}

export function normalizeCostName(value:string){return decodeHtmlEntities(value).replace(/[\u200B-\u200F\uFEFF]/g,'').replace(/\s+/g,' ').trim();}
export const costCheckboxStyle={width:16,minWidth:16,maxWidth:16,height:16,minHeight:16,padding:0,margin:0,flexShrink:0,accentColor:'#147d74'};
export function CostStatusBadge({status}:{status:string}){const colors=({draft:['#fff7ed','#9a3412'],internal:['#eff6ff','#1e40af'],no_invoice:['#f3e8ff','#6b21a8'],supplier:['#ecfdf5','#166534'],reversed:['#fef2f2','#991b1b']} as Record<string,string[]>)[status]??['#f1f5f9','#475569'];return <span title={costStatusLabel(status)} aria-label={costStatusLabel(status)} style={{display:'inline-block',padding:'3px 7px',borderRadius:5,fontSize:11,lineHeight:'16px',whiteSpace:'nowrap',fontWeight:500,background:colors[0],color:colors[1]}}>{({draft:'Draft',internal:'Invoice pending',supplier:'Invoice received',no_invoice:'No invoice expected',reversed:'Reversed'} as Record<string,string>)[status]??status}</span>;}
export function costStatusLabel(status:string){return ({draft:"Draft - not posted",internal:"Posted - supplier invoice pending",supplier:"Posted - supplier invoice received",no_invoice:"Posted - supplier invoice not expected",reversed:"Reversed"} as Record<string,string>)[status]??status;}
export function campaignCostTotals(rows:GroupedCost[]){
 const totals=new Map<string,number>();
 for(const row of rows){if(row.status==='reversed')continue;totals.set(row.currency,(totals.get(row.currency)??0)+Math.round((Number(row.net)+Number(row.tax))*100));}
 return [...totals].map(([currency,cents])=>({currency,total:cents/100}));
}
const money=(value:number)=>value.toLocaleString('en-GB',{minimumFractionDigits:2,maximumFractionDigits:2});
export function CostInvoiceGroups<T extends GroupedCost>({rows,onReview,selection}:{rows:T[];onReview:(row:T)=>void;selection?:{ids:Set<string>;disabled:boolean;toggle:(ids:string[],checked:boolean)=>void}}){
 return <><p style={{color:'#64748b',fontSize:13}}>Total cost includes VAT and excludes reversed documents. Totals reflect the current filters. Expand a campaign to review its invoices.</p>{groupCostInvoices(rows).map(client=><section key={client.id} aria-label={client.name} style={{marginBlock:18}}>
  <h3 style={{fontSize:16,fontWeight:600,marginBottom:12,display:'flex',flexWrap:'wrap',gap:10,alignItems:'center'}}>{client.name}<small style={{fontSize:12,fontWeight:400,color:'#64748b'}}>Client code: {client.code?partyCode(client.code):'Not linked'}</small></h3>
  {[...client.campaigns.values()].map(campaign=><details key={campaign.id??'unlinked'} className="tw-ac-setup-panel" style={{marginBottom:12,padding:0,overflow:'hidden'}}>
   <summary style={{padding:12,cursor:'pointer',background:'#f4f8fb'}}>
    <span style={{display:'inline-flex',flexWrap:'wrap',justifyContent:'space-between',gap:16,width:'95%',verticalAlign:'middle'}}>
     <span><strong>{campaign.number?formatDocumentNumberForDisplay(campaign.number)+' · ':''}{campaign.name}</strong><span style={{display:'block',marginTop:5,color:'#64748b',fontSize:13}}>{campaign.rows.length} cost document{campaign.rows.length===1?'':'s'}</span></span>
     <span><span style={{display:'block',fontSize:12,color:'#64748b',marginBottom:4}}>TOTAL COST</span>{campaignCostTotals(campaign.rows).map(t=><strong key={t.currency} style={{display:'block',fontVariantNumeric:'tabular-nums'}}>{t.currency} {money(t.total)}</strong>)}</span>
    </span>
   </summary>
   <div style={{display:"flex",alignItems:"center",flexWrap:"wrap",gap:16,padding:"6px 12px"}}>{selection&&<label className="tw-ac-check" style={{minHeight:32}}><input style={costCheckboxStyle} type="checkbox" aria-label={'Select campaign '+campaign.name} disabled={selection.disabled} checked={campaign.rows.every(r=>selection.ids.has(r.id))} ref={el=>{if(el)el.indeterminate=campaign.rows.some(r=>selection.ids.has(r.id))&&!campaign.rows.every(r=>selection.ids.has(r.id));}} onChange={e=>selection.toggle(campaign.rows.map(r=>r.id),e.target.checked)}/>Select all invoices in this campaign</label>}{campaign.id&&<a href={'/campaigns/'+campaign.id}>Open campaign ↗</a>}</div>
   <div className="tw-ac-journal-table-scroll"><table className="tw-ac-journal-table"><thead><tr>{selection&&<th style={{width:44,minWidth:44,padding:8}}>Select</th>}<th>Cost document</th><th>Vendor</th><th>Client / code</th><th>Date</th><th>Total cost</th><th>Status</th><th>Review</th></tr></thead><tbody>{campaign.rows.map(r=><tr key={r.id}>
    {selection&&<td style={{width:44,padding:4}}><label style={{display:"flex",alignItems:"center",justifyContent:"center",width:44,minHeight:44}}><input style={costCheckboxStyle} type="checkbox" aria-label={'Select '+(r.number?formatDocumentNumberForDisplay(r.number):'draft for '+r.vendor_name)} disabled={selection.disabled} checked={selection.ids.has(r.id)} onChange={e=>selection.toggle([r.id],e.target.checked)}/></label></td>}<td>{r.number?formatDocumentNumberForDisplay(r.number):'Draft'}<small>{r.supplier_number??supplierInvoiceNote(r)}</small></td><td><span style={{fontWeight:500}}>{normalizeCostName(r.vendor_name)}</span><small>{partyCode(r.vendor_code)}</small></td><td>{normalizeCostName(r.client_name??'No linked client')}<small>Client code: {r.client_code?partyCode(r.client_code):'Not linked'}</small></td><td style={{whiteSpace:'nowrap'}}>{r.document_date}</td><td style={{whiteSpace:'nowrap',fontVariantNumeric:'tabular-nums'}}><strong>{r.currency} {money(Number(r.net)+Number(r.tax))}</strong><small>Net {money(Number(r.net))} · VAT {money(Number(r.tax))}</small></td><td><CostStatusBadge status={costDisplayStatus(r)}/></td><td><button className="tw-ac-button" disabled={selection?.disabled} aria-label={"Review cost invoice "+(r.number?formatDocumentNumberForDisplay(r.number):r.vendor_name)} onClick={()=>onReview(r)}>Review</button></td>
   </tr>)}</tbody></table></div>
  </details>)}
 </section>)}</>;
}
