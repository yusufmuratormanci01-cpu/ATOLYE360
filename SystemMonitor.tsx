import React, { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { requireNativeModule } from 'expo-modules-core';

type Snapshot = {
  cpuLoadPercent: number | null;
  cpuCores: number;
  ramTotalBytes: number;
  ramAvailableBytes: number;
  ramLow: boolean;
  batteryPercent: number;
  batteryTemperatureC: number | null;
  isCharging: boolean;
  storageTotalBytes: number;
  storageFreeBytes: number;
  cpuTemperatureC: number | null;
  sampledAt: number;
};
const Monitor = requireNativeModule<{ getSnapshot(): Promise<Snapshot> }>('SystemMonitor');
const gb = (n: number) => (n / 1024 / 1024 / 1024).toFixed(1) + ' GB';
const pct = (used: number, total: number) => total > 0 ? Math.max(0, Math.min(100, Math.round(used / total * 100))) : 0;

function Meter({ label, value, detail }: { label: string; value: number | null; detail: string }) {
  const width = ((value == null ? 0 : value) + '%') as `${number}%`;
  return <View style={s.meterCard}>
    <View style={s.meterHead}><Text style={s.label}>{label}</Text><Text style={s.value}>{value == null ? '—' : '%' + Math.round(value)}</Text></View>
    <View style={s.track}><View style={[s.fill,{width}]} /></View>
    <Text style={s.detail}>{detail}</Text>
  </View>;
}

export default function SystemMonitorScreen() {
  const [data,setData] = useState<Snapshot | null>(null);
  const [error,setError] = useState('');
  const [loading,setLoading] = useState(true);
  const [updated,setUpdated] = useState('');

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setInterval> | undefined;
    const sample = async () => {
      try {
        const next = await Monitor.getSnapshot();
        if (!active) return;
        setData(next); setError('');
        setUpdated(new Date(next.sampledAt).toLocaleTimeString('tr-TR'));
      } catch (e: any) { if(active) setError(e?.message || 'Sistem bilgisi okunamadı.'); }
      finally { if(active) setLoading(false); }
    };
    const start = () => { if(timer) clearInterval(timer); void sample(); timer=setInterval(sample,3000); };
    const stop = () => { if(timer) clearInterval(timer); timer=undefined; };
    start();
    const sub=AppState.addEventListener('change',state=>state==='active'?start():stop());
    return ()=>{active=false;stop();sub.remove();};
  },[]);

  const ramUsed = data ? data.ramTotalBytes-data.ramAvailableBytes : 0;
  const storageUsed = data ? data.storageTotalBytes-data.storageFreeBytes : 0;
  return <ScrollView contentContainerStyle={s.container}>
    <View style={s.hero}>
      <Text style={s.eyebrow}>◈ MATRIX SYSTEM MONITOR</Text>
      <Text style={s.title}>Cihaz Durumu</Text>
      <Text style={s.sub}>Telefonun kaynaklarını canlı izle. Ölçümler Android'in izin verdiği donanım verileriyle sınırlıdır.</Text>
      <Text style={s.sample}>SON ÖLÇÜM · {updated || 'Bekleniyor'}</Text>
    </View>
    {loading && !data ? <ActivityIndicator color="#00FF66" size="large" /> : null}
    {error ? <View style={s.warning}><Text style={s.warningTitle}>Veri alınamadı</Text><Text style={s.detail}>{error}</Text></View> : null}
    {data ? <>
      <View style={s.grid}>
        <View style={s.metric}><Text style={s.metricLabel}>CPU ÇEKİRDEĞİ</Text><Text style={s.metricValue}>{data.cpuCores}</Text><Text style={s.metricSub}>Kullanılabilir çekirdek</Text></View>
        <View style={s.metric}><Text style={s.metricLabel}>PİL</Text><Text style={s.metricValue}>{data.batteryPercent < 0 ? '—' : '%' + data.batteryPercent}</Text><Text style={s.metricSub}>{data.isCharging ? 'Şarj oluyor' : 'Şarjda değil'}</Text></View>
      </View>
      <Meter label="CPU YÜKÜ" value={data.cpuLoadPercent} detail="Sistem işlemci kullanımı · yaklaşık örnekleme" />
      <Meter label="RAM KULLANIMI" value={pct(ramUsed,data.ramTotalBytes)} detail={gb(ramUsed)+' kullanılıyor / '+gb(data.ramTotalBytes)+' toplam'} />
      <Meter label="DEPOLAMA" value={pct(storageUsed,data.storageTotalBytes)} detail={gb(storageUsed)+' kullanılıyor / '+gb(data.storageTotalBytes)+' toplam'} />
      <View style={s.grid}>
        <View style={s.metric}><Text style={s.metricLabel}>CPU SICAKLIĞI</Text><Text style={s.metricValue}>{data.cpuTemperatureC == null ? '—' : data.cpuTemperatureC.toFixed(1)+'°'}</Text><Text style={s.metricSub}>{data.cpuTemperatureC == null ? 'Üretici erişimi kapalı' : 'Okunabilen termal sensör'}</Text></View>
        <View style={s.metric}><Text style={s.metricLabel}>PİL SICAKLIĞI</Text><Text style={s.metricValue}>{data.batteryTemperatureC == null ? '—' : data.batteryTemperatureC.toFixed(1)+'°'}</Text><Text style={s.metricSub}>Pil sensörü</Text></View>
      </View>
      {data.ramLow ? <View style={s.warning}><Text style={s.warningTitle}>Düşük bellek uyarısı</Text><Text style={s.detail}>Android düşük bellek durumu bildiriyor. Büyük derlemelerde diğer uygulamaları kapatmak yardımcı olabilir.</Text></View> : null}
    </> : null}
    <Pressable style={s.refresh} onPress={()=>{setLoading(true);void Monitor.getSnapshot().then(setData).catch(e=>setError(e?.message||'Ölçüm başarısız')).finally(()=>setLoading(false));}}>
      <Text style={s.refreshText}>⟳  Şimdi yenile</Text>
    </Pressable>
    <Text style={s.note}>Not: Bazı Android cihazlar CPU sıcaklığını ve ayrıntılı CPU kullanımını üçüncü taraf uygulamalara açmaz. Bu durumda değer gösterilmez; tahmin üretilmez.</Text>
  </ScrollView>;
}

const s=StyleSheet.create({
  container:{padding:16,paddingBottom:32,gap:12,backgroundColor:'#020905',flexGrow:1},
  hero:{backgroundColor:'#061D0C',borderWidth:1,borderColor:'#087A2A',borderRadius:18,padding:17,gap:7},
  eyebrow:{color:'#00FF66',fontSize:10,fontWeight:'900',letterSpacing:1.4},
  title:{color:'#FFFFFF',fontSize:25,fontWeight:'900'},
  sub:{color:'#A4D8B0',fontSize:11,lineHeight:17},
  sample:{color:'#00FF66',fontSize:9,fontWeight:'800',marginTop:5},
  grid:{flexDirection:'row',gap:10},
  metric:{flex:1,backgroundColor:'#04150B',borderWidth:1,borderColor:'#0A5A20',borderRadius:14,padding:14,gap:5},
  metricLabel:{color:'#7DCB91',fontSize:9,fontWeight:'900'},
  metricValue:{color:'#00FF66',fontSize:23,fontWeight:'900'},
  metricSub:{color:'#A4D8B0',fontSize:9},
  meterCard:{backgroundColor:'#04150B',borderWidth:1,borderColor:'#0A5A20',borderRadius:14,padding:14,gap:9},
  meterHead:{flexDirection:'row',justifyContent:'space-between',alignItems:'center'},
  label:{color:'#B8E8C0',fontSize:10,fontWeight:'900'},
  value:{color:'#00FF66',fontSize:16,fontWeight:'900'},
  track:{height:8,backgroundColor:'#0B2B16',borderRadius:8,overflow:'hidden'},
  fill:{height:8,backgroundColor:'#00FF66',borderRadius:8},
  detail:{color:'#A4D8B0',fontSize:10,lineHeight:15},
  warning:{backgroundColor:'#251B04',borderWidth:1,borderColor:'#8A6515',borderRadius:13,padding:13,gap:5},
  warningTitle:{color:'#FFD76A',fontWeight:'900',fontSize:12},
  refresh:{borderWidth:1,borderColor:'#00C853',borderRadius:12,padding:13,alignItems:'center'},
  refreshText:{color:'#00FF66',fontWeight:'900'},
  note:{color:'#719A7B',fontSize:9,lineHeight:14}
});
