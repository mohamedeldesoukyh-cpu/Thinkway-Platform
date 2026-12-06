import {accountingLockLinks,type AccountingLockReference} from '../accounting-lock-reference';
export function AccountingLockReferences({documents}:{documents:AccountingLockReference[]}){
 return <div style={{display:'grid',gap:8,marginTop:8}}>{documents.map(doc=>{const link=accountingLockLinks(doc);return <div key={doc.source_type+doc.source_id} style={{display:'flex',flexWrap:'wrap',gap:8,alignItems:'center'}}><span>{link.kind}:</span>{link.source?<a style={{textDecoration:'underline',fontWeight:600}} href={link.source} target="_blank" rel="noopener noreferrer">{link.number}</a>:<strong>{link.number}</strong>}<span>·</span><a style={{textDecoration:'underline',fontWeight:600}} href={link.journal} target="_blank" rel="noopener noreferrer">{link.voucher}</a></div>;})}</div>;
}
