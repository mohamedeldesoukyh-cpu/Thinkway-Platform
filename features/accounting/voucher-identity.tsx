// Inherits AccountingConsole's client boundary.
import { documentParts } from './fiscal-context';

export function VoucherIdentity({number, compact=false, fallback='Draft · not numbered'}:{number?:string|null;fallback?:string;compact?:boolean}) {
  const parts=documentParts(number);
  return <span className="tw-ac-voucher-identity" style={{display:"inline-flex",alignItems:"center",gap:10,flexWrap:"wrap",margin:"4px 12px 4px 0"}}><strong className="tw-ac-jv-identity" style={{fontSize:compact?16:28,fontStyle:"italic",fontVariantNumeric:"tabular-nums",letterSpacing:".02em",color:"#080642",border:"1.5px solid #b8b3d9",borderLeft:"4px solid #080642",borderRadius:8,padding:compact?"6px 12px":"9px 20px",background:"#f4f3fa",boxShadow:"0 3px 0 #e5e2f1"}}>{number?(parts.type?`${parts.type} ${parts.number}`:parts.number):fallback}</strong>{parts.year&&<span>Year {parts.year}</span>}</span>;
}
