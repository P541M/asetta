import { createContext, useContext } from "react";
import type { DashboardData } from "../types/dashboard";

/**
 * The open semester's data, or null while it loads. DashboardLayout provides it, above the pages,
 * so going to Settings and back keeps the listeners and what they have read.
 */
const DashboardDataContext = createContext<DashboardData | null>(null);

export const DashboardDataProvider = DashboardDataContext.Provider;

export const useDashboardData = () => useContext(DashboardDataContext);
