import {formatDocumentNumberForDisplay} from '@/lib/documents/format-document-number';
import {partyCode} from './party-code';

export type GroupedCost = {id:string;number:string|null;supplier_number:string|null;vendor_code:string;vendor_name:string;document_date:string;net:number;tax:number;currency:string;status:string;client_id?:string|null;client_name?:string|null;campaign_id?:string|null;campaign_name?:string|null;campaign_number?:string|null};
export function groupCostInvoices<T extends GroupedCost>(rows:T[]){
 const clients=new Map<string,{id:string;name:string;campaigns:Map<string,{id:string|null;name:string;number:string|null;rows:T[]}>}>();
 for(const row of rows){
  const clientKey=row.client_id??'unlinked';
  if(!clients.has(clientKey))clients.set(clientKey,{id:clientKey,name:row.client_name??'No linked client',campaigns:new Map()});
  const client=clients.get(clientKey)!;const key=row.campaign_id??'unlinked';
  if(!client.campaigns.has(key))client.campaigns.set(key,{id:row.campaign_id??null,name:row.campaign_name??'No linked campaign',number:row.campaign_number??null,rows:[]});
  client.campaigns.get(key)!.rows.push(row);
 }
 return [...clients.values()];
}

export function campaignCostTotals(rows:GroupedCost[]){
 const totals=new Map<string,number>();
 for(const row of rows){if(row.status==='reversed')continue;totals.set(row.currency,(totals.get(row.currency)??0)+Math.round((Number(row.net)+Number(row.tax))*100));}
 return [...totals].map(([currency,cents])=>({currency,total:cents/100}));
}
const money=(value:number)=>value.toLocaleString('en-GB',{minimumFractionDigits:2,maximumFractionDigits:2});
export function CostInvoiceGroups<T extends GroupedCost>({rows,onReview}:{rows:T[];onReview:(row:T)=>void}){
 return <><p style={{color:'#64748b',fontSize:13}}>Total cost includes VAT and excludes reversed documents. Totals reflect the current filters. Expand a campaign to review its invoices.</p>{groupCostInvoices(rows).map(client=><section key={client.id} aria-label={client.name} style={{marginBlock:24}}>
  <h3 style={{fontSize:18,fontWeight:700,marginBottom:12}}>{client.name}</h3>
  {[...client.campaigns.values()].map(campaign=><details key={campaign.id??'unlinked'} className="tw-ac-setup-panel" style={{marginBottom:12,padding:0,overflow:'hidden'}}>
   <summary style={{padding:18,cursor:'pointer',background:'#f4f8fb'}}>
    <span style={{display:'inline-flex',flexWrap:'wrap',justifyContent:'space-between',gap:16,width:'95%',verticalAlign:'middle'}}>
     <span><strong>{campaign.number?formatDocumentNumberForDisplay(campaign.number)+' · ':''}{campaign.name}</strong><span style={{display:'block',marginTop:5,color:'#64748b',fontSize:13}}>{campaign.rows.length} cost document{campaign.rows.length===1?'':'s'}</span></span>
     <span><span style={{display:'block',fontSize:12,color:'#64748b',marginBottom:4}}>TOTAL COST</span>{campaignCostTotals(campaign.rows).map(t=><strong key={t.currency} style={{display:'block',fontVariantNumeric:'tabular-nums'}}>{t.currency} {money(t.total)}</strong>)}</span>
    </span>
   </summary>
   {campaign.id&&<p style={{paddingInline:18}}><a href={'/campaigns/'+campaign.id}>Open campaign ↗</a></p>}
   <div className="tw-ac-journal-table-scroll"><table className="tw-ac-journal-table"><thead><tr><th>Cost document</th><th>Vendor</th><th>Date</th><th>Total cost</th><th>Status</th><th>Review</th></tr></thead><tbody>{campaign.rows.map(r=><tr key={r.id}>
    <td>{r.number?formatDocumentNumberForDisplay(r.number):'Draft'}<small>{r.supplier_number??'Supplier invoice pending'}</small></td><td><strong>{r.vendor_name}</strong><small>{partyCode(r.vendor_code)}</small></td><td>{r.document_date}</td><td style={{whiteSpace:'nowrap',fontVariantNumeric:'tabular-nums'}}><strong>{r.currency} {money(Number(r.net)+Number(r.tax))}</strong><small>Net {money(Number(r.net))} · VAT {money(Number(r.tax))}</small></td><td>{r.status}</td><td><button className="tw-ac-button" onClick={()=>onReview(r)}>Review cost invoice</button></td>
   </tr>)}</tbody></table></div>
  </details>)}
 </section>)}</>;
}
