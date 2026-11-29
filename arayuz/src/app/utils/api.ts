import { invalidateCache } from "./apiCache";

// Tek kaynak: backend origin + auth header üretimi.
//
// Önceden her sayfa/bileşen "https://finedu-project.onrender.com" adresini
// kendi içinde tekrar tanımlıyordu (bkz. CLAUDE.md "No shared API client").
// Backend origin secret değildir (bkz. CLAUDE.md), bu yüzden build-time env
// değişkeni olarak taşınması güvenlik riski oluşturmaz — yalnızca farklı
// ortamlar (lokal backend, staging vb.) için override edilebilirliği sağlar.
// Adres seçimi: VITE_API_BASE_URL tanımlıysa (ve boş değilse) onu kullanıyorum.
// Tanımlı değilse canlı build'de (npm run build) Render'daki backend'e,
// geliştirmede (npm run dev / testler) yerel backend'e bağlanıyorum. Canlı
// build için ayrı bir varsayılan tutuyorum çünkü Vercel'de bu değişken
// unutulduğunda site herkesin tarayıcısında localhost'a bağlanmaya çalışıp
// "Failed to fetch" hatası veriyordu.
const PRODUCTION_API_URL = "https://finedu-project.onrender.com";
const DEVELOPMENT_API_URL = "http://localhost:8000";

export const API_BASE_URL: string =
  (import.meta.env.VITE_API_BASE_URL as string | undefined) ||
  (import.meta.env.PROD ? PRODUCTION_API_URL : DEVELOPMENT_API_URL);

// Bilinen tüm sayfalar bugün token'ı localStorage["token"] altında okuyor;
// bu format/konum değişmiyor, yalnızca tekrar eden okuma tek yere toplanıyor.
export function getAuthToken(): string | null {
  return localStorage.getItem("token");
}

// localStorage değişikliği kendi başına React'i re-render etmez. ChatBot gibi
// <RouterProvider>'ın DIŞINDA, App seviyesinde mount olan bileşenler login
// sonrası client-side navigate("/dashboard")'da hiç yeniden render olmadığı
// için token'ın artık var olduğunu asla öğrenemiyordu (gerçek
// bug: ChatBot her login sonrası sayfa yenilenene kadar hiç
// görünmüyordu). setAuthToken + onAuthChange bu event'i merkezileştirir.
const AUTH_CHANGE_EVENT = "finedu:auth-changed";

function clearPrivateState(): void {
  invalidateCache();
  localStorage.removeItem("fch_exam_session_v1");
  localStorage.removeItem("finedu_credit_cost_analysis_v1");
}

export function setAuthToken(token: string, expiresAt?: string): void {
  clearPrivateState();
  if (expiresAt && Number.isFinite(Date.parse(expiresAt))) {
    localStorage.setItem("token_expires_at", expiresAt);
  } else {
    localStorage.removeItem("token_expires_at");
  }
  localStorage.setItem("token", token);
  window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
}

export function onAuthChange(callback: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.storageArea && event.storageArea !== localStorage) return;
    if (event.key !== "token" && event.key !== null) return;
    invalidateCache();
    callback();
  };
  window.addEventListener(AUTH_CHANGE_EVENT, callback);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(AUTH_CHANGE_EVENT, callback);
    window.removeEventListener("storage", onStorage);
  };
}

// includeJson=true iken mevcut sayfalardaki `{"Content-Type": "application/json"}`
// eklenen varyantla birebir aynı header seti üretilir.
export function authHeaders(includeJson = false): Record<string, string> {
  const headers: Record<string, string> = {
    ...(getAuthToken() ? { Authorization: `Token ${getAuthToken()}` } : {}),
  };
  if (includeJson) {
    headers["Content-Type"] = "application/json";
  }
  return headers;
}

// Tek kaynak: logout / session-expiry sonrası temizlenmesi gereken her şey.
// localStorage["token"] silinmezse eski token'lı istekler tekrar 401 üretmeye
// devam eder; apiCache silinmezse bir sonraki kullanıcı önceki kullanıcının
// /api/me/ verisini (rol, isim, rozetler) görebilir (user isolation).
export function clearSession(): void {
  localStorage.removeItem("token_expires_at");
  localStorage.removeItem("token");
  clearPrivateState();
  window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
}

export function handleUnauthorized(token: string | null): void {
  if (getAuthToken() !== token) return;
  clearSession();
  if (window.location.pathname !== "/login") window.location.href = "/login";
}

// A failed server revocation is not reported as a successful logout. The user
// can retry; a subsequent 401 also confirms that the credential is unusable.
export async function logoutSession(): Promise<boolean> {
  const token = getAuthToken();
  if (token) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(`${API_BASE_URL}/api/logout/`, {
        method: "POST", headers: { Authorization: `Token ${token}` }, signal: controller.signal,
      });
      if (!response.ok && response.status !== 401) throw new Error("Logout failed");
    } catch {
      if (getAuthToken() !== token) return false;
      throw new Error("Çıkış tamamlanamadı. Bağlantını kontrol edip tekrar dene.");
    } finally {
      clearTimeout(timeout);
    }
  }
  if (getAuthToken() !== token) return false;
  clearSession();
  return true;
}

// Merkezi 401 davranışı: önceden her sayfa kendi fetch'ini yapıyor,
// 401 durumunda token localStorage'da kalmaya devam ediyor ve kullanıcı stale
// bir sayfada kilitli kalabiliyordu. apiFetch yalnızca base URL + auth header +
// 401 temizliğini merkezileştirir; response.json() sorumluluğu çağırana aittir
// (mevcut sayfa davranışlarını bozmamak için body otomatik parse edilmez).
//
// NOT: /api/login/ (yanlış şifre → 401) ve /api/register/ gibi kimlik doğrulama
// gerektirmeyen public uçlar apiFetch üzerinden ÇAĞRILMAMALI — aksi halde bir
// login hatası yanlışlıkla global logout/redirect tetikler.
export async function apiFetch(url: string, options: RequestInit = {}): Promise<Response> {
  const token = getAuthToken();
  const headers = new Headers(authHeaders(true));
  new Headers(options.headers).forEach((value, name) => headers.set(name, value));

  const response = await fetch(url, { ...options, headers });

  // Discard both successful and failed responses belonging to another session.
  if (getAuthToken() !== token) throw new DOMException("Oturum değişti.", "AbortError");

  if (response.status === 401) {
    handleUnauthorized(token);
  }

  return response;
}
