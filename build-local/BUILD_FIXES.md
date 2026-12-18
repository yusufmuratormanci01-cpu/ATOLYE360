# ATÖLYE360 kalıcı Android derleme düzeltmeleri

Bu liste sonraki güncellemelerde korunur. Uygulama build-local/build.mjs içindedir.

- Termux Java 17 otomatik seçimi ve JAVA_HOME/PATH.
- Android SDK Platform 36 ve Build Tools 36.0.0 doğrulaması.
- ARM64 aapt2, aidl, zipalign ve split-select; SDK Build Tools bağlantıları.
- NDK 31.0.16996043 ARM64 host araçları, resmi arşiv ve SHA1 doğrulaması.
- RN sürüm kataloğu, app Gradle, root Gradle ve local.properties içinde tek NDK sürümü.
- Expo prebuild sonrası autolinking/settings doğrulaması.
- Hermes kapalı, JSC 0.2.0 açık; MainApplication.kt JSCExecutorFactory/JSCRuntimeFactory bağlantısı.
- LD_PRELOAD temizliği.
- Gradle tek worker, paralellik kapalı, Kotlin in-process ve bellek sınırları.
- build-gradle.log, build-status.json heartbeat ve hata/başarı raporu.
- APK/AAB doğrulaması ve ATÖLYE360 indirme klasörüne kopyalama.
- Her güncellemede app sürümü ve Android versionCode artışı.

Kural: Bu düzeltmeler build-local/build.mjs içinden kaldırılmayacak; NDK 27'ye dönülmeyecek. Her yeni derlemede bu kontrol listesi ve betik birlikte doğrulanacak.
