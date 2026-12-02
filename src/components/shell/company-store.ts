"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

interface CompanyState {
  companyId: number | null;
  setCompanyId: (id: number | null) => void;
}

export const useCompanyStore = create<CompanyState>()(
  persist(
    (set) => ({
      companyId: null,
      setCompanyId: (companyId) => set({ companyId }),
    }),
    { name: "awx-migrator.companyId", skipHydration: true },
  ),
);

export function useCompany() {
  const companyId = useCompanyStore((s) => s.companyId);
  const setCompanyId = useCompanyStore((s) => s.setCompanyId);
  return { companyId, setCompanyId };
}
