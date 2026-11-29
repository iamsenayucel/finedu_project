import { useCallback, useEffect, useState } from "react";
import { API_BASE_URL, apiFetch, getAuthToken } from "../../utils/api";

export type SurveyType = "pre_survey" | "post_survey";

export interface SurveyFilters {
  student: string;
  grade_level: string;
  completed_only: boolean;
}

const EMPTY_FILTERS: SurveyFilters = { student: "", grade_level: "", completed_only: false };

// "Anket Sonuçları" sekmesinin verisi. AdminPanel tarafından çağrılır;
// sekmeden çıkıp dönünce anket tipi, filtre, sayfa ve açık satır korunur.
export function useSurveyResults(active: boolean) {
  const [surveyType, setSurveyType] = useState<SurveyType>("pre_survey");
  const [surveyStats, setSurveyStats] = useState<any>(null);
  const [surveyStatsLoading, setSurveyStatsLoading] = useState(false);
  const [surveyRows, setSurveyRows] = useState<any[]>([]);
  const [surveyTableLoading, setSurveyTableLoading] = useState(false);
  const [surveyPage, setSurveyPage] = useState(1);
  const [surveyTotalPages, setSurveyTotalPages] = useState(1);
  const [surveyFilters, setSurveyFilters] = useState<SurveyFilters>(EMPTY_FILTERS);
  const [surveyFilterInput, setSurveyFilterInput] = useState<SurveyFilters>(EMPTY_FILTERS);
  const [expandedSurveyStudentId, setExpandedSurveyStudentId] = useState<number | null>(null);

  const fetchSurveyStats = useCallback(async (type: SurveyType) => {
    if (!getAuthToken()) return;
    setSurveyStatsLoading(true);
    try {
      const res = await apiFetch(`${API_BASE_URL}/api/admin/survey-results/${type}/stats/`);
      if (res.ok) setSurveyStats(await res.json());
    } finally {
      setSurveyStatsLoading(false);
    }
  }, []);

  const fetchSurveyResults = useCallback(async (type: SurveyType, page: number, filters: SurveyFilters) => {
    if (!getAuthToken()) return;
    setSurveyTableLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), page_size: "20" });
      if (filters.student) params.set("student", filters.student);
      if (filters.grade_level) params.set("grade_level", filters.grade_level);
      if (filters.completed_only) params.set("completed_only", "true");

      const res = await apiFetch(`${API_BASE_URL}/api/admin/survey-results/${type}/?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setSurveyRows(data.results);
        setSurveyTotalPages(data.total_pages || 1);
      }
    } finally {
      setSurveyTableLoading(false);
    }
  }, []);

  useEffect(() => {
    if (active) fetchSurveyStats(surveyType);
  }, [active, surveyType, fetchSurveyStats]);

  useEffect(() => {
    if (active) fetchSurveyResults(surveyType, surveyPage, surveyFilters);
  }, [active, surveyType, surveyPage, surveyFilters, fetchSurveyResults]);

  const applySurveyFilters = () => {
    setSurveyPage(1);
    setSurveyFilters(surveyFilterInput);
  };

  const handleSurveyTypeChange = (type: SurveyType) => {
    setSurveyType(type);
    setSurveyPage(1);
    setExpandedSurveyStudentId(null);
  };

  return {
    surveyType, surveyStats, surveyStatsLoading, surveyRows, surveyTableLoading, surveyPage,
    setSurveyPage, surveyTotalPages, surveyFilters, surveyFilterInput, setSurveyFilterInput,
    expandedSurveyStudentId, setExpandedSurveyStudentId, fetchSurveyStats, fetchSurveyResults,
    applySurveyFilters, handleSurveyTypeChange,
  };
}

export type SurveyResultsState = ReturnType<typeof useSurveyResults>;
