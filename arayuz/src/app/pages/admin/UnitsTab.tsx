import { Button } from "../../components/Button";
import {
  Plus, BookOpen, Video, Gamepad2, Trash2, Edit, ChevronDown, ChevronRight, Layers,
  ArrowUp, ArrowDown,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import type { AdminFormState, ModalType } from "./useAdminForm";
import type { UnitsTabState } from "./useUnitsTabState";

export type ReorderType = "UNIT" | "SUBTOPIC" | "CONTENT";

interface UnitsTabProps extends UnitsTabState {
  units: any[];
  openModal: AdminFormState["openModal"];
  handleMove: (type: ReorderType, list: any[], index: number, direction: "UP" | "DOWN") => void;
  handleDelete: (type: ModalType, id: number) => void;
}

// "Eğitim İçerikleri" sekmesi: seviyeye göre gruplanmış ünite → alt başlık →
// içerik ağacı; arama, sıralama, ekle/düzenle/sil.
export function UnitsTab(props: UnitsTabProps) {
  const {
    units, openModal, handleMove, handleDelete, searchQuery, setSearchQuery,
    expandedUnitId, setExpandedUnitId, expandedSubtopicId, setExpandedSubtopicId,
  } = props;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 mb-6">
        <h2 className="text-xl font-bold">Mevcut Üniteler</h2>
        <div className="flex gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-72">
            <input
              type="text"
              placeholder="Ünite, konu veya içerik ara..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
            />
            <svg className="absolute left-2.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </div>
          <Button variant="primary" onClick={() => openModal("UNIT", "ADD")}>
            <Plus className="size-4 mr-2" /> Yeni Ünite
          </Button>
        </div>
      </div>

      {searchQuery.trim() && (
        <p className="text-sm text-muted-foreground -mt-2 mb-2">
          "<span className="font-semibold text-foreground">{searchQuery}</span>" için sonuçlar
        </p>
      )}

      <div className="space-y-10">
        {[
          { id: "PRIMARY", label: "İlkokul Seviyesi", color: "text-success", border: "border-success/30" },
          { id: "MIDDLE", label: "Ortaokul Seviyesi", color: "text-info", border: "border-info/30" },
          { id: "HIGH", label: "Lise Seviyesi", color: "text-warning", border: "border-warning/30" },
          { id: "UNIVERSITY_FINANCE", label: "Üniversite (Finans/İşletme)", color: "text-purple-600", border: "border-purple-600/30" },
          { id: "UNIVERSITY_GENERAL", label: "Üniversite (Genel)", color: "text-indigo-500", border: "border-indigo-500/30" },
          { id: "OTHER", label: "Seviyesi Belirtilmemiş", color: "text-muted-foreground", border: "border-border" }
        ].map((grade) => {
          const q = searchQuery.trim().toLowerCase();
          const baseUnits = grade.id === "OTHER"
            ? units.filter((u: any) => !["PRIMARY", "MIDDLE", "HIGH", "UNIVERSITY_FINANCE", "UNIVERSITY_GENERAL"].includes(u.target_grade))
            : units.filter((u: any) => u.target_grade === grade.id);

          const gradeUnits = q
            ? baseUnits.filter((u: any) =>
                u.title?.toLowerCase().includes(q) ||
                u.subtopics?.some((st: any) =>
                  st.title?.toLowerCase().includes(q) ||
                  st.contents?.some((c: any) => c.title?.toLowerCase().includes(q))
                )
              )
            : baseUnits;

          if (gradeUnits.length === 0) return null;

          return (
            <div key={grade.id} className="space-y-4">
              <div className={`flex items-center gap-3 pb-2 border-b ${grade.border}`}>
                <h3 className={`text-lg font-bold ${grade.color}`}>{grade.label}</h3>
                <span className="text-xs bg-muted text-muted-foreground px-2 py-1 rounded-full">{gradeUnits.length} Ünite</span>
              </div>

              {gradeUnits.length === 0 ? (
                <p className="text-sm text-muted-foreground italic py-2 pl-2">Bu seviyeye henüz ünite eklenmemiş.</p>
              ) : (
                <div className="space-y-4 pl-1">
                  {gradeUnits.map((unit: any, index: number) => (
                    <div key={unit.id} className="border border-border rounded-xl overflow-hidden bg-card shadow-sm">
                      <div className={`flex items-center justify-between p-4 cursor-pointer hover:bg-muted/30 transition-colors ${expandedUnitId === unit.id ? 'bg-muted/20' : ''}`}
                           onClick={() => setExpandedUnitId(expandedUnitId === unit.id ? null : unit.id)}>
                        <div className="flex items-center gap-3">
                          {expandedUnitId === unit.id ? <ChevronDown className="size-5 text-primary" /> : <ChevronRight className="size-5 text-muted-foreground" />}
                          <div className="bg-primary/10 p-2 rounded-lg"><BookOpen className="size-5 text-primary" /></div>
                          <div>
                            <h3 className="font-bold text-lg">{unit.title}</h3>
                            <p className="text-xs text-muted-foreground">{unit.subtopics?.length || 0} Alt Başlık</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                          {/* ÜNİTE YÖN OKLARI (BÜYÜTÜLDÜ) */}
                          <Button variant="ghost" size="sm" className="h-10 w-10 p-0" onClick={() => handleMove("UNIT", gradeUnits, index, "UP")} disabled={index === 0}>
                            <ArrowUp className="size-5 text-primary" />
                          </Button>
                          <Button variant="ghost" size="sm" className="h-10 w-10 p-0" onClick={() => handleMove("UNIT", gradeUnits, index, "DOWN")} disabled={index === gradeUnits.length - 1}>
                            <ArrowDown className="size-5 text-primary" />
                          </Button>

                          <div className="w-px h-6 bg-border mx-1"></div> 

                          <Button variant="outline" size="sm" className="h-10 w-10 p-0" onClick={() => openModal("UNIT", "EDIT", null, unit)}>
                            <Edit className="size-5" />
                          </Button>
                          <Button variant="destructive" size="sm" className="h-10 w-10 p-0" onClick={() => handleDelete("UNIT", unit.id)}>
                            <Trash2 className="size-5" />
                          </Button>
                        </div>
                      </div>

                      <AnimatePresence>
                        {expandedUnitId === unit.id && (
                          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="border-t border-border bg-muted/5">
                            <div className="p-4 pl-12 space-y-3">
                              <div className="flex justify-between items-center mb-2">
                                <span className="text-sm font-semibold text-muted-foreground">Alt Başlıklar</span>
                                <Button variant="info" size="sm" onClick={() => openModal("SUBTOPIC", "ADD", unit.id)}>
                                  <Plus className="size-3 mr-1" /> Alt Başlık Ekle
                                </Button>
                              </div>

                              {unit.subtopics?.length === 0 && <p className="text-sm text-muted-foreground italic">Henüz alt başlık yok.</p>}

                              {unit.subtopics?.map((sub: any, subIndex: number) => (
                                <div key={sub.id} className="border border-info/20 rounded-lg overflow-hidden bg-background">
                                  <div className={`flex items-center justify-between p-3 cursor-pointer hover:bg-info/5 ${expandedSubtopicId === sub.id ? 'bg-info/10' : ''}`}
                                       onClick={() => setExpandedSubtopicId(expandedSubtopicId === sub.id ? null : sub.id)}>
                                    <div className="flex items-center gap-2">
                                      {expandedSubtopicId === sub.id ? <ChevronDown className="size-4 text-info" /> : <ChevronRight className="size-4 text-muted-foreground" />}
                                      <Layers className="size-4 text-info" />
                                      <span className="font-semibold">{sub.title}</span>
                                    </div>
                                    <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                                      {/* ALT BAŞLIK YÖN OKLARI (BÜYÜTÜLDÜ) */}
                                      <Button variant="ghost" size="sm" className="h-10 w-10 p-0" onClick={() => handleMove("SUBTOPIC", unit.subtopics, subIndex, "UP")} disabled={subIndex === 0}>
                                        <ArrowUp className="size-5 text-info" />
                                      </Button>
                                      <Button variant="ghost" size="sm" className="h-10 w-10 p-0" onClick={() => handleMove("SUBTOPIC", unit.subtopics, subIndex, "DOWN")} disabled={subIndex === unit.subtopics.length - 1}>
                                        <ArrowDown className="size-5 text-info" />
                                      </Button>

                                      <div className="w-px h-5 bg-border mx-1"></div> 

                                      <Button variant="ghost" size="sm" className="h-10 w-10 p-0" onClick={() => openModal("SUBTOPIC", "EDIT", null, sub)}>
                                        <Edit className="size-5 text-info" />
                                      </Button>
                                      <Button variant="ghost" size="sm" className="h-10 w-10 p-0 text-destructive hover:bg-destructive/10" onClick={() => handleDelete("SUBTOPIC", sub.id)}>
                                        <Trash2 className="size-5 text-destructive" />
                                      </Button>
                                    </div>
                                  </div>

                                  <AnimatePresence>
                                    {expandedSubtopicId === sub.id && (
                                      <motion.div initial={{ height: 0 }} animate={{ height: "auto" }} exit={{ height: 0 }} className="border-t border-info/20 bg-info/5">
                                        <div className="p-3 pl-10 space-y-2">
                                          <div className="flex justify-between items-center mb-2">
                                            <span className="text-xs font-semibold text-muted-foreground">İçerikler</span>
                                            <Button variant="success" size="sm" onClick={() => openModal("CONTENT", "ADD", sub.id)}>
                                              <Plus className="size-3 mr-1" /> İçerik Ekle
                                            </Button>
                                          </div>

                                          {sub.contents?.length === 0 && <p className="text-xs text-muted-foreground italic">İçerik yok.</p>}

                                          {sub.contents?.map((content: any, contentIndex: number) => (
                                            <div key={content.id} className="flex items-center justify-between p-2 bg-background rounded border border-border">
                                              <div className="flex items-center gap-2">
                                                {content.content_type === "VIDEO" ? <Video className="size-4 text-success" /> : <Gamepad2 className="size-4 text-warning" />}
                                                <span className="text-sm font-medium">{content.title}</span>
                                              </div>
                                              <div className="flex items-center gap-1">
                                                {/* İÇERİK YÖN OKLARI (BÜYÜTÜLDÜ) */}
                                                <Button variant="ghost" size="sm" className="h-9 w-9 p-0" onClick={() => handleMove("CONTENT", sub.contents, contentIndex, "UP")} disabled={contentIndex === 0}>
                                                  <ArrowUp className="size-4 text-success" />
                                                </Button>
                                                <Button variant="ghost" size="sm" className="h-9 w-9 p-0" onClick={() => handleMove("CONTENT", sub.contents, contentIndex, "DOWN")} disabled={contentIndex === sub.contents.length - 1}>
                                                  <ArrowDown className="size-4 text-success" />
                                                </Button>

                                                <div className="w-px h-4 bg-border mx-1"></div> 

                                                <Button variant="ghost" size="sm" className="h-9 w-9 p-0" onClick={() => openModal("CONTENT", "EDIT", null, content)}>
                                                  <Edit className="size-4" />
                                                </Button>
                                                <Button variant="ghost" size="sm" className="h-9 w-9 p-0 text-destructive" onClick={() => handleDelete("CONTENT", content.id)}>
                                                  <Trash2 className="size-4" />
                                                </Button>
                                              </div>
                                            </div>
                                          ))}
                                        </div>
                                      </motion.div>
                                    )}
                                  </AnimatePresence>
                                </div>
                              ))}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
