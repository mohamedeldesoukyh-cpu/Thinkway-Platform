export type StatementSession<T>={filters:T;applied:T;submitted:boolean;screenVisible?:boolean;previewOpen:boolean;page:number};
export function readStatementSession<T extends Record<string,string>>(raw:string|null,defaults:T):StatementSession<T>|null{
 try{
  if(!raw)return null;
  const value=JSON.parse(raw);
  if(value?.version!==1)return null;
  const filters=(input:unknown):T=>{
   if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Invalid statement filters');
   const result={...defaults};
   for(const key of Object.keys(defaults) as (keyof T)[]){
    const field=(input as Record<keyof T,unknown>)[key];
    if(field!==undefined){if(typeof field!=='string'||field.length>2000)throw Error('Invalid statement filter');result[key]=field as T[keyof T];}
   }
   return result;
  };
  const draft=filters(value.filters),applied=filters(value.applied),submitted=value.submitted===true;
  return {filters:draft,applied,submitted,screenVisible:submitted&&(typeof value.screenVisible==='boolean'?value.screenVisible:value.previewOpen!==true),previewOpen:submitted&&value.previewOpen===true&&JSON.stringify(draft)===JSON.stringify(applied),page:Number.isInteger(value.page)&&value.page>=0&&value.page<=999?value.page:0};
 }catch{return null;}
}
export function writeStatementSession<T>(state:StatementSession<T>){return JSON.stringify({version:1,...state});}
