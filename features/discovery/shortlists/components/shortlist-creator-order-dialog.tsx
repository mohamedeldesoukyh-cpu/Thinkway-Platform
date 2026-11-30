"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDownIcon, ArrowUpIcon, GripVerticalIcon, ListOrderedIcon } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { resolveCreatorTierFromUnified } from "@/lib/creators/creator-tier";
import { moveCreator } from "@/lib/quotations/quotation-creator-order";
import { QuotationTemplatePhotoEditor } from "@/features/quotations/components/quotation-template-photo-editor";
import { creatorProfileSourceFromUnified } from "@/lib/creators/creator-profile-source";
import { creatorAvatarBrowserDisplayUrl } from "@/lib/performance/creator-avatar";
import { setShortlistTemplatePhoto, setShortlistCreatorOrder } from "../actions";
import { orderShortlistCreators, tierOrderShortlistCreators } from "../shortlist-creator-order";
import type { ShortlistCreatorItem } from "../types";
import styles from "@/features/discovery/document-preview/creator-dialog.module.css";

export function ShortlistCreatorOrderDialog({ shortlistId, items }: { shortlistId: string; items: ShortlistCreatorItem[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState(items);
  const [tab, setTab] = useState("creators");
  const [favorites, setFavorites] = useState<string[]>([]);
  const [originalFavorites, setOriginalFavorites] = useState<string[]>([]);
  const [originalOrder, setOriginalOrder] = useState<string[]>([]);
  const [restoreOrder, setRestoreOrder] = useState(false);
  const [dragged, setDragged] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [savingOrder, startTransition] = useTransition();
  const [photoBusy, setPhotoBusy] = useState(false);
  const pending = savingOrder || photoBusy;
  const [announcement, setAnnouncement] = useState("");
  const visibleRows = tab === "favorites" ? favorites.flatMap(id => rows.filter(row => row.item_id === id)) : rows;
  function move(from: number, to: number) {
    if (pending || to < 0 || to >= visibleRows.length) return;
    if (tab === "favorites") setFavorites(current => moveCreator(current, from, to));
    else { setRows(current => moveCreator(current, from, to)); setRestoreOrder(false); }
    setAnnouncement("Creator moved to position " + (to + 1));
  }
  return <Dialog open={open} onOpenChange={value => { if (pending) return; if (value) { setRows(items); setOriginalOrder(items.map(item => item.item_id)); const ranked = items.filter(item => item.recommendationRank).sort((a,b) => a.recommendationRank! - b.recommendationRank!).map(item => item.item_id); setFavorites(ranked); setOriginalFavorites(ranked); setRestoreOrder(false); setTab("creators"); setDragged(null); setError(""); } setOpen(value); }}>
    <DialogTrigger asChild><button type="button" className="tw-b sm"><ListOrderedIcon className="size-4" />Order creator &amp; Fav.</button></DialogTrigger>
    <DialogContent className={styles.dialog}>
      <Tabs value={tab} onValueChange={value => { setTab(value); setDragged(null); }} className="flex min-h-0 flex-1 flex-col gap-0">
      <div className={styles.header}>
        <DialogTitle className={styles.title}>Order creator &amp; Fav.</DialogTitle>
        <DialogDescription className={styles.subtitle}>{tab === "favorites" ? "Drag favorites or use the arrows to change their recommendation ranks. Save applies both tabs to the shortlist, client workspace and reports. Custom creator order stays unchanged." : "Drag creators or use the arrows. Save applies both tabs to the shortlist, client workspace and reports. Use Favorites to change starred recommendation ranks. Photos are applied separately."}</DialogDescription>
        <TabsList className="my-3" aria-label="Order type"><TabsTrigger value="creators" disabled={pending}>Creators ({rows.length})</TabsTrigger><TabsTrigger value="favorites" disabled={pending}>Favorites ({favorites.length})</TabsTrigger></TabsList>
        {tab === "creators" && <div><button type="button" className={styles.button} disabled={pending} onClick={() => { setRows(tierOrderShortlistCreators(rows)); setRestoreOrder(false); setAnnouncement("Sorted by tier, highest first, then followers."); }}>Sort by tier · highest first</button></div>}
      </div>
      <div className="sr-only" role="status">{announcement}</div>
      <TabsContent key={tab} value={tab} className={styles.body}>
      {visibleRows.length === 0 && <p className="p-4 text-sm text-slate-600">No favorites yet. Star creators in the shortlist to rank them here.</p>}
      <ol className={styles.rows}>{visibleRows.map((item, index) => {
        const name = item.creator?.display_name || "Unnamed creator";
        const profile = item.creator ? creatorProfileSourceFromUnified(item.creator) : null;
        const tier = item.creator ? resolveCreatorTierFromUnified(item.creator) : "Unknown";
        return <li key={item.item_id} className={styles.row} onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); if (dragged !== null) move(dragged, index); setDragged(null); }}>
          <span className={styles.position}>{index + 1}</span>
          <button type="button" className={styles.grip} draggable={!pending} disabled={pending} aria-label={"Reorder " + name + ". Use Alt and arrow keys."} onDragStart={() => setDragged(index)} onDragEnd={() => setDragged(null)} onKeyDown={event => { if (event.altKey && ["ArrowUp","ArrowDown"].includes(event.key)) { event.preventDefault(); move(index, index + (event.key === "ArrowUp" ? -1 : 1)); } }}><GripVerticalIcon className="size-4" /></button>
          <QuotationTemplatePhotoEditor quotationId={shortlistId} itemId={item.item_id} name={name} optionCount={1}
            documentLabel="shortlist" detailLabel={`${tier}${favorites.includes(item.item_id) ? ` · ★ Recommended ${favorites.indexOf(item.item_id) + 1}` : ""}`}
            original={creatorAvatarBrowserDisplayUrl(profile?.avatarUrl, null)} current={item.templatePhoto}
            savePhoto={setShortlistTemplatePhoto} disabled={pending} onBusy={setPhotoBusy}
            onApplied={photo => { setRows(current => current.map(row => row.item_id === item.item_id ? {...row,templatePhoto:photo ?? undefined} : row)); router.refresh(); }}
            controls={<div className={styles.orderActions}><button type="button" className={styles.button} disabled={pending || index === 0} aria-label={"Move " + name + " up"} onClick={() => move(index,index-1)}><ArrowUpIcon className="size-4" /></button><button type="button" className={styles.button} disabled={pending || index === visibleRows.length-1} aria-label={"Move " + name + " down"} onClick={() => move(index,index+1)}><ArrowDownIcon className="size-4" /></button></div>} />
        </li>;
      })}</ol></TabsContent>
      {error && <p role="alert" className="px-5 text-sm text-red-600">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2 border-t p-3">{tab === "creators" && <button type="button" className={styles.button} disabled={pending} onClick={() => { setRows(orderShortlistCreators(rows.map(item => ({ ...item, recommendationRank: favorites.includes(item.item_id) ? favorites.indexOf(item.item_id) + 1 : undefined })))); setRestoreOrder(true); setAnnouncement("Recommendation order restored. Save to apply."); }}>Restore recommendation order</button>}<button type="button" className={styles.button} disabled={pending} onClick={() => setOpen(false)}>Cancel</button><button type="button" className="tw-b pri" disabled={pending} onClick={() => startTransition(async () => { try { const order = rows.map(item => item.item_id); const result = await setShortlistCreatorOrder(shortlistId, restoreOrder ? [] : order.some((id, index) => id !== originalOrder[index]) ? order : null, favorites.some((id, index) => id !== originalFavorites[index]) ? { order: favorites, expected: originalFavorites } : undefined); if (!result.ok) { setError(result.message); return; } setOpen(false); router.refresh(); } catch { setError("Unable to save order. Please try again."); } })}>{pending ? "Saving…" : "Save order"}</button></div>
      </Tabs>
    </DialogContent>
  </Dialog>;
}
