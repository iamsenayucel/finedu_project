import { useState, useEffect, useRef } from "react";
import { useNavigate, useParams } from "react-router";
import { getCached, setCached, invalidateCache } from "../utils/apiCache";
import { API_BASE_URL, apiFetch, clearSession } from "../utils/api";
import { Navbar } from "../components/Navbar";
import { Card, CardHeader, CardBody } from "../components/Card";
import { Button } from "../components/Button";
import {
  ArrowLeft, Video, Gamepad2, CheckCircle2,
  Award, Lock, X
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

// Özel Video Oynatıcı
import { VideoPlayer } from "../components/VideoPlayer";
// Oyun Yönlendiriciyi İçe Aktarıyoruz
import GameContainer from "../../components/games/GameContainer";

// Eski YouTube linkleri için yardımcı fonksiyon
const getEmbedUrl = (url: string) => {
  if (!url) return "";
  const videoIdMatch = url.match(/[?&]v=([^&]+)/);
  const videoId = videoIdMatch ? videoIdMatch[1] : url.split('/').pop();
  return `https://www.youtube.com/embed/${videoId}?autoplay=1`;
};

type ProgressNotice = {
  msg: string;
  kind: "success" | "badge" | "error";
  retry?: () => void;
};

// /api/progress/ POST reddi → öğrenciye gösterilecek Türkçe mesaj.
// Backend 'code' alanı (accounts/views/progress.py user_progress_api) birincil
// kaynak; tanınmayan durumlarda backend'in kendi (Türkçe) mesajına düşülür.
function progressErrorMessage(status: number, data: { code?: string; error?: string; detail?: string }): string {
  switch (data?.code) {
    case "content_locked":
      return "Bu içeriği kaydetmek için önce bir önceki içeriği tamamlamalısın.";
    case "grade_mismatch":
      return "Bu içerik sınıf seviyene uygun olmadığı için ilerlemen kaydedilemedi.";
    case "score_out_of_range":
    case "score_not_allowed":
    case "game_not_scoreable":
    case "invalid_payload":
      return "Sonucun geçersiz olduğu için kaydedilemedi. Lütfen içeriği yeniden tamamlamayı dene.";
    case "content_not_found":
      return "İçerik bulunamadı; ilerlemen kaydedilemedi.";
  }
  if (status >= 500) return "Sunucuda bir sorun oluştu; ilerlemen kaydedilemedi. Lütfen tekrar dene.";
  return data?.error || data?.detail || "İlerlemen kaydedilemedi. Lütfen tekrar dene.";
}

// Bir ünitenin içerik listesi ve oynatıcısı (video ya da oyun).
// İçerikleri sırayla açıyorum: bir içerik, ünitedeki bir önceki içerik
// tamamlanmadan kilitli. Sıra, alt başlıkların ve içeriklerin (order, id)
// sırasıyla düzleştirilmiş listesi. Aynı kuralı backend de ilk tamamlamada
// uyguluyor (accounts/views/progress.py → _ordered_unit_content_ids); birini
// değiştirirsem diğerini de değiştirmem gerekiyor. Bir içeriği yalnızca
// /api/progress/ başarıyla döndüğünde tamamlandı olarak işaretliyorum.
export default function UnitDetail() {
  const navigate = useNavigate();
  const { unitId } = useParams();

  const [user, setUser] = useState<any>(null);
  const [unit, setUnit] = useState<any>(null);
  const [completedIds, setCompletedIds] = useState<number[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  
  const [activeContent, setActiveContent] = useState<any>(null);
  const [isCompleting, setIsCompleting] = useState(false);
  const [notification, setNotification] = useState<ProgressNotice | null>(null);
  const savingIdsRef = useRef<Set<number>>(new Set());
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
  }, []);

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) {
      navigate("/login");
      return;
    }

    const fetchData = async () => {
      try {
        // 3 isteği aynı anda başlat — sıralı değil paralel
        const cachedMe = getCached("me");
        const [meRes, unitRes, progressRes] = await Promise.all([
          cachedMe ? Promise.resolve(null) : apiFetch(`${API_BASE_URL}/api/me/`),
          apiFetch(`${API_BASE_URL}/api/units/${unitId}/`),
          apiFetch(`${API_BASE_URL}/api/progress/`),
        ]);

        let userData = cachedMe;
        if (meRes) {
          userData = await meRes.json();
          setCached("me", userData);
        }
        setUser(userData.user);

        if (!unitRes.ok) throw new Error("Ünite bulunamadı");
        setUnit(await unitRes.json());

        const progressData = await progressRes.json();
        let extractedIds: number[] = [];
        if (Array.isArray(progressData)) {
          extractedIds = progressData.map((p: any) => Number(typeof p === 'object' ? (p.content || p.content_id) : p));
        }
        setCompletedIds(extractedIds);

      } catch (error) {
        console.error("Veri çekme hatası:", error);
      } finally {
        setIsLoading(false);
      }
    };

    fetchData();
  }, [unitId, navigate]);

  const handleLogout = () => {
    clearSession();
    navigate("/login");
  };

  const showNotification = (next: ProgressNotice, autoHideMs?: number) => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    setNotification(next);
    if (autoHideMs) hideTimerRef.current = setTimeout(() => setNotification(null), autoHideMs);
  };

  // İçerik yalnızca backend kaydı BAŞARILI olursa tamamlanmış sayılır.
  // Önceden hata/bağlantı kopması durumunda da completedIds'e ekleniyordu;
  // bu, kaydedilmemiş bir içeriği tamamlanmış gösterip sonrakinin kilidini
  // (yalnızca arayüzde) açıyordu — backend artık bu sırayı reddediyor.
  const markAsCompleted = async (contentId: number, score?: number) => {
    // Zaten tamamlanmışsa (tekrar oynama/izleme) ya da aynı içerik için bir
    // kayıt isteği hâlâ sürüyorsa tekrar gönderme.
    if (completedIds.includes(contentId) || savingIdsRef.current.has(contentId)) return;
    savingIdsRef.current.add(contentId);
    setIsCompleting(true);

    const retry = () => {
      setNotification(null);
      void markAsCompleted(contentId, score);
    };

    try {
      const payload: { content_id: number; score?: number } = { content_id: contentId };
      if (score !== undefined) payload.score = score;

      const res = await apiFetch(`${API_BASE_URL}/api/progress/`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok) {
        // Dashboard must re-fetch counts, score and badges after completion.
        invalidateCache("me");
        setCompletedIds(prev => (prev.includes(contentId) ? prev : [...prev, contentId]));
        if (data.earned_new_badge) {
          showNotification({ msg: "🏆 Yeni Rozet Kazandın! Bu üniteyi başarıyla tamamladın.", kind: "badge" }, 5000);
        } else {
          showNotification({ msg: "✅ İçerik tamamlandı!", kind: "success" }, 2500);
        }
      } else if (res.status !== 401) {
        // 401: apiFetch oturumu zaten kapatıp /login'e yönlendiriyor.
        console.error("Backend Kayıt Hatası:", data);
        showNotification({
          msg: progressErrorMessage(res.status, data),
          kind: "error",
          // 4xx doğrulama hataları tekrar denemekle düzelmez; yalnızca sunucu hatası.
          retry: res.status >= 500 ? retry : undefined,
        });
      }
    } catch (error) {
      console.error("Bağlantı koptu", error);
      showNotification({
        msg: "Bağlantı sorunu nedeniyle ilerlemen kaydedilemedi. İnternet bağlantını kontrol edip tekrar dene.",
        kind: "error",
        retry,
      });
    } finally {
      savingIdsRef.current.delete(contentId);
      setIsCompleting(false);
    }
  };

  const notificationBanner = (
    <AnimatePresence>
      {notification && (
        <motion.div
          role={notification.kind === "error" ? "alert" : "status"}
          initial={{ opacity: 0, y: -50 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -50 }}
          className={`fixed top-6 right-6 left-6 sm:left-auto sm:max-w-md z-[60] px-5 py-3 rounded-xl shadow-lg text-white font-semibold text-sm ${
            notification.kind === "badge" ? "bg-yellow-500" : notification.kind === "error" ? "bg-red-600" : "bg-green-600"
          }`}
        >
          <div className="flex items-start gap-3">
            <span className="flex-1">{notification.msg}</span>
            {notification.kind === "error" && (
              <button onClick={() => setNotification(null)} aria-label="Bildirimi kapat" className="shrink-0 opacity-80 hover:opacity-100">
                <X className="size-4" aria-hidden="true" />
              </button>
            )}
          </div>
          {notification.retry && (
            <button
              onClick={notification.retry}
              className="mt-2 px-3 py-1 rounded-lg bg-white/20 hover:bg-white/30 text-white text-xs font-bold"
            >
              Tekrar Dene
            </button>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background">
        <Navbar userName="" onLogout={handleLogout} />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
          <div className="h-8 w-32 animate-pulse bg-muted rounded-lg" />
          <div className="h-40 w-full animate-pulse bg-muted rounded-2xl" />
          {[...Array(3)].map((_, i) => (
            <div key={i} className="h-32 w-full animate-pulse bg-muted rounded-2xl" />
          ))}
        </div>
      </div>
    );
  }
  if (!unit) return <div className="text-center p-10">Ünite bulunamadı.</div>;

  const allContents = unit.subtopics?.flatMap((st: any) => st.contents) || [];
  const totalContents = allContents.length;
  const unitCompletedCount = allContents.filter((c: any) => completedIds.includes(c.id)).length;
  const progressPercentage = totalContents === 0 ? 0 : Math.round((unitCompletedCount / totalContents) * 100);

  // SEÇİLEN İÇERİK BİR OYUN İSE, EKRANI TAMAMEN OYUNA ÇEVİRİYORUZ
  if (activeContent && activeContent.content_type === "GAME") {
    return (
      <>
        <GameContainer
          gameCode={activeContent.game_code}
          onComplete={(score: number) => {
            // Oyun bittiğinde, oyundan dönen puanı markAsCompleted'e iletiyoruz.
            markAsCompleted(activeContent.id, score);
          }}
          onBack={() => setActiveContent(null)}
        />
        {/* Oyun ekranı tam sayfa olduğu için kayıt sonucu burada da gösterilmeli. */}
        {notificationBanner}
      </>
    );
  }

  return (
    <div className="min-h-screen bg-background relative">
      <Navbar userName={user?.first_name || "Öğrenci"} onLogout={handleLogout} streakDays={user?.streak_days} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <Button variant="ghost" size="sm" onClick={() => navigate("/dashboard")} className="mb-6">
          <ArrowLeft className="size-4 mr-2" /> Panele Dön
        </Button>

        {/* Ünite Başlığı */}
        <Card variant="success" className="mb-8">
          <CardBody>
            <div className="flex flex-col md:flex-row items-start md:items-center gap-6">
              <div className="bg-success/10 p-6 rounded-xl"><Award className="size-12 text-success" /></div>
              <div className="flex-1">
                <h1 className="text-3xl font-bold text-foreground mb-2">{unit.title}</h1>
                <p className="text-muted-foreground mb-4">{unit.description}</p>
                <div className="flex items-center gap-4 text-sm">
                  <span className="text-muted-foreground">{unitCompletedCount} / {totalContents} içerik tamamlandı</span>
                  <div className="flex-1 max-w-xs h-2 bg-muted rounded-full overflow-hidden">
                    <motion.div initial={{ width: 0 }} animate={{ width: `${progressPercentage}%` }} className="h-full bg-gradient-to-r from-success to-emerald-500" />
                  </div>
                  <span className="font-semibold text-success">{progressPercentage}%</span>
                </div>
              </div>
            </div>
          </CardBody>
        </Card>

        {/* İçerik Listesi */}
        <div className="space-y-6">
          {unit.subtopics?.map((subtopic: any, index: number) => (
            <Card key={subtopic.id} variant="info">
              <CardHeader variant="info"><h3 className="text-lg font-bold">{index + 1}. {subtopic.title}</h3></CardHeader>
              <CardBody className="p-0">
                <div className="divide-y divide-border">
                  {subtopic.contents?.map((content: any) => {
                    const contentIndex = allContents.findIndex((c: any) => c.id === content.id);
                    const isCompleted = completedIds.includes(content.id);
                    const isLocked = contentIndex > 0 && !completedIds.includes(allContents[contentIndex - 1].id);

                    return (
                      <div key={content.id} className={`p-4 transition-colors ${isLocked ? 'opacity-50 bg-muted/20' : 'hover:bg-muted/50'}`}>
                        <div className="flex items-center gap-4">
                          <div className={`p-3 rounded-lg ${isLocked ? 'bg-muted' : (content.content_type === "VIDEO" ? "bg-primary/10" : "bg-warning/10")}`}>
                            {isLocked ? <Lock className="size-5 text-muted-foreground" /> : 
                             content.content_type === "VIDEO" ? <Video className={`size-5 ${isCompleted ? "text-success" : "text-primary"}`} /> : 
                             <Gamepad2 className={`size-5 ${isCompleted ? "text-success" : "text-warning"}`} />}
                          </div>
                          <div className="flex-1">
                            <div className="flex items-center gap-2 mb-1">
                              <h4 className="font-semibold text-foreground">{content.title}</h4>
                              {isCompleted && <CheckCircle2 className="size-5 text-success" />}
                            </div>
                            <div className="text-sm text-muted-foreground">
                              {content.content_type === "VIDEO" ? "Video İçerik" : "Etkileşimli Oyun"}
                            </div>
                          </div>
                          <div>
                            <Button
                              size="sm"
                              variant={isCompleted ? "outline" : (content.content_type === "VIDEO" ? "primary" : "warning")}
                              disabled={isLocked}
                              onClick={() => setActiveContent(content)}
                            >
                              {isLocked ? "Kilitli" : (content.content_type === "VIDEO" ? (isCompleted ? "Tekrar İzle" : "İzle") : (isCompleted ? "Tekrar Oyna" : "Oyna"))}
                            </Button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      </div>

      {/* BİLDİRİM BANNER (video modalının da üstünde: z-[60]) */}
      {notificationBanner}

      {/* VİDEO MODALI */}
      <AnimatePresence>
        {activeContent && activeContent.content_type === "VIDEO" && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
            <div className="bg-background rounded-xl w-full max-w-4xl overflow-hidden shadow-2xl flex flex-col">
              
              <div className="flex justify-between items-center p-4 border-b border-border">
                <h3 className="font-bold text-lg flex items-center gap-2">
                  <Video className="size-5 text-primary" />
                  {activeContent.title}
                </h3>
                <button onClick={() => setActiveContent(null)} aria-label="Kapat" className="p-1 hover:bg-muted rounded-full transition-colors">
                  <X className="size-6 text-muted-foreground" aria-hidden="true" />
                </button>
              </div>
              
              {/* OYNATICI ALANI */}
              <div className="w-full bg-black flex flex-col justify-center items-center relative min-h-[300px]">
                {activeContent.video_file ? (
                  <div className="w-full h-full p-4">
                    <VideoPlayer 
                      videoUrl={
                        activeContent.video_file.startsWith('http') 
                          ? activeContent.video_file 
                          : `${API_BASE_URL}${activeContent.video_file}`
                      } 
                      onComplete={() => {
                        markAsCompleted(activeContent.id);
                      }}
                    />
                  </div>
                ) : activeContent.video_url ? (
                  <div className="w-full aspect-video">
                    <iframe
                      src={getEmbedUrl(activeContent.video_url)}
                      className="w-full h-full border-0"
                      allow="autoplay; encrypted-media; fullscreen"
                      allowFullScreen
                      title={activeContent.title}
                    ></iframe>
                  </div>
                ) : (
                  <div className="flex items-center justify-center h-full text-white p-10">Video bulunamadı.</div>
                )}
              </div>

              <div className="p-4 bg-muted/30 flex justify-between items-center border-t border-border">
                <p className="text-sm text-muted-foreground">
                  {activeContent.video_file 
                    ? "Video tamamen bittiğinde ilerlemeniz otomatik olarak kaydedilecektir." 
                    : "Videoyu dikkatlice izledikten sonra tamamla butonuna basabilirsin."}
                </p>
                {(!activeContent.video_file && activeContent.video_url) && (
                  <Button 
                    variant="success" 
                    onClick={() => markAsCompleted(activeContent.id)} 
                    disabled={isCompleting || completedIds.includes(activeContent.id)}
                  >
                    <CheckCircle2 className="size-5 mr-2" />
                    {completedIds.includes(activeContent.id) ? "Tamamlandı" : (isCompleting ? "Kaydediliyor..." : "Videoyu Bitirdim")}
                  </Button>
                )}
              </div>

            </div>
          </motion.div>
        )}
      </AnimatePresence>

    </div>
  );
}
