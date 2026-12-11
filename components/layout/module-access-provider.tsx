"use client";

import { createContext, useContext } from "react";
import { NO_MODULES, type ModuleAccess } from "@/lib/auth/module-access";
import type { SearchItem } from "@/lib/search/navigation";

const ModulesContext = createContext<ModuleAccess>(NO_MODULES);
const SearchContext = createContext<{ items: SearchItem[]; actorId: string } | null>(null);

export function ModuleAccessProvider({ value, search, children }: {
  value: ModuleAccess;
  search?: { items: SearchItem[]; actorId: string };
  children: React.ReactNode;
}) {
  return <ModulesContext.Provider value={value}>
    <SearchContext.Provider value={search ?? null}>{children}</SearchContext.Provider>
  </ModulesContext.Provider>;
}
export function useModuleAccess() { return useContext(ModulesContext); }
export function useNavigationSearch() { return useContext(SearchContext); }
