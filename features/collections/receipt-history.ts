import type {CollectionPayment} from './redesign-data';
export function groupReceiptHistory(payments:CollectionPayment[]) {
 const groups=new Map<string,CollectionPayment[]>();
 for(const payment of payments){const key=payment.settlement_id??payment.id;groups.set(key,[...(groups.get(key)??[]),payment]);}
 return [...groups.values()].map(lines=>({...lines[0],document_number:lines[0].settlement_number??lines[0].document_number,amount:lines.reduce((sum,line)=>sum+Math.round(line.amount*100),0)/100,invoiceIds:[...new Set(lines.map(line=>line.invoice_id).filter((id):id is string=>!!id))],hasAdvance:lines.some(line=>!line.invoice_id)}));
}
