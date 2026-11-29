import { useCallback, useEffect, useState } from "react";
import { API_BASE_URL, apiFetch, getAuthToken } from "../../utils/api";

export interface SupportFilters {
  organization: string;
  student: string;
  date_from: string;
  date_to: string;
}

const EMPTY_FILTERS: SupportFilters = { organization: "", student: "", date_from: "", date_to: "" };

// "Sosyal Sorumluluk Tercihleri" (Değerler Köprüsü) sekmesinin verisi.
// AdminPanel tarafından çağrılır; sekmeden çıkıp dönünce filtre/sayfa korunur.
export function useSupportPreferences(active: boolean) {
  const [supportStats, setSupportStats] = useState<any>(null);
  const [supportStatsLoading, setSupportStatsLoading] = useState(false);
  const [supportOrganizations, setSupportOrganizations] = useState<any[]>([]);
  const [supportRows, setSupportRows] = useState<any[]>([]);
  const [supportTableLoading, setSupportTableLoading] = useState(false);
  const [supportPage, setSupportPage] = useState(1);
  const [supportTotalPages, setSupportTotalPages] = useState(1);
  // supportFilters: uygulanmış (isteğe giden) filtreler; supportFilterInput:
  // formdaki henüz uygulanmamış değerler ("Filtrele" ile kopyalanır).
  const [supportFilters, setSupportFilters] = useState<SupportFilters>(EMPTY_FILTERS);
  const [supportFilterInput, setSupportFilterInput] = useState<SupportFilters>(EMPTY_FILTERS);

  const fetchSupportStats = useCallback(async () => {
    if (!getAuthToken()) return;
    setSupportStatsLoading(true);
    try {
      const [statsRes, orgsRes] = await Promise.all([
        apiFetch(`${API_BASE_URL}/api/admin/support-preferences/stats/`),
        apiFetch(`${API_BASE_URL}/api/support-organizations/`),
      ]);
      if (statsRes.ok) setSupportStats(await statsRes.json());
      if (orgsRes.ok) setSupportOrganizations(await orgsRes.json());
    } finally {
      setSupportStatsLoading(false);
    }
  }, []);

  const fetchSupportPreferences = useCallback(async (page: number, filters: SupportFilters) => {
    if (!getAuthToken()) return;
    setSupportTableLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), page_size: "20" });
      if (filters.organization) params.set("organization", filters.organization);
      if (filters.student) params.set("student", filters.student);
      if (filters.date_from) params.set("date_from", filters.date_from);
      if (filters.date_to) params.set("date_to", filters.date_to);

      const res = await apiFetch(`${API_BASE_URL}/api/admin/support-preferences/?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setSupportRows(data.results);
        setSupportTotalPages(data.total_pages || 1);
      }
    } finally {
      setSupportTableLoading(false);
    }
  }, []);

  useEffect(() => {
    if (active && !supportStats) fetchSupportStats();
  }, [active, supportStats, fetchSupportStats]);

  useEffect(() => {
    if (active) fetchSupportPreferences(supportPage, supportFilters);
  }, [active, supportPage, supportFilters, fetchSupportPreferences]);

  const applySupportFilters = () => {
    setSupportPage(1);
    setSupportFilters(supportFilterInput);
  };

  return {
    supportStats, supportStatsLoading, supportOrganizations, supportRows, supportTableLoading,
    supportPage, setSupportPage, supportTotalPages, supportFilters, supportFilterInput,
    setSupportFilterInput, fetchSupportStats, fetchSupportPreferences, applySupportFilters,
  };
}

export type SupportPreferencesState = ReturnType<typeof useSupportPreferences>;
