import { test, expect, type Page } from "@playwright/test";
import { USERS } from "./fixtures";
import { PRE_SURVEY_QUESTIONS, POST_SURVEY_QUESTIONS } from "../src/app/data/surveyQuestions";

const API = "http://localhost:8000";

async function answerSurvey(page: Page, kind: "pre_survey" | "post_survey") {
  const questions = kind === "pre_survey" ? PRE_SURVEY_QUESTIONS : POST_SURVEY_QUESTIONS;
  for (const [index, question] of questions.entries()) {
    await expect(page.getByRole("heading", { name: question.text, exact: true })).toBeVisible();
    const option = page.getByRole("button", { name: question.options[0].label, exact: false });
    await option.click();
    await expect(option).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", {
      name: index === questions.length - 1 ? /Anketi Tamamla/ : /^İleri/,
    }).click();
  }
}

test("new student registers, completes surveys and a real game without refreshing the dashboard", async ({ page, request }) => {
  test.setTimeout(120_000);
  const suffix = `${Date.now()}`;
  const email = `journey-${suffix}@example.test`;
  const password = "JourneyPass!739x";
  const title = `Integration Journey ${suffix}`;
  const login = await request.post(`${API}/api/login/`, { data: USERS.admin });
  expect(login.ok()).toBeTruthy();
  const headers = { Authorization: `Token ${(await login.json()).token}` };
  let unitId: number | undefined;
  let studentId: number | undefined;

  try {
    const unit = await request.post(`${API}/api/units/`, {
      headers, data: { title, target_grade: "UNIVERSITY_FINANCE", badge_name: "Journey badge" },
    });
    expect(unit.status()).toBe(201);
    unitId = (await unit.json()).id;
    const topic = await request.post(`${API}/api/subtopics/add/`, {
      headers, data: { unitId, title: "Journey topic" },
    });
    expect(topic.status()).toBe(201);
    const content = await request.post(`${API}/api/contents/add/`, {
      headers, data: {
        subtopicId: (await topic.json()).id, contentTitle: "Detective journey",
        contentType: "GAME", game_code: "financial_detective",
      },
    });
    expect(content.status()).toBe(201);

    await page.goto("/register");
    await page.getByPlaceholder("Adın", { exact: true }).fill("Test");
    await page.getByPlaceholder("Soyadın", { exact: true }).fill("Journey");
    await page.getByPlaceholder("ornek@email.com").fill(email);
    await page.getByRole("combobox").nth(1).selectOption("UNIVERSITY_FINANCE");
    for (const field of await page.getByPlaceholder("••••••••", { exact: true }).all()) await field.fill("1");
    await page.getByRole("button", { name: /Kayıt Ol/ }).click();
    await expect(page.getByText("Şifre güvenlik gereksinimlerini karşılamıyor:")).toBeVisible();
    await expect(page).toHaveURL(/\/register$/);
    for (const field of await page.getByPlaceholder("••••••••", { exact: true }).all()) await field.fill(password);
    const registered = page.waitForResponse((response) => response.url().endsWith("/api/register/") && response.status() === 201);
    await page.getByRole("button", { name: /Kayıt Ol/ }).click();
    studentId = (await (await registered).json()).user_id;
    await expect(page).toHaveURL(/\/login$/);
    await page.getByPlaceholder("Kullanıcı adınızı girin").fill(email);
    await page.getByPlaceholder("••••••••", { exact: true }).fill(password);
    await page.getByRole("button", { name: /Giriş Yap/ }).click();
    await expect(page).toHaveURL(/\/pre-survey$/);
    await answerSurvey(page, "pre_survey");
    await page.getByRole("button", { name: /Maceraya Başla/ }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.getByText(title, { exact: true }).click();
    await page.getByRole("button", { name: "Oyna", exact: true }).click();
    for (let index = 0; index < 4; index++) await page.getByRole("button", { name: "Sonraki →", exact: true }).click();
    await page.getByRole("button", { name: /Oyuna Geç/ }).click();
    const answers = [
      ["Evet", "Evet", "Hayır", "Hayır"], ["Evet", "Evet", "Hayır", "Hayır"],
      ["Hayır", "Hayır", "Evet", "Hayır"], ["Hayır", "Hayır", "Evet", "Evet"],
      ["Hayır", "Hayır", "Evet", "Evet"],
    ];
    const classes = ["Güvenilir Kaynak", "Güvenilir Kaynak", "Şüpheli Kaynak", "Şüpheli Kaynak", "Manipülatif / Reklam"];
    const saved = page.waitForResponse((response) => response.url().endsWith("/api/progress/") && response.request().method() === "POST", { timeout: 60_000 });
    for (const [news, choices] of answers.entries()) {
      await page.getByRole("button", { name: /Analizi Başlat/ }).click();
      for (const [index, answer] of choices.entries()) {
        await expect(page.getByText(`Soru ${index + 1} / 4`, { exact: true })).toBeVisible();
        await page.getByRole("button", { name: new RegExp(`${answer}$`) }).click();
      }
      await page.getByRole("button", { name: new RegExp(classes[news]) }).click();
      await page.getByRole("button", { name: news === 4 ? /Nihai Raporu Gör/ : /Sonraki Dosya/ }).click();
    }
    const savedResponse = await saved;
    expect(savedResponse.status()).toBe(200);
    expect((await savedResponse.json()).score).toBe(300);
    await page.getByRole("button", { name: /Ders Listesine Dön/ }).click();
    await page.getByRole("button", { name: /Panele Dön/ }).click();
    // SPA navigation preserves the cache: this fails if /api/me/ was not invalidated.
    await expect(page).toHaveURL(/\/post-survey$/);
    await answerSurvey(page, "post_survey");
    await expect(page.getByText(/FinEdu programını başarıyla tamamladın/)).toBeVisible();
    await page.getByRole("button", { name: /Panele Dön/ }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    const token = await page.evaluate(() => localStorage.getItem("token"));
    const me = await request.get(`${API}/api/me/`, { headers: { Authorization: `Token ${token}` } });
    const user = (await me.json()).user;
    expect(user.program_completed_at).toBeTruthy();
    expect(user.total_score).toBe(300);
    expect(user.completed_count).toBe(user.total_content_count);
  } finally {
    if (studentId) expect((await request.delete(`${API}/api/users/${studentId}/`, { headers })).status()).toBe(204);
    if (unitId) expect((await request.delete(`${API}/api/units/${unitId}/`, { headers })).status()).toBe(204);
  }
});
