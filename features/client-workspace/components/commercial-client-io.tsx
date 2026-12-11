"use client";
import {formatDocumentNumberForDisplay} from "@/lib/documents/format-document-number";

import { WorkspaceDocumentPreview } from "./workspace-document-preview";
import type { CommercialIoSnapshot } from "../types";
import { useCallback, useEffect, useState } from "react";
import { CommercialReveal, CommercialViewIcon } from "./commercial-motion";

type Io = {id:string;number:string|null;status:string;approved:boolean;canApprove:boolean;available:boolean};
export function CommercialClientIo({token,initial}:{token:string;initial?:CommercialIoSnapshot}) {

  const [previewOpen,setPreviewOpen]=useState(false);
  const href=`/api/review/client-io?sign=${encodeURIComponent(token)}`;
  const [io,setIo]=useState<Io|null>(initial?.io ?? null);
  const [loading,setLoading]=useState(!initial);
  const [message,setMessage]=useState(initial?.message ?? "");
  const [error,setError]=useState("");

  const reload=useCallback(async()=>{
    try {
      const response=await fetch(`${href}&format=status`,{cache:"no-store"});
      const data=await response.json();
      if(!response.ok) throw Error(data.error || "Could not load Client IO.");
      setIo(data.io);setMessage(data.message);setError("");

    } catch(e) {setError(e instanceof Error ? e.message : "Could not load Client IO.");}
    finally {setLoading(false);}
  },[href]);
  useEffect(()=>{if(!initial) void reload();const onFocus=()=>{void reload();};window.addEventListener("focus",onFocus);return()=>window.removeEventListener("focus",onFocus);},[reload,initial]);
  return <CommercialReveal className="cm-doc">
    <p className="ck">Client IO</p><h2>{formatDocumentNumberForDisplay(io?.number) || "Client insertion order"}</h2>
    <span className={`cm-pill ${io?.approved ? "success" : !loading && io?.canApprove ? "warn" : "info"}`} role="status">{loading ? "Loading…" : io?.approved ? "Approved" : io?.canApprove ? "Awaiting your approval" : io ? "Current document" : "Not available yet"}</span>
    <p className="note">{loading ? "Loading Client IO…" : io ? io.approved ? "IO approved. View and download the current Client IO from the campaign." : !io.available ? "Client IO unavailable — please contact Thinkway." : io.canApprove ? "Awaiting your approval. View the Client IO before approving." : "Current Client IO — approval becomes available once sent with an active approval link." : message}</p>
    <div className="sumbar-cta" style={{marginTop:12}}>
      {io?.available ? <><button type="button" className="btn sec cm-icon" aria-label="Preview Client IO" title="Preview Client IO" onClick={()=>setPreviewOpen(true)}><CommercialViewIcon /></button><a className="btn pri" href={`${href}&ioId=${encodeURIComponent(io.id)}&source=current`}>Download PDF</a></> : <><button className="btn sec cm-icon" aria-label="View Client IO" title="View Client IO" disabled><CommercialViewIcon /></button><button className="btn pri" disabled>Download PDF</button></>}
      {io?.canApprove && !io.approved && <a className="btn sec" href={`/io-approval/client?sign=${encodeURIComponent(token)}&io=${encodeURIComponent(io.id)}`} target="_blank" rel="noopener noreferrer">Review &amp; sign Client IO</a>}
    </div>
    {io?.available && ["sent","under_client_review","approved"].includes(io.status) && <p className="note"><a href={`${href}&ioId=${encodeURIComponent(io.id)}&view=1&format=html`} target="_blank" rel="noopener noreferrer">View saved {io.approved ? "approved" : "issued"} IO</a>{" · "}<a href={`${href}&ioId=${encodeURIComponent(io.id)}`}>Download saved {io.approved ? "approved" : "issued"} IO</a></p>}
    {error && <p role="alert" className="sumbar-msg">{error} <button type="button" className="btn sec" onClick={()=>void reload()}>Retry</button></p>}
  {io && <WorkspaceDocumentPreview open={previewOpen} onOpenChange={setPreviewOpen} title="Client IO preview" url={`${href}&ioId=${encodeURIComponent(io.id)}&source=current&view=1&format=html`} />}
  </CommercialReveal>;
}
