# ATÖLYE360 2.0.1 — Kalıcı düzeltme envanteri

Bu kayıt, 17–18 Aralık 2026 boyunca Termux ve Android derleme hattında yapılan düzeltmeleri sonraki sürümlerde korumak içindir. Çalıştırılabilir kurallar build-local/build.mjs içinde uygulanır. Bu belge tek başına uygulama kodu değildir.

## Termux ortamı ve kalıcı değişkenler
- OpenJDK 17 doğrulanır; `JAVA_HOME=$PREFIX/lib/jvm/java-17-openjdk` seçilir ve Java bin PATH'e alınır.
- Android SDK kökü `$HOME/android-sdk`; ANDROID_HOME ve ANDROID_SDK_ROOT aynı köke ayarlanır.
- NDK 31 yolu ANDROID_NDK_HOME, ANDROID_NDK ve ANDROID_NDK_ROOT değişkenlerine atanır; build betiği bu değerleri `~/.bashrc` içine idempotent, işaretli blok olarak yazar.
- Termux'un alt süreçlere eklediği LD_PRELOAD, Clang/NDK native araçlarını başlatırken sorun çıkardığı için derleme alt süreçlerinden kaldırılır.

## Android SDK / ARM64 araçları
- Android Platform 36 ve Build Tools 36.0.0 varlığı doğrulanır.
- Termux ARM64 aapt2 çalıştırılarak test edilir; aidl ve zipalign doğrulanır.
- aapt2, aidl, zipalign ve split-select için SDK Build Tools dizinine Termux yerel ikililerine işaret eden bağlantılar kurulur.
- ADB x86_64 ikilisi ve sistem Gradle varsayılmaz; Android Gradle Wrapper kullanılır.

## NDK 27 kök neden düzeltmesi
- Önceki CXX1101 hatası NDK dizininde source.properties bulunmamasından/eksik NDK kurulumundan kaynaklanıyordu.
- Sadece local.properties değiştirmek yeterli değildi: React Native `gradle/libs.versions.toml` ve Expo `ExpoRootProjectPlugin.kt` içinde de `27.1.12297006` sabitleri bulunuyordu.
- NDK 31.0.16996043 ARM64 host paketi source.properties, clang ve CMake toolchain ile doğrulanır. Eksik/bozuksa işlem durur; hiçbir NDK sürümü otomatik indirilmez veya kurulmaz.
- `~/.bashrc` NDK değişkenleri NDK 31'e sabitlenir.
- Eski Termux düzeltmesiyle uyum için `toolchains/llvm/prebuilt/bin` yolu `linux-arm64/bin` hedefine bağlanır.
- React Native sürüm kataloğu, ExpoRootProjectPlugin.kt, app/build.gradle, root build.gradle ve android/local.properties aynı NDK 31 sürümüne sabitlenir.
- NDK 27 referansı Gradle dosyalarında kalırsa derleme durdurulur. NDK 27 klasörü otomatik silinmez; yalnızca kullanım dışı bırakılır.

## Expo / React Native / JSC
- Expo prebuild Android projesini üretir; settings.gradle içinde Expo autolinking ve useExpoModules doğrulanır.
- RN 0.81.5 / Expo SDK 54 ortamında JSC 0.2.0 kullanılır; Hermes kapalı, new architecture açık tutulur.
- MainApplication.kt içine JavaScriptExecutorFactory, JSCExecutorFactory ve JSCRuntimeFactory bağlantısı eklenir; beklenmeyen şablonda sessizce bozuk kod üretmek yerine derleme durdurulur.
- ExpoRootProjectPlugin.kt içindeki eski NDK 27 sabiti varsa 31'e çevrilir.

## Gradle / Kotlin / hata teşhisi
- Gradle Wrapper 8.14.3 kullanılır; sistem Gradle/ADB x86_64 bağımlılığı eklenmez.
- Gradle tek worker, paralellik kapalı, daemon kapalı, Kotlin compiler in-process ve bellek sınırlarıyla çalıştırılır.
- Foojay resolver convention generated settings.gradle içinden kaldırılır ve doğrulanır.
- build-gradle.log tüm Gradle çıktısını saklar.
- build-status.json durum/heartbeat yazar; hata ve başarıda mesaj, çıktı yolu ve dosya boyutu kaydedilir.

## APK çıktısı ve sürüm disiplini
- APK/AAB çıktısı dosya ve boyut açısından doğrulanır.
- APK `ATOLYE360-latest.apk` olarak ATÖLYE360 indirme klasörüne kopyalanır.
- Her uygulama sürümünde package.json/app.json sürümü ve Android versionCode artırılır.
- 2.0.0 sürümü, geriye dönük derleme düzeltmelerinin kalıcılaştırıldığı yeni başlangıç sürümüdür.

## Koruma kuralı
Bu düzeltmeler build-local/build.mjs içinden kaldırılmayacak. NDK 27'ye geri dönülmeyecek. Her yeni sürümde bu belge, build.mjs, Expo/RN sürüm sabitleri ve Termux ortamı birlikte denetlenmeden derleme tamamlandı sayılmayacak.

## Doğrulama sınırı
GitHub Actions üzerinde çalışan Ubuntu derlemesi Termux cihazındaki gerçek ARM64 NDK ve shell ortamını tek başına doğrulamaz. Termux yerel APK derlemesi ayrıca başarıyla çalıştırılmalı ve aynı betik sürümü telefona aktarılmalıdır.


## 2.0.1 güvenlik ve izleme
- NDK 31.0.16996043 bulunamazsa derleme hata vererek durur; NDK 27 veya başka sürüm indirme/kurma yolu yoktur.
- Termux'a derleme isteği, betik, günlük/durum dosyaları ve APK çıktısı yazılmadan önce uygulama içinden açık kullanıcı onayı istenir; yerel köprü ayrıca onay parametresini zorunlu tutar.
- Derleme kaynakları geçici çalışma alanında işlenir; proje kaynak dosyalarının üzerine yazılmaz.
- Termux izleme paneli sabit 260 dp yüksekliktedir; günlük kaydırılabilir ve metin seçilip kopyalanabilir. Durum mesajı ile gerçek konsol çıktısı ayrı gösterilir.
- Köprü, son 50.000 karakterlik günlük çıktısını ve gerçek durum mesajını uygulamaya döndürür.
