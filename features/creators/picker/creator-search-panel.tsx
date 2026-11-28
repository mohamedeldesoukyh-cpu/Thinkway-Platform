"use client";

import { CreatorActivitySelect } from "./creator-activity-select";
import type { CreatorActivityFilter } from "@/lib/creators/production-filter";
import { useRef } from "react";
import { SearchIcon, XIcon } from "lucide-react";

import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

import { DEFAULT_PLATFORM_OPTIONS } from "./creator-selection-types";

type Props = {
  enrichmentFilter?: CreatorActivityFilter;
  onEnrichmentFilterChange?: (value: CreatorActivityFilter) => void;
  search: string;
  onSearchChange: (value: string) => void;
  platform: string;
  onPlatformChange: (value: string) => void;
  platformOptions?: Array<{ value: string; label: string }>;
  searchPlaceholder?: string;
  autoFocus?: boolean;
  className?: string;
  children?: React.ReactNode;
  /** Panel sidebar layout matching add-creators mockup. */
  variant?: "default" | "panel";
};

export function CreatorSearchPanel({
  enrichmentFilter,
  onEnrichmentFilterChange,
  search,
  onSearchChange,
  platform,
  onPlatformChange,
  platformOptions = [...DEFAULT_PLATFORM_OPTIONS],
  searchPlaceholder = "Search by name or handle",
  autoFocus,
  className,
  children,
  variant = "default",
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const clearButton = search ? <button type="button" aria-label="Clear creator search" title="Clear search"
    className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground"
    style={{ width: 28, height: 28, display: "grid", placeItems: "center" }}
    onClick={() => { onSearchChange(""); inputRef.current?.focus(); }}><XIcon className="size-4" aria-hidden /></button> : null;
  if (variant === "panel") {
    return (
      <div
        className={cn(
          "cc-search flex shrink-0 items-center gap-2 border-b border-[#e2e8f0] bg-white px-4 py-3.5",
          className
        )}
      >
        <div className="relative min-w-0 flex-1">
          <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground/80" />
          <input
            ref={inputRef}
            style={{ paddingRight: 38 }}
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder={searchPlaceholder}
            autoFocus={autoFocus}
            className="h-9 w-full rounded-lg border border-[#e2e8f0] bg-white py-0 pr-2.5 pl-[34px] text-[13px] text-[#0f172a] outline-none transition-[border-color,box-shadow] placeholder:text-[#94a3b8] focus:border-[#2563eb] focus:shadow-[0_0_0_3px_rgba(37,99,235,0.08)]"
          />
          {clearButton}
        </div>
        <Select value={platform} onValueChange={onPlatformChange}>
          <SelectTrigger className="h-9 min-w-[128px] rounded-lg border-[#e2e8f0] px-2.5 text-xs text-[#475569] shadow-none focus:border-[#2563eb]">
            <SelectValue placeholder="Platform" />
          </SelectTrigger>
          <SelectContent>
            {platformOptions.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {onEnrichmentFilterChange ? <CreatorActivitySelect value={enrichmentFilter} onChange={onEnrichmentFilterChange} /> : null}
        {children}
      </div>
    );
  }

  return (
    <div className={cn("flex flex-col gap-2 sm:flex-row", className)}>
      <div className="relative flex-1">
        <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          ref={inputRef}
          style={{ paddingRight: 38 }}
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder={searchPlaceholder}
          className="pl-9"
          autoFocus={autoFocus}
        />
        {clearButton}
      </div>
      <Select value={platform} onValueChange={onPlatformChange}>
        <SelectTrigger className="sm:w-44">
          <SelectValue placeholder="Platform" />
        </SelectTrigger>
        <SelectContent>
          {platformOptions.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {onEnrichmentFilterChange ? <CreatorActivitySelect value={enrichmentFilter} onChange={onEnrichmentFilterChange} /> : null}
        {children}
    </div>
  );
}
