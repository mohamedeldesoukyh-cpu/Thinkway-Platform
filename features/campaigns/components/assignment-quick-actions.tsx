import { useState, useTransition } from "react";
import { toast } from "sonner";
import { SparklesIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import type { AssignmentHierarchy } from "@/features/campaigns/types/assignment-hierarchy";
import { bulkSetPlannedDate } from "@/features/campaigns/actions/planned-posting-date";
import { bulkRecordLiveDateAction } from "@/features/campaigns/actions/assignment-deliverable-actions";

export function AssignmentQuickActions({ campaignId, hierarchy, selectedIds, onCommand, onSaved }: {
  campaignId: string; hierarchy: AssignmentHierarchy; selectedIds: string[];
  onCommand: (action: string) => void; onSaved: () => void;
}) {
  const [mode, setMode] = useState<"live" | "planned">("live");
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<string[]>([]);
  const [date, setDate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const allIds = hierarchy.groups.map(group => group.line.id);
  return <>
    <DropdownMenu><DropdownMenuTrigger asChild>
      <Button size="sm" variant="outline" title="Quick actions" aria-label="Quick actions" style={{ width: 30, height: 30, padding: 0, color: "#087f5b", borderColor: "#a7e0cb", background: "#ecfdf5" }} disabled={!allIds.length}>
        <SparklesIcon className="size-4" style={{ stroke: "#087f5b" }} aria-hidden />
      </Button>
    </DropdownMenuTrigger><DropdownMenuContent align="end">
      <DropdownMenuItem onSelect={() => { setMode("live"); setScope(selectedIds.length ? [...selectedIds] : allIds); setDate(""); setError(null); setOpen(true); }}>Mark pending live · {selectedIds.length ? `${selectedIds.length} selected` : "whole campaign"}</DropdownMenuItem>
      <DropdownMenuItem onSelect={() => { setMode("planned"); setScope(selectedIds.length ? [...selectedIds] : allIds); setDate(""); setError(null); setOpen(true); }}>Set planned date · {selectedIds.length ? `${selectedIds.length} selected` : "whole campaign"}</DropdownMenuItem>
      <DropdownMenuItem disabled={!selectedIds.length} onSelect={() => onCommand("pricing")}>Bulk pricing · selected assignments</DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem onSelect={() => onCommand("select")}>Select all assignments</DropdownMenuItem>
      <DropdownMenuItem disabled={!selectedIds.length} onSelect={() => onCommand("clear")}>Clear selection</DropdownMenuItem>
      <DropdownMenuItem onSelect={() => onCommand("expand")}>Expand all assignments</DropdownMenuItem>
      <DropdownMenuItem onSelect={() => onCommand("collapse")}>Collapse all assignments</DropdownMenuItem>
    </DropdownMenuContent></DropdownMenu>
    <Dialog open={open} onOpenChange={value => { if (!pending) setOpen(value); }}><DialogContent className="sm:max-w-md">
      <DialogHeader><DialogTitle>{mode === "planned" ? "Set planned date" : "Mark pending assignments live"}</DialogTitle><DialogDescription>
        {mode === "planned" ? `Fill empty planned dates across ${scope.length} assignments. Dates already entered stay unchanged.` : `Apply one actual date across ${scope.length} assignments. Only missing live dates are filled; existing live and publication dates stay unchanged. No publication is created.`}
      </DialogDescription></DialogHeader>
      <form className="space-y-4" onSubmit={event => { event.preventDefault(); startTransition(async () => {
        try {
          const result = mode === "planned" ? await bulkSetPlannedDate({ campaignId, lineIds: scope, plannedDate: date }) : await bulkRecordLiveDateAction({ campaignId, lineIds: scope, liveDate: date });
          if (!result.ok) { setError(result.message ?? "Could not save dates."); return; }
          toast.success(result.message); setOpen(false); onSaved();
        } catch { setError("Could not save dates. Please try again."); }
      }); }}>
        <label className="block space-y-2 text-sm">{mode === "planned" ? "Planned date" : "Actual live date"}<Input type="date" aria-label={mode === "planned" ? "Planned date" : "Actual live date"} required value={date} max={mode === "live" ? new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" }) : undefined} onChange={event => setDate(event.target.value)} disabled={pending}/></label>
        <p className="text-xs text-muted-foreground">{mode === "planned" ? "Planning does not mark work live or change revenue, costs, or publication dates. Issued client IOs keep their saved schedule." : "Confirm only work that actually went live. This recognizes the assignment revenue and matching cost; payment status remains separate."}</p>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={pending} onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" disabled={pending || !date}>{pending ? "Saving…" : mode === "planned" ? "Fill empty planned dates" : "Confirm pending live"}</Button></div>
      </form>
    </DialogContent></Dialog>
  </>;
}


