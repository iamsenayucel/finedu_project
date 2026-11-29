import { useState } from "react";
import { API_BASE_URL, apiFetch, getAuthToken, handleUnauthorized } from "../../utils/api";
import { GAME_OPTIONS } from "../../../components/games/gameRegistry";

export type ModalType = "UNIT" | "SUBTOPIC" | "CONTENT" | "USER";
export type ModalAction = "ADD" | "EDIT";

export interface ModalState {
  isOpen: boolean;
  type: ModalType;
  action: ModalAction;
  parentId: number | null;
  data: any;
}

const EMPTY_FORM = {
  title: "", target_grade: "", badge_name: "", contentType: "VIDEO", videoUrl: "",
  gameCode: "", email: "", firstName: "", lastName: "", password: "", role: "STUDENT",
};

export type AdminFormData = typeof EMPTY_FORM;

// Ortak ekle/düzenle modalının durumu ve gönderimi (ünite, alt başlık, içerik,
// kullanıcı). `onSaved` başarılı kayıttan sonra çağrılır (AdminPanel listeyi
// yeniden çeker).
export function useAdminForm(onSaved: () => void) {
  const [modal, setModal] = useState<ModalState>({
    isOpen: false,
    type: "UNIT",
    action: "ADD",
    parentId: null,
    data: null,
  });
  const [formData, setFormData] = useState<AdminFormData>(EMPTY_FORM);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  const openModal = (type: ModalType, action: ModalAction, parentId: number | null = null, data: any = null) => {
    setModal({ isOpen: true, type, action, parentId, data });
    setVideoFile(null);

    if (action === "EDIT" && data && type !== "USER") {
      setFormData({
        title: data.title || data.contentTitle || "",
        target_grade: data.target_grade || "",
        badge_name: data.badge_name || "",
        contentType: data.content_type || "VIDEO",
        videoUrl: data.video_url || "",
        gameCode: data.game_code || "",
        email: "", firstName: "", lastName: "", password: "", role: "STUDENT"
      });
    } else {
      setFormData(EMPTY_FORM);
    }
  };

  const handleModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (modal.type === "USER") {
      if (!formData.firstName || !formData.lastName || !formData.email || !formData.password) return;
      if (formData.role === "STUDENT" && !formData.target_grade) return;
    }

    setIsSaving(true);
    const token = getAuthToken();
    let url = "";
    const method = modal.action === "ADD" ? "POST" : "PUT";
    let isFormData = false;
    let bodyData: any = {};
    const formPayload = new FormData();

    if (modal.type === "UNIT") {
      url = modal.action === "ADD" ? `${API_BASE_URL}/api/units/` : `${API_BASE_URL}/api/units/${modal.data.id}/`;
      bodyData = { title: formData.title, badge_name: formData.badge_name, target_grade: formData.target_grade };
    } else if (modal.type === "SUBTOPIC") {
      url = modal.action === "ADD" ? `${API_BASE_URL}/api/subtopics/add/` : `${API_BASE_URL}/api/subtopics/${modal.data.id}/`;
      bodyData = { title: formData.title, unitId: modal.parentId };
    } else if (modal.type === "CONTENT") {
      isFormData = true;
      url = modal.action === "ADD" ? `${API_BASE_URL}/api/contents/add/` : `${API_BASE_URL}/api/contents/${modal.data.id}/`;
      let finalTitle = formData.title;
      if (formData.contentType === "GAME") {
        if (!formData.gameCode) { setIsSaving(false); return; }
        const selectedGame = GAME_OPTIONS.find(g => g.value === formData.gameCode);
        finalTitle = selectedGame ? selectedGame.label : "İnteraktif Oyun";
        formPayload.append("game_code", formData.gameCode);
      }
      formPayload.append("contentTitle", finalTitle);
      formPayload.append("contentType", formData.contentType);
      if (modal.parentId) formPayload.append("subtopicId", String(modal.parentId));

      if (formData.contentType === "VIDEO") {
        if (videoFile) formPayload.append("video_file", videoFile);
        else if (modal.action === "ADD") { setIsSaving(false); return; }
      }
    } else if (modal.type === "USER") {
      url = `${API_BASE_URL}/api/register/`;
      bodyData = {
        username: formData.email, email: formData.email, first_name: formData.firstName,
        last_name: formData.lastName, password: formData.password, role: formData.role,
        grade_level: formData.role === "STUDENT" ? formData.target_grade : null,
      };
    }

    try {
      if (isFormData) {
        await new Promise((resolve, reject) => {
          // Video upload progress'i için fetch değil XMLHttpRequest kullanılıyor
          // (fetch'in upload progress event'i yok) — bu yüzden apiFetch'in
          // merkezi 401 davranışına buradan giremiyor, ayrıca ele alınıyor.
          const xhr = new XMLHttpRequest();
          xhr.open(method, url, true);
          xhr.setRequestHeader("Authorization", `Token ${token}`);
          xhr.upload.onprogress = (event) => {
            if (event.lengthComputable) setUploadProgress(Math.round((event.loaded * 100) / event.total));
          };
          xhr.onload = () => {
            if (getAuthToken() !== token) {
              reject("Oturum değişti.");
              return;
            }
            if (xhr.status === 401) {
              handleUnauthorized(token);
              reject("Unauthorized");
              return;
            }
            if (xhr.status >= 200 && xhr.status < 300) resolve(JSON.parse(xhr.responseText));
            else reject(JSON.parse(xhr.responseText));
          };
          xhr.onerror = () => reject("Network Error");
          xhr.send(formPayload);
        });
      } else {
        const res = await apiFetch(url, { method, body: JSON.stringify(bodyData) });
        if (!res.ok) throw new Error("İşlem başarısız");
      }
      setModal({ ...modal, isOpen: false });
      onSaved();
      setUploadProgress(0);
    } catch (error: any) {
      console.error(error);
    } finally {
      setIsSaving(false);
      setUploadProgress(0);
    }
  };

  return {
    modal, setModal, formData, setFormData, setVideoFile, isSaving, uploadProgress,
    openModal, handleModalSubmit,
  };
}

export type AdminFormState = ReturnType<typeof useAdminForm>;
