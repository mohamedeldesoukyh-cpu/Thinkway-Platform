/** Matches receipt/payment register order, including equal creation timestamps. */
export function voucherPrecedingFilter(row:{id:string;created_at:string}):string {
 const date=JSON.stringify(row.created_at),id=JSON.stringify(row.id);
 return `created_at.gt.${date},and(created_at.eq.${date},id.lt.${id})`;
}
