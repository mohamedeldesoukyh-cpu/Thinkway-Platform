// Run before preview zoom so screen pages and printed pages share the same breaks.
export const reportPaginationScript = `<script>
(async()=>{
 await document.fonts.ready;
 await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})));
 for(const original of [...document.querySelectorAll('.page')]){
  const rows=[...original.querySelectorAll('tbody tr')];
  const signatures=original.querySelector('.transaction-signatures');
  signatures?.remove();
  const template=original.cloneNode(true);
  template.querySelector('tbody').replaceChildren();
  template.querySelectorAll('.sum,.voucher-details,.number-badge').forEach(n=>n.remove());
  template.querySelector('.band').classList.add('band--compact');
  const heading=template.querySelector('.to h2,.voucher-heading h2');
  if(heading)heading.textContent+=' — continued';
  original.querySelector('tbody').replaceChildren();
  let current=original;
  const fits=()=>current.querySelector('.body').getBoundingClientRect().bottom<=current.querySelector('.transaction-end').getBoundingClientRect().top-12;
  const next=()=>{const page=template.cloneNode(true);current.after(page);current=page;};
  for(const row of rows){
   const body=current.querySelector('tbody');body.append(row);
   if(!fits()&&body.children.length>1){
    row.remove();
    const parent=body.lastElementChild?.classList.contains('account-parent')?body.lastElementChild:null;
    parent?.remove();next();
    if(parent)current.querySelector('tbody').append(parent);
    current.querySelector('tbody').append(row);
   }
   if(!fits())document.documentElement.dataset.reportError='A report row exceeds one page. Download Excel to read the complete detail.';
  }
  if(signatures){
   current.querySelector('.transaction-end').prepend(signatures);
   if(!fits()){signatures.remove();next();current.querySelector('.transaction-end').prepend(signatures);}
  }
 }
 const pages=[...document.querySelectorAll('.page')];
 pages.forEach((p,i)=>p.querySelector('.page-number').textContent='Page '+(i+1)+' of '+pages.length);
 if(document.documentElement.dataset.reportError){const warning=document.createElement('p');warning.setAttribute('role','alert');warning.textContent=document.documentElement.dataset.reportError;warning.style.cssText='color:#b42338;background:white;padding:16px';document.body.prepend(warning);}
 document.documentElement.dataset.reportReady='true';
 window.dispatchEvent(new Event('report-ready'));
})();</script>`;
