import { Navigate, Outlet, useLocation } from "react-router";
import { getAuthToken, onAuthChange } from "../utils/api";
import { useEffect, useState } from "react";

// Route-level authentication gate. Önceden her sayfa kendi useEffect'inde
// `if (!token) navigate("/login")` yapıyordu — bu hem tutarsızdı (bazı
// sayfalar token'ı silmiyordu bile) hem de sayfa bir an render olduktan
// sonra yönlendiriyordu. Bu guard, korumalı route'ların component'i hiç
// mount olmadan önce anonim kullanıcıyı /login'e yönlendirir.
//
// Bu yalnızca bir UX katmanıdır — gerçek yetkilendirme backend'de
// (DRF TokenAuthentication + permission sınıfları) uygulanır ve değişmedi.
export default function RequireAuth() {
  const location = useLocation();
  const [token, setToken] = useState(getAuthToken);
  useEffect(() => onAuthChange(() => setToken(getAuthToken())), []);

  if (!token) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  // key={token}: başka bir hesapla giriş yapılırsa korumalı sayfaları sıfırdan
  // kuruyorum, önceki kullanıcının ekrandaki verisi yeni oturuma taşınmıyor.
  return <Outlet key={token} />;
}
