export type RecordLocation={id:string;page:number};
/** Cost pages contain complete campaign groups, so their record counts vary. */
export async function loadRecordIndex(load:(page:number)=>Promise<{rows:{id:string}[];groupCount:number}>,signal:AbortSignal):Promise<RecordLocation[]>{
 const records:RecordLocation[]=[];const seen=new Set<string>();
 for(let page=0;;page++){
  const data=await load(page);signal.throwIfAborted();
  for(const row of data.rows){if(seen.has(row.id))throw Error('Invoice register changed. Refresh and try again.');seen.add(row.id);records.push({id:row.id,page});}
  if((page+1)*10>=data.groupCount)return records;
 }
}
