"use client";
import { ListChecks, CalendarDays, Download } from 'lucide-react';
import { paymentCurrencyRate } from "./payment-plan";
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { COMMERCIAL_CURRENCIES } from '@/lib/commercial/fx-aggregation';
import { toast } from 'sonner';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { OperationalFloatingActionBar } from '@/components/workspace/operational-floating-action-bar';
import { DecimalInput } from './decimal-input';
import { paymentAllocation } from './allocations';
import { PaymentRegister } from './payment-register';
import { PaymentLedger } from './payment-ledger';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { loadCreatorPayments, recordCreatorPayments, exportCreatorPayments, downloadCreatorPaymentBatch, confirmCreatorPayment } from './actions';
import { CREATOR_BANK_SAVED, applySavedCreatorBank, type CreatorBankSaved } from './bank-sync';
import { AaibBankEditor } from './bank-editor';
import { downloadFile } from './download-file';
import { calculatePayment, money, type PaymentRow, type PaymentDraft, type PaymentBatch } from './model';
import { PAYMENT_FILENAME, type ExportSettings } from './aaib';
import { defaultPaymentDraft as defaultDraft, changedPaymentPlans } from './payment-plan';
import purposes from './purpose-codes.json';
import { CampaignWorkspaceFrame, type WorkspaceSummaryStat } from '@/features/campaigns/components/aurora/campaign-workspace-frame';
import '@/app/styles/creator-payments.css';
import '@/app/styles/creator-payments-redesign.css';
import { PaymentMoney } from './planning-row';
import { BalanceSummary } from './balance-summary';
import { PendingPaymentButton } from './pending-payment-button';
import { ExportSelection } from './export-selection';
const fmt = (n: number, c: string) => `${Number.isFinite(n) ? new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n) : '—'} ${c}`;
const inputClass = 'h-9 rounded-md border bg-background px-2 text-sm';
function PaymentLoading() {
    return <div className="cp-panel cp-loading" aria-busy="true">
        <div className="cp-panel-head"><span className="cp-loading-spinner" aria-hidden="true"/><div role="status" aria-live="polite"><h2>Loading creator payments</h2><p>Fetching creator fees, VAT and payment balances. Please wait…</p></div></div>
        <div className="cp-loading-track" role="progressbar" aria-label="Loading creator payments"><span/></div>
        <div aria-hidden="true"><div className="cp-summary">{['Agreed fees', 'VAT', 'Total creator fees', 'Paid', 'Outstanding'].map(label => <div key={label}><span>{label}</span><i className="cp-loading-placeholder"/></div>)}</div>
        <div className="cp-loading-rows">{[0, 1, 2].map(row => <div className="cp-loading-row" key={row}><i className="cp-loading-placeholder cp-loading-avatar"/><i className="cp-loading-placeholder"/><i className="cp-loading-placeholder"/><i className="cp-loading-placeholder"/></div>)}</div></div>
    </div>;
}
function Totals({ rows, drafts, selected = false, floating = false, tools }: {
    rows: PaymentRow[];
    drafts: Record<string, PaymentDraft>;
    selected?: boolean;
    floating?: boolean;
    tools?: ReactNode;
}) {
    const totals = new Map<string, {
        fee: number;
        vat: number;
        total: number;
        paid: number;
        outstanding: number;
        remaining: number;
        earned: number;
        advance: number;
    }>();
    const payments = new Map<string, number>();
    for (const row of rows) {
        const draft = drafts[row.assignmentId] ?? defaultDraft(row);
        const c = calculatePayment(row, draft);
        const t = totals.get(row.currency) ?? { fee: 0, vat: 0, total: 0, paid: 0, outstanding: 0, remaining: 0, earned: 0, advance: 0 };
        const allocation = paymentAllocation(row);
        t.earned += allocation.earned; t.advance += allocation.advance;
        t.fee += c.fee;
        t.vat += c.vatAmount;
        t.total += c.total;
        t.paid += row.paid;
        t.outstanding += allocation.remaining;
        t.remaining += c.remaining;
        totals.set(row.currency, t);
        payments.set(draft.currency, (payments.get(draft.currency) ?? 0) + (Number.isFinite(c.payNow) ? c.payNow : 0));
    }
    const metrics: { key: keyof NonNullable<ReturnType<typeof totals.get>>; label: string; tone?: WorkspaceSummaryStat['tone'] }[] = [
        { key: 'fee', label: 'Agreed fees', tone: 'blue' },
        { key: 'vat', label: 'VAT' },
        { key: 'total', label: 'Total creator fees' },
        { key: 'paid', label: 'Paid', tone: 'pos' },
        { key: 'outstanding', label: 'Remaining to pay', tone: 'amber' },
        { key: 'earned', label: 'Actual / earned' },
        { key: 'advance', label: 'Advance', tone: 'amber' },
        ...(selected ? [{ key: 'remaining' as const, label: 'Remaining after payment' }] : []),
    ];
    const stats: WorkspaceSummaryStat[] = metrics.map(metric => ({
        key: metric.key, label: metric.label, tone: metric.tone,
        value: totals.size ? <div className="space-y-1">{[...totals].map(([currency, total]) => <div key={currency}>{currency} {fmt(money(total[metric.key]), currency).replace(' '+currency, '')}</div>)}</div> : '—',
    }));
    if (selected) stats.push({ key: 'pay-now', label: 'Pay now', tone: 'blue', value: <div className="space-y-1">{[...payments].map(([currency, value]) => <div key={currency}>{fmt(money(value),currency)}</div>)}</div> });
    if (floating) return <div className="tw-selbar-sum">{stats.filter(stat => ["fee", "vat", "total", "pay-now", "remaining"].includes(stat.key)).map(stat => <span key={stat.key} className="tw-selbar-metric"><i>{stat.label}</i><b className={stat.key === "pay-now" ? "g" : undefined}>{stat.value}</b></span>)}</div>;
    if (!selected) return <section className="card tot" aria-label="Creator payment totals">
      <div className="cp-summary-heading"><h2>Creator payment totals</h2>{tools}</div>
      {[...totals].map(([currency,total])=><section className="ccy" key={currency} aria-label={`Totals in ${currency}`}><header className="ccy__h"><b>{currency}</b><span>{new Set(rows.filter(row=>row.currency===currency).map(row=>row.creatorId)).size} creators · {rows.filter(row=>row.currency===currency).length} payment lines</span></header><div className="ccy__g">{(['total','paid','outstanding','fee','vat','earned','advance'] as const).map(key=><div key={key} className={`fig ${['total','paid','outstanding'].includes(key)?'fig--lead':''} ${key==='paid'?'fig--paid':key==='outstanding'?'fig--rem':''}`}>{key==='outstanding'?<BalanceSummary rows={rows}><u>Remaining to pay</u><b><PaymentMoney value={money(total[key])} currency={currency}/></b></BalanceSummary>:<><u>{metrics.find(metric=>metric.key===key)?.label}</u><b><PaymentMoney value={money(total[key])} currency={currency}/></b></>}</div>)}</div></section>)}
      {!totals.size&&<p className="tot__hint">No creator payment totals yet.</p>}
      <p className="tot__hint">Totals include VAT. Pending bank exports are excluded from paid amounts.</p>
    </section>;
    return <CampaignWorkspaceFrame
        title={selected ? 'Selected creator payments' : 'Creator payment totals'}
        subtitle={selected ? `${new Set(rows.map(row => row.creatorId)).size} creators · ${rows.length} payments` : 'Agreed fees, VAT and payment balances · original currencies'}
        tools={tools}
        stats={stats}
    />;
}
export function CreatorPaymentsWorkspace({ campaignId, creatorId }: {
    campaignId?: string;
    creatorId?: string;
}) {
    const router = useRouter();
    const [canWrite, setCanWrite] = useState(false);
    const [search, setSearch] = useState('');
    const [campaignFilter, setCampaignFilter] = useState('');
    const [rows, setRows] = useState<PaymentRow[]>([]);
    const [batches, setBatches] = useState<PaymentBatch[]>([]);
    const [drafts, setDrafts] = useState<Record<string, PaymentDraft>>({});
    const [selected, setSelected] = useState<Set<string>>(new Set());
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [bankRow, setBankRow] = useState<PaymentRow | null>(null);
    const [activeTab, setActiveTab] = useState(campaignId ? 'records' : 'payments');
    const [calculatorOpen, setCalculatorOpen] = useState(false);
    const [template, setTemplate] = useState('aaib-bulk-advice');
    const [exportOpen, setExportOpen] = useState(false);
    const [resultOpen, setResultOpen] = useState<string | null>(null);
    const [reference, setReference] = useState('');
    const [outcome, setOutcome] = useState<'paid' | 'failed'>('paid');
    const [bulkPct, setBulkPct] = useState(50);
    const [bulkCurrency, setBulkCurrency] = useState('');
    const loadVersion = useRef(0);
    const activeLoads = useRef(0);
    const lastBackgroundRefresh = useRef(0);
    const requestId = useRef<string | null>(null);
    const [settings, setSettings] = useState<ExportSettings>({ debitAccount: '', date: new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()), charge: 'SHA', purpose: '', details: 'Creator campaign payment', advice: false });
    const acceptResult = useCallback((r: Awaited<ReturnType<typeof loadCreatorPayments>>, preserveDrafts = false) => { setLoading(false); if (!r.ok) {
        setError(r.message);
        return;
    } setError(''); setCanWrite(r.canWrite); setRows(r.rows); setBatches(r.batches); if (!preserveDrafts) { setDrafts({}); setSelected(new Set()); } }, []);
    const reload = useCallback(async (preserveDrafts = false) => {
        activeLoads.current++;
        const version = ++loadVersion.current;
        if (!preserveDrafts) setLoading(true);
        setError('');
        try { const result = await loadCreatorPayments({ campaignId, creatorId }); if (version === loadVersion.current) acceptResult(result, preserveDrafts); }
        catch { if (version === loadVersion.current) { setLoading(false); setError('Could not load payments. Please try Refresh again.'); } }
        finally { activeLoads.current--; }
    }, [campaignId, creatorId, acceptResult]);
    // The counter intentionally invalidates every outstanding request on cleanup.
    // eslint-disable-next-line react-hooks/set-state-in-effect, react-hooks/exhaustive-deps
    useEffect(() => { void reload(); return () => { loadVersion.current++; }; }, [reload]);
    useEffect(() => {
        const saved = (event: Event) => {
            const change = (event as CustomEvent<CreatorBankSaved>).detail;
            if (!change?.creatorId || !change.bank) return;
            // A completed save supersedes every load that started before it.
            loadVersion.current++;
            requestId.current = null;
            setLoading(false);
            setRows(current => applySavedCreatorBank(current, change));
            setBankRow(current => current?.creatorId === change.creatorId ? { ...current, bank: change.bank } : current);
            void reload(true);
        };
        const refresh = () => {
            // Focus and visibilitychange often fire together. Do not queue duplicate
            // server actions behind the active load or a just-started refresh.
            if (document.visibilityState !== 'visible' || activeLoads.current > 0 || Date.now() - lastBackgroundRefresh.current < 1500) return;
            lastBackgroundRefresh.current = Date.now();
            void reload(true);
        };
        const timer = window.setInterval(refresh, 30000);
        window.addEventListener(CREATOR_BANK_SAVED, saved);
        window.addEventListener('focus', refresh);
        const settlementSaved=(e:StorageEvent)=>{if(e.key==='thinkway-accounting-settlement')refresh();};window.addEventListener('storage',settlementSaved);
        document.addEventListener('visibilitychange', refresh);
        return () => { window.clearInterval(timer); window.removeEventListener(CREATOR_BANK_SAVED, saved); window.removeEventListener('focus', refresh);window.removeEventListener('storage',settlementSaved); document.removeEventListener('visibilitychange', refresh); };
    }, [reload]);
    function patch(row: PaymentRow, change: Partial<PaymentDraft>) { if (busy || !canWrite) return; requestId.current = null; paymentRequest.current = null; setDrafts(current => ({ ...current, [row.assignmentId]: { ...(current[row.assignmentId] ?? defaultDraft(row)), ...change } })); }
    const [registerFilter,setRegisterFilter]=useState('all');
    const changedRows = changedPaymentPlans(rows, drafts);
    useEffect(() => {
        if (!changedRows.length) return;
        const protectDrafts=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};
        window.addEventListener('beforeunload',protectDrafts);
        return ()=>window.removeEventListener('beforeunload',protectDrafts);
    }, [changedRows.length]);
    const dirtyRows = changedRows.filter(row => calculatePayment(row,drafts[row.assignmentId]).payNow > 0);
    const paymentRequest = useRef<{id:string; items:{assignmentId:string;draft:PaymentDraft}[]} | null>(null);
    function discardPlan(id?:string) {
        if(busy)return;
        paymentRequest.current=null; requestId.current=null;
        setDrafts(current=>{if(!id)return {};const next={...current};delete next[id];return next;});
    }
    async function afterSaved(savedRow?:PaymentRow) {
        if(savedRow) {
            setRows(current=>current.map(row=>row.assignmentId===savedRow.assignmentId?savedRow:row));
            setDrafts(current=>{const next={...current};delete next[savedRow.assignmentId];return next;});
            paymentRequest.current=null; requestId.current=null;
        }
        await reload(true);
    }
    async function savePlans(assignmentId?:string) {
        const toSave=assignmentId?dirtyRows.filter(row=>row.assignmentId===assignmentId):dirtyRows;
        if (!toSave.length || busy) return;
        if(paymentRequest.current && (paymentRequest.current.items.length!==toSave.length || paymentRequest.current.items.some(item=>!toSave.some(row=>row.assignmentId===item.assignmentId)))) {
            toast.error('Retry the previous payment save before saving a different line.'); return;
        }
        paymentRequest.current ??= {id:crypto.randomUUID(),items:toSave.map(row=>({assignmentId:row.assignmentId,draft:{...drafts[row.assignmentId],mode:'manual',amount:calculatePayment(row,drafts[row.assignmentId]).payNow}}))};
        const saved = paymentRequest.current.items;
        setBusy(true);
        loadVersion.current++;
        try {
            const result = await recordCreatorPayments(paymentRequest.current.id,saved);
            if (!result.ok) { toast.error(result.message); return; }
            loadVersion.current++;
            setDrafts(current => Object.fromEntries(Object.entries(current).filter(([id]) => !saved.some(item => item.assignmentId === id))));
            paymentRequest.current = null;
            toast.success('Payment recorded. History and remaining balances updated.');
            await reload(true);
        } catch { toast.error('Could not confirm the save. Your entries are kept; retrying will not duplicate the payment.'); }
        finally { setBusy(false); }
    }
    const visibleRows = rows.filter(r => (!campaignFilter || r.campaignId === campaignFilter) && `${r.creator} ${r.username ?? ""}`.toLowerCase().includes(search.toLowerCase()));
    const selectedRows = rows.filter(row => selected.has(row.assignmentId));
    const pendingAction = (className: string) => <PendingPaymentButton rows={selectedRows} busy={busy} disabled={!canWrite || changedRows.length > 0} onBusy={setBusy} onSaved={async () => { setSelected(new Set()); await afterSaved(); }} className={className}/>;
    const chosen = rows.filter(r => selected.has(r.assignmentId) && r.payable !== false);
    const oneCampaign = new Set(chosen.map(r => r.campaignId)).size === 1;
    const purposeSource = chosen.some(r => r.bank.payment_type === 'I') ? purposes.international : purposes.domestic;
    const purposeOptions = purposeSource.filter(p => chosen.every(r => (r.bank.payment_type === 'I' ? purposes.international : purposes.domestic).some(code => code.value === p.value)));
    async function exportBatch() { if (!chosen.length || !oneCampaign)
        return; setBusy(true); requestId.current ??= crypto.randomUUID(); const r = await exportCreatorPayments({ id: requestId.current, campaignId: chosen[0].campaignId, settings, rows: chosen.map(row => ({ assignmentId: row.assignmentId, draft: drafts[row.assignmentId] ?? defaultDraft(row) })) }); setBusy(false); if (!r.ok) {
        toast.error(r.message);
        return;
    } downloadFile(r.csv, PAYMENT_FILENAME, 'text/csv;charset=windows-1252'); setExportOpen(false); requestId.current = null; toast.success('Export saved. Confirm results after the bank processes it.'); await reload(); router.refresh(); }
    return <section className={`thinkway-creator-payments cp-redesign space-y-3 ${chosen.length || changedRows.length ? "creator-payments-has-selection" : ""}`} aria-label="Creator payments">
    {!loading && <div className="cp-totals-details"><Totals rows={rows} drafts={{}} tools={<Button className="thinkway-campaign-btn" variant="outline" onClick={() => void reload(true)}>Refresh</Button>}/></div>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}{loading ? <PaymentLoading/> : <>
    {!canWrite&&<p className="note note--info">Read-only access — you can review payments and balances.</p>}
    {!!changedRows.length&&activeTab!=='payments'&&<p className="note note--info">Your unsaved payment entries are kept in Payment planning.</p>}
    {!rows.length && !error && <p className="text-sm text-muted-foreground">No issued creator IOs were found for this view. Generated, sent, manually delivered, and approved IOs appear here. If an IO was just issued, use Refresh.</p>}
    <Tabs value={activeTab} onValueChange={setActiveTab} className="campaign-finance-workspace"><TabsList aria-label="Creator payment sections" className="campaign-finance-tabs cp-workflow-tabs">
      <TabsTrigger value="records" className="cp-workflow-tab"><ListChecks aria-hidden="true" size={16}/><span><strong>Payment records</strong><small>Recorded payments</small></span></TabsTrigger>
      <TabsTrigger value="payments" className="cp-workflow-tab"><CalendarDays aria-hidden="true" size={16}/><span><strong>Payment planning</strong><small>Prepare payments</small></span></TabsTrigger>
      <TabsTrigger value="export" className="cp-workflow-tab"><Download aria-hidden="true" size={16}/><span><strong>Bank history</strong><small>Previous payment files</small></span></TabsTrigger>
    </TabsList><TabsContent value="records">
    <PaymentLedger rows={rows} batches={batches} canWrite={canWrite && !busy} onExport={() => setActiveTab('export')} onSaved={afterSaved}/>
    </TabsContent><TabsContent value="payments">
    {!!rows.length && <PaymentRegister pendingAction={pendingAction("b b--sm")} busy={busy} onSave={id=>void savePlans(id)} onDiscard={discardPlan} filter={registerFilter} onFilterChange={setRegisterFilter} onSaved={afterSaved} rows={visibleRows} drafts={drafts} selected={selected} canWrite={canWrite && !busy} showCampaign={!campaignId} onPatch={patch} onBank={setBankRow} onSelect={(id, checked) => { requestId.current = null; setSelected(current => { const next = new Set(current); if (checked) next.add(id); else next.delete(id); return next; }); }} onSelectAll={(ids, checked) => { requestId.current = null; setSelected(current => { const next = new Set(current); ids.forEach(id => checked ? next.add(id) : next.delete(id)); return next; }); }} onExport={() => setActiveTab('export')} onReview={() => { requestId.current = null; setExportOpen(true); }} canReview={canWrite && chosen.length > 0 && oneCampaign} filters={<><Input aria-label="Filter creators" placeholder="Find creator…" value={search} onChange={e => setSearch(e.target.value)}/>{!campaignId && <select className={inputClass} aria-label="Filter campaigns" value={campaignFilter} onChange={e => setCampaignFilter(e.target.value)}><option value="">All campaigns</option>{[...new Map(rows.map(r => [r.campaignId, r.campaign])).entries()].map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>}</>}/>}

    </TabsContent><TabsContent value="export"><div className="creator-payment-export-panel space-y-3"><h3 className="font-semibold">Bank payment history</h3><p className="text-muted-foreground">Previous bank files remain available below. Prepare and record new payments in Accounting, then return here to see the result.</p><a className="b b--primary" target="_blank" rel="noopener" href="/accounting#payments">Open Accounting payments ↗</a></div>
    <details className="rounded-xl border p-3 cp-batch-history"><summary className="cursor-pointer font-semibold">Payment batch history ({batches.length})</summary>{batches.map(batch => <div key={batch.id} className="mt-3 space-y-2 border-t pt-3"><div className="flex items-center justify-between text-sm"><span>{batch.transfer_date} · {batch.entries.length} payments</span><Button variant="outline" size="sm" onClick={async () => { const r = await downloadCreatorPaymentBatch(batch.id); if (r.ok)
            downloadFile(r.csv, PAYMENT_FILENAME, 'text/csv;charset=utf-8');
        else
            toast.error(r.message); }}>Download same file</Button></div>{batch.entries.map(e => <div key={e.id} className="flex flex-wrap items-center justify-between gap-2 text-xs"><span>{e.creator_name} · {fmt(e.payment_amount, e.payment_currency)} · <b>{e.cleared_at ? 'Cleared record' : e.status === 'exported' ? 'Awaiting bank result' : e.revision ? 'Paid · revised record' : e.status}</b>{e.bank_reference ? ` · ${e.bank_reference}` : ''}</span>{e.status === 'exported' && <a target="_blank" rel="noopener" href="/accounting#payments">Record bank result in Accounting ↗</a>}</div>)}</div>)}</details>
    </TabsContent></Tabs>
    {!loading && !!changedRows.length && activeTab === 'payments' && !calculatorOpen && !exportOpen && <OperationalFloatingActionBar visible className="tw-selbar creator-payment-flybar"><span className="tw-selbar-n" role="status"><b>{changedRows.length}</b> unsaved payment {changedRows.length === 1 ? 'line' : 'lines'}<span className="cp-unsaved-hint">{dirtyRows.length ? 'Continue this draft in Accounting.' : 'Enter a payment amount to save.'}</span></span><span className="tw-selbar-acts"><button type="button" className="tw-selbar-btn" disabled={busy} onClick={() => discardPlan()}>Discard</button><button type="button" className="tw-selbar-btn pri" disabled={!canWrite || busy || !dirtyRows.length} onClick={() => window.open('/accounting#payments','_blank','noopener')}>Prepare in Accounting ↗</button></span></OperationalFloatingActionBar>}
    {!changedRows.length && !loading && !!selectedRows.length && activeTab === 'payments' && !calculatorOpen && !exportOpen && <OperationalFloatingActionBar visible className="tw-selbar creator-payment-flybar"><span className="tw-selbar-n"><b>{selectedRows.length}</b> payments selected<button type="button" className="tw-selbar-x" aria-label="Clear selection" onClick={() => { requestId.current = null; setSelected(new Set()); }}>×</button></span><Totals rows={selectedRows} drafts={drafts} selected floating/><span className="tw-selbar-acts"><a className="tw-selbar-btn pri" target="_blank" rel="noopener" href="/accounting#payments">Prepare in Accounting ↗</a></span></OperationalFloatingActionBar>}
    </>}
    <Dialog open={calculatorOpen} onOpenChange={setCalculatorOpen}><DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl"><DialogTitle>Selected payment calculator</DialogTitle><Totals rows={chosen} drafts={drafts} selected/><div className="flex flex-wrap items-center gap-2"><DecimalInput percentage aria-label="Apply percentage to selected creators" className="w-20"  min="0" max="100" value={bulkPct} onValueChange={value => setBulkPct(value)}/><Button variant="outline" disabled={!chosen.length} onClick={() => chosen.forEach(r => patch(r, { mode: 'percent', percent: bulkPct }))}>Apply %</Button><select aria-label="Payment currency for selected creators" className={inputClass} value={bulkCurrency} onChange={e => setBulkCurrency(e.target.value)}><option value="">Currency</option>{COMMERCIAL_CURRENCIES.map(code => <option key={code}>{code}</option>)}</select><Button variant="outline" disabled={!chosen.length || !/^[A-Z]{3}$/.test(bulkCurrency)} onClick={() => chosen.forEach(r => patch(r, { currency: bulkCurrency, rate: paymentCurrencyRate(r, bulkCurrency) }))}>Apply currency</Button></div><p className="text-xs text-muted-foreground">Percentages use total creator fees including VAT. For a different payment currency, enter each creator’s exchange rate.</p><Button onClick={() => setCalculatorOpen(false)}>Done</Button></DialogContent></Dialog>
    <Dialog open={!!bankRow} onOpenChange={open => { if (!open)
        setBankRow(null); }}><DialogContent className="creator-bank-dialog"><DialogTitle className="sr-only">Creator bank details</DialogTitle>{bankRow && <AaibBankEditor key={bankRow.creatorId} creatorId={bankRow.creatorId} row={bankRow} initial={bankRow.bank}/>}</DialogContent></Dialog>
  </section>;
}
