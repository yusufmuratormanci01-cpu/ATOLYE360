package expo.modules.termuxbridge

import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.app.ActivityManager
import android.os.BatteryManager
import android.os.Environment
import android.os.StatFs
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject
import java.io.File
import java.util.Locale

class SystemMonitorModule : Module() {
  private var previousCpu = 0L
  private var previousIdle = 0L

  private fun cpuTimes(): Pair<Long, Long>? {
    return try {
      val line = File("/proc/stat").useLines { it.firstOrNull() } ?: return null
      val values = line.trim().split(Regex("\\s+")).drop(1).map { it.toLong() }
      if (values.size < 4) return null
      val idle = values[3] + (values.getOrNull(4) ?: 0L)
      Pair(values.sum(), idle)
    } catch (_: Exception) { null }
  }

  private fun cpuLoad(): Double? {
    val current = cpuTimes() ?: return null
    val oldTotal = previousCpu
    val oldIdle = previousIdle
    previousCpu = current.first
    previousIdle = current.second
    if (oldTotal == 0L || current.first <= oldTotal) return null
    val totalDelta = current.first - oldTotal
    val idleDelta = current.second - oldIdle
    return (((totalDelta - idleDelta).toDouble() / totalDelta.toDouble()) * 100.0).coerceIn(0.0, 100.0)
  }

  private fun cpuTemperature(): Double? {
    return try {
      val root = File("/sys/class/thermal")
      val zones = root.listFiles { file -> file.isDirectory && file.name.startsWith("thermal_zone") } ?: return null
      val values = zones.mapNotNull { zone ->
        val type = File(zone, "type").takeIf { it.canRead() }?.readText()?.trim()?.lowercase(Locale.US) ?: ""
        if (!(type.contains("cpu") || type.contains("soc") || type.contains("tsens") || type == "ap")) return@mapNotNull null
        val raw = File(zone, "temp").takeIf { it.canRead() }?.readText()?.trim()?.toDoubleOrNull() ?: return@mapNotNull null
        val celsius = if (raw > 1000) raw / 1000.0 else raw
        if (celsius in 15.0..110.0) celsius else null
      }
      values.minOrNull()
    } catch (_: Exception) { null }
  }

  override fun definition() = ModuleDefinition {
    Name("SystemMonitor")

    AsyncFunction("getSnapshot") {
      val context = appContext.reactContext ?: throw IllegalStateException("Android bağlamı bulunamadı.")
      val activityManager = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
      val memory = ActivityManager.MemoryInfo()
      activityManager.getMemoryInfo(memory)
      val batteryIntent = context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
      val level = batteryIntent?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
      val scale = batteryIntent?.getIntExtra(BatteryManager.EXTRA_SCALE, -1) ?: -1
      val batteryPercent = if (level >= 0 && scale > 0) (level * 100 / scale) else -1
      val temperatureTenths = batteryIntent?.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, -1) ?: -1
      val status = batteryIntent?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
      val charging = status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL
      val stat = StatFs(Environment.getDataDirectory().path)
      val totalBytes = stat.totalBytes
      val freeBytes = stat.availableBytes
      val thermal = cpuTemperature()
      mapOf(
        "cpuLoadPercent" to cpuLoad(),
        "cpuCores" to Runtime.getRuntime().availableProcessors(),
        "ramTotalBytes" to memory.totalMem,
        "ramAvailableBytes" to memory.availMem,
        "ramLow" to memory.lowMemory,
        "batteryPercent" to batteryPercent,
        "batteryTemperatureC" to if (temperatureTenths >= 0) temperatureTenths / 10.0 else null,
        "isCharging" to charging,
        "storageTotalBytes" to totalBytes,
        "storageFreeBytes" to freeBytes,
        "cpuTemperatureC" to thermal,
        "sampledAt" to System.currentTimeMillis()
      )
    }
  }
}
