import { describe, it, expect } from "vitest";
import * as assetIncome from "./data/assetIncomeExpenseAssessmentData";
import * as creditCard from "./data/creditCardAwarenessData";
import * as debtCredit from "./data/debtCreditAssessmentData";
import * as debtCredit2 from "./data/debtCreditAssessmentData2";
import * as conceptHunt from "./data/financialConceptHuntData";
import * as quest2 from "./data/financialSystemQuest2Data";
import * as incomeType from "./data/incomeTypeAssessmentData";
import * as infoFilter from "./data/informationFilterData";
import * as invConsCase from "./data/investmentConsumptionCaseAssessmentData";
import * as invOrCons from "./data/investmentOrConsumptionData";
import * as legalInv from "./data/legalInvestmentAssessmentData";
import * as legalInv2 from "./data/legalInvestmentAssessmentData2";
import * as marketDet from "./data/marketDetectiveData";
import * as mediaLit from "./data/mediaLiteracyAssessmentData";
import * as portfolio from "./data/portfolioMasterData";
import * as shortLong from "./data/shortLongTermImpactData";

// Sunucu, oyun puanlarını accounts/game_registry.py GAME_MAX_SCORES'a göre
// reddediyor. Bir oyunun soru/vaka sayısı veya puan sabiti değişirse
// gerçekten kazanılabilen azami puan sözleşmeyi aşabilir ve öğrencinin
// kaydı reddedilir. Bu test, veri dosyasından hesaplanan azami puanın
// sözleşmedeki değerle aynı kaldığını doğrular — değişirse İKİ yeri birlikte
// güncelleyin. (Bileşenin kendi içinde sabit tuttuğu oyunlar — ör. sözlük
// bulmacaları — game_registry.py'deki yorumlarda belgelendi.)
const sum = (xs: { points: number }[]) => xs.reduce((s, x) => s + x.points, 0);
const clamp = (v: number, max: number) => Math.min(v, max);

const DERIVED: Record<string, number> = {
  asset_income_expense_assessment: assetIncome.ASSET_CASES.length * assetIncome.POINTS_PER_CASE,
  credit_card_awareness: creditCard.CREDIT_CARD_CASES.length * creditCard.POINTS_PER_CASE,
  debt_credit_assessment: clamp(
    debtCredit.SECTION1_QUESTIONS.length * debtCredit.POINTS_PER_QUESTION1 +
      debtCredit.SOURCE_CARDS.length * debtCredit.POINTS_PER_CARD2,
    debtCredit.TOTAL_POINTS,
  ),
  debt_credit_assessment_2: clamp(
    debtCredit2.SECTION1_QUESTIONS.length * debtCredit2.POINTS_PER_QUESTION1 +
      debtCredit2.SECTION2_CASES.length * debtCredit2.POINTS_PER_QUESTION2,
    debtCredit2.TOTAL_POINTS,
  ),
  financial_concept_hunt: conceptHunt.QUESTIONS.length * conceptHunt.POINTS_PER_QUESTION,
  financial_system_concepts_2: quest2.TASKS.length * 25,
  income_type_assessment: sum(incomeType.QUESTIONS),
  information_filter: clamp(
    infoFilter.SOURCE_CARDS.length * infoFilter.POINTS_PER_CARD + sum(infoFilter.SECTION2_QUESTIONS),
    infoFilter.TOTAL_POINTS,
  ),
  investment_consumption_case_assessment: invConsCase.ASSESSMENT_CASES.length * 2 * invConsCase.POINTS_PER_STAGE,
  investment_or_consumption: invOrCons.QUESTIONS.length * invOrCons.POINTS_PER_QUESTION,
  legal_investment_assessment: clamp(
    legalInv.SECTION1_QUESTIONS.length * legalInv.POINTS_PER_SECTION1_QUESTION +
      legalInv.SECTION2_QUESTIONS.length * legalInv.POINTS_PER_SECTION2_QUESTION +
      legalInv.TOTAL_SECTION3_POINTS,
    legalInv.TOTAL_POINTS,
  ),
  legal_investment_assessment_2: clamp(
    legalInv2.SECTION1_QUESTIONS.length * legalInv2.POINTS_PER_QUESTION1 +
      legalInv2.SECTION2_QUESTIONS.length * legalInv2.POINTS_PER_QUESTION2,
    legalInv2.TOTAL_POINTS,
  ),
  market_detective: clamp(
    marketDet.MARKET_CASES.length * marketDet.POINTS_PER_CASE + sum(marketDet.SECTION2_QUESTIONS),
    marketDet.TOTAL_POINTS,
  ),
  media_literacy_assessment: clamp(
    mediaLit.SECTION1_CASES.length * mediaLit.POINTS_PER_CASE + sum(mediaLit.SECTION2_QUESTIONS),
    mediaLit.TOTAL_POINTS,
  ),
  portfolio_master: clamp(
    portfolio.MARKET_SCENARIOS.length * portfolio.POINTS_PER_SCENARIO + sum(portfolio.SECTION2_QUESTIONS),
    portfolio.TOTAL_POINTS,
  ),
  short_long_term_impact: (shortLong.PART1_CASES.length + shortLong.PART2_CASES.length) * shortLong.POINTS_PER_CASE,
};

// accounts/game_registry.py GAME_MAX_SCORES ile aynı olmalı.
const SERVER_CONTRACT: Record<string, number> = {
  asset_income_expense_assessment: 100,
  credit_card_awareness: 70,
  debt_credit_assessment: 100,
  debt_credit_assessment_2: 90,
  financial_concept_hunt: 100,
  financial_system_concepts_2: 100,
  income_type_assessment: 100,
  information_filter: 100,
  investment_consumption_case_assessment: 100,
  investment_or_consumption: 100,
  legal_investment_assessment: 100,
  legal_investment_assessment_2: 100,
  market_detective: 100,
  media_literacy_assessment: 100,
  portfolio_master: 100,
  short_long_term_impact: 90,
};

describe("game score contract — data-driven games match the server maximum", () => {
  it.each(Object.keys(SERVER_CONTRACT))("%s", (code) => {
    expect(DERIVED[code]).toBe(SERVER_CONTRACT[code]);
  });
});
