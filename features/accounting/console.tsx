"use client";
import { SidebarNavigationContent } from "@/components/layout/sidebar-navigation-content";
import { closeDocumentTab } from "@/lib/navigation/document-tab";
import { FinanceAssistantWorkspace } from '@/features/finance-assistant/workspace';
import { ExpenseVendorsDesk } from './expense-vendors-desk';
import {MonthlyAccrualDesk} from './monthly-accrual-desk';
import {StaffDesk} from './staff-desk';
import {PLClosingDesk} from './pl-closing-desk';
import type {ClosingDraft} from './pl-closing-model';
import {workingYear} from './fiscal-context';
import {accountingToday} from './allocation-model';
import {FinancialStatement} from './financial-statement';

import { useState,useEffect } from "react";
import { X } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { accountingNavigation, type AccountingView } from "./navigation";
import { AccountingWorkspace } from "./workspace";
import { AuxiliaryConfiguration, AuxiliaryDesk, AuxiliaryManager } from './auxiliaries';
import { TransactionControls } from './transaction-controls';
import { PartyAccountsDesk } from './party-accounts-desk';
import { MappingDesk } from './mapping-desk';
import { AccountMoves } from './account-moves';
import { isWithin } from "./chart-model";
import { SettlementDesk } from "./settlement-desk";
import { StatementDesk } from "./statement-desk";
import { CostInvoiceDesk } from "./cost-invoice-desk";
import { InvoiceDesk } from "./invoice-desk";
import { ChequeRegister } from './cheque-register';
import {FiscalDesk} from './fiscal-desk';
import {BudgetDesk} from './budget-desk';
import {FinancialReports} from './financial-reports';
import { BankDesk } from './bank-desk';
import { JournalSchedules } from './journal-schedules';
import { JournalDesk, type LedgerView } from "./journal-desk";
import type { AccountingSetup, SavedAccount } from "./setup-types";

type View = AccountingView;
const emptyAccount: SavedAccount = {code:"",name:"",nameAr:"",parent:"",type:"Asset",normal:"Debit",kind:"Posting",active:true,version:0};
export function AccountingConsole({initial}:{initial:AccountingSetup}) {
  const [rawData,setData] = useState(initial);
  const [yearId,setYearId]=useState('');
  const data={...rawData,workingYearId:yearId};
  const selectedYear=workingYear(data,accountingToday());
  const transactionData=selectedYear?.closed?{...data,access:{...data.access,manage:false}}:data;
  const [view,setCurrentView] = useState<View>("home");
  const [viewRestored,setViewRestored]=useState(false);
  useEffect(()=>{const requested=window.location.hash.slice(1);setYearId(new URL(window.location.href).searchParams.get('year')??'');const item=accountingNavigation.find(i=>i.view===requested&&i.navigation&&i.status==='Ready'&&(i.permission!=='admin'||initial.access.admin));if(item?.view&&initial.company)setCurrentView(item.view);setViewRestored(true);},[initial.access.admin,initial.company]);
  useEffect(()=>{if(viewRestored){const url=new URL(window.location.href);url.hash=view;if(selectedYear)url.searchParams.set('year',selectedYear.id);else url.searchParams.delete('year');if(data.company)url.searchParams.set('company',data.company.id);window.history.replaceState(window.history.state,'',url);}},[view,viewRestored,data.company,selectedYear?.id]);
  const [journalDirty,setJournalDirty] = useState(false);
  const [journalBusy,setJournalBusy] = useState(false);
  const [journalEpoch,setJournalEpoch] = useState(0);
  const [closingDraft,setClosingDraft]=useState<ClosingDraft|null>(null);
  const [cashNew,setCashNew] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  useEffect(() => {
    function openSearch(event: KeyboardEvent) {
      if (event.defaultPrevented || (!(event.ctrlKey || event.metaKey)) || event.key.toLowerCase() !== "k") return;
      if (document.querySelector('[role="dialog"], [role="menu"][data-state="open"]')) return;
      event.preventDefault();
      setSearchOpen(true);
    }
    window.addEventListener("keydown", openSearch);
    return () => window.removeEventListener("keydown", openSearch);
  }, []);
  function navigateSearchResult(href: string) {
    if (journalBusy || (journalDirty && !window.confirm("Discard unsaved journal changes?"))) return false;
    const url = new URL(href, window.location.origin);
    setJournalDirty(false);
    setSearchOpen(false);
    if (url.pathname !== "/accounting") return true;
    const next = accountingNavigation.find(item => item.view === url.hash.slice(1) && item.navigation
      && item.status === "Ready" && (item.permission !== "admin" || initial.access.admin));
    if (!next?.view || !data.company) return true;
    if (url.searchParams.has("journal")) {
      // Reload even for the active view so its own authorized detail loader selects the new entry.
      window.location.assign(url.href);
      return false;
    }
    setClosingDraft(null);
    setCashNew(false);
    setCurrentView(next.view);
    return false;
  }
  function closeScreen() {if(journalBusy)return;if(journalDirty&&!window.confirm("Discard unsaved journal changes?"))return;closeDocumentTab(()=>{setJournalDirty(false);setClosingDraft(null);setCurrentView('home');});}
  function setView(next:View) {if(next===view||journalBusy)return;if(journalDirty&&!window.confirm("Discard unsaved journal changes?"))return;setJournalDirty(false);setClosingDraft(null);setCurrentView(next);}
  useEffect(()=>{const close=(e:KeyboardEvent)=>{if(e.defaultPrevented||document.querySelector('[role="dialog"], [role="menu"][data-state="open"]'))return;if(e.ctrlKey&&!e.shiftKey&&e.altKey&&e.key.toLowerCase()==='p'){const button=Array.from(document.querySelectorAll<HTMLButtonElement>('[data-accounting-preview]')).find(b=>!b.disabled&&b.getClientRects().length);if(button){e.preventDefault();if(!e.repeat)button.click();}}else if(e.key==='Escape'&&view!=='home'){e.preventDefault();closeScreen();}};document.addEventListener('keydown',close);return()=>document.removeEventListener('keydown',close);},[view,journalBusy,journalDirty]);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  useEffect(()=>{setMessage("");},[view]);
  useEffect(()=>{if(!message)return;const timer=setTimeout(()=>setMessage(""),4000);return()=>clearTimeout(timer);},[message]);
  const [error,setError] = useState("");
  const [editing,setEditing] = useState<SavedAccount|null>(null);
  const [newCompany,setNewCompany] = useState(!initial.company);
  async function refresh(id = data.company?.id) {
    const response = await fetch(`/api/accounting/setup${id ? `?company=${encodeURIComponent(id)}` : ""}`,{cache:"no-store"});
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? "Could not reload setup");
    setData(result);
  }
  async function save(operation:string,value:unknown) {
    setBusy(true);setError("");setMessage("");
    try {
      const response = await fetch("/api/accounting/setup",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({operation,value})});
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not save changes");
      await refresh(operation === "company-create" ? result.data : data.company?.id);
      setMessage("Changes saved.");setEditing(null);setNewCompany(false);
      return true;
    } catch(e) {setError(e instanceof Error ? e.message : "Could not save changes");return false;}
    finally {setBusy(false);}
  }
  const field = (f:FormData,key:string) => String(f.get(key) ?? "").trim();
  const company = data.company;
  const canManage = data.access.manage;
  const editor = editing && <Dialog open={!!editing} onOpenChange={open => {if (!open && !busy) setEditing(null);}}><DialogContent className="tw-accounting tw-ac-edit-dialog"><DialogHeader><DialogTitle>{editing.version ? "Edit account" : "New account"}</DialogTitle><DialogDescription>Save this account to {company?.name}. Codes cannot be changed after creation.</DialogDescription></DialogHeader><form onSubmit={async e => {
    e.preventDefault(); if (!company) return;if(editing.auxiliaryMode==='shared'&&!/^\d{6}$/.test(editing.directorySource||editing.auxiliarySource||'')){setError('Choose the source GL account for the shared auxiliary list.');return;}
    const f = new FormData(e.currentTarget);
    await save("account-save",{directorySource:editing.directorySource??null,auxiliaries:f.getAll("newAuxiliaryName").map((name,i)=>({name:String(name).trim(),number:String(f.getAll("newAuxiliaryCode")[i]??'').trim()||null})).filter(a=>a.name||a.number),clientId:editing.kind==='Control'&&editing.subledger==='Customer'?editing.clientId??null:null,vendorId:editing.kind==='Control'&&editing.subledger==='Supplier / creator'?editing.vendorId??null:null,auxiliarySource:editing.auxiliaryMode==='shared'||editing.auxiliarySource?editing.auxiliarySource:null,hasAuxiliary:editing.kind==='Control'?editing.subledger==='Employee':!!editing.hasAuxiliary,companyId:company.id,code:field(f,"code"),name:field(f,"name"),nameAr:field(f,"nameAr"),parent:field(f,"parent")||null,type:field(f,"type"),normal:field(f,"normal"),kind:editing.kind,subledger:editing.kind==='Control' ? field(f,"subledger") : null,active:f.get("active")==="on",version:editing.version||null});
  }}><fieldset disabled={busy} className="tw-ac-form-grid"><label>Account code<input name="code" required pattern="[0-9]{6}" maxLength={6} defaultValue={editing.code} readOnly={!!editing.version} /></label><label>Account use<select value={editing.kind} disabled={editing.kind==='System'} onChange={e => setEditing({...editing,kind:e.target.value as SavedAccount['kind'],subledger:e.target.value==='Control'?'Customer':undefined,hasAuxiliary:false,auxiliarySource:null,auxiliaryMode:'none',directorySource:null,directoryKind:undefined,clientId:null,vendorId:null})}><option value="Group">Main account (group only)</option><option value="Posting">Account</option><option value="Control">Account with directory</option>{editing.kind==='System' && <option>System</option>}</select></label><label className="tw-ac-span">Account name<input name="name" required minLength={2} maxLength={150} defaultValue={editing.name} /></label><label className="tw-ac-span">Arabic name (optional)<input name="nameAr" dir="auto" maxLength={150} defaultValue={editing.nameAr} /></label><label className="tw-ac-span">Main account (parent group)<select name="parent" defaultValue={editing.parent??""} required={editing.kind!=='Group'}><option value="">Top-level group</option>{data.accounts.filter(a => a.kind==='Group' && a.active && !isWithin(a,editing.code,data.accounts)).map(a => <option key={a.code} value={a.code}>{a.code} — {a.name}</option>)}</select></label><label>Account type<select name="type" defaultValue={editing.type}>{['Asset','Liability','Equity','Revenue','Expense'].map(s => <option key={s}>{s}</option>)}</select></label><label>Normal balance<select name="normal" defaultValue={editing.normal}><option>Debit</option><option>Credit</option></select></label>{editing.kind==='Control' && <label className="tw-ac-span">Account directory<select name="subledger" value={editing.subledger??'Customer'} onChange={e=>setEditing({...editing,subledger:e.target.value as SavedAccount['subledger'],clientId:null,vendorId:null,hasAuxiliary:e.target.value==='Employee',auxiliarySource:null,auxiliaryMode:e.target.value==='Employee'?'own':'none'})}><option value="Customer">Third Parties · Clients</option><option value="Supplier / creator">Third Parties · Vendors / creators</option><option value="Employee">Third Parties · Staff</option></select></label>}{(editing.clientId||editing.vendorId)&&<p className="tw-ac-span">Existing dedicated Third Party: {editing.name}. This account's saved link is retained.</p>}{editing.kind==='Control'&&editing.subledger!=='Employee'&&<p className="tw-ac-span"><strong>Third-party tracking</strong> · Select a shared client/vendor in Auxiliary. Each GL retains its balance.</p>}{editing.subledger==='Employee'&&<p className="tw-ac-span">Add names in Third Parties → Staff; all Staff accounts share them.</p>}<AuxiliaryConfiguration account={editing} accounts={data.accounts} onChange={setEditing}/>{editing.hasAuxiliary&&!editing.auxiliarySource&&editing.auxiliaryMode!=='shared'&&editing.kind==='Posting'&&<AuxiliaryManager key={editing.code} draft persisted={!!data.accounts.find(a=>a.code===editing.code&&a.hasAuxiliary&&!a.auxiliarySource)} company={company!.id} account={editing} manage={canManage}/>}{editing.subledger!=='Employee'&&editing.auxiliarySource&&editing.auxiliarySource===data.accounts.find(a=>a.code===editing.code)?.auxiliarySource&&<AuxiliaryManager key={editing.auxiliarySource} company={company!.id} account={editing} manage={canManage}/>}<label className="tw-ac-check"><input type="checkbox" name="active" defaultChecked={editing.active} /> Active account</label><div className="tw-ac-form-actions"><button type="button" className="tw-ac-button" onClick={() => setEditing(null)}>Cancel</button><button className="tw-ac-button tw-ac-primary">{busy ? "Saving…" : "Save account"}</button></div></fieldset>{error && <p role="alert" className="tw-ac-error">{error}</p>}</form></DialogContent></Dialog>;
  const controls = <>
    {view==='home'?<section aria-label="Accounting welcome" style={{minHeight:"65vh",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",textAlign:"center",gap:12}}><span className="tw-ac-monogram" style={{fontSize:72,color:"var(--navy)",border:0,padding:0}} aria-hidden="true">tw<span>.</span></span><h1 style={{fontSize:22,fontWeight:600}}>TW Accounting</h1><p>Choose a workspace from the toolbar above.</p></section>:<div className="tw-ac-setup-toolbar">{selectedYear&&<span>Year {selectedYear.start_date.slice(0,4)}{selectedYear.closed?" · Closed · View only":""}</span>}{view==='company'&&data.companies.length>1&&<label>Company<select aria-label="Accounting company" value={company?.id??""} disabled={busy||journalBusy} onChange={async e => {if(journalDirty&&!window.confirm("Discard unsaved journal changes?"))return;setBusy(true);setError("");try {await refresh(e.target.value);setJournalDirty(false);setNewCompany(false);} catch(err) {setError(err instanceof Error?err.message:"Could not switch company");} finally {setBusy(false);}}}>{!company && <option value="">No company configured</option>}{data.companies.map(c => <option key={c.id} value={c.id}>{c.name} · {c.base_currency}</option>)}</select></label>}{!company&&<span>Create your first accounting company</span>}{canManage && view==='chart' && company && <button className="tw-ac-button tw-ac-primary" onClick={() => {setError("");setEditing({...emptyAccount});}}>New account</button>}<button disabled={busy||journalBusy} className="tw-ac-button" onClick={async () => {if(journalDirty&&!window.confirm("Discard unsaved journal changes and reload?"))return;setBusy(true);try {await refresh();setJournalDirty(false);setJournalEpoch(n=>n+1);setError("");setMessage("Reloaded saved accounting data.");} catch(e) {setError(e instanceof Error?e.message:"Reload failed");} finally {setBusy(false);}}}>Reload</button><button type="button" className="tw-ac-icon-button" style={{color:"#b42318"}} title="Close document" aria-label="Close screen" disabled={busy||journalBusy} onClick={closeScreen}><X size={20} aria-hidden="true"/></button></div>}

    {message && <p role="status" className="tw-ac-success">{message}</p>}{error && !editing && <p role="alert" className="tw-ac-error">{error}</p>}
    {company&&view==='pl-closing'&&<PLClosingDesk setup={data} onDraft={draft=>{setClosingDraft(draft);setJournalEpoch(n=>n+1);setCurrentView('journals');}}/>}
    {company && view==='receipts' && <SettlementDesk key={`${company.id}-receipt-${journalEpoch}`} setup={transactionData} kind="receipt" autoOpen={cashNew} onBusyChange={setJournalBusy}/>}
    {company && view==='payments' && <SettlementDesk key={`${company.id}-payment-${journalEpoch}`} setup={transactionData} kind="payment" autoOpen={cashNew} onBusyChange={setJournalBusy}/>}
    {company && (view==='customer-advances'||view==='vendor-advances') && <SettlementDesk key={`${company.id}-${view}-${journalEpoch}`} setup={transactionData} kind={view==='customer-advances'?'receipt':'payment'} advanceOnly onBusyChange={setJournalBusy}/>}
    {company && view==='payment-preparation' && <SettlementDesk key={`${company.id}-preparations-${journalEpoch}`} setup={transactionData} kind="payment" preparations onBusyChange={setJournalBusy}/>}
    {company && view==='cheques' && <ChequeRegister company={company.id} onPayment={()=>setView('payments')}/>}
    {company && view==='costs' && <CostInvoiceDesk key={`${company.id}-${journalEpoch}`} setup={transactionData} onBusyChange={setJournalBusy}/>}
    {company && view==='expense-vendors' && <ExpenseVendorsDesk setup={data} onSaved={()=>refresh()} onBusyChange={setJournalBusy}/>}
    {company && (view==='parties'||view==='vendors') && <PartyAccountsDesk key={`${company.id}:${view}`} initialKind={view==='vendors'?'vendor':'client'} setup={data} onBusyChange={setJournalBusy} onSaved={()=>refresh()}/>}
    {company && view==='staff' && <StaffDesk key={`${company.id}-${journalEpoch}`} setup={data} onBusyChange={setJournalBusy} onOpenAccount={account=>{setError('');setEditing(account);}}/>}
    {company && (view==='approvals'||view==='transaction-locks'||view==='approval-policy') && <TransactionControls key={`${company.id}-${view}`} setup={data} mode={view} onBusyChange={setJournalBusy} onSaved={()=>refresh()}/>}
    {company && view==='mapping' && <MappingDesk setup={data} onBusyChange={setJournalBusy} onSaved={()=>refresh()}/>}
    {company && view==='auxiliaries' && <AuxiliaryDesk accountEditorOpen={!!editing} key={`${company.id}-${journalEpoch}`} setup={data} onBusyChange={setJournalBusy} onOpenAccount={account=>{setError('');setEditing(account);}}/>}
    {company && (view==='recurring'||view==='scheduled-reversal') && <JournalSchedules key={company.id+view} setup={data} kind={view==='recurring'?'recurring':'reversal'} onBusyChange={setJournalBusy}/>}
    {company && (view==='transfers'||view==='opening') && <JournalDesk key={company.id+view} setup={transactionData} mode="journals" workflow={view==='transfers'?'transfer':'opening'} onDirtyChange={setJournalDirty} onBusyChange={setJournalBusy}/>}
    {company && (view==='banks'||view==='reconciliation'||view==='bank-movements') && <BankDesk key={company.id+view} setup={data} mode={view} onBusyChange={setJournalBusy}/>}
    {company && view==='moves' && <AccountMoves key={`${company.id}-${journalEpoch}`} setup={data} onBusyChange={setJournalBusy}/>}
    {company && (view==='closing'||view==='audit-viewer') && <FiscalDesk key={company.id+view} setup={data} audit={view==='audit-viewer'} onBusyChange={setJournalBusy}/>}
    {company && (view==='budget-setup'||view==='budget-control'||view==='budget-reports') && <BudgetDesk key={company.id+view} setup={data} edit={view==='budget-setup'} onDirtyChange={setJournalDirty} onBusyChange={setJournalBusy}/>}
    {company && view==='monthly-accruals' && <MonthlyAccrualDesk setup={data} onBusyChange={setJournalBusy}/>}
    {company && view==='amgad' && <FinanceAssistantWorkspace key={company.id+(selectedYear?.id??'')} companyId={company.id} yearId={selectedYear?.id??null} onDraft={transactionData.access.manage?draft=>{setClosingDraft(draft);setJournalEpoch(n=>n+1);setCurrentView('journals');}:undefined}/>}
    {company && (view==='financial-statements'||view==='balance-sheet'||view==='trial') && <FinancialStatement key={company.id+view} setup={data} mode={view==='balance-sheet'?'balance':view==='trial'?'trial':'profit'}/>}
    {company && ['cash-flow','aging','vendor-aging'].includes(view) && <FinancialReports key={company.id+view} setup={data} aging={view==='aging'||view==='vendor-aging'} partyKind={view==='vendor-aging'?'vendor':'client'}/>}
    {company && view==='ledger' && <StatementDesk key={company.id+view} setup={data} preset="account" reportTitle="General Ledger" onBusyChange={setJournalBusy}/>}
    {company && ['statements','auxiliary-statements','client-statements','vendor-statements','unsettled-receivables','unsettled-payables'].includes(view) && <StatementDesk key={`${company.id}-${view}-${journalEpoch}`} setup={data} preset={view==='auxiliary-statements'?'auxiliary':view==='client-statements'?'client':view==='vendor-statements'?'vendor':view==='unsettled-receivables'?'receivables':view==='unsettled-payables'?'payables':'account'} onBusyChange={setJournalBusy}/>}
    {company && view==='invoices' && <InvoiceDesk key={`${company.id}-${journalEpoch}`} setup={transactionData} onBusyChange={setJournalBusy}/>}
    {company && ["expenses","journals","periods"].includes(view) && <JournalDesk key={`${company.id}-${view}-${journalEpoch}`} setup={transactionData} onDraftLoaded={()=>setClosingDraft(null)} initialDraft={view==='journals'?closingDraft:null} mode={view==='expenses'?'journals':view as LedgerView} expenses={view==='expenses'} onPayableExpense={()=>setView('costs')} onCashEntry={kind=>{if(journalBusy)return;if(journalDirty&&!window.confirm("Discard unsaved journal changes?"))return;setJournalDirty(false);setCashNew(true);setCurrentView(kind==='receipt'?'receipts':'payments');}} onDirtyChange={setJournalDirty} onBusyChange={setJournalBusy}/>}
    {view==='company'&&company&&<section className="tw-ac-setup-panel"><label>Working fiscal year<select aria-label="Working fiscal year" value={selectedYear?.id??''} disabled={busy||journalBusy} onChange={e=>{if(journalDirty&&!window.confirm('Discard unsaved changes and switch year?'))return;setYearId(e.target.value);setJournalDirty(false);setCashNew(false);setJournalEpoch(n=>n+1);}}>{data.years.map(y=><option key={y.id} value={y.id}>{y.start_date} — {y.end_date}{y.closed?' · Closed (view only)':' · Open'}</option>)}</select></label><p>Select a closed year here to view its vouchers. Document numbers restart for each fiscal year; reopening a year keeps its existing sequence.</p></section>}
    {view==='company' && <section className="tw-ac-setup-panel"><div className="tw-ac-panel-heading"><div><h2>{newCompany ? "Create accounting company" : "Company & currencies"}</h2><p>Each company has its own saved chart and fiscal calendar.</p></div>{company && canManage && <button className="tw-ac-button" onClick={()=>setNewCompany(!newCompany)}>{newCompany ? "Back to company" : "New company"}</button>}</div>{newCompany ? <form key="new-company" onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget);const ok=await save('company-create',{name:field(f,'name'),country:field(f,'country'),currency:field(f,'currency'),start:field(f,'start')});if(ok)setView('chart');}}><fieldset className="tw-ac-form-grid" disabled={busy||!canManage}><label>Legal company name<input name="name" required minLength={2} maxLength={150}/></label><label>Country code<input name="country" placeholder="EG" required pattern="[A-Za-z]{2}" maxLength={2}/></label><label>Base currency<input name="currency" placeholder="EGP" required pattern="[A-Za-z]{3}" maxLength={3}/></label><label>First financial year starts<input name="start" type="date" required/></label><p className="tw-ac-span">Creation saves the approved starter chart and generates 12 monthly periods. Base currency and fiscal start month are fixed afterward.</p><button className="tw-ac-button tw-ac-primary">{busy?'Creating…':'Create company and chart'}</button></fieldset></form> : company && <form key={`${company.id}-${company.version}`} onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void save('company-update',{id:company.id,version:company.version,name:field(f,'name'),country_code:field(f,'country'),currencies:field(f,'currencies').split(',').map(s=>s.trim().toUpperCase()).filter(Boolean)});}}><fieldset className="tw-ac-form-grid" disabled={busy||!canManage}><label>Legal company name<input name="name" defaultValue={company.name} required maxLength={150}/></label><label>Country code<input name="country" defaultValue={company.country_code} required maxLength={2}/></label><label>Base currency<input value={company.base_currency} readOnly/></label><label>Fiscal start month<input value={new Date(Date.UTC(2026,company.fiscal_start_month-1,1)).toLocaleString('en',{month:'long',timeZone:'UTC'})} readOnly/></label><label className="tw-ac-span">Enabled currencies (comma-separated ISO codes)<input name="currencies" defaultValue={company.currencies.join(', ')} required/><small>Include the base currency. Exchange-rate posting is part of the journal stage.</small></label>{canManage && <button className="tw-ac-button tw-ac-primary">{busy?'Saving…':'Save company'}</button>}</fieldset></form>}</section>}
    {view==='years' && <section className="tw-ac-setup-panel"><h2>Financial years & periods</h2><p>Monthly calendar for {company?.name??'your company'}. Use Period controls to close or reopen posting periods.</p>{company && canManage && <form className="tw-ac-inline-form" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void save('year-create',{companyId:company.id,start:field(f,'start')});}}><label>New financial year starts<input name="start" type="date" required disabled={busy}/></label><button className="tw-ac-button tw-ac-primary" disabled={busy}>Add financial year</button></form>}{data.years.map(y=><details key={y.id} open className="tw-ac-year"><summary>{y.start_date} — {y.end_date}<span>12 monthly periods</span></summary><table><thead><tr><th>Period</th><th>Start date</th><th>End date</th></tr></thead><tbody>{data.periods.filter(p=>p.year_id===y.id).map(p=><tr key={p.id}><td>{String(p.period_number).padStart(2,'0')}</td><td>{p.start_date}</td><td>{p.end_date}</td></tr>)}</tbody></table></details>)}{!data.years.length && <p>No financial years configured.</p>}</section>}
    {view==='users' && data.access.admin && <section className="tw-ac-setup-panel"><h2>User module access</h2><p>One assigned module opens directly after login. Users with both modules get a choice. Accounting permissions apply to all company books in this Thinkway workspace.</p><p>Administrators retain both modules to prevent lockout. Existing operational permissions still apply inside TW Media.</p><div className="tw-ac-users">{data.users.map(u=><form key={`${u.id}-${u.version}`} onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void save('module-save',{profileId:u.id,version:u.version,media:f.get('media')==='on',accountingRole:field(f,'accounting')});}}><fieldset disabled={busy||u.locked}><div><strong>{u.full_name||u.email}</strong><small>{u.email} · {u.role.replaceAll('_',' ')}</small></div><label className="tw-ac-check"><input name="media" type="checkbox" defaultChecked={u.media}/> TW Media</label><label>TW Accounting<select name="accounting" defaultValue={u.accounting_role}><option value="none">Hidden / no access</option><option value="read">View only</option><option value="manage">Manage accounting</option></select></label>{u.locked ? <span>Administrator</span> : <button className="tw-ac-button">Save access</button>}</fieldset></form>)}</div></section>}
  </>;
  return <><AccountingWorkspace key={company?.id??"unconfigured"} accounts={data.accounts} companyId={company?.id} companyName={company?.name??"Accounting setup"} controls={controls} sectionTitle={accountingNavigation.find(item=>item.view===view)?.en??'Accounting'} activeView={view} canAdmin={data.access.admin} onNavigate={v=>{setCashNew(false);setView(v as View);}} showChart={view==='chart'} canMedia={data.access.media} onEdit={canManage ? account=>{setError("");setEditing(account as SavedAccount);} : undefined}/>    {editor}
    <Dialog open={searchOpen} onOpenChange={setSearchOpen}>
      <DialogContent className="tw-sb !block max-w-sm">
        <DialogHeader><DialogTitle>Global Search</DialogTitle><DialogDescription>Find pages and records you have access to.</DialogDescription></DialogHeader>
        <div className="flex max-h-[60vh] flex-col pt-2">
          <SidebarNavigationContent searchOnly focusRequest={searchOpen ? 1 : 0} handleResult={navigateSearchResult}
            onClose={() => setSearchOpen(false)} onNavigate={() => setSearchOpen(false)} />
        </div>
      </DialogContent>
    </Dialog>
  </>;
}

