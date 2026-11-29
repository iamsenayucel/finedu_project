// Ön/son anket API'sinin ret nedenlerini öğrenciye anlaşılır Türkçe
// mesajlara çevirir. Backend her kural ihlalinde sabit bir `code` döner
// (bkz. accounts/surveys.py SurveyRuleError, accounts/views/surveys.py anket uçları).

export const SURVEY_ERROR_MESSAGES: Record<string, string> = {
  invalid_answer: "Bu cevap geçerli değil. Lütfen seçeneklerden birini yeniden seç.",
  invalid_survey_type: "Anket bulunamadı. Lütfen sayfayı yenile.",
  survey_already_completed: "Bu anketi zaten tamamladın; cevapların artık değiştirilemez.",
  survey_incomplete: "Anketi tamamlamadan önce tüm soruları cevaplamalısın.",
  pre_survey_incomplete: "Son ankete geçmeden önce ön anketi tamamlamalısın.",
  training_incomplete: "Son ankete geçmeden önce tüm eğitim içeriklerini tamamlamalısın.",
  no_required_content: "Sınıf seviyene ait eğitim içeriği henüz bulunmuyor; son anket şu an açılamaz.",
  not_student: "Anketleri yalnızca öğrenci hesapları doldurabilir.",
};

export interface SurveyError {
  message: string;
  code: string | null;
  missingQuestions: string[];
}

function fallbackForStatus(status: number, fallback: string): string {
  if (status === 403) return "Bu işlem için yetkin yok.";
  if (status === 429) return "Çok fazla istek gönderildi. Lütfen biraz bekleyip tekrar dene.";
  if (status >= 500) return "Sunucuda geçici bir sorun var. Lütfen biraz sonra tekrar dene.";
  return fallback;
}

export async function readSurveyError(res: Response, fallback: string): Promise<SurveyError> {
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    // Gövde JSON değil (ör. proxy hata sayfası) — durum koduna göre mesaj ver.
  }
  const data = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const code = typeof data.code === "string" ? data.code : null;
  const missingQuestions = Array.isArray(data.missing_questions)
    ? data.missing_questions.filter((q): q is string => typeof q === "string")
    : [];

  let message: string;
  if (code && SURVEY_ERROR_MESSAGES[code]) {
    message = SURVEY_ERROR_MESSAGES[code];
  } else if (typeof data.error === "string" && data.error) {
    message = data.error;
  } else {
    message = fallbackForStatus(res.status, fallback);
  }
  return { message, code, missingQuestions };
}

export const NETWORK_ERROR_MESSAGE =
  "Sunucuya ulaşılamadı. İnternet bağlantını kontrol edip tekrar dene.";
