import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { PRE_SURVEY_QUESTIONS, POST_SURVEY_QUESTIONS } from "../data/surveyQuestions";
import { SURVEY_ERROR_MESSAGES } from "../utils/surveyApi";
import { getCached, invalidateCache, setCached } from "../utils/apiCache";

const navigateMock = vi.fn();

vi.mock("react-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router")>();
  return { ...actual, useNavigate: () => navigateMock };
});

import PreSurvey from "./PreSurvey";
import PostSurvey from "./PostSurvey";

function jsonResponse(body: unknown, status = 200) {
  return { ok: status < 300, status, json: async () => body } as Response;
}

function nextButton() {
  return screen.getByRole("button", { name: /^\s*(İleri|Anketi Tamamla|Kaydediliyor\.\.\.)\s*$/ }) as HTMLButtonElement;
}

describe.each([
  { kind: "pre_survey", Survey: PreSurvey, questions: PRE_SURVEY_QUESTIONS },
  { kind: "post_survey", Survey: PostSurvey, questions: POST_SURVEY_QUESTIONS },
])("$kind — cevap kaydı sunucu onayına bağlı", ({ kind, Survey, questions }) => {
  const Q1 = questions[0];
  const STATUS_URL = `/api/survey/${kind}/status/`;
  const ANSWER_URL = `/api/survey/${kind}/answer/`;
  const COMPLETE_URL = `/api/survey/${kind}/complete/`;
  function optionButton(key: string) {
    const label = Q1.options.find((o) => o.key === key)!.label;
    return screen.getByText(label).closest("button") as HTMLButtonElement;
  }

  beforeEach(() => {
    invalidateCache();
    localStorage.setItem("token", "valid-token");
    navigateMock.mockClear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("a rejected save does not show the option as selected and shows the server reason", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = input.toString();
      if (url.endsWith(STATUS_URL)) return jsonResponse({ is_completed: false, can_answer: true, answers: {} });
      if (url.endsWith(ANSWER_URL)) return jsonResponse({ error: "x", code: "survey_already_completed" }, 409);
      throw new Error(`Unexpected fetch: ${url}`);
    }));

    render(<Survey />);
    await screen.findByText(Q1.text);

    fireEvent.click(optionButton("A"));

    expect(await screen.findByRole("alert")).toHaveTextContent(SURVEY_ERROR_MESSAGES.survey_already_completed);
    expect(optionButton("A")).toHaveAttribute("aria-pressed", "false");
    expect(nextButton()).toBeDisabled();
  });

  it("a network failure does not mark the answer as saved", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = input.toString();
      if (url.endsWith(STATUS_URL)) return jsonResponse({ is_completed: false, can_answer: true, answers: {} });
      if (url.endsWith(ANSWER_URL)) throw new TypeError("Failed to fetch");
      throw new Error(`Unexpected fetch: ${url}`);
    }));

    render(<Survey />);
    await screen.findByText(Q1.text);
    fireEvent.click(optionButton("B"));

    expect(await screen.findByRole("alert")).toHaveTextContent(/Sunucuya ulaşılamadı/);
    expect(optionButton("B")).toHaveAttribute("aria-pressed", "false");
    expect(nextButton()).toBeDisabled();
  });

  it("blocks options and the next button while a save is in flight, then marks it selected on success", async () => {
    let resolveSave: (r: Response) => void = () => {};
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = input.toString();
      if (url.endsWith(STATUS_URL)) return jsonResponse({ is_completed: false, can_answer: true, answers: {} });
      if (url.endsWith(ANSWER_URL)) return new Promise<Response>((resolve) => { resolveSave = resolve; });
      throw new Error(`Unexpected fetch: ${url}`);
    }));

    render(<Survey />);
    await screen.findByText(Q1.text);
    fireEvent.click(optionButton("C"));

    await waitFor(() => expect(optionButton("A")).toBeDisabled());
    expect(optionButton("C")).toHaveAttribute("aria-busy", "true");
    expect(optionButton("C")).toHaveAttribute("aria-pressed", "false");
    expect(nextButton()).toBeDisabled();
    expect(nextButton()).toHaveTextContent("Kaydediliyor...");

    resolveSave(jsonResponse({ status: "saved" }));

    await waitFor(() => expect(optionButton("C")).toHaveAttribute("aria-pressed", "true"));
    expect(nextButton()).not.toBeDisabled();
    expect(nextButton()).toHaveTextContent("İleri");
  });

  it("an incomplete-survey rejection on finish jumps to the first missing question", async () => {
    const allAnswered = Object.fromEntries(questions.map((q) => [q.id, "A"]));
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = input.toString();
      if (url.endsWith(STATUS_URL)) return jsonResponse({ is_completed: false, can_answer: true, answers: allAnswered });
      if (url.endsWith(COMPLETE_URL)) {
        return jsonResponse({ error: "x", code: "survey_incomplete", missing_questions: ["q1"] }, 400);
      }
      if (url.endsWith(ANSWER_URL)) return jsonResponse({ status: "saved" });
      throw new Error(`Unexpected fetch: ${url}`);
    }));

    render(<Survey />);
    fireEvent.click(await screen.findByRole("button", { name: /Anketi Tamamla/ }));

    expect(await screen.findByRole("alert")).toHaveTextContent(SURVEY_ERROR_MESSAGES.survey_incomplete);
    expect(await screen.findByText(Q1.text)).toBeInTheDocument();
    expect(optionButton("A")).toHaveAttribute("aria-pressed", "false");
    expect(nextButton()).toBeDisabled();
    fireEvent.click(optionButton("A"));
    await waitFor(() => expect(optionButton("A")).toHaveAttribute("aria-pressed", "true"));
    expect(nextButton()).toBeEnabled();
    expect(navigateMock).not.toHaveBeenCalled();
  });

  it("shows completion only after a successful save and refreshes the program summary", async () => {
    setCached("me", { user: { program_completed_at: null } });
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = input.toString();
      if (url.endsWith(STATUS_URL)) return jsonResponse({
        is_completed: false, can_answer: true,
        answers: Object.fromEntries(questions.map((q) => [q.id, "A"])),
      });
      if (url.endsWith(COMPLETE_URL)) return jsonResponse({ status: "completed" });
      throw new Error(`Unexpected fetch: ${url}`);
    }));
    render(<Survey />);
    fireEvent.click(await screen.findByRole("button", { name: /Anketi Tamamla/ }));
    expect(await screen.findByRole("button", { name: /Maceraya Başla|Panele Dön/ })).toBeEnabled();
    if (kind === "post_survey") expect(getCached("me")).toBeNull();
  });
});
