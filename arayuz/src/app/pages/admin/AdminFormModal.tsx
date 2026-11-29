import { Button } from "../../components/Button";
import { Input, Select } from "../../components/Input";
import { X } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { GAME_OPTIONS } from "../../../components/games/gameRegistry";
import type { AdminFormState } from "./useAdminForm";

// Ortak ekle/düzenle modalı (ünite, alt başlık, içerik, kullanıcı). Durum ve
// gönderim useAdminForm'da.
export function AdminFormModal(props: AdminFormState) {
  const {
    modal, setModal, formData, setFormData, setVideoFile, isSaving, uploadProgress,
    handleModalSubmit,
  } = props;

  return (
    <AnimatePresence>
      {modal.isOpen && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-background rounded-xl w-full max-w-lg shadow-2xl overflow-hidden">
            <div className="flex justify-between items-center p-4 border-b border-border bg-muted/30">
              <h3 className="font-bold text-lg">
                {modal.action === "ADD" ? "Yeni " : "Düzenle: "}
                {modal.type === "UNIT" ? "Ünite" : 
                 modal.type === "SUBTOPIC" ? "Alt Başlık" : 
                 modal.type === "USER" ? "Kullanıcı" : "İçerik"}
              </h3>
              <button onClick={() => setModal({ ...modal, isOpen: false })} className="p-1 hover:bg-muted rounded-full transition-colors">
                <X className="size-5" />
              </button>
            </div>

            <div className="p-6">
              <form onSubmit={handleModalSubmit} className="space-y-4">

                {modal.type === "UNIT" && (
                  <>
                    <Input label="Ünite Başlığı" value={formData.title} onChange={(e) => setFormData({...formData, title: e.target.value})} required />
                    <div className="grid grid-cols-2 gap-4">
                      <Input label="Rozet Adı" value={formData.badge_name} onChange={(e) => setFormData({...formData, badge_name: e.target.value})} required />
                      <Select label="Eğitim Seviyesi" value={formData.target_grade} onChange={(e) => setFormData({...formData, target_grade: e.target.value})} options={[
                        { value: "", label: "Seçiniz" }, 
                        { value: "PRIMARY", label: "İlkokul" }, 
                        { value: "MIDDLE", label: "Ortaokul" }, 
                        { value: "HIGH", label: "Lise" }, 
                        { value: "UNIVERSITY_FINANCE", label: "Üniversite (Finans/İşletme)" },
                        { value: "UNIVERSITY_GENERAL", label: "Üniversite (Genel)" }
                      ]} required />
                    </div>
                  </>
                )}

                {modal.type === "SUBTOPIC" && (
                  <Input label="Alt Başlık Adı" placeholder="Örn: Paranın Tarihi" value={formData.title} onChange={(e) => setFormData({...formData, title: e.target.value})} required />
                )}

                {modal.type === "CONTENT" && (
                  <>
                    <Select label="İçerik Tipi" value={formData.contentType} onChange={(e) => setFormData({...formData, contentType: e.target.value})} options={[
                      { value: "VIDEO", label: "Video" }, { value: "GAME", label: "Oyun" }
                    ]} required />

                    {formData.contentType === "VIDEO" && (
                      <>
                        <Input label="İçerik Başlığı" value={formData.title} onChange={(e) => setFormData({...formData, title: e.target.value})} required />
                        <div className="mt-4">
                          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                            Sisteme Video Yükle (.mp4, .webm, .mov, .m4v)
                          </label>
                          <input
                            type="file"
                            accept="video/mp4,video/webm,video/quicktime,video/x-m4v"
                            onChange={(e) => {
                              if (e.target.files && e.target.files[0]) {
                                setVideoFile(e.target.files[0]);
                              }
                            }}
                            className="w-full px-3 py-2 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary bg-background"
                          />
                          <p className="text-xs text-muted-foreground mt-1">
                            İzin verilen formatlar: MP4, WebM, MOV, M4V — maksimum 100MB.
                          </p>
                          {modal.action === "EDIT" && (
                            <p className="text-xs text-muted-foreground mt-1">
                              Mevcut videoyu değiştirmek istemiyorsanız boş bırakın.
                            </p>
                          )}
                        </div>
                      </>
                    )}

                    {formData.contentType === "GAME" && (
                      <Select 
                        label="Hangi Oyunu Eklemek İstiyorsunuz?" 
                        value={formData.gameCode} 
                        onChange={(e) => setFormData({...formData, gameCode: e.target.value})} 
                        options={[
                          { value: "", label: "Lütfen bir oyun seçin..." },
                          ...GAME_OPTIONS
                        ]} 
                        required 
                      />
                    )}
                  </>
                )}

                {modal.type === "USER" && (
                  <>
                    <div className="grid grid-cols-2 gap-4">
                      <Input label="Ad" value={formData.firstName} onChange={(e) => setFormData({...formData, firstName: e.target.value})} />
                      <Input label="Soyad" value={formData.lastName} onChange={(e) => setFormData({...formData, lastName: e.target.value})} />
                    </div>
                    <Input label="E-posta" type="email" value={formData.email} onChange={(e) => setFormData({...formData, email: e.target.value})} />
                    <Input label="Şifre" type="password" placeholder="••••••••" value={formData.password} onChange={(e) => setFormData({...formData, password: e.target.value})} />
                    <div className="grid grid-cols-2 gap-4">
                      <Select label="Rol" value={formData.role} onChange={(e) => setFormData({...formData, role: e.target.value})} options={[
                        { value: "STUDENT", label: "Öğrenci" }, 
                        { value: "TEACHER", label: "Öğretmen" }, 
                        { value: "ADMIN", label: "Yönetici" }
                      ]} />
                      {formData.role === "STUDENT" && (
                        <Select label="Eğitim Seviyesi" value={formData.target_grade} onChange={(e) => setFormData({...formData, target_grade: e.target.value})} options={[
                          { value: "", label: "Seçiniz" }, 
                          { value: "PRIMARY", label: "İlkokul" }, 
                          { value: "MIDDLE", label: "Ortaokul" }, 
                          { value: "HIGH", label: "Lise" }, 
                          { value: "UNIVERSITY", label: "Üniversite" }
                        ]} />
                      )}
                    </div>
                  </>
                )}

                <div className="flex flex-col gap-3 pt-4 border-t border-border">
                  {isSaving && uploadProgress > 0 && formData.contentType === "VIDEO" && (
                    <div className="w-full">
                      <div className="flex justify-between text-xs mb-1 text-muted-foreground font-semibold">
                        <span>Video Yükleniyor...</span>
                        <span>{uploadProgress}%</span>
                      </div>
                      <div className="w-full bg-muted rounded-full h-2.5 overflow-hidden border border-border">
                        <div 
                          className="bg-primary h-2.5 transition-all duration-300 ease-out" 
                          style={{ width: `${uploadProgress}%` }}
                        ></div>
                      </div>
                    </div>
                  )}

                  <Button type="submit" variant="primary" fullWidth disabled={isSaving}>
                    {isSaving ? "İşlem yapılıyor..." : (modal.action === "ADD" ? "Kaydet" : "Güncelle")}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
