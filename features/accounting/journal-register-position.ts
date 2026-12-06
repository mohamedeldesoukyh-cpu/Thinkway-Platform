/** Matches the register's created DESC, voucher DESC NULLS LAST, id ASC order. */
export function journalPrecedingFilter(row: {id:string;created_at:string;voucher_number:string|null}): string {
  const quote=(value:string)=>JSON.stringify(value);
  const date=quote(row.created_at),id=quote(row.id);
  const sameDate=`created_at.eq.${date}`;
  const alternatives=[`created_at.gt.${date}`];
  if(row.voucher_number===null){
    alternatives.push(`and(${sameDate},voucher_number.not.is.null)`,`and(${sameDate},voucher_number.is.null,id.lt.${id})`);
  }else{
    const voucher=quote(row.voucher_number);
    alternatives.push(`and(${sameDate},voucher_number.gt.${voucher})`,`and(${sameDate},voucher_number.eq.${voucher},id.lt.${id})`);
  }
  return alternatives.join(',');
}
