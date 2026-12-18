import React from 'react';
import { Text, View, StyleSheet } from 'react-native';

function diagnose(log: string) {
  const text = log.toLowerCase();
  if (!text.trim()) return { title: 'Henüz hata kaydı yok', body: 'Derleme çıktısı geldikçe bilinen hata türleri otomatik taranır.', action: 'Derleme sırasında oluşan son kayıtlar burada incelenecek.' };
  if (/429|too many requests/.test(text)) return { title: 'Paket deposu istek sınırı', body: 'Maven veya başka bir paket deposu geçici olarak çok fazla istek aldı.', action: 'Motor, yalnızca geçici ağ/depo hatalarında sınırlı sayıda otomatik tekrar dener.' };
  if (/outofmemoryerror|java heap space|gc overhead/.test(text)) return { title: 'Bellek yetersizliği', body: 'Derleme işlemi Java/Gradle bellek sınırına takılmış olabilir.', action: 'Diğer uygulamaları kapat, cihazın soğumasını bekle ve tekrar dene.' };
  if (/ndk|clang|aapt2/.test(text)) return { title: 'Android araç zinciri hatası', body: 'NDK, Clang veya AAPT2 araçlarından biri çalışmamış olabilir.', action: 'NDK 31 ve ARM64 araçlarının kurulumunu kontrol et; otomatik başka sürüm indirme yapılmaz.' };
  if (/sdk location not found|sdk.dir|android_home/.test(text)) return { title: 'Android SDK yolu bulunamadı', body: 'Gradle Android SDK konumunu okuyamıyor.', action: 'ANDROID_HOME ve local.properties içindeki sdk.dir değerlerini doğrula.' };
  if (/could not resolve|could not get resource|unknownhost|connection reset|timed out/.test(text)) return { title: 'Ağ veya bağımlılık erişimi', body: 'Gerekli Gradle/Maven paketi indirilememiş olabilir.', action: 'İnternet bağlantısını kontrol et. Geçici bağlantı hatalarında otomatik tekrar devreye girer.' };
  if (/manifest merger failed|duplicate class|compile.*failed|e: file:/.test(text)) return { title: 'Kaynak veya Android yapılandırma hatası', body: 'Uygulama kodu, manifest veya bağımlılıklarda derleme uyumsuzluğu olabilir.', action: 'Aşağıdaki canlı kayıttaki ilk gerçek hata satırını incele; yalnızca son satırlara bakmak yeterli olmayabilir.' };
  if (/build successful|başarılı:/.test(text)) return { title: 'Derleme başarılı', body: 'Kayıtlarda başarılı derleme işareti bulundu.', action: 'APK dosyasının varlığı ve boyutu ayrıca doğrulanır.' };
  return { title: 'Hata türü henüz sınıflandırılamadı', body: 'Kayıtlar otomatik olarak tarandı ancak bilinen hata imzalarından biri eşleşmedi.', action: 'Tanılama raporunu dışa aktararak ayrıntılı inceleme yapabilirsin.' };
}

export default function BuildDiagnostics({ log }: { log: string }) {
  const result = diagnose(log);
  return <View style={s.card}>
    <Text style={s.eyebrow}>◈ CANLI HATA ANALİZİ</Text>
    <Text style={s.title}>{result.title}</Text>
    <Text style={s.body}>{result.body}</Text>
    <Text style={s.action}>ÖNERİ · {result.action}</Text>
  </View>;
}

const s=StyleSheet.create({
  card:{backgroundColor:'#061D0C',borderWidth:1,borderColor:'#087A2A',borderRadius:13,padding:13,gap:6,marginTop:10},
  eyebrow:{color:'#00FF66',fontSize:9,fontWeight:'900',letterSpacing:1.2},
  title:{color:'#E2FFE9',fontSize:13,fontWeight:'900'},
  body:{color:'#A4D8B0',fontSize:10,lineHeight:15},
  action:{color:'#00FF66',fontSize:10,lineHeight:15,fontWeight:'700'}
});
