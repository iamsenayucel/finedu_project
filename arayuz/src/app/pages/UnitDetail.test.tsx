import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { getCached, invalidateCache } from "../utils/apiCache";

const navigateMock = vi.fn();

vi.mock("react-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router")>();
  return {
    ...actual,
    useNavigate: () => navigateMock,
    useParams: () => ({ unitId: "1" }),
    Link: ({ children, to }: { children: React.ReactNode; to: string }) => (
      <a href={to}>{children}</a>
    ),
  };
});

import UnitDetail from "./UnitDetail";

function jsonResponse(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

const UNIT = {
  id: 1,
  title: "Test Ünitesi",
  subtopics: [
    {
      id: 5,
      title: "Alt Konu",
      contents: [
        { id: 11, title: "Giriş Videosu", content_type: "VIDEO", video_file: null, video_url: "https://www.youtube.com/watch?v=abc" },
        { id: 12, title: "Sepet Oyunu", content_type: "GAME", game_code: "drag_drop_needs" },
      ],
    },
  ],
};

type PostHandler = () => Promise<Response>;

function stubBackend(onPost: PostHandler) {
  const fetchMock = vi.fn(async (url: string, options?: RequestInit) => {
    if (url.endsWith("/api/me/")) return jsonResponse({ user: { first_name: "Ayşe", streak_days: 1 } });
    if (url.endsWith("/api/units/1/")) return jsonResponse(UNIT);
    if (url.endsWith("/api/progress/") && options?.method === "POST") return onPost();
    if (url.endsWith("/api/progress/")) return jsonResponse([]);
    throw new Error(`unexpected fetch ${url}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

async function finishVideo() {
  render(<UnitDetail />);
  fireEvent.click(await screen.findByRole("button", { name: "İzle" }));
  fireEvent.click(await screen.findByRole("button", { name: /Videoyu Bitirdim/ }));
}

describe("UnitDetail.tsx — ilerleme kaydı sonucu (güvenlik adımı 2)", () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("token", "valid-token");
    invalidateCache();
    navigateMock.mockClear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("successful save marks the content completed and unlocks the next one", async () => {
    stubBackend(async () => jsonResponse({ status: "success", earned_new_badge: false }));
    await finishVideo();

    expect(await screen.findByText("✅ İçerik tamamlandı!")).toBeInTheDocument();
    expect(getCached("me")).toBeNull();
    expect(screen.getByRole("button", { name: "Tamamlandı" })).toBeDisabled();
    fireEvent.click(screen.getByLabelText("Kapat"));
    expect(await screen.findByRole("button", { name: "Oyna" })).toBeEnabled();
  });

  it("a rejected save (403 content_locked) is NOT shown as completed and shows a Turkish error", async () => {
    stubBackend(async () =>
      jsonResponse({ error: "...", code: "content_locked" }, 403),
    );
    await finishVideo();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("önce bir önceki içeriği tamamlamalısın");
    // 4xx doğrulama hatası tekrar denemeyle düzelmez → Tekrar Dene yok.
    expect(within(alert).queryByRole("button", { name: "Tekrar Dene" })).toBeNull();
    expect(screen.getByRole("button", { name: /Videoyu Bitirdim/ })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Tamamlandı" })).toBeNull();
    fireEvent.click(screen.getByLabelText("Kapat"));
    expect(screen.getByRole("button", { name: "Kilitli" })).toBeDisabled();
  });

  it("an out-of-range score rejection shows a clear message and does not complete", async () => {
    stubBackend(async () =>
      jsonResponse({ error: "Bu oyunun puanı 0 ile 120 arasında olmalıdır.", code: "score_out_of_range", max_score: 120 }, 400),
    );
    await finishVideo();

    expect(await screen.findByRole("alert")).toHaveTextContent("Sonucun geçersiz olduğu için kaydedilemedi");
    expect(screen.queryByRole("button", { name: "Tamamlandı" })).toBeNull();
  });

  it("a network failure is not shown as completed and offers a working retry", async () => {
    let attempts = 0;
    stubBackend(async () => {
      attempts += 1;
      if (attempts === 1) throw new TypeError("Failed to fetch");
      return jsonResponse({ status: "success", earned_new_badge: false });
    });
    await finishVideo();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Bağlantı sorunu nedeniyle ilerlemen kaydedilemedi");
    expect(screen.queryByRole("button", { name: "Tamamlandı" })).toBeNull();
    // Oturum korunur (ağ hatası ≠ 401).
    expect(localStorage.getItem("token")).toBe("valid-token");

    fireEvent.click(within(alert).getByRole("button", { name: "Tekrar Dene" }));
    expect(await screen.findByRole("button", { name: "Tamamlandı" })).toBeDisabled();
    expect(attempts).toBe(2);
  });

  it("a 5xx failure offers retry", async () => {
    stubBackend(async () => jsonResponse({ error: "Internal Server Error" }, 500));
    await finishVideo();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Sunucuda bir sorun oluştu");
    expect(within(alert).getByRole("button", { name: "Tekrar Dene" })).toBeInTheDocument();
  });
});
