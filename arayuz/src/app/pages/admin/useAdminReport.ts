import { useCallback, useEffect, useState } from "react";
import { API_BASE_URL, apiFetch, getAuthToken } from "../../utils/api";

export type ReportSortField = "type" | "completions" | "play_count" | "avg_score";

// "Raporlar" sekmesinin verisi + tablo sıralaması. AdminPanel tarafından
// (sekme açık olmasa da) çağrılır: böylece sekmeler arasında geçişte rapor
// ve sıralama korunur, rapor yalnızca ilk açılışta (ve "Yenile" ile) çekilir.
export function useAdminReport(active: boolean) {
  const [report, setReport] = useState<any>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [sortField, setSortField] = useState<ReportSortField>("play_count");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const fetchReport = useCallback(async () => {
    if (!getAuthToken()) return;
    setReportLoading(true);
    try {
      const res = await apiFetch(`${API_BASE_URL}/api/admin-report/`);
      if (res.ok) setReport(await res.json());
    } finally {
      setReportLoading(false);
    }
  }, []);

  useEffect(() => {
    if (active && !report) fetchReport();
  }, [active, report, fetchReport]);

  return { report, reportLoading, fetchReport, sortField, setSortField, sortDir, setSortDir };
}

export type AdminReportState = ReturnType<typeof useAdminReport>;
