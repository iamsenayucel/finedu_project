"""Oyun puanlama sözleşmesi (server-side score contract).

/api/progress/ POST'unda bir GAME içeriği için gönderilen ``score`` değeri
yalnızca ``0 <= score <= GAME_MAX_SCORES[game_code]`` aralığındaysa kabul
edilir. Her azami değer, ilgili oyun bileşeninin (arayuz/src/components/games/)
gerçek puan hesaplamasından türetildi — hepsi varsayımla 100 DEĞİL.

ÖNEMLİ GÜVEN SINIRI: Puanlar hâlâ istemcide (tarayıcıda) hesaplanıyor. Bu
sözleşme yalnızca "imkânsız" puanları (negatif, oyunun üretebileceği azami
değerin üstü, yanlış tip) reddeder; öğrencinin oyunu gerçekten oynadığını
veya gönderilen puanı gerçekten kazandığını KANITLAMAZ. Aralık içindeki
herhangi bir değer (ör. azami puan) doğrudan API'ye gönderilebilir.

Bir oyun eklendiğinde / bir oyunun soru-vaka sayısı veya puan sabitleri
değiştiğinde bu tablo da güncellenmelidir:
  - accounts/tests.py GameScoreContractTests, gameRegistry.ts'teki her oyunun
    burada bir girdisi olduğunu doğrular.
  - arayuz/src/components/games/gameScoreContract.test.ts, veri dosyasına
    dayalı oyunların gerçek azami puanının bu tablodakiyle aynı kaldığını
    doğrular.

Türetme notları (bileşen → azami puan):
"""

GAME_MAX_SCORES = {
    # 5 haber × (4 evet/hayır sorusu × 10 + sınıflandırma 20)
    'financial_detective': 300,
    # 12 kart × 10
    'drag_drop_needs': 120,
    # 4 senaryo × (yön 10 + dağılım 10)
    'risk_hunter': 80,
    # 4 adım × 10
    'real_data_hunter': 40,
    # 12 raf × 10
    'space_shopping_depot': 120,
    # 6 karar × 10
    'risk_return_tradeoff': 60,
    # 8 kavram × 10
    'economic_terms': 80,
    # 3 bölge + 3 akış + 3 senaryo, her biri 10 (bileşende MAX_SCORE = 90)
    'money_flow': 90,
    # 10 kart × 10
    'revenue_matching': 100,
    # 3 karar aşaması × 10 (katılım puanı; her oynayışta 30)
    'future_choice': 30,
    # 7 eşleştirme × 5 + 5 senaryo × 7 + 6 risk kartı × 5
    'investment_methods': 100,
    # 15 sorunun pts toplamı
    'scam_detector': 100,
    # 4 soru × 25
    'financial_concept_hunt': 100,
    # 4 görev × 25
    'financial_system_concepts_2': 100,
    # 6 × 15 + 1 × 10
    'income_type_assessment': 100,
    # 5 vaka × 8 + 4 soru × 15 (bileşen TOTAL_POINTS ile klampliyor)
    'media_literacy_assessment': 100,
    # 7 vaka × 10
    'credit_card_awareness': 70,
    # Tüm vakalar tamamlanınca sabit 100 gönderir
    'credit_cost_analysis': 100,
    # 10 soru × 10
    'investment_or_consumption': 100,
    # 5 kart × 8 + 4 soru × 15 (klamplı)
    'information_filter': 100,
    # 5 vaka × 5 + 5 soru × 15 (klamplı)
    'market_detective': 100,
    # 4 senaryo × 10 + 4 soru × 15 (klamplı)
    'portfolio_master': 100,
    # 4 × 10 + 4 × 10 + risk dağılımı 20 (klamplı)
    'legal_investment_assessment': 100,
    # 4 vaka × 10 + 12 soru × 5 (klamplı)
    'legal_investment_assessment_2': 100,
    # Sözlük bulmacaları: yalnızca tüm kelimeler çözülünce kelime sayısı × 10
    'economic_glossary_match': 100,
    'media_glossary_puzzle': 100,
    'income_glossary_puzzle': 100,
    'risk_glossary_puzzle': 100,
    'credit_financing_glossary_puzzle': 90,  # 9 kelime
    'fraud_hunt_glossary_puzzle': 100,
    'legal_investment_glossary_puzzle': 100,
    'asset_liability_glossary_puzzle': 100,
    'short_long_term_glossary_puzzle': 100,
    # 5 soru × 12 + 8 kart × 5 (klamplı)
    'debt_credit_assessment': 100,
    # 3 × 15 + 3 × 15 (bileşen TOTAL_POINTS = 90 ile klampliyor)
    'debt_credit_assessment_2': 90,
    # 10 vaka × 10
    'asset_income_expense_assessment': 100,
    # 5 karar vakası + 4 eşleştirme vakası, her biri 10
    'short_long_term_impact': 90,
    # 10 vaka × 2 aşama × 5
    'investment_consumption_case_assessment': 100,
    # NOT: 'stock_market' GAME_CHOICES'ta var ama frontend'de bileşeni yok
    # (GameContainer "Oyun Bulunamadı" gösterir, onComplete hiç çağrılmaz).
    # Sözleşmede olmadığı için bu kodla puan gönderilirse reddedilir.
}


def get_max_score(game_code):
    """Oyun için kabul edilen azami puan; sözleşmede yoksa None."""
    if not game_code:
        return None
    return GAME_MAX_SCORES.get(game_code)
