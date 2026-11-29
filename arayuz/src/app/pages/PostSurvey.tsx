import { useState, useEffect } from "react";
import { useNavigate } from "react-router";
import { Card, CardBody } from "../components/Card";
import { Button } from "../components/Button";
import { GraduationCap, ArrowRight, Trophy } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { POST_SURVEY_QUESTIONS as QUESTIONS, POST_SURVEY_SECTION_TITLES as SECTION_TITLES } from "../data/surveyQuestions";
import { API_BASE_URL, apiFetch } from "../utils/api";
import { NETWORK_ERROR_MESSAGE, readSurveyError } from "../utils/surveyApi";
import { invalidateCache } from "../utils/apiCache";

const API_BASE = API_BASE_URL;
const SURVEY_TYPE = "post_survey";

const COMPLETION_MESSAGE =
  "FinEdu programını başarıyla tamamladın, tebrikler! 🏆 Gelişimini görmek harika. Artık o sıkıcı kuralları bir kenara bırakıp, öğrendiğin yeni nesil finans taktiklerini gerçek hayatta kendi bütçen için uygulama vakti!";

// Son anket: öğrenci kendi seviyesindeki bütün eğitim içeriklerini bitirince
// açılıyor. Ön anketle aynı şekilde çalışıyor (cevaplar tek tek kaydediliyor,
// kalınan yerden devam ediliyor). İki anketin cevaplarını admin panelindeki
// "Anket Sonuçları" sekmesinden karşılaştırabiliyorum.
export default function PostSurvey() {
  const navigate = useNavigate();

  const [isLoading, setIsLoading] = useState(true);
  const [showTransition, setShowTransition] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  // Sunucuya kaydedilmekte olan seçim. Kayıt başarılı olana kadar cevap
  // `answers` içine yazılmaz — başarısız kayıt seçilmiş gibi görünmez.
  const [pendingOption, setPendingOption] = useState<string | null>(null);
  const [isFinishing, setIsFinishing] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const init = async () => {
      try {
        // Son ankete erişim koşulları (ön anket + seviyeye ait tüm eğitimler)
        // backend'de uygulanır; status ucu sonucu `can_answer` /
        // `blocked_reason` olarak bildirir. Buradaki yönlendirme yalnızca UX.
        const statusRes = await apiFetch(`${API_BASE}/api/survey/${SURVEY_TYPE}/status/`);
        const statusData = await statusRes.json();
        if (!statusRes.ok) throw new Error();

        if (statusData.is_completed) {
          navigate("/dashboard");
          return;
        }
        if (statusData.can_answer === false) {
          navigate(statusData.blocked_reason === "pre_survey_incomplete" ? "/pre-survey" : "/dashboard");
          return;
        }
        const savedAnswers: Record<string, string> = statusData.answers || {};
        setAnswers(savedAnswers);
        const firstUnanswered = QUESTIONS.findIndex((q) => !savedAnswers[q.id]);
        setCurrentIndex(firstUnanswered === -1 ? QUESTIONS.length - 1 : firstUnanswered);
        setIsLoading(false);
      } catch {
        setError("Anket yüklenirken bir sorun oluştu. Lütfen sayfayı yenileyin.");
        setIsLoading(false);
      }
    };

    init();
  }, [navigate]);

  const question = QUESTIONS[currentIndex];
  const selectedOption = answers[question?.id];
  const isLastQuestion = currentIndex === QUESTIONS.length - 1;

  const isSaving = pendingOption !== null;
  const isBusy = isSaving || isFinishing;

  const handleSelect = async (optionKey: string) => {
    if (isBusy || selectedOption === optionKey) return;
    const questionId = question.id;
    setPendingOption(optionKey);
    setError("");

    try {
      const res = await apiFetch(`${API_BASE}/api/survey/${SURVEY_TYPE}/answer/`, {
        method: "POST",
        body: JSON.stringify({ question_id: questionId, selected_option: optionKey }),
      });
      if (!res.ok) {
        const { message } = await readSurveyError(res, "Cevabın kaydedilemedi. Lütfen tekrar dene.");
        setError(message);
        return;
      }
      setAnswers((prev) => ({ ...prev, [questionId]: optionKey }));
    } catch {
      setError(NETWORK_ERROR_MESSAGE);
    } finally {
      setPendingOption(null);
    }
  };

  const handleNext = async () => {
    if (!selectedOption || isBusy) return;

    if (!isLastQuestion) {
      setError("");
      setCurrentIndex((i) => i + 1);
      return;
    }

    setIsFinishing(true);
    setError("");
    try {
      const res = await apiFetch(`${API_BASE}/api/survey/${SURVEY_TYPE}/complete/`, {
        method: "POST",
      });
      if (!res.ok) {
        const { message, missingQuestions } = await readSurveyError(res, "Anket tamamlanamadı. Lütfen tekrar dene.");
        // Sunucu eksik/geçersiz soruları bildirirse öğrenciyi ilkine götür.
        const firstMissing = QUESTIONS.findIndex((q) => missingQuestions.includes(q.id));
        setAnswers((previous) => Object.fromEntries(
          Object.entries(previous).filter(([id]) => !missingQuestions.includes(id)),
        ));
        if (firstMissing !== -1) setCurrentIndex(firstMissing);
        setError(message);
        return;
      }
      invalidateCache("me");
      setShowTransition(true);
    } catch {
      setError(NETWORK_ERROR_MESSAGE);
    } finally {
      setIsFinishing(false);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-indigo-50 via-white to-sky-50 flex items-center justify-center p-4">
        <div className="h-64 w-full max-w-xl animate-pulse bg-muted rounded-2xl" />
      </div>
    );
  }

  if (showTransition) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-indigo-50 via-white to-sky-50 flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="w-full max-w-lg text-center"
        >
          <div className="inline-flex items-center justify-center mb-6">
            <div className="bg-gradient-to-br from-primary to-indigo-600 p-5 rounded-2xl shadow-lg">
              <Trophy className="size-12 text-white" />
            </div>
          </div>
          <Card>
            <CardBody className="py-10">
              <p className="text-xl font-semibold text-foreground leading-relaxed">
                {COMPLETION_MESSAGE}
              </p>
              <Button
                variant="primary"
                size="lg"
                className="mt-8"
                onClick={() => navigate("/dashboard")}
              >
                Panele Dön <ArrowRight className="size-5 ml-2" />
              </Button>
            </CardBody>
          </Card>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-50 via-white to-sky-50 flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="w-full max-w-2xl"
      >
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center mb-3">
            <div className="bg-gradient-to-br from-primary to-indigo-600 p-3 rounded-xl shadow-lg">
              <GraduationCap className="size-8 text-white" />
            </div>
          </div>
          <h1 className="text-2xl font-bold text-foreground">Son Anket</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Bu bir sınav değil — eğitim sürecinin sana kattıklarını birlikte değerlendirelim.
          </p>
        </div>

        <Card>
          <CardBody>
            <div className="mb-6">
              <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground mb-2">
                <span className="text-primary">{SECTION_TITLES[question.section]}</span>
                <span>{currentIndex + 1} / {QUESTIONS.length}</span>
              </div>
              <div className="h-2 bg-muted rounded-full overflow-hidden">
                <motion.div
                  initial={false}
                  animate={{ width: `${((currentIndex + 1) / QUESTIONS.length) * 100}%` }}
                  transition={{ duration: 0.4 }}
                  className="h-full bg-gradient-to-r from-primary to-indigo-500"
                />
              </div>
            </div>

            {error && (
              <div role="alert" className="bg-red-50 text-red-600 p-3 rounded-lg text-sm font-medium mb-4">
                {error}
              </div>
            )}

            <AnimatePresence mode="wait">
              <motion.div
                key={question.id}
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.25 }}
              >
                <h2 className="text-lg font-semibold text-foreground mb-5 leading-relaxed">
                  {question.text}
                </h2>

                <div className="space-y-3">
                  {question.options.map((option) => {
                    const isSelected = selectedOption === option.key;
                    const isPending = pendingOption === option.key;
                    return (
                      <button
                        key={option.key}
                        type="button"
                        onClick={() => handleSelect(option.key)}
                        disabled={isBusy}
                        aria-pressed={isSelected}
                        aria-busy={isPending}
                        className={`w-full text-left p-4 rounded-xl border-2 transition-all duration-150 flex items-start gap-3 disabled:cursor-not-allowed ${
                          isSelected
                            ? "border-primary bg-primary/5 shadow-sm"
                            : isPending
                              ? "border-dashed border-primary/60 bg-background"
                              : "border-border bg-background hover:border-primary/40 hover:bg-muted/30"
                        } ${isBusy && !isPending ? "opacity-70" : ""}`}
                      >
                        <span
                          className={`flex-shrink-0 size-6 rounded-full border-2 flex items-center justify-center text-xs font-bold mt-0.5 ${
                            isSelected
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border text-muted-foreground"
                          }`}
                        >
                          {option.key}
                        </span>
                        <span className="text-sm text-foreground leading-snug">
                          {option.label}
                          {isPending && (
                            <span className="block text-xs text-muted-foreground mt-1">Kaydediliyor...</span>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            </AnimatePresence>

            <div className="mt-8 flex justify-end">
              <Button
                variant="primary"
                size="lg"
                disabled={!selectedOption || isBusy}
                onClick={handleNext}
              >
                {isBusy ? "Kaydediliyor..." : isLastQuestion ? "Anketi Tamamla" : "İleri"}
                <ArrowRight className="size-5 ml-2" />
              </Button>
            </div>
          </CardBody>
        </Card>
      </motion.div>
    </div>
  );
}
