import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router";
import { invalidateCache, setCached } from "../utils/apiCache";
import { API_BASE_URL, setAuthToken, apiFetch, getAuthToken } from "../utils/api";
import { LogIn, User, Lock, AlertCircle } from "lucide-react";
import { Button } from "../components/Button";
import { Card, CardBody } from "../components/Card";
import { motion } from "framer-motion";
import logo from "../../assets/logo.png";

const API_BASE = API_BASE_URL;

export default function Login() {
  const navigate = useNavigate();
  const [formData, setFormData] = useState({
    username: "",
    password: "",
  });

  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [waking, setWaking] = useState(false);

  // Sayfa açılınca sunucuyu önceden uyandır
  //
  // Backend Render'ın ücretsiz planında çalışıyor ve bir süre istek gelmezse
  // uykuya geçiyor; uyanması bir dakikaya yakın sürebiliyor. Bu yüzden giriş
  // sayfası açılır açılmaz /api/health/'e cevabını beklemediğim bir istek
  // atıyorum: kullanıcı şifresini yazarken sunucu uyanmış oluyor. Giriş isteği
  // yine de 15 saniyede cevap alamazsa "sunucu uyanıyor" mesajı gösterip bir
  // kez daha, 60 saniyelik süreyle deniyorum.
  useEffect(() => {
    fetch(`${API_BASE}/api/health/`, { method: "GET" }).catch(() => {});
  }, []);

  // Giriş isteğini bilerek apiFetch ile değil düz fetch ile atıyorum. apiFetch
  // isteğe kayıtlı token'ı ekliyor ve 401 gelirse "oturum süresi doldu" deyip
  // kullanıcıyı çıkışa yönlendiriyor; henüz oturum açılmamış bir istekte bu
  // davranış yanlış olur, başarısız bir giriş denemesi oturum sonu gibi ele
  // alınır. (Register.tsx'teki kayıt isteğini de aynı nedenle düz fetch ile atıyorum.)
  const doLogin = async (timeoutMs: number): Promise<Response> => {
    const controller = new AbortController();
    const tid = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${API_BASE}/api/login/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
        signal: controller.signal,
      });
      clearTimeout(tid);
      return res;
    } catch (e) {
      clearTimeout(tid);
      throw e;
    }
  };

  const redirectAfterLogin = async (token: string) => {
    try {
      const headers = { "Authorization": `Token ${token}` };
      const meRes = await apiFetch(`${API_BASE}/api/me/`, { headers });
      const meData = await meRes.json();

      // Dashboard/UnitDetail sonraki mount'ta getCached("me") ile aynı
      // veriyi bulsun diye önbelleğe yazılıyor — önceden bu eksikti ve
      // Dashboard'a yönlendirildikten hemen sonra /api/me/ tekrar
      // çağrılıyordu (duplicate request).
      if (meRes.ok) {
        setCached("me", meData);
      }

      if (meRes.ok && meData.user?.role === "STUDENT") {
        const surveyRes = await apiFetch(`${API_BASE}/api/survey/pre_survey/status/`, { headers });
        const surveyData = await surveyRes.json();
        if (surveyRes.ok && !surveyData.is_completed) {
          navigate("/pre-survey");
          return;
        }

        const completedCount = meData.user.completed_count ?? 0;
        const totalContentCount = meData.user.total_content_count ?? 0;
        if (totalContentCount > 0 && completedCount >= totalContentCount) {
          const postSurveyRes = await apiFetch(`${API_BASE}/api/survey/post_survey/status/`, { headers });
          const postSurveyData = await postSurveyRes.json();
          if (postSurveyRes.ok && !postSurveyData.is_completed && postSurveyData.can_answer !== false) {
            navigate("/post-survey");
            return;
          }
        }
      }
    } catch {
      // Sunucudan rol/anket bilgisi alınamazsa panele yönlendirmeye devam et
    }
    if (getAuthToken() === token) navigate("/dashboard");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setIsLoading(true);
    setWaking(false);

    let response: Response;

    try {
      response = await doLogin(15000);
    } catch (err: any) {
      if (err.name === "AbortError") {
        // İlk deneme zaman aşımı → sunucu uykuda, otomatik tekrar dene
        setWaking(true);
        try {
          response = await doLogin(60000);
          setWaking(false);
        } catch {
          setWaking(false);
          setIsLoading(false);
          setError("Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.");
          return;
        }
      } else {
        setIsLoading(false);
        setError(err.message || "Sunucuya bağlanılamadı. Lütfen tekrar deneyin.");
        return;
      }
    }

    try {
      const textData = await response.text();
      let data;
      try {
        data = JSON.parse(textData);
      } catch {
        console.error("Sunucudan Gelen Beklenmeyen Yanıt:", textData);
        throw new Error("Sunucu geçersiz bir yanıt döndürdü. Lütfen tekrar deneyin.");
      }

      if (response.ok) {
        invalidateCache();
        setAuthToken(data.token, data.expires_at);
        await redirectAfterLogin(data.token);
      } else {
        // /api/login/ DRF'nin hazır obtain_auth_token view'ı — yanlış şifrede
        // non_field_errors İngilizce backend metni taşır ("Unable to log in
        // with provided credentials."). Bunu kullanıcıya olduğu gibi
        // göstermek yerine (ham backend/teknik metin
        // gösterilmemeli) her zaman ürünün kendi Türkçe mesajını kullanıyoruz;
        // yalnızca backend'in kendi tanımladığı `error` alanı (varsa) öncelikli.
        setError(data.error || "Kullanıcı adı veya şifre hatalı!");
      }
    } catch (err: any) {
      setError(err.message || "Beklenmeyen bir hata oluştu.");
    } finally {
      setIsLoading(false);
      setWaking(false);
    }
  };

  const loadingLabel = waking
    ? "Sunucu uyandırılıyor..."
    : isLoading
    ? "Giriş Yapılıyor..."
    : "Giriş Yap";

  return (
    <div className="min-h-screen bg-gradient-to-br from-sky-50 via-white to-blue-50 flex items-center justify-center p-4 relative overflow-hidden">
      <div className="pointer-events-none absolute -top-24 -left-20 size-72 rounded-full bg-info/20 blur-3xl" />
      <div className="pointer-events-none absolute bottom-0 -right-20 size-80 rounded-full bg-primary/15 blur-3xl" />

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="w-full max-w-md relative"
      >
        <div className="text-center mb-8">
          <motion.div
            initial={{ scale: 0.8, rotate: -6 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ duration: 0.5, type: "spring" }}
            className="inline-flex items-center justify-center mb-4"
          >
            <img src={logo} alt="FinEdu logo" className="h-24 w-24 object-contain drop-shadow-lg" />
          </motion.div>
          <h1 className="text-3xl font-bold bg-gradient-to-r from-primary to-info bg-clip-text text-transparent mb-2">
            FinEdu'ya Hoş Geldin
          </h1>
          <p className="text-muted-foreground">
            Finansal okuryazarlık yolculuğuna başla
          </p>
        </div>

        <Card>
          <CardBody>
            <form onSubmit={handleSubmit} className="space-y-5">

              {error && (
                <div className="bg-red-50 text-red-600 p-3 rounded-lg flex items-center gap-2 text-sm font-medium">
                  <AlertCircle className="size-5 flex-shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {waking && !error && (
                <div className="bg-amber-50 text-amber-700 p-3 rounded-lg flex items-center gap-2 text-sm font-medium">
                  <span className="animate-spin">⏳</span>
                  <span>Sunucu uyku modundan uyanıyor, lütfen bekleyin...</span>
                </div>
              )}

              <div className="space-y-2">
                <label className="block text-sm font-medium text-foreground">
                  Kullanıcı Adı (veya E-posta)
                </label>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 -translate-y-1/2 size-5 text-muted-foreground" />
                  <input
                    type="text"
                    name="username"
                    value={formData.username}
                    onChange={(e) =>
                      setFormData({ ...formData, username: e.target.value })
                    }
                    className="w-full pl-11 pr-4 py-3 bg-input-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary transition-all duration-200"
                    placeholder="Kullanıcı adınızı girin"
                    required
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-sm font-medium text-foreground">
                  Şifre
                </label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 size-5 text-muted-foreground" />
                  <input
                    type="password"
                    name="password"
                    value={formData.password}
                    onChange={(e) =>
                      setFormData({ ...formData, password: e.target.value })
                    }
                    className="w-full pl-11 pr-4 py-3 bg-input-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary transition-all duration-200"
                    placeholder="••••••••"
                    required
                  />
                </div>
              </div>

              <Button
                type="submit"
                fullWidth
                size="lg"
                className="mt-6"
                disabled={isLoading || waking}
              >
                <LogIn className="size-5 mr-2" />
                {loadingLabel}
              </Button>
            </form>

            <div className="mt-6 text-center">
              <p className="text-sm text-muted-foreground">
                Hesabın yok mu?{" "}
                <Link
                  to="/register"
                  className="text-primary font-medium hover:underline"
                >
                  Kayıt Ol
                </Link>
              </p>
            </div>
          </CardBody>
        </Card>

        <div className="mt-6 text-center">
          <p className="text-xs text-muted-foreground">
            © 2026 FinEdu. Finansal eğitimde güvenilir ortağınız.
          </p>
        </div>
      </motion.div>
    </div>
  );
}
