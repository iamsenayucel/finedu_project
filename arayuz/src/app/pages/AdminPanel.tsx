import { useState, useEffect } from "react";
import { useNavigate } from "react-router";
import { getCached, setCached } from "../utils/apiCache";
import { API_BASE_URL, clearSession, apiFetch } from "../utils/api";
import { Navbar } from "../components/Navbar";
import { PageErrorState } from "../components/PageErrorState";
import { BookOpen, Users, BarChart2, Heart, ClipboardList } from "lucide-react";
import { useAdminForm, type ModalType } from "./admin/useAdminForm";
import { useAdminReport } from "./admin/useAdminReport";
import { useSupportPreferences } from "./admin/useSupportPreferences";
import { useSurveyResults } from "./admin/useSurveyResults";
import { useUnitsTabState } from "./admin/useUnitsTabState";
import { UnitsTab, type ReorderType } from "./admin/UnitsTab";
import { UsersTab } from "./admin/UsersTab";
import { ReportsTab } from "./admin/ReportsTab";
import { SupportTab } from "./admin/SupportTab";
import { SurveysTab } from "./admin/SurveysTab";
import { AdminFormModal } from "./admin/AdminFormModal";

type AdminTab = "units" | "users" | "reports" | "support" | "surveys";

// Yönetim paneli kabuğu: oturum/rol kontrolü + ünite ve kullanıcı listesini
// yükler, sekmeleri ve ortak modalı yerleştirir. Her sekmenin görünümü
// ./admin/*Tab.tsx'te, verisi ./admin/use*.ts hook'larında. Hook'lar burada
// (sekme açık olmasa da) çağrılır ki sekmeler arasında geçişte filtre, sayfa
// ve çekilmiş veri korunsun — sekme bileşenleri yalnızca görünümdür.
export default function AdminPanel() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<AdminTab>("units");

  const [currentUser, setCurrentUser] = useState<any>(null);
  const [units, setUnits] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const unitsView = useUnitsTabState();
  const reportState = useAdminReport(activeTab === "reports");
  const supportState = useSupportPreferences(activeTab === "support");
  const surveyState = useSurveyResults(activeTab === "surveys");

  const fetchData = async () => {
    const token = localStorage.getItem("token");
    if (!token) return navigate("/login");

    setLoadError(false);

    try {
      const cachedMe = getCached("me");

      const [meRes, unitsRes, usersRes] = await Promise.all([
        cachedMe ? Promise.resolve(null) : apiFetch(`${API_BASE_URL}/api/me/`),
        apiFetch(`${API_BASE_URL}/api/units/`),
        apiFetch(`${API_BASE_URL}/api/users/`)
      ]);

      // 401: apiFetch zaten global session-expiry akışını (clearSession +
      // /login redirect) tetikledi — burada tekrar işlem yapmaya gerek yok.
      if ((meRes && meRes.status === 401) || unitsRes.status === 401 || usersRes.status === 401) {
        return;
      }

      // /api/me/ herkesin erişebildiği bir uç — başarısızsa bu her zaman
      // gerçek bir hata demektir (rol farketmeksizin).
      if (meRes && !meRes.ok) {
        setLoadError(true);
        return;
      }

      let meData = cachedMe;
      if (meRes) {
        meData = await meRes.json();
        setCached("me", meData);
      }
      // Rol kontrolü units/users kontrolünden ÖNCE gelmeli: /api/users/
      // ADMIN olmayan biri için backend'de bilinçli olarak 403 döner (bkz.
      // sunucu logu) — bu durum bir "request failure" değil, zaten
      // navigate("/dashboard") ile ele alınacak bir yetki farkı. Sırayı
      // tersine çevirmek (önce ok-check) ADMIN olmayan kullanıcıyı yanlışlıkla
      // error state'te /admin'de bırakıyordu (AŞAMA 5 kapanış — regression
      // burada yakalandı ve düzeltildi).
      if (meData.user.role !== "ADMIN") {
        return navigate("/dashboard");
      }

      // Buraya yalnızca gerçek ADMIN ulaşır — units/users burada başarısız
      // olursa gerçek bir hata demektir (403 artık rol-bazlı beklenen bir
      // şey değil, admin zaten backend'de yetkili). units/users'ı []
      // bırakıp "henüz veri yok" gibi göstermek yanlış olur — gerçek empty
      // state ile request failure birbirine karışmamalı (AŞAMA 5 kapanış).
      if (!unitsRes.ok || !usersRes.ok) {
        setLoadError(true);
        return;
      }

      setCurrentUser(meData.user);

      const fetchedUnits = await unitsRes.json();
      fetchedUnits.sort((a: any, b: any) => (a.order || 0) - (b.order || 0));
      fetchedUnits.forEach((u: any) => {
        if(u.subtopics) {
          u.subtopics.sort((a: any, b: any) => (a.order || 0) - (b.order || 0));
          u.subtopics.forEach((s: any) => {
            if(s.contents) s.contents.sort((a: any, b: any) => (a.order || 0) - (b.order || 0));
          });
        }
      });

      setUnits(fetchedUnits);
      setUsers(await usersRes.json());
    } catch (error) {
      // Network hatası / JSON parse hatası — oturum sorunu değil.
      console.error(error);
      setLoadError(true);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => { fetchData(); }, []);

  const form = useAdminForm(fetchData);

  const handleMove = async (type: ReorderType, list: any[], index: number, direction: "UP" | "DOWN") => {
    if ((direction === "UP" && index === 0) || (direction === "DOWN" && index === list.length - 1)) return;

    const newList = [...list];
    const swapIndex = direction === "UP" ? index - 1 : index + 1;
    [newList[index], newList[swapIndex]] = [newList[swapIndex], newList[index]];

    const itemsPayload = newList.map((item, i) => ({ id: item.id, order: i + 1 }));

    try {
      const res = await apiFetch(`${API_BASE_URL}/api/reorder/`, {
        method: "POST",
        body: JSON.stringify({ type, items: itemsPayload })
      });

      if (res.ok) {
        fetchData();
      } else {
        console.error("Sıralama kaydedilemedi.");
      }
    } catch (error) {
      console.error("Bağlantı hatası", error);
    }
  };

  const handleDelete = async (type: ModalType, id: number) => {
    if (!window.confirm("Bunu kalıcı olarak silmek istediğinize emin misiniz?")) return;
    const endpoints: Record<ModalType, string> = { "UNIT": "units", "SUBTOPIC": "subtopics", "CONTENT": "contents", "USER": "users" };
    try {
      const res = await apiFetch(`${API_BASE_URL}/api/${endpoints[type]}/${id}/`, {
        method: "DELETE"
      });
      if (res.ok) fetchData();
    } catch (error) { console.error(error); }
  };

  if (isLoading) return <div className="p-10 text-center font-bold text-primary">Yükleniyor...</div>;

  if (loadError) {
    return (
      <div className="min-h-screen bg-background">
        <Navbar userName={currentUser?.first_name || "Admin"} onLogout={() => { clearSession(); navigate("/login"); }} />
        <PageErrorState title="Yönetim paneli verileri yüklenemedi" onRetry={() => { setIsLoading(true); fetchData(); }} />
      </div>
    );
  }

  const tabClass = (tab: AdminTab) =>
    `px-6 py-3 font-medium transition-colors border-b-2 ${activeTab === tab ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`;

  return (
    <div className="min-h-screen bg-background">
      <Navbar userName={currentUser?.first_name || "Admin"} onLogout={() => { clearSession(); navigate("/login"); }} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <h1 className="text-3xl font-bold text-foreground mb-8">İçerik Yönetim Paneli</h1>

        <div className="flex gap-2 mb-6 border-b border-border">
          <button onClick={() => setActiveTab("units")} className={tabClass("units")}>
            <BookOpen className="size-4 inline mr-2" /> Eğitim İçerikleri
          </button>
          <button onClick={() => setActiveTab("users")} className={tabClass("users")}>
            <Users className="size-4 inline mr-2" /> Kullanıcılar
          </button>
          <button onClick={() => setActiveTab("reports")} className={tabClass("reports")}>
            <BarChart2 className="size-4 inline mr-2" /> Raporlar
          </button>
          <button onClick={() => setActiveTab("support")} className={tabClass("support")}>
            <Heart className="size-4 inline mr-2" /> Sosyal Sorumluluk Tercihleri
          </button>
          <button onClick={() => setActiveTab("surveys")} className={tabClass("surveys")}>
            <ClipboardList className="size-4 inline mr-2" /> Anket Sonuçları
          </button>
        </div>

        {activeTab === "units" && (
          <UnitsTab
            {...unitsView}
            units={units}
            openModal={form.openModal}
            handleMove={handleMove}
            handleDelete={handleDelete}
          />
        )}

        {activeTab === "users" && (
          <UsersTab users={users} currentUser={currentUser} openModal={form.openModal} handleDelete={handleDelete} />
        )}
      </div>

      {/* Bu üç sekme tarihsel olarak max-w-7xl kapsayıcısının DIŞINDA
          (tam genişlik, kendi px-4 md:px-6 boşluğuyla) render ediliyor. */}
      {activeTab === "reports" && <ReportsTab {...reportState} />}
      {activeTab === "support" && <SupportTab {...supportState} />}
      {activeTab === "surveys" && <SurveysTab {...surveyState} />}

      <AdminFormModal {...form} />
    </div>
  );
}
