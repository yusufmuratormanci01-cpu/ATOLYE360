const { withAndroidManifest } = require("@expo/config-plugins");

module.exports = function withTermuxBridge(config) {
  return withAndroidManifest(config, (config) => {
    const manifest = config.modResults.manifest;
    const queries = manifest.queries || [];
    const hasTermux = queries.some((entry) =>
      (entry.package || []).some((item) => item.$ && item.$["android:name"] === "com.termux")
    );
    if (!hasTermux) {
      queries.push({ package: [{ $: { "android:name": "com.termux" } }] });
    }
    manifest.queries = queries;

    const permissions = manifest["uses-permission"] || [];
    const required = [
      "com.termux.permission.RUN_COMMAND",
      "android.permission.MANAGE_EXTERNAL_STORAGE"
    ];
    for (const permission of required) {
      if (!permissions.some((item) => item.$ && item.$["android:name"] === permission)) {
        permissions.push({ $: { "android:name": permission } });
      }
    }
    manifest["uses-permission"] = permissions;
    return config;
  });
};
