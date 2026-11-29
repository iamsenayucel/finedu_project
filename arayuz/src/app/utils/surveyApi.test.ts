import { describe, it, expect } from "vitest";
import { readSurveyError, SURVEY_ERROR_MESSAGES } from "./surveyApi";

function response(body: unknown, status: number, json = true) {
  return {
    ok: false,
    status,
    json: async () => {
      if (!json) throw new SyntaxError("Unexpected token <");
      return body;
    },
  } as Response;
}

describe("readSurveyError", () => {
  it("maps known backend codes to Turkish student-facing messages", async () => {
    const err = await readSurveyError(
      response({ error: "server text", code: "training_incomplete" }, 403),
      "fallback",
    );
    expect(err.code).toBe("training_incomplete");
    expect(err.message).toBe(SURVEY_ERROR_MESSAGES.training_incomplete);
  });

  it("returns missing question ids from an incomplete-survey rejection", async () => {
    const err = await readSurveyError(
      response({ code: "survey_incomplete", missing_questions: ["q3", 7, "q9"] }, 400),
      "fallback",
    );
    expect(err.message).toBe(SURVEY_ERROR_MESSAGES.survey_incomplete);
    expect(err.missingQuestions).toEqual(["q3", "q9"]);
  });

  it("falls back to the server's error text for an unknown code", async () => {
    const err = await readSurveyError(response({ error: "Özel sunucu mesajı", code: "new_code" }, 400), "fallback");
    expect(err.message).toBe("Özel sunucu mesajı");
  });

  it("uses a status-based message when the body is not JSON", async () => {
    expect((await readSurveyError(response(null, 502, false), "fallback")).message).toMatch(/Sunucuda geçici/);
    expect((await readSurveyError(response(null, 403, false), "fallback")).message).toMatch(/yetkin yok/);
    expect((await readSurveyError(response(null, 400, false), "fallback")).message).toBe("fallback");
  });
});
