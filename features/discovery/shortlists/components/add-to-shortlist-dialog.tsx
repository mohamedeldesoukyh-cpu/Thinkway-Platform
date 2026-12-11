import dynamic from "next/dynamic";

export type { ShortlistOption } from "./add-to-shortlist-dialog-content";

export const AddToShortlistDialog = dynamic(
  () => import("./add-to-shortlist-dialog-content").then((module) => module.AddToShortlistDialog),
  { ssr: false },
);
