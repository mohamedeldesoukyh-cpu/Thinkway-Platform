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
export function CostInvoiceGroups<T extends GroupedCost>({rows,onReview}:{rows:T[];onReview:(row:T)=>void}){
 return <>{groupCostInvoices(rows).map(client=><section key={client.id} aria-label={client.name}>
  <h3>{client.name}</h3>
  {[...client.campaigns.values()].map(campaign=><details key={campaign.id??'unlinked'} open className="tw-ac-setup-panel">
   <summary><strong>{campaign.number?`${formatDocumentNumberForDisplay(campaign.number)} · `:''}{campaign.name}</strong> · {campaign.rows.length} cost document{campaign.rows.length===1?'':'s'}</summary>
   {campaign.id&&<p><a href={`/campaigns/${campaign.id}`}>Open campaign</a></p>}
   <div className="tw-ac-journal-table-scroll"><table className="tw-ac-journal-table"><thead><tr><th>Cost document</th><th>Vendor</th><th>Date</th><th>Net / tax</th><th>Status</th><th>Review</th></tr></thead><tbody>{campaign.rows.map(r=><tr key={r.id}>
    <td>{r.number??'Draft'}<small>{r.supplier_number??'Supplier invoice pending'}</small></td><td>{partyCode(r.vendor_code)}<small>{r.vendor_name}</small></td><td>{r.document_date}</td><td>{r.net} + {r.tax} {r.currency}</td><td>{r.status}</td><td><button className="tw-ac-button" onClick={()=>onReview(r)}>Review cost invoice</button></td>
   </tr>)}</tbody></table></div>
  </details>)}
 </section>)}</>;
}
