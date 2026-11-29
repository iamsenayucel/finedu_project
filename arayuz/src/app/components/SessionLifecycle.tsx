import { useEffect } from "react";
import { getAuthToken, handleUnauthorized, onAuthChange } from "../utils/api";

// Server expiry is authoritative. This timer also removes visible private
// content when the browser is idle; focus/visibility catch suspended timers.
//
// Giriş yapınca sunucu token ile birlikte bitiş zamanını da (expires_at)
// gönderiyor; ben onu localStorage'da tutup tam o anda oturumu kapatan bir
// zamanlayıcı kuruyorum. Böylece bilgisayar başında bırakılan bir ekranda
// öğrencinin verisi süre dolduktan sonra açık kalmıyor. Tarayıcı arka plandaki
// sekmelerin zamanlayıcılarını durdurabildiği için sekmeye geri dönüldüğünde
// (focus / visibilitychange) kontrolü tekrar yapıyorum. Asıl karar yine
// sunucuda: buradaki saat elle değiştirilse bile süresi dolmuş token 401 alır.
export default function SessionLifecycle() {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      clearTimeout(timer);
      const token = getAuthToken();
      const expiry = Date.parse(localStorage.getItem("token_expires_at") || "");
      if (!token || !Number.isFinite(expiry)) return;
      const remaining = expiry - Date.now();
      if (remaining <= 0) handleUnauthorized(token);
      else timer = setTimeout(check, Math.min(remaining, 2_147_483_647));
    };
    const unsubscribe = onAuthChange(check);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    check();
    return () => {
      unsubscribe();
      clearTimeout(timer);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);
  return null;
}
