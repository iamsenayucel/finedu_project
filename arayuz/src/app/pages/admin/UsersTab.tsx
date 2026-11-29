import { Card, CardBody } from "../../components/Card";
import { Button } from "../../components/Button";
import { Trash2, UserPlus } from "lucide-react";
import type { AdminFormState, ModalType } from "./useAdminForm";
import { gradeLabel } from "./gradeLabel";

interface UsersTabProps {
  users: any[];
  currentUser: any;
  openModal: AdminFormState["openModal"];
  handleDelete: (type: ModalType, id: number) => void;
}

// "Kullanıcılar" sekmesi: role göre gruplanmış kullanıcı tabloları.
export function UsersTab({ users, currentUser, openModal, handleDelete }: UsersTabProps) {
  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center mb-6">
        <h2 className="text-xl font-bold text-foreground">Sistemdeki Kullanıcılar</h2>
        <Button variant="primary" onClick={() => openModal("USER", "ADD")}>
          <UserPlus className="size-4 mr-2" /> Kullanıcı Ekle
        </Button>
      </div>

      <div className="space-y-10">
        {[
          { id: "ADMIN", label: "Yöneticiler", color: "text-warning", border: "border-warning/30" },
          { id: "TEACHER", label: "Öğretmenler", color: "text-info", border: "border-info/30" },
          { id: "STUDENT", label: "Öğrenciler", color: "text-success", border: "border-success/30" }
        ].map((roleGroup) => {
          const roleUsers = users.filter((u: any) => u.role === roleGroup.id);

          return (
            <div key={roleGroup.id} className="space-y-4">
              <div className={`flex items-center gap-3 pb-2 border-b ${roleGroup.border}`}>
                <h3 className={`text-lg font-bold ${roleGroup.color}`}>{roleGroup.label}</h3>
                <span className="text-xs bg-muted text-muted-foreground px-2 py-1 rounded-full">
                  {roleUsers.length} Kişi
                </span>
              </div>

              {roleUsers.length === 0 ? (
                <p className="text-sm text-muted-foreground italic py-2 pl-2">Bu grupta henüz kullanıcı bulunmuyor.</p>
              ) : (
                <Card>
                  <CardBody className="p-0">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left">
                        <thead className="bg-muted/50 border-b border-border">
                          <tr>
                            <th className="px-6 py-3 text-sm font-semibold">Kullanıcı Adı</th>
                            <th className="px-6 py-3 text-sm font-semibold">E-posta</th>
                            <th className="px-6 py-3 text-sm font-semibold">Ad Soyad</th>
                            <th className="px-6 py-3 text-sm font-semibold">Rol</th>
                            <th className="px-6 py-3 text-sm font-semibold">Seviye</th>
                            {roleGroup.id === "STUDENT" && (
                              <th className="px-6 py-3 text-sm font-semibold">Öğrenci Kodu</th>
                            )}
                            <th className="px-6 py-3 text-sm font-semibold text-right">İşlemler</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {roleUsers.map((u: any) => (
                            <tr key={u.id} className="hover:bg-muted/30">
                              <td className="px-6 py-4 font-medium">{u.username}</td>
                              <td className="px-6 py-4 text-muted-foreground">{u.email}</td>
                              <td className="px-6 py-4">{u.first_name} {u.last_name}</td>
                              <td className="px-6 py-4">
                                <span className={`px-2 py-1 text-xs font-semibold rounded-full ${
                                  u.role === 'ADMIN' ? 'bg-warning/10 text-warning' : 
                                  u.role === 'TEACHER' ? 'bg-info/10 text-info' : 
                                  'bg-success/10 text-success'
                                }`}>
                                  {u.role === 'ADMIN' ? 'Yönetici' : 
                                   u.role === 'TEACHER' ? 'Öğretmen' : 
                                   u.role === 'STUDENT' ? 'Öğrenci' : u.role}
                                </span>
                              </td>
                              <td className="px-6 py-4">
                                {gradeLabel(u.grade_level)}
                              </td>
                              {roleGroup.id === "STUDENT" && (
                                <td className="px-6 py-4">
                                  {u.student_code ? (
                                    <span className="font-mono text-xs bg-muted px-2 py-1 rounded border border-border">
                                      {u.student_code}
                                    </span>
                                  ) : "-"}
                                </td>
                              )}
                              <td className="px-6 py-4 text-right">
                                {u.id !== currentUser?.id && (
                                  <Button variant="ghost" size="sm" className="text-destructive hover:bg-destructive/10" onClick={() => handleDelete("USER", u.id)}>
                                    <Trash2 className="size-4" />
                                  </Button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </CardBody>
                </Card>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
