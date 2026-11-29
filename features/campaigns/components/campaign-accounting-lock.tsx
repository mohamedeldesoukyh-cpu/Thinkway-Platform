"use client";

import { createContext, useContext } from "react";

export const CampaignAccountingLockContext = createContext(false);
export const useCampaignAccountingLock = () => useContext(CampaignAccountingLockContext);
