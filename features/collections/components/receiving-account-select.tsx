"use client";
import { useEffect, useState, useCallback, useId } from "react";
import { loadReceivingAccounts } from "../receiving-account-actions";
import { accountMatchesCurrency, type ReceivingAccount } from "../receiving-accounts";

export function ReceivingAccountSelect({ value, onChange, currency, disabled, form, required = true, label = "Rec. Bank Acc.", purpose = "collection" }: { value: string; onChange: (id: string) => void; currency?: string; disabled?: boolean; form?: string; required?: boolean; label?: string; purpose?: "collection" | "creator" }) {
  const id = useId();
  const [accounts, setAccounts] = useState<ReceivingAccount[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    try { const result = await loadReceivingAccounts(purpose); setAccounts(result.accounts); setError(result.error ?? ""); }
    catch { setError("Receiving accounts could not be loaded. Refresh and try again."); }
    finally { setLoading(false); }
  }, [purpose]);
  useEffect(() => { const initial = window.setTimeout(() => void refresh(), 0); const focus = () => void refresh(); window.addEventListener("focus", focus); const timer = window.setInterval(focus, 60000); return () => { window.clearTimeout(initial); window.removeEventListener("focus", focus); window.clearInterval(timer); }; }, [refresh]);
  const available = accounts.filter(a => accountMatchesCurrency(a, currency));
  const missing = value && !available.some(a => a.id === value);
  return <div className="tw-f receiving-account grid min-w-0 gap-2 text-sm"><label htmlFor={id}>{label}{required ? " · required" : ""}</label>
    <select id={id} className="tw-in min-h-11 w-full rounded-md border bg-white px-3" form={form} required={required} value={value} disabled={disabled || loading || !!error} onChange={e => onChange(e.target.value)} aria-describedby={`${id}-help`}>
      <option value="">{loading ? "Loading accounts…" : "Choose receiving account"}</option>
      {missing && <option value={value} disabled>Account unavailable or currency mismatch — choose another</option>}
      {available.map(a => <option key={a.id} value={a.id}>{a.parent_auxiliary_id ? "↳ " : ""}{a.number} · {a.name}{new Set(accounts.map(a => a.company_id)).size > 1 ? ` · ${a.company_name}` : ""}</option>)}
    </select>
    <small id={`${id}-help`}>{error || (!loading && !accounts.length ? "No active auxiliaries under 112001. Add one in Accounting, then refresh." : "Banks · 112001 · refreshed automatically")}</small>
    {error && <span role="alert">{error}</span>}
    <button type="button" className="tw-b sm min-h-11 rounded-md border px-3" disabled={disabled} onClick={() => void refresh()}>Refresh accounts</button>
  </div>;
}
