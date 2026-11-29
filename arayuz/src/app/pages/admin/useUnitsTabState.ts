import { useState } from "react";

// "Eğitim İçerikleri" sekmesinin arayüz durumu (arama + açık ünite/alt
// başlık). AdminPanel'de tutulur; sekmeden çıkıp dönünce korunur.
export function useUnitsTabState() {
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedUnitId, setExpandedUnitId] = useState<number | null>(null);
  const [expandedSubtopicId, setExpandedSubtopicId] = useState<number | null>(null);
  return {
    searchQuery, setSearchQuery, expandedUnitId, setExpandedUnitId,
    expandedSubtopicId, setExpandedSubtopicId,
  };
}

export type UnitsTabState = ReturnType<typeof useUnitsTabState>;
