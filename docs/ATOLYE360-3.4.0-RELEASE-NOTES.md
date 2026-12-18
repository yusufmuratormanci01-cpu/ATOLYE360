# ATÖLYE360 3.4.0 — hazırlık notları

## Sürüm
- Uygulama sürümü: 3.4.0
- Android versionCode: 41

## Korunan mevcut yetenekler
- Yerel proje ve kaynak dosyası yönetimi
- Kod editörü ve HTML önizleme
- Proje yedekleme / geri yükleme
- Yerel AI köprüsü
- Android APK/AAB derleme merkezi

## Derleme öncesi çalışma
- Termux ortamında NDK 31 yolu sabitlendi.
- CMake ile NDK Clang yapılandırma testi başarılı.
- AAPT, AAPT2 ve ZIPALIGN araçlarının ARM64 sürümleri doğrulandı.
- APKSIGNER sürüm komutu çalıştırıldı.
- Gradle 8.14.3 sürüm komutu çalıştırıldı.
- 18 Aralık 2026 tarihli yerel kaynak checkpoint arşivi kullanıcı cihazında oluşturuldu.

## Sınırlar
Bu commit yalnızca 3.4.0 sürüm numaralarını ve sürüm notlarını hazırlar. Henüz APK derlemesi yapılmadı; Termux'taki yerel SDK/NDK yedeği ayrıca alınmalıdır. Yeni işlev eklendiği veya APK'nın üretildiği iddia edilmez.
