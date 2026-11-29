// Frontend oyun kaydı: geçerli her game_code için TEK kaynak.
//
// Buradan türetilenler:
//   - GameContainer.tsx: game_code → hangi bileşen render edilecek
//   - GAME_OPTIONS: AdminPanel.tsx oyun seçim listesi (etiket, yeni içeriğin
//     başlığı olarak da kaydedilir)
//
// YENİ OYUN EKLERKEN yalnızca iki yer güncellenir (her deploy edilen
// uygulamada bir tane):
//   1) bu dosya: GAMES içine kod + admin paneli etiketi + bileşen
//   2) accounts/game_registry.py: kod + Django admin etiketi + gerçek azami
//      puan (bileşenin puanlama kodundan türetin; 100 varsaymayın — kayıtta
//      olmayan oyunun puanı sunucuda reddedilir)
// İki listenin aynı kod kümesini taşıdığını accounts/tests.py
// GameRegistryConsistencyTests iki yönde de doğrular. Oyunun puanı bir
// data/*.ts dosyasından geliyorsa gameScoreContract.test.ts'e de ekleyin.
//
// Her oyun kendi chunk'ında lazy yüklenir (AŞAMA 4 bundle analizi: statik
// import'larla GameContainer tek başına ~931KB'lık bir chunk'a giriyordu).
// lazy() yalnızca render anında indirir; bu dosyayı import etmek (ör.
// AdminPanel) hiçbir oyunu indirmez.
import { lazy, type ComponentType, type LazyExoticComponent } from "react";

export interface GameProps {
  onComplete: (score: number) => void;
  // Yalnızca kendi "geri" butonu olan oyunlar kullanır; diğerleri yok sayar.
  onBack?: () => void;
}

export interface GameDefinition {
  label: string;
  component: LazyExoticComponent<ComponentType<GameProps>>;
}

// Anahtar formatı (iki boşluk girinti + snake_case kod + ": {") backend
// testinin regex'iyle okunur — biçimi değiştirirseniz o testi de güncelleyin.
export const GAMES: Record<string, GameDefinition> = {
  financial_detective: {
    label: "🕵️‍♂️ Finansal Haber Dedektifi (10. Sınıf)",
    component: lazy(() => import("./FinancialDetectiveGame")),
  },
  drag_drop_needs: {
    label: "🛒 İstek mi İhtiyaç mı? (İlkokul)",
    component: lazy(() => import("./DragDropNeedsGame")),
  },
  risk_hunter: {
    label: "🎯 FinEdu Yatırım Okulu",
    component: lazy(() => import("./RiskHunter")),
  },
  real_data_hunter: {
    label: "🔍 Gerçek Veri Avı - Bilgi Doğrulama",
    component: lazy(() => import("./RealDataHunter")),
  },
  space_shopping_depot: {
    label: "🚀 Uzay Alışveriş Deposu - İstek & İhtiyaç",
    component: lazy(() => import("./SpaceShoppingDepot")),
  },
  risk_return_tradeoff: {
    label: "📈 Mirasın Kaderi - Risk & Getiri",
    component: lazy(() => import("./RiskReturnTradeoff")),
  },
  economic_terms: {
    label: "💡 Ekonomi Terimleri - Kavram Eşleştirme",
    component: lazy(() => import("./EconomicTerms")),
  },
  money_flow: {
    label: "💸 Para Akışı - Finansal Kurumlar",
    component: lazy(() => import("./MoneyFlow")),
  },
  revenue_matching: {
    label: "💰 Aktif & Pasif Gelir - Eşleştirme Oyunu",
    component: lazy(() => import("./RevenueMatching")),
  },
  future_choice: {
    label: "🎯 Geleceğini Seç - Risk mi Güven mi?",
    component: lazy(() => import("./FutureChoice")),
  },
  investment_methods: {
    label: "💹 Yasal Yatırım Yöntemleri - Kavram Eşleştirme",
    component: lazy(() => import("./InvestmentMethods")),
  },
  scam_detector: {
    label: "🕵️ Dolandırıcı Avı - Gerçek mi Tuzak mı?",
    component: lazy(() => import("./ScamDetector")),
  },
  financial_concept_hunt: {
    label: "📊 Finansal Sistem: Kavram Avı - Ölçme Değerlendirme",
    component: lazy(() => import("./FinancialConceptHunt")),
  },
  financial_system_concepts_2: {
    label: "📊 Finansal Sistem Kavramlarını Keşfet-2 - Ölçme Değerlendirme",
    component: lazy(() => import("./FinancialSystemQuest2")),
  },
  income_type_assessment: {
    label: "📊 Gelir Türü - Ölçme Değerlendirme",
    component: lazy(() => import("./IncomeTypeAssessment")),
  },
  media_literacy_assessment: {
    label: "📊 Finansal Medya Okuryazarlığı - Ölçme Değerlendirme",
    component: lazy(() => import("./MediaLiteracyAssessment")),
  },
  credit_card_awareness: {
    label: "💳 Bilinçli Kredi Kartı Kullanımı",
    component: lazy(() => import("./CreditCardAwareness")),
  },
  credit_cost_analysis: {
    label: "🧮 Kredi Maliyeti Analizi",
    component: lazy(() => import("./CreditCostAnalysis")),
  },
  investment_or_consumption: {
    label: "⚖️ Yatırım mı, Tüketim mi?",
    component: lazy(() => import("./InvestmentOrConsumption")),
  },
  information_filter: {
    label: "🛡️ Bilgi Filtresi - Finansal Medya Okuryazarlığı",
    component: lazy(() => import("./InformationFilter")),
  },
  market_detective: {
    label: "🐂 Piyasa Dedektifi & Davranışsal Finans Testi",
    component: lazy(() => import("./MarketDetective")),
  },
  portfolio_master: {
    label: "💼 Portföy Ustası - Portföy Matrisi & Bitirme Testi",
    component: lazy(() => import("./PortfolioMaster")),
  },
  legal_investment_assessment: {
    label: "📊 Yasal Yatırım Yöntemleri - Ölçme ve Değerlendirme",
    component: lazy(() => import("./LegalInvestmentAssessment")),
  },
  legal_investment_assessment_2: {
    label: "📊 Siber Güvenlik ve Dolandırıcılık Tespiti - Ölçme Değerlendirme",
    component: lazy(() => import("./LegalInvestmentAssessment2")),
  },
  economic_glossary_match: {
    label: "🧩 Ekonomi Sözlüğü - Sürükle-Bırak Bulmaca",
    component: lazy(() => import("./EconomicGlossary")),
  },
  media_glossary_puzzle: {
    label: "🧩 Finansal Medya Okuryazarlığı - Ekonomi Sözlüğü (Sürükle-Bırak Bulmaca)",
    component: lazy(() => import("./MediaGlossaryPuzzle")),
  },
  income_glossary_puzzle: {
    label: "🧩 Gelir Türleri ve Finansal Kavramlar - Ekonomi Sözlüğü (Sürükle-Bırak Bulmaca)",
    component: lazy(() => import("./IncomeGlossaryPuzzle")),
  },
  risk_glossary_puzzle: {
    label: "🧩 Risk Yönetimi ve Piyasa Kavramları - Ekonomi Sözlüğü (Sürükle-Bırak Bulmaca)",
    component: lazy(() => import("./RiskGlossaryPuzzle")),
  },
  credit_financing_glossary_puzzle: {
    label: "🧩 Akademik Kredi ve Finansman - Ekonomi Sözlüğü (Sürükle-Bırak Bulmaca)",
    component: lazy(() => import("./CreditFinancingGlossaryPuzzle")),
  },
  fraud_hunt_glossary_puzzle: {
    label: "🧩 Dolandırıcılık Avı - Akademik Finansal Güvenlik (Sürükle-Bırak Bulmaca)",
    component: lazy(() => import("./FraudHuntGlossaryPuzzle")),
  },
  legal_investment_glossary_puzzle: {
    label: "🧩 Yasal Yatırım ve Finansal Kavramlar - Ekonomi Sözlüğü (Sürükle-Bırak Bulmaca)",
    component: lazy(() => import("./LegalInvestmentGlossaryPuzzle")),
  },
  debt_credit_assessment: {
    label: "📊 Borçlanma ve Kredi - Ölçme Değerlendirme",
    component: lazy(() => import("./DebtCreditAssessmentGame")),
  },
  debt_credit_assessment_2: {
    label: "📊 Borçlanma ve Kredi: Akıllı Tüketici Testi - Ölçme Değerlendirme",
    component: lazy(() => import("./DebtCreditAssessmentGame2")),
  },
  asset_liability_glossary_puzzle: {
    label: "🧩 Aktif & Pasif Yönetimi - Ekonomi Sözlüğü (Sürükle-Bırak Bulmaca)",
    component: lazy(() => import("./AssetLiabilityGlossaryPuzzle")),
  },
  asset_income_expense_assessment: {
    label: "📊 Senin Varlığın Ne Üretiyor? - Ölçme Değerlendirme",
    component: lazy(() => import("./AssetIncomeExpenseAssessment")),
  },
  short_long_term_impact: {
    label: "⏳ Kısa ve Uzun Vadeli Finansal Etki - Karar ve Eşleştirme",
    component: lazy(() => import("./ShortLongTermImpact")),
  },
  short_long_term_glossary_puzzle: {
    label: "🧩 Kısa ve Uzun Vadeli Finansal Etki - Ekonomi Sözlüğü (Sürükle-Bırak Bulmaca)",
    component: lazy(() => import("./ShortLongTermGlossaryPuzzle")),
  },
  investment_consumption_case_assessment: {
    label: "📊 Yatırım mı, Tüketim mi? - Vaka Ölçme Değerlendirmesi",
    component: lazy(() => import("./InvestmentConsumptionCaseAssessment")),
  },
};

export function getGame(gameCode: string): GameDefinition | undefined {
  // Kendi anahtarı mı: "toString" / "__proto__" gibi bir kod prototipten
  // değer döndürmesin.
  return Object.prototype.hasOwnProperty.call(GAMES, gameCode) ? GAMES[gameCode] : undefined;
}

export interface GameOption {
  value: string;
  label: string;
}

// AdminPanel.tsx'in <Select> listesi — GAMES ile aynı sıra.
export const GAME_OPTIONS: GameOption[] = Object.entries(GAMES).map(([value, game]) => ({
  value,
  label: game.label,
}));
