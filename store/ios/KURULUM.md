# Yol — iOS yayın adımları

Gereken: Mac + Xcode + Apple Developer hesabı. CocoaPods gerekmez (SPM).

## 1. Projeyi hazırla
```bash
cd native
npm install
npm run sync          # web dosyalarını native/www ve iOS public'e kopyalar
open ios/App/App.xcodeproj
```

> Komut satırından `xcodebuild` "requires Xcode" derse:
> `sudo xcode-select -s /Applications/Xcode.app/Contents/Developer`
> (veya Xcode → Settings → Locations → Command Line Tools → Xcode)

## 2. Xcode'da imzalama
- Hedef **App** → **Signing & Capabilities**
- **Team**: kendi Developer hesabın
- **Bundle Identifier**: `com.nocturndev.yol` (alınmışsa kendi ön ekinle değiştir)
- iPhone'a takıp ▶ ile bir kez çalıştır.

## 3. App Store Connect kaydı
appstoreconnect.apple.com → Apps → **+** → New App
- Platform: iOS
- Name: **Yol: English A1–C1** (alınmışsa alternatif: Yol — English Course)
- Primary language: English (U.S.) veya Arabic
- Bundle ID: 2. adımdaki
- SKU: `yol-ios-1`

| Alan | Değer |
|---|---|
| Category | Education |
| Price | Free |
| Age rating | 4+ (ankette uygunsuz içerik yok) |
| App Privacy | Audio Data (mikrofon/konuşma) — **not linked**, **not used for tracking** · Product Interaction + Coarse Location (ülke; anonim sayaç, amaç Analytics) — **not linked**, **not used for tracking** |
| Privacy Policy URL | https://yol.nocturndev.com/store/privacy-policy.html |
| Support URL | https://yol.nocturndev.com/ |
| Marketing URL | https://yol.nocturndev.com/ |
| Description / keywords | `listing-ios-en.md`, `listing-ios-ar.md`, `listing-ios-tr.md` |
| Screenshots 6.9" | `screenshots-6.9/<dil>/` — `tr/`, `ar/`, `en/` (1320×2868) |
| Screenshots 6.5" | `screenshots-6.5/<dil>/` — `tr/`, `ar/`, `en/` (1242×2688; 6.9" setinin ölçekli kopyası) |
| Screenshots 6.7" | `screenshots-6.7/<dil>/` — `tr/`, `ar/`, `en/` (1290×2796; 6.9" setinin ölçekli kopyası) |
| App icon | `app-icon-1024.png` (projede de güncel) |
| Export compliance | Info.plist'te şifreleme yok |

## 3.5 Doğrulama (bu repoda yapıldı)
- Simülatör Debug build: **BUILD SUCCEEDED**
- İmzasız Release archive: **ARCHIVE SUCCEEDED** (`generic/platform=iOS`)
- `native/www` + `ios/App/App/public` en son web (RTL + PNG ikonlar) ile senkron.
- 6.9" / 6.7" / 6.5" setleri `tr/ar/en` hazır; sürüm notları `release-notes.md`.
- Gizlilik politikası 20 Aralık 2026 itibarıyla güncel (reklam yok).

## 4. Yükleme
Xcode → cihaz **Any iOS Device (arm64)** → **Product → Archive** → Organizer
→ **Distribute App → App Store Connect → Upload** → App Store Connect'te build'i seç → Submit for Review.

## Notlar
- iOS'ta **harici Pro satın alma gizli**; ekranda “Pro yakında” görünür. Apple kuralı gereği IAP gelene kadar böyle.
- Reklam yok, hesap yok, takip yok. Çerezsiz anonim sayaç var (gizlilik politikası 1.4).
- Mikrofon yalnızca konuşma pratiğinde; ses bizde saklanmaz. Info.plist'te izin açıklamaları hazır.
- Review notu: “All content is free and offline. No account, no ads, no tracking; only anonymous, cookieless usage counts. Reminders are local notifications. Microphone is used only for optional speaking practice.”
