#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';

const input = process.argv[2];
if (!input) {
  console.error('Kullanım: npm run build:android -- <ATOLYE360_BUILD_REQUEST.json>');
  process.exit(2);
}
const fail = (message) => { throw new Error(message); };
const statusPath = process.env.ATOLYE360_STATUS_FILE || path.resolve('build-status.json');
const setStatus = async (status, message = '', extra = {}) => {
  let previous = {};
  try { previous = JSON.parse(await fs.readFile(statusPath, 'utf8')); } catch {}
  const startedAt = previous.startedAt || Date.now();
  await fs.writeFile(statusPath, JSON.stringify({ ...previous, status, message, ...extra, startedAt, updatedAt: Date.now() }));
};

// Refresh this heartbeat during long npm, Expo and Gradle phases.
const heartbeat = setInterval(() => {
  fs.readFile(statusPath, 'utf8')
    .then(raw => {
      const current = JSON.parse(raw);
      if (['running', 'installing', 'prebuild', 'building'].includes(current.status)) {
        current.updatedAt = Date.now();
        return fs.writeFile(statusPath, JSON.stringify(current));
      }
    })
    .catch(() => {});
}, 15_000);
heartbeat.unref?.();
const run = (command, args, cwd, env = {}, logFile = null) => new Promise((resolve, reject) => {
  // Termux injects LD_PRELOAD for its shell environment; native NDK host tools
  // must not inherit it or the ARM64 clang linker can fail at startup.
  const childEnv = { ...process.env, ...env };
  delete childEnv.LD_PRELOAD;
  const child = spawn(command, args, { cwd, env: childEnv, stdio: logFile ? ['inherit', 'pipe', 'pipe'] : 'inherit' });
  if (logFile) {
    child.stdout.on('data', chunk => { process.stdout.write(chunk); fs.appendFile(logFile, chunk).catch(() => {}); });
    child.stderr.on('data', chunk => { process.stderr.write(chunk); fs.appendFile(logFile, chunk).catch(() => {}); });
  }
  child.on('error', reject);
  child.on('close', code => code === 0 ? resolve() : reject(new Error(command + ' işlemi ' + code + ' koduyla bitti.')));
});
const safePath = (value) => {
  if (typeof value !== 'string' || !value || value.startsWith('/') || value.includes(String.fromCharCode(92)) ||
      value.split('/').some(part => !part || part === '.' || part === '..' || part.startsWith('.env') ||
      ['.git','node_modules','.expo','.gradle'].includes(part))) return false;
  return true;
};
try {
  await setStatus('running', 'Derleme paketi okunuyor.');
  const raw = await fs.readFile(path.resolve(input), 'utf8');
  const request = JSON.parse(raw);
  if (request.format !== 'ATOLYE360_BUILD_REQUEST_V1' || request.target !== 'android') fail('Geçersiz ATÖLYE360 derleme paketi.');
  if (!['apk','aab'].includes(request.profile)) fail('Derleme profili apk veya aab olmalı.');
  if (!Array.isArray(request.files) || request.files.length < 2 || request.files.length > 400) fail('Dosya sayısı sınır dışında.');
  // Persistent, isolated workspace per project: retain npm and native build caches.
  const projectKey = String(request.project?.id || request.id || Date.now()).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
  if (!projectKey) fail('Proje kimliği geçersiz.');
  const root = path.resolve('atolye360-local-build', 'projects', projectKey);
  await fs.mkdir(root, { recursive: true });
  const manifestPath = path.join(root, '.atolye360-source-manifest.json');
  let previousManifest = [];
  try { previousManifest = JSON.parse(await fs.readFile(manifestPath, 'utf8')); } catch {}
  if (!Array.isArray(previousManifest)) previousManifest = [];
  const incomingPaths = new Set(request.files.map(file => file.path));
  for (const oldPath of previousManifest) {
    if (typeof oldPath !== 'string' || incomingPaths.has(oldPath) || !safePath(oldPath)) continue;
    await fs.rm(path.resolve(root, oldPath), { force: true }).catch(() => {});
  }
  let total = 0;
  const seen = new Set();
  for (const file of request.files) {
    if (!safePath(file.path) || seen.has(file.path)) fail('Güvensiz veya yinelenen dosya yolu: ' + file.path);
    if (typeof file.content !== 'string') fail('Dosya içeriği geçersiz: ' + file.path);
    if (file.encoding !== undefined && file.encoding !== 'base64') fail('Desteklenmeyen dosya kodlaması: ' + file.path);
    const data = file.encoding === 'base64' ? Buffer.from(file.content, 'base64') : Buffer.from(file.content, 'utf8');
    if (file.encoding === 'base64' && !['.png','.jpg','.jpeg','.webp','.gif','.ttf','.otf','.woff','.woff2','.mp4','.mov','.mp3','.wav','.pdf'].some(ext => file.path.toLowerCase().endsWith(ext))) fail('Bu ikili dosya türüne izin verilmiyor: ' + file.path);
    total += data.length;
    if (data.length > 2 * 1024 * 1024 || total > 15 * 1024 * 1024) fail('Paket boyutu sınırı aşıldı.');
    const target = path.resolve(root, file.path);
    if (!target.startsWith(root + path.sep)) fail('Dosya yolu çalışma klasörü dışına çıkıyor.');
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, data);
    seen.add(file.path);
  }
  if (!seen.has('package.json') || !seen.has('app.json')) fail('package.json ve app.json zorunludur.');
  await fs.writeFile(manifestPath, JSON.stringify([...seen].sort()));
  const pkg = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
  const app = JSON.parse(await fs.readFile(path.join(root, 'app.json'), 'utf8'));
  if (!pkg.dependencies?.expo || !app.expo?.android?.package) fail('Expo bağımlılığı veya Android paket kimliği eksik.');

  // Termux defaults: make the already-installed Android/Java toolchain explicit.
  const termuxPrefix = process.env.PREFIX;
  const homeDir = process.env.HOME || '';
  if (termuxPrefix) {
    const java17 = path.join(termuxPrefix, 'lib', 'jvm', 'java-17-openjdk');
    try { await fs.access(path.join(java17, 'bin', 'javac')); process.env.JAVA_HOME = java17; } catch {}
  }
  if (process.env.JAVA_HOME) {
    process.env.PATH = path.join(process.env.JAVA_HOME, 'bin') + path.delimiter + (process.env.PATH || '');
  }
  if (!process.env.ANDROID_HOME && !process.env.ANDROID_SDK_ROOT && homeDir) {
    const localSdk = path.join(homeDir, 'android-sdk');
    try { await fs.access(path.join(localSdk, 'platforms', 'android-36', 'android.jar')); process.env.ANDROID_HOME = localSdk; } catch {}
  }
  if (!process.env.ANDROID_HOME && !process.env.ANDROID_SDK_ROOT) fail('Android SDK bulunamadı: ANDROID_HOME / ANDROID_SDK_ROOT tanımlı değil.');
  if (!process.env.JAVA_HOME) fail('Java 17 bulunamadı. Termux OpenJDK 17 kurulumu kontrol edilmeli.');
  const sdkRoot = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
  process.env.ANDROID_HOME = sdkRoot;
  process.env.ANDROID_SDK_ROOT = sdkRoot;
  if (!termuxPrefix) throw new Error('Termux PREFIX ortam değişkeni bulunamadı.');

  // RN 0.81+ on this ARM64 Termux build uses the community JSC package.
  pkg.dependencies = pkg.dependencies || {};
  pkg.dependencies['@react-native-community/javascriptcore'] = '0.2.0';
  app.expo = app.expo || {};
  app.expo.jsEngine = 'jsc';
  app.expo.newArchEnabled = true;
  await fs.writeFile(path.join(root, 'package.json'), JSON.stringify(pkg, null, 2) + '\n');
  await fs.writeFile(path.join(root, 'app.json'), JSON.stringify(app, null, 2) + '\n');
  await fs.access(path.join(sdkRoot, 'platforms', 'android-36', 'android.jar')).catch(() => {
    throw new Error('Android SDK Platform 36 bulunamadı.');
  });
  await fs.access(path.join(sdkRoot, 'build-tools', '36.0.0')).catch(() => {
    throw new Error('Android SDK Build Tools 36.0.0 bulunamadı.');
  });
  const aapt2 = path.join(termuxPrefix, 'bin', 'aapt2');
  try {
    await fs.access(aapt2);
    await run(aapt2, ['version'], root);
  } catch {
    throw new Error('Termux ARM64 aapt2 bulunamadı veya çalışmıyor. Termux içinde pkg install aapt2 komutunu çalıştır.');
  }
  for (const tool of ['aidl', 'zipalign']) {
    await fs.access(path.join(termuxPrefix, 'bin', tool)).catch(() => {
      throw new Error('Termux ' + tool + ' aracı bulunamadı. Gerekli Termux paketlerini kur.');
    });
  }
  console.log('\\nATÖLYE360 yerel derleme başladı: ' + (request.project?.name || 'Proje'));
  console.log('Kaynaklar bu cihazda işlenir; GitHub Actions veya uzak derleme sunucusu kullanılmaz.\\n');
  const hash = value => createHash('sha256').update(value).digest('hex');
  const packageLockPath = path.join(root, 'package-lock.json');
  const packageFingerprint = hash(await fs.readFile(path.join(root, 'package.json')) + '\\n' + await fs.readFile(packageLockPath, 'utf8').catch(() => ''));
  const cachePath = path.join(root, '.atolye360-build-cache.json');
  let buildCache = {};
  try { buildCache = JSON.parse(await fs.readFile(cachePath, 'utf8')); } catch {}
  const expoCli = path.join(root, 'node_modules', 'expo', 'bin', 'cli');
  let dependenciesReady = false;
  try { await fs.access(expoCli); dependenciesReady = buildCache.packageFingerprint === packageFingerprint; } catch {}
  if (!dependenciesReady) {
    await setStatus('installing', 'Bağımlılıklar değişti; npm install çalıştırılıyor.');
    await run('npm', ['install', '--no-audit', '--no-fund', '--prefer-offline'], root);
  } else console.log('Bağımlılıklar değişmedi; npm install atlandı.');
  await setStatus('prebuild', 'Android yapılandırması kontrol ediliyor.');
  await fs.access(expoCli).catch(() => {
    throw new Error('Expo CLI kurulamadı: node_modules/expo/bin/cli bulunamadı. npm install çıktısını build.log içinde kontrol et.');
  });
  const nativeFingerprint = hash(await fs.readFile(path.join(root, 'app.json')) + '\\n' + packageFingerprint);
  let nativeReady = false;
  try { await fs.access(path.join(root, 'android', 'gradlew')); nativeReady = buildCache.nativeFingerprint === nativeFingerprint; } catch {}
  if (!nativeReady) {
    await run(process.execPath, [expoCli, 'prebuild', '--platform', 'android', '--non-interactive'], root);
  } else console.log('Android yapılandırması değişmedi; Expo prebuild atlandı.');
  buildCache = { packageFingerprint, nativeFingerprint };
  await fs.writeFile(cachePath, JSON.stringify(buildCache, null, 2));
  const android = path.join(root, 'android');

  // The community JSC package requires explicit runtime-factory wiring on RN 0.81.
  const findMainApplication = async (dir) => {
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        const found = await findMainApplication(full);
        if (found) return found;
      } else if (entry.name === 'MainApplication.kt') {
        return full;
      }
    }
    return null;
  };
  const mainApplicationPath = await findMainApplication(path.join(android, 'app', 'src', 'main', 'java'));
  if (!mainApplicationPath) throw new Error('JSC kurulumu için MainApplication.kt bulunamadı.');
  let mainApplication = await fs.readFile(mainApplicationPath, 'utf8');
  if (!mainApplication.includes('JSCExecutorFactory')) {
    if (!mainApplication.includes('DefaultReactNativeHost') ||
        !mainApplication.includes('ReactNativeHostWrapper.createReactHost')) {
      throw new Error('Bu Expo MainApplication.kt şablonu JSC runtime otomatik uyarlamasıyla eşleşmiyor; güvenli derleme durduruldu.');
    }

    const imports = [
      'import com.facebook.react.bridge.JavaScriptExecutorFactory',
      'import com.facebook.react.modules.systeminfo.AndroidInfoHelpers',
      'import com.facebook.react.defaults.DefaultReactHost',
      'import io.github.reactnativecommunity.javascriptcore.JSCExecutorFactory',
      'import io.github.reactnativecommunity.javascriptcore.JSCRuntimeFactory'
    ];
    const packageEnd = mainApplication.indexOf('\n');
    if (packageEnd < 0) throw new Error('MainApplication.kt package satırı bulunamadı.');
    mainApplication = mainApplication.slice(0, packageEnd + 1) +
      imports.filter(line => !mainApplication.includes(line)).join('\n') +
      '\n' + mainApplication.slice(packageEnd + 1);

    const hostBodyAnchor = '        override val isNewArchEnabled: Boolean = BuildConfig.IS_NEW_ARCHITECTURE_ENABLED';
    if (!mainApplication.includes(hostBodyAnchor)) {
      throw new Error('MainApplication.kt içinde React Native host ekleme noktası bulunamadı.');
    }
    mainApplication = mainApplication.replace(hostBodyAnchor,
      '        override fun getJavaScriptExecutorFactory(): JavaScriptExecutorFactory =\n' +
      '          JSCExecutorFactory(packageName, AndroidInfoHelpers.getFriendlyDeviceName())\n\n' +
      hostBodyAnchor);

    const hostFactory = /ReactNativeHostWrapper\.createReactHost\(\s*applicationContext\s*,\s*reactNativeHost\s*\)/;
    if (!hostFactory.test(mainApplication)) {
      throw new Error('MainApplication.kt ReactHost oluşturucusu beklenen Expo biçiminde değil.');
    }
    mainApplication = mainApplication.replace(hostFactory,
      'DefaultReactHost.getDefaultReactHost(applicationContext, reactNativeHost, JSCRuntimeFactory())');
    await fs.writeFile(mainApplicationPath, mainApplication);
  }

  const buildToolsDir = path.join(sdkRoot, 'build-tools', '36.0.0');
  await fs.mkdir(buildToolsDir, { recursive: true });
  for (const tool of ['aapt2', 'aidl', 'zipalign', 'split-select']) {
    const nativeTool = path.join(termuxPrefix, 'bin', tool);
    const sdkTool = path.join(buildToolsDir, tool);
    try {
      await fs.access(nativeTool);
      await fs.rm(sdkTool, { force: true });
      await fs.symlink(nativeTool, sdkTool);
    } catch {}
  }
  // Samsung/Termux runs on ARM64. NDK r27 ships Linux x86_64 host tools only,
  // which cannot execute on this device. NDK r31 beta1 is the first official
  // Linux ARM64 host package; use its native host toolchain instead of spoofing
  // NDK clang with Termux's standalone Android-target clang.
  const ndkVersion = '31.0.16996043';
  const ndkDir = path.join(sdkRoot, 'ndk', ndkVersion);
  const ndkProperties = path.join(ndkDir, 'source.properties');
  const ndkHostBin = path.join(ndkDir, 'toolchains', 'llvm', 'prebuilt', 'linux-arm64', 'bin');
  const ndkClang = path.join(ndkHostBin, 'clang');
  const ndkCmakeToolchain = path.join(ndkDir, 'build', 'cmake', 'android.toolchain.cmake');
  let ndkReady = false;
  try {
    const metadata = await fs.readFile(ndkProperties, 'utf8');
    await fs.access(ndkClang);
    await fs.access(ndkCmakeToolchain);
    ndkReady = metadata.includes('31.0.16996043');
  } catch {}
  if (!ndkReady) {
    fail('NDK ' + ndkVersion + ' kurulu veya eksiksiz değil. Güvenlik gereği hiçbir NDK sürümü otomatik indirilmeyecek. Termux NDK 31 kurulumunu tamamla ve yeniden dene.');
  }
  // Persist the selected NDK for future Termux shells, matching the manual setup.
  process.env.ANDROID_NDK_HOME = ndkDir;
  process.env.ANDROID_NDK = ndkDir;
  process.env.ANDROID_NDK_ROOT = ndkDir;
  const shellRc = path.join(homeDir, '.bashrc');
  const shellMarker = '# >>> ATOLYE360 NDK 31 >>>';
  const shellBlock = [
    shellMarker,
    'export ANDROID_NDK_HOME="' + ndkDir + '"',
    'export ANDROID_NDK="' + ndkDir + '"',
    'export ANDROID_NDK_ROOT="' + ndkDir + '"',
    '# <<< ATOLYE360 NDK 31 <<<'
  ].join('\n');
  if (homeDir) {
    let rc = await fs.readFile(shellRc, 'utf8').catch(() => '');
    const start = rc.indexOf(shellMarker);
    const endMarker = '# <<< ATOLYE360 NDK 31 <<<';
    const end = rc.indexOf(endMarker);
    if (start >= 0 && end >= start) rc = rc.slice(0, start) + rc.slice(end + endMarker.length).replace(/^\\n/, '');
    rc = rc.replace(/\\s*$/, '') + (rc ? '\\n\\n' : '') + shellBlock + '\\n';
    await fs.writeFile(shellRc, rc);
  }

  // Keep the legacy prebuilt/bin lookup used by the earlier Termux NDK workaround.
  const prebuiltDir = path.join(ndkDir, 'toolchains', 'llvm', 'prebuilt');
  const arm64Bin = path.join(prebuiltDir, 'linux-arm64', 'bin');
  const compatBin = path.join(prebuiltDir, 'bin');
  await fs.access(path.join(arm64Bin, 'clang')).catch(() => {
    throw new Error('NDK 31 ARM64 clang bulunamadı; NDK kurulumu eksik.');
  });
  await fs.mkdir(prebuiltDir, { recursive: true });
  try {
    const linkStat = await fs.lstat(compatBin);
    if (linkStat.isSymbolicLink()) await fs.unlink(compatBin);
    else if (!linkStat.isDirectory()) await fs.rm(compatBin, { force: true });
  } catch {}
  try { await fs.access(compatBin); }
  catch { await fs.symlink(path.join(prebuiltDir, 'linux-arm64', 'bin'), compatBin, 'dir'); }

  // Expo's Gradle plugin also carried a hard-coded NDK 27 value in the
  // earlier Termux installation. Patch that source before Gradle configures.
  const expoNdkPlugin = path.join(root, 'node_modules', 'expo-modules-autolinking', 'android',
    'expo-gradle-plugin', 'expo-autolinking-plugin', 'src', 'main', 'kotlin',
    'expo', 'modules', 'plugin', 'ExpoRootProjectPlugin.kt');
  try {
    let pluginText = await fs.readFile(expoNdkPlugin, 'utf8');
    const oldNdk = /27\.1\.12297006/g;
    if (oldNdk.test(pluginText)) {
      pluginText = pluginText.replace(oldNdk, ndkVersion);
      await fs.writeFile(expoNdkPlugin, pluginText);
    }
    if (/27\.1\.12297006/.test(pluginText)) {
      throw new Error('ExpoRootProjectPlugin.kt içinde NDK 27 değeri kaldı.');
    }
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }

  // Pin the same ARM64-host NDK version in every Gradle location.
  const appGradlePath = path.join(android, 'app', 'build.gradle');
  const rootGradlePath = path.join(android, 'build.gradle');
  let appGradleText = await fs.readFile(appGradlePath, 'utf8');
  let rootGradleText = await fs.readFile(rootGradlePath, 'utf8');

  // Pin React Native's version catalog before Gradle configures Android plugins.
  const versionCatalogPath = path.join(root, 'node_modules', 'react-native', 'gradle', 'libs.versions.toml');
  let versionCatalogText = await fs.readFile(versionCatalogPath, 'utf8');
  if (/^ndkVersion\s*=.*$/m.test(versionCatalogText)) {
    versionCatalogText = versionCatalogText.replace(/^ndkVersion\s*=.*$/m, 'ndkVersion = "' + ndkVersion + '"');
  } else {
    throw new Error('React Native sürüm kataloğunda ndkVersion bulunamadı.');
  }
  await fs.writeFile(versionCatalogPath, versionCatalogText);

  // Keep the app module on the root NDK version property.
  if (/ndkVersion\s+['"][^'"]+['"]/.test(appGradleText)) {
    appGradleText = appGradleText.replace(/ndkVersion\s+['"][^'"]+['"]/g, 'ndkVersion rootProject.ext.ndkVersion');
  }
  await fs.writeFile(appGradlePath, appGradleText);

  // Keep a single, valid ext block with the exact ARM64 NDK path.
  const ndkVersionLine = "    ndkVersion = '" + ndkVersion + "'";
  const ndkPathLine = "    ndkPath = '" + ndkDir + "'";
  if (/ext\s*\{/.test(rootGradleText)) {
    rootGradleText = rootGradleText
      .replace(/^\s*ndkVersion\s*=.*\n?/gm, '')
      .replace(/^\s*ndkPath\s*=.*\n?/gm, '')
      .replace(/ext\s*\{/, match => match + "\n" + ndkVersionLine + "\n" + ndkPathLine);
  } else {
    rootGradleText = "ext {\n" + ndkVersionLine + "\n" + ndkPathLine + "\n}\n" + rootGradleText;
  }
  await fs.writeFile(rootGradlePath, rootGradleText);

  // Android Gradle requires sdk.dir; ndk.dir alone is not sufficient.
  const localPropertiesPath = path.join(android, 'local.properties');
  const localProperties = await fs.readFile(localPropertiesPath, 'utf8').catch(() => '');
  const properties = new Map();
  for (const line of localProperties.split(/\r?\n/)) {
    const index = line.indexOf('=');
    if (index > 0 && !line.trimStart().startsWith('#')) properties.set(line.slice(0, index), line.slice(index + 1));
  }
  properties.set('sdk.dir', sdkRoot);
  // NDK is configured through android.ndkPath in the root Gradle build.
  // Android Gradle rejects having both android.ndkPath and local.properties ndk.dir.
  properties.delete('ndk.dir');
  await fs.writeFile(localPropertiesPath, [...properties].map(([key, value]) => key + '=' + value).join('\n') + '\n');

  // Fail before Gradle if Expo's settings plugin/autolinking was not generated.
  const settingsGradlePath = path.join(android, 'settings.gradle');
  let settingsGradleText = await fs.readFile(settingsGradlePath, 'utf8');
  // The Foojay resolver caused avoidable plugin-resolution failures on Termux.
  settingsGradleText = settingsGradleText
    .split(/\r?\n/)
    .filter(line => !line.includes('foojay-resolver-convention'))
    .join('\n');
  await fs.writeFile(settingsGradlePath, settingsGradleText);
  if (!settingsGradleText.includes('expo-autolinking-settings') || !settingsGradleText.includes('useExpoModules')) {
    throw new Error('Expo autolinking yapılandırması settings.gradle içinde eksik. Prebuild çıktısı geçersiz; Gradle başlatılmadı.');
  }
  if (/27\.1\.12297006/.test(versionCatalogText) || /27\.1\.12297006/.test(appGradleText) || /27\.1\.12297006/.test(rootGradleText)) {
    throw new Error('Android Gradle yapılandırmasında NDK 27 referansı kaldı.');
  }
  if (!rootGradleText.includes("ndkVersion = '" + ndkVersion + "'")) {
    throw new Error('Kök Gradle dosyasında NDK sürümü güncellenemedi.');
  }
  const gradleProperties = path.join(android, 'gradle.properties');
  let gradleConfig = await fs.readFile(gradleProperties, 'utf8').catch(() => '');
  const setGradleProperty = (key, value) => {
    const line = key + '=' + value;
    const pattern = new RegExp('^' + key + '=.*$', 'm');
    gradleConfig = pattern.test(gradleConfig)
      ? gradleConfig.replace(pattern, line)
      : gradleConfig + (gradleConfig && !gradleConfig.endsWith('\n') ? '\n' : '') + line + '\n';
  };
  setGradleProperty('org.gradle.daemon', 'true');
  setGradleProperty('org.gradle.caching', 'true');
  setGradleProperty('org.gradle.workers.max', '1');
  setGradleProperty('org.gradle.parallel', 'false');
  setGradleProperty('newArchEnabled', 'true');
  setGradleProperty('hermesEnabled', 'false');
  setGradleProperty('useThirdPartyJSC', 'true');
  const aaptOverride = 'android.aapt2FromMavenOverride=' + aapt2;
  const aaptPattern = /^android\.aapt2FromMavenOverride=.*$/m;
  gradleConfig = aaptPattern.test(gradleConfig)
    ? gradleConfig.replace(aaptPattern, aaptOverride)
    : gradleConfig + (gradleConfig && !gradleConfig.endsWith('\n') ? '\n' : '') + aaptOverride + '\n';
  await fs.writeFile(gradleProperties, gradleConfig);
  const wrapperPropertiesPath = path.join(android, 'gradle', 'wrapper', 'gradle-wrapper.properties');
  let wrapperProperties = await fs.readFile(wrapperPropertiesPath, 'utf8');
  if (!/^distributionUrl=.*$/m.test(wrapperProperties)) {
    throw new Error('Gradle Wrapper distributionUrl bulunamadı.');
  }
  wrapperProperties = wrapperProperties.replace(
    /^distributionUrl=.*$/m,
    'distributionUrl=https\\://services.gradle.org/distributions/gradle-8.14.3-bin.zip'
  );
  await fs.writeFile(wrapperPropertiesPath, wrapperProperties);

  const gradle = path.join(android, 'gradlew');
  await fs.access(gradle);
  await fs.chmod(gradle, 0o755);
  const task = request.profile === 'apk' ? ':app:assembleDebug' : ':app:bundleRelease';
  await setStatus('building', 'Gradle APK derlemesi çalışıyor.');
  const gradleLog = path.join(root, 'build-gradle.log');
  await fs.writeFile(gradleLog, 'ATÖLYE360 Gradle build log\\n');
  await run('bash', [gradle, task, '--build-cache', '--max-workers=1', '--no-parallel', '--console=plain', '--stacktrace',
    '-Dorg.gradle.jvmargs=-Xmx1024m -XX:MaxMetaspaceSize=512m -Dfile.encoding=UTF-8',
    '-Pkotlin.compiler.execution.strategy=in-process'], android, {}, gradleLog);
  const artifact = request.profile === 'apk'
    ? path.join(android, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk')
    : path.join(android, 'app', 'build', 'outputs', 'bundle', 'release', 'app-release.aab');
  const stat = await fs.stat(artifact);
  if (!stat.isFile() || stat.size < 1024) fail('Derleme çıktısı geçersiz veya boş.');
  const ext = request.profile === 'apk' ? 'apk' : 'aab';
  const safeProject = String(request.project?.name || 'atolye360').replace(/[^a-zA-Z0-9_-]/g, '-');
  let outputDir = process.env.ATOLYE360_OUTPUT_DIR || path.join(process.env.HOME || process.cwd(), 'storage', 'downloads', 'ATOLYE360');
  try { await fs.mkdir(outputDir, { recursive: true }); }
  catch { outputDir = path.resolve('atolye360-output'); await fs.mkdir(outputDir, { recursive: true }); }
  const output = path.join(outputDir, request.profile === 'apk' ? 'ATOLYE360-latest.apk' : safeProject + '-' + Date.now() + '.' + ext);
  await fs.copyFile(artifact, output);
  await setStatus('success', 'APK başarıyla oluşturuldu.', { outputPath: output, sizeBytes: stat.size });
  console.log('\\nBAŞARILI: ' + output);
  console.log('ATÖLYE360 > Derleme Merkezi > APK dosyası seç ve içe aktar adımıyla APK uygulamaya geri alınabilir.');
  clearInterval(heartbeat);
} catch (error) {
  clearInterval(heartbeat);
  await setStatus('failed', error?.message || String(error)).catch(() => {});
  fail(error?.message || String(error));
}
