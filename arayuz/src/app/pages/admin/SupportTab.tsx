import { Card, CardBody } from "../../components/Card";
import { Button } from "../../components/Button";
import { Input, Select } from "../../components/Input";
import { Activity, BarChart2, Heart, Search } from "lucide-react";
import { gradeLabel } from "./gradeLabel";
import { Pagination } from "./Pagination";
import type { SupportPreferencesState } from "./useSupportPreferences";

// "Sosyal Sorumluluk Tercihleri" (Değerler Köprüsü) sekmesi: kurum bazlı
// istatistikler + filtrelenebilir, sayfalı tercih tablosu.
export function SupportTab(props: SupportPreferencesState) {
  const {
    supportStats, supportStatsLoading, supportOrganizations, supportRows, supportTableLoading,
    supportPage, setSupportPage, supportTotalPages, supportFilters, supportFilterInput,
    setSupportFilterInput, fetchSupportStats, fetchSupportPreferences, applySupportFilters,
  } = props;

  return (
    <div className="space-y-6 px-4 md:px-6">
      <div className="flex items-center justify-between mb-2">
        <div>
          <h2 className="text-xl font-bold">Sosyal Sorumluluk Tercihleri</h2>
          <p className="text-xs text-muted-foreground mt-1">
            Öğrencilerin "hangi kurumu desteklemek isterdim" tercihleri — gerçek bağış/ödeme içermez.
          </p>
        </div>
        <button
          onClick={() => { fetchSupportStats(); fetchSupportPreferences(supportPage, supportFilters); }}
          className="flex items-center gap-2 text-sm text-primary hover:underline font-medium"
        >
          <Activity className="size-4" /> Yenile
        </button>
      </div>

      {supportStatsLoading && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => <div key={i} className="h-24 rounded-xl animate-pulse bg-muted" />)}
        </div>
      )}

      {supportStats && !supportStatsLoading && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="rounded-xl border-2 p-4 bg-rose-50 border-rose-200 text-rose-700">
              <div className="text-2xl mb-1">💝</div>
              <div className="text-3xl font-black">{supportStats.total_students_with_preference}</div>
              <div className="text-sm font-medium mt-1">Tercih Yapan Öğrenci</div>
            </div>
            {supportStats.by_organization.map((org: any, i: number) => (
              <div key={org.organization_id} className={`rounded-xl border-2 p-4 ${['bg-blue-50 border-blue-200 text-blue-700', 'bg-emerald-50 border-emerald-200 text-emerald-700', 'bg-amber-50 border-amber-200 text-amber-700', 'bg-purple-50 border-purple-200 text-purple-700'][i % 4]}`}>
                <div className="text-2xl mb-1">🏛️</div>
                <div className="text-3xl font-black">{org.count}</div>
                <div className="text-sm font-medium mt-1 truncate" title={org.organization_name}>{org.organization_name}</div>
              </div>
            ))}
          </div>

          <Card>
            <CardBody>
              <h3 className="font-bold text-base mb-4 flex items-center gap-2">
                <BarChart2 className="size-4 text-primary" /> Kurum Bazlı Dağılım
              </h3>
              {supportStats.by_organization.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-4">Henüz aktif kurum bulunmuyor.</p>
              ) : (
                <div className="space-y-3">
                  {supportStats.by_organization.map((org: any) => (
                    <div key={org.organization_id}>
                      <div className="flex justify-between text-sm mb-1">
                        <span className="font-medium">{org.organization_name}</span>
                        <span className="font-bold text-primary">{org.count} öğrenci · %{org.percentage}</span>
                      </div>
                      <div className="h-2 bg-slate-100 rounded-full">
                        <div className="h-2 bg-rose-500 rounded-full transition-all" style={{ width: `${org.percentage}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>
        </>
      )}

      {/* FİLTRELER */}
      <Card>
        <CardBody>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
            <Select
              label="Kurum"
              value={supportFilterInput.organization}
              onChange={(e) => setSupportFilterInput({ ...supportFilterInput, organization: e.target.value })}
              options={[{ value: "", label: "Tümü" }, ...supportOrganizations.map((o: any) => ({ value: String(o.id), label: o.name }))]}
            />
            <Input
              label="Öğrenci (ad, e-posta, kod)"
              placeholder="Ara..."
              value={supportFilterInput.student}
              onChange={(e) => setSupportFilterInput({ ...supportFilterInput, student: e.target.value })}
            />
            <Input
              label="Başlangıç Tarihi"
              type="date"
              value={supportFilterInput.date_from}
              onChange={(e) => setSupportFilterInput({ ...supportFilterInput, date_from: e.target.value })}
            />
            <Input
              label="Bitiş Tarihi"
              type="date"
              value={supportFilterInput.date_to}
              onChange={(e) => setSupportFilterInput({ ...supportFilterInput, date_to: e.target.value })}
            />
            <Button variant="primary" onClick={applySupportFilters}>
              <Search className="size-4 mr-2" /> Filtrele
            </Button>
          </div>
        </CardBody>
      </Card>

      {/* TABLO */}
      <Card>
        <CardBody className="p-0">
          {supportTableLoading ? (
            <div className="p-6 space-y-2">
              {[...Array(5)].map((_, i) => <div key={i} className="h-10 rounded-lg animate-pulse bg-muted" />)}
            </div>
          ) : supportRows.length === 0 ? (
            <div className="text-center py-12">
              <Heart className="size-12 mx-auto text-muted-foreground mb-3 opacity-30" />
              <p className="text-sm text-muted-foreground">Kriterlere uyan tercih bulunamadı.</p>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-muted/50 border-b border-border">
                    <tr>
                      <th className="px-6 py-3 font-semibold">Öğrenci</th>
                      <th className="px-6 py-3 font-semibold">Seviye</th>
                      <th className="px-6 py-3 font-semibold">Seçilen Kurum</th>
                      <th className="px-6 py-3 font-semibold">Seçim Tarihi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {supportRows.map((row: any) => (
                      <tr key={row.id} className="hover:bg-muted/30">
                        <td className="px-6 py-3">
                          <div className="font-medium">{row.student_name}</div>
                          <div className="text-xs text-muted-foreground">{row.student_email}</div>
                        </td>
                        <td className="px-6 py-3">
                          {gradeLabel(row.grade_level)}
                        </td>
                        <td className="px-6 py-3 font-medium">{row.organization_name}</td>
                        <td className="px-6 py-3 text-muted-foreground">
                          {new Date(row.selected_at).toLocaleDateString('tr-TR')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <Pagination page={supportPage} totalPages={supportTotalPages} setPage={setSupportPage} />
            </>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
