"""Backend oyun kaydı: geçerli her ``game_code`` için TEK kaynak.

Bu dosyadaki ``GAMES`` tablosundan türetilenler:
  - ``game_choices()``  → ``Content.game_code`` alanının choices'ı (Django
    admin seçim listesi) ve ContentCreate/UpdateSerializer'daki kabul edilen
    değerler.
  - ``GAME_MAX_SCORES`` / ``get_max_score()`` → /api/progress/ POST'unda bir
    GAME içeriği için kabul edilen azami puan.

YENİ OYUN EKLERKEN yalnızca iki yer güncellenir (her deploy edilen uygulamada
bir tane):
  1) bu dosya: ``GAMES`` içine kod + Django admin etiketi + gerçek azami puan
  2) arayuz/src/components/games/gameRegistry.ts: kod + admin paneli etiketi
     + bileşen
İki listenin aynı kod kümesini taşıdığını accounts/tests.py
``GameRegistryConsistencyTests`` iki yönde de doğrular; biri unutulursa CI
kırılır. Migration GEREKMEZ: model alanı ``choices=game_choices`` callable'ına
referans verdiği için etiket/kod değişiklikleri yeni bir AlterField
migration'ı üretmez (Django 5.0+). Bu yüzden bu modülün yolu ve
``game_choices`` adı değiştirilmemeli — 0049 migration'ı onu import ediyor.

AZAMİ PUANLAR: Her değer ilgili oyun bileşeninin (arayuz/src/components/games/)
gerçek puan hesaplamasından türetildi — hepsi varsayımla 100 DEĞİL. Bir oyunun
soru/vaka sayısı veya puan sabitleri değişirse buradaki değer de
güncellenmelidir. Veri dosyasına (data/*.ts) dayalı oyunlar için
arayuz/src/components/games/gameScoreContract.test.ts bu değerlerin veriyle
uyumlu kaldığını doğrular.

ÖNEMLİ GÜVEN SINIRI: Puanlar hâlâ istemcide (tarayıcıda) hesaplanıyor. Bu
sözleşme yalnızca "imkânsız" puanları (negatif, oyunun üretebileceği azami
değerin üstü, yanlış tip) reddeder; öğrencinin oyunu gerçekten oynadığını
veya gönderilen puanı gerçekten kazandığını KANITLAMAZ. Aralık içindeki
herhangi bir değer (ör. azami puan) doğrudan API'ye gönderilebilir.
"""
from typing import NamedTuple


class Game(NamedTuple):
    # Django admin'deki "Oyun Seçimi" listesinde görünen etiket. (React admin
    # panelinin etiketleri ve oluşturulan içerik başlıkları gameRegistry.ts'ten
    # gelir; bu ikisi bilerek ayrı.)
    label: str
    # /api/progress/ için kabul edilen azami puan (0..max_score).
    max_score: int


GAMES = {
    # 5 haber × (4 evet/hayır sorusu × 10 + sınıflandırma 20)
    'financial_detective': Game('🕵️‍♂️ Finansal Medya Okuryazarlığı - 2', 300),
    # 12 kart × 10
    'drag_drop_needs': Game('🛒 İstek mi İhtiyaç mı? (İlkokul)', 120),
    # 4 senaryo × (yön 10 + dağılım 10)
    'risk_hunter': Game('🎯 Risk Getiri Dengesi - 2', 80),
    # 4 adım × 10
    'real_data_hunter': Game('🔍 Finansal Medya Okuryazarlığı - 1', 40),
    # 12 raf × 10
    'space_shopping_depot': Game('🚀 Uzay Alışveriş Deposu - İstek & İhtiyaç', 120),
    # 6 karar × 10
    'risk_return_tradeoff': Game('📈 Risk Getiri Dengesi - 1', 60),
    # 8 kavram × 10
    'economic_terms': Game('💡 Finansal Sistem Kavramlarını Keşfet - 1', 80),
    # 3 bölge + 3 akış + 3 senaryo, her biri 10 (bileşende MAX_SCORE = 90)
    'money_flow': Game('💸 Finansal Sistem Kavramlarını Keşfet - 2', 90),
    # 10 kart × 10
    'revenue_matching': Game('💰 Gelir Türleri - 1', 100),
    # 3 karar aşaması × 10 (katılım puanı; her oynayışta 30)
    'future_choice': Game('🎯 Gelir Türleri - 2', 30),
    # 7 eşleştirme × 5 + 5 senaryo × 7 + 6 risk kartı × 5
    'investment_methods': Game('💹 Yasal Yatırım Araçlarını Keşfet', 100),
    # 15 sorunun pts toplamı
    'scam_detector': Game('🕵️ Finansal Güvenlik Yöntemleri - 1', 100),
    # 4 soru × 25
    'financial_concept_hunt': Game('📊 Finansal Sistem - Ölçme Değerlendirme 1', 100),
    # 4 görev × 25
    'financial_system_concepts_2': Game('📊 Finansal Sistem - Ölçme Değerlendirme 2', 100),
    # 6 × 15 + 1 × 10
    'income_type_assessment': Game('📊 Gelir Türleri - Ölçme Değerlendirme 1', 100),
    # 5 vaka × 8 + 4 soru × 15 (bileşen TOTAL_POINTS ile klampliyor)
    'media_literacy_assessment': Game('📊 Finansal Medya Okuryazarlığı - Ölçme Değerlendirme 2', 100),
    # 7 vaka × 10
    'credit_card_awareness': Game('💳 Sağlıklı Borçlanma ve Kredi Kullanımı - 1', 70),
    # Tüm vakalar tamamlanınca sabit 100 gönderir
    'credit_cost_analysis': Game('🧮 Sağlıklı Borçlanma ve Kredi Kullanımı - 2', 100),
    # 10 soru × 10
    'investment_or_consumption': Game('⚖️ Yatırım mı, Tüketim mi?', 100),
    # 5 kart × 8 + 4 soru × 15 (klamplı)
    'information_filter': Game('📊 Finansal Medya Okuryazarlığı - Ölçme Değerlendirme 1', 100),
    # 5 vaka × 5 + 5 soru × 15 (klamplı)
    'market_detective': Game('📊 Risk Getiri Dengesi - Ölçme Değerlendirme 1', 100),
    # 4 senaryo × 10 + 4 soru × 15 (klamplı)
    'portfolio_master': Game('📊 Risk Getiri Dengesi - Ölçme Değerlendirme 2', 100),
    # 4 × 10 + 4 × 10 + risk dağılımı 20 (klamplı)
    'legal_investment_assessment': Game('📊 Yasal Yatırım Araçları - Ölçme ve Değerlendirme', 100),
    # 4 vaka × 10 + 12 soru × 5 (klamplı)
    'legal_investment_assessment_2': Game('📊 Finansal Güvenlik Yöntemleri - Ölçme Değerlendirme 1', 100),
    # Sözlük bulmacaları: yalnızca tüm kelimeler çözülünce kelime sayısı × 10
    'economic_glossary_match': Game('📖 Ekonomi Sözlüğü', 100),
    'media_glossary_puzzle': Game('🧩 Ekonomi Sözlüğü', 100),
    'income_glossary_puzzle': Game('💰 Ekonomi Sözlüğü', 100),
    'risk_glossary_puzzle': Game('🧩 Ekonomi Sözlüğü', 100),
    'credit_financing_glossary_puzzle': Game('🧩 Ekonomi Sözlüğü', 90),  # 9 kelime
    'fraud_hunt_glossary_puzzle': Game('🎣 Ekonomi Sözlüğü', 100),
    'legal_investment_glossary_puzzle': Game('⚖️ Ekonomi Sözlüğü', 100),
    # 5 soru × 12 + 8 kart × 5 (klamplı)
    'debt_credit_assessment': Game('📊 Sağlıklı Borçlanma ve Kredi Kullanımı - Ölçme Değerlendirme 2', 100),
    # 3 × 15 + 3 × 15 (bileşen TOTAL_POINTS = 90 ile klampliyor)
    'debt_credit_assessment_2': Game('📊 Sağlıklı Borçlanma ve Kredi Kullanımı - Ölçme Değerlendirme 1', 90),
    'asset_liability_glossary_puzzle': Game('🧩 Ekonomi Sözlüğü', 100),
    # 10 vaka × 10
    'asset_income_expense_assessment': Game('💻 Aktif ve Pasif Varlık Mantığı - 1', 100),
    # 5 karar vakası + 4 eşleştirme vakası, her biri 10
    'short_long_term_impact': Game('⏳ Kısa ve Uzun Vadeli Finansal Etki - 1', 90),
    'short_long_term_glossary_puzzle': Game('🧩 Ekonomi Sözlüğü', 100),
    # 10 vaka × 2 aşama × 5
    'investment_consumption_case_assessment': Game(
        '📊 Aktif ve Pasif Varlık Mantığı - Ölçme Değerlendirme 1', 100,
    ),
    # NOT: Eski 'stock_market' ("Borsa Simülatörü (Çok Yakında)") kodu
    # kaldırıldı — frontend'de bileşeni hiç yoktu (GameContainer "Oyun
    # Bulunamadı" gösteriyordu) ve puanı zaten reddediliyordu. Kodu taşıyan
    # eski bir Content satırı varsa silinmez (choices DB'de zorlanmaz);
    # yalnızca admin'de kaydedilirken geçerli bir oyun seçilmesi istenir.
}

GAME_MAX_SCORES = {code: game.max_score for code, game in GAMES.items()}


def game_choices():
    """``Content.game_code`` choices'ı. Migration'lar bu callable'a referans
    verir — yeniden adlandırmayın/taşımayın."""
    return [(code, game.label) for code, game in GAMES.items()]


def get_max_score(game_code):
    """Oyun için kabul edilen azami puan; kayıtta yoksa None."""
    if not game_code:
        return None
    return GAME_MAX_SCORES.get(game_code)
