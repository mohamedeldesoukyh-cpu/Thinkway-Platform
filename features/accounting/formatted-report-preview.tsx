import {reportFilename} from './report-filename';
// Inherits the Accounting console client boundary.
import {PreviewWindowControls} from '@/components/ui/preview-window-controls';
import {useEffect,useRef,useState} from 'react';
import {Dialog,DialogContent,DialogHeader,DialogTitle} from '@/components/ui/dialog';
import {formattedReportHtml,type FormattedReport} from './formatted-report-model';
import {Download,Printer,FileText,FileSpreadsheet} from 'lucide-react';
import {DropdownMenu,DropdownMenuTrigger,DropdownMenuContent,DropdownMenuItem,DropdownMenuLabel} from '@/components/ui/dropdown-menu';
export function ReportDownloads({report}:{report:FormattedReport}){const [busy,setBusy]=useState(false),[error,setError]=useState('');async function download(format:'docx'|'xlsx'){setBusy(true);setError('');try{const r=await fetch('/api/accounting/report-export',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({format,report})});if(!r.ok)throw Error((await r.json()).error||'Export failed');const url=URL.createObjectURL(await r.blob());const a=document.createElement('a');a.href=url;a.download=reportFilename(report)+'.'+format;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){setError(e instanceof Error?e.message:'Export failed');}finally{setBusy(false);}}return <><DropdownMenu><DropdownMenuTrigger asChild><button type="button" className="tw-ac-button" aria-label={busy?'Preparing download':'Download report'} title={busy?'Preparing download…':'Download report'} aria-busy={busy} style={{width:34,height:32,minHeight:32,display:'inline-flex',alignItems:'center',justifyContent:'center',padding:0}} disabled={busy}><Download size={16}/></button></DropdownMenuTrigger><DropdownMenuContent align="end"><DropdownMenuLabel>Download as</DropdownMenuLabel><DropdownMenuItem onSelect={()=>void download('docx')}><FileText size={16}/>Word (.docx)</DropdownMenuItem><DropdownMenuItem onSelect={()=>void download('xlsx')}><FileSpreadsheet size={16}/>Excel (.xlsx)</DropdownMenuItem></DropdownMenuContent></DropdownMenu>{error&&<span role="alert">{error}</span>}</>;}

export function ReportPreviewDialog({report,onClose,title}:{report:FormattedReport|null;onClose:()=>void;title?:string;description?:string}){
 const frame=useRef<HTMLIFrameElement>(null);
 const [maximized,setMaximized]=useState(true),[readyReport,setReadyReport]=useState<FormattedReport|null>(null),[zoom,setZoom]=useState(150),[pageCount,setPageCount]=useState(0),[page,setPage]=useState(1);
 const zoomRef=useRef(zoom);zoomRef.current=zoom;
 function applyZoom(w:Window){
  if(w.document.documentElement.dataset.statementReady!=='true'&&w.document.documentElement.dataset.reportReady!=='true')return;
  let style=w.document.getElementById('preview-zoom');
  if(!style){style=w.document.createElement('style');style.id='preview-zoom';w.document.head.appendChild(style);}
  const width=Math.max(...[...w.document.querySelectorAll<HTMLElement>('.page')].map(p=>p.classList.contains('landscape')?1123:794));
  style.textContent='@media screen{body{zoom:'+zoomRef.current/100+';min-width:'+width+'px}.page{zoom:1!important}}@media print{body{zoom:1!important;min-width:0!important}}';
 }
 useEffect(()=>{if(report){setMaximized(true);setZoom(150);setPageCount(0);setPage(1);}},[!!report]);
 useEffect(()=>{const w=frame.current?.contentWindow;if(w)applyZoom(w);},[zoom]);
 function print(){const target=frame.current?.contentWindow;if(!target||!report)return;const original=document.title;document.title=reportFilename(report);const restore=()=>{document.title=original;target.removeEventListener('afterprint',restore);};target.addEventListener('afterprint',restore,{once:true});try{target.print();}catch{restore();}}
 return <Dialog open={!!report} onOpenChange={o=>{if(!o)onClose();}}><DialogContent aria-describedby={undefined} showCloseButton={false} className="tw-accounting tw-ac-edit-dialog" style={{minHeight:0,maxWidth:maximized?'100vw':1200,width:maximized?'100vw':'calc(100vw - 24px)',height:maximized?'100dvh':'94vh',maxHeight:'100dvh',borderRadius:maximized?0:12,display:'flex',flexDirection:'column',gap:8,padding:12}}>
  <style>{'@media(max-width:600px){[data-report-preview-toolbar]{order:3;flex-basis:100%}[data-report-window-controls]{order:2}}@media(pointer:coarse){[data-report-preview-toolbar] button,[data-report-preview-toolbar] select{min-height:44px!important;min-width:44px!important}}'}</style>
  <div style={{display:'flex',alignItems:'center',flexWrap:'wrap',gap:8,flexShrink:0}}>
   <DialogHeader style={{flex:'1 1 auto'}}><DialogTitle style={{fontSize:14,lineHeight:'20px'}}>{title??report?.title+' preview'}</DialogTitle></DialogHeader>
   <div data-report-preview-toolbar role="toolbar" aria-label="Preview controls" style={{display:'flex',alignItems:'center',flexWrap:'wrap',gap:6}}>
    {<label style={{display:'inline-flex',alignItems:'center',gap:6,fontSize:12}}>Page<select aria-label="Report page" disabled={!pageCount} value={page} onChange={e=>{const next=Number(e.target.value);setPage(next);const w=frame.current?.contentWindow;const target=w?.document.querySelectorAll<HTMLElement>('.page')[next-1];if(w&&target)w.scrollTo({top:w.scrollY+target.getBoundingClientRect().top,behavior:'instant'});}} style={{width:56,height:32,minHeight:32,padding:'0 6px',border:'1px solid #bdced7',borderRadius:5,background:'#fff'}}>{Array.from({length:pageCount||1},(_,i)=><option key={i+1} value={i+1}>{i+1}</option>)}</select><span>of {pageCount||'…'}</span></label>}
    {<label style={{display:'inline-flex',alignItems:'center',gap:6,fontSize:12}}>Zoom<select aria-label="Preview zoom" value={zoom} onChange={e=>setZoom(Number(e.target.value))} style={{width:78,height:32,minHeight:32,padding:'0 6px',border:'1px solid #bdced7',borderRadius:5,background:'#fff'}}>{[50,75,100,125,150,175,200].map(v=><option key={v} value={v}>{v}%</option>)}</select></label>}
    <button type="button" className="tw-ac-button" aria-label="Print / Save as PDF" title="Print / Save as PDF" style={{width:34,height:32,minHeight:32,padding:0,display:'inline-flex',alignItems:'center',justifyContent:'center'}} disabled={readyReport!==report} onClick={print}><Printer size={16}/></button>
    {report&&<ReportDownloads report={report}/>}

   </div>
   <div data-report-window-controls><PreviewWindowControls maximized={maximized} onToggle={()=>setMaximized(v=>!v)} onClose={onClose}/></div>
  </div>
  {report&&<iframe ref={frame} onLoad={e=>{const w=e.currentTarget.contentWindow;if(!w)return;const ready=()=>{if(w.document.documentElement.dataset.statementReady==='true'||w.document.documentElement.dataset.reportReady==='true'){applyZoom(w);setReadyReport(report);const pages=[...w.document.querySelectorAll<HTMLElement>('.page')];setPageCount(pages.length);const updatePage=()=>{let current=1;pages.forEach((p,i)=>{if(p.getBoundingClientRect().top<=w.innerHeight/2)current=i+1;});setPage(current);};updatePage();w.addEventListener('scroll',updatePage,{passive:true});}};ready();w.addEventListener('statement-ready',ready,{once:true});w.addEventListener('report-ready',ready,{once:true});w.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();onClose();}});}} title="Formatted report pages" srcDoc={formattedReportHtml(report)} style={{width:'100%',height:'70vh',minHeight:0,flex:'1 1 auto',border:'1px solid #e7e5f0',borderRadius:6}}/>}
 </DialogContent></Dialog>;
}

export function FormattedReportPreview({report,label='Preview report',disabled=false,initialOpen=false}:{report:FormattedReport;label?:string;disabled?:boolean;initialOpen?:boolean}){const [open,setOpen]=useState(initialOpen);return <><button type="button" className="tw-ac-button" disabled={disabled} data-accounting-preview title="Preview · Ctrl+Alt+P" aria-keyshortcuts="Control+Alt+P" onClick={()=>setOpen(true)}>{label}</button><ReportPreviewDialog report={open?report:null} onClose={()=>setOpen(false)}/></>;}
