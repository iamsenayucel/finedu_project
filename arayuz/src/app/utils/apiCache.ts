// Basit in-memory cache - sayfa yenilenene kadar geçerli
//
// Dashboard, Profil ve Admin paneli arasında gezerken aynı GET isteklerini
// (özellikle /api/me/) tekrar tekrar atmamak için kullanıyorum. Bilerek
// localStorage'a değil belleğe yazıyorum: sayfa yenilenince sıfırlanıyor.
// Çıkışta ve 401'de clearSession() bu önbelleği tamamen temizliyor; aynı
// tarayıcıda başka biri giriş yaparsa önceki kullanıcının verisini görmesin.
const TTL = 5 * 60 * 1000; // 5 dakika

interface Entry { data: any; ts: number }
const store: Record<string, Entry> = {};

export function getCached(key: string): any | null {
  const e = store[key];
  if (!e) return null;
  if (Date.now() - e.ts > TTL) { delete store[key]; return null; }
  return e.data;
}

export function setCached(key: string, data: any): void {
  store[key] = { data, ts: Date.now() };
}

export function invalidateCache(...keys: string[]): void {
  if (keys.length === 0) Object.keys(store).forEach(k => delete store[k]);
  else keys.forEach(k => delete store[k]);
}
