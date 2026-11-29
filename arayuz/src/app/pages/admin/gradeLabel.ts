// Admin tablolarında (kullanıcılar, destek tercihleri, anket sonuçları)
// kullanılan kısa seviye etiketi. Bilinmeyen/boş seviye "-" gösterir.
const SHORT_GRADE_LABELS: Record<string, string> = {
  PRIMARY: "İlkokul",
  MIDDLE: "Ortaokul",
  HIGH: "Lise",
  UNIVERSITY_FINANCE: "Üniv. (Finans)",
  UNIVERSITY_GENERAL: "Üniv. (Genel)",
};

export function gradeLabel(gradeLevel: string | null | undefined): string {
  return (gradeLevel && Object.prototype.hasOwnProperty.call(SHORT_GRADE_LABELS, gradeLevel))
    ? SHORT_GRADE_LABELS[gradeLevel]
    : "-";
}
