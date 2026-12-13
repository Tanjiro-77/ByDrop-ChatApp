const fs = require("fs");
const path = require("path");
const {
  withAndroidManifest,
  withGradleProperties,
  withDangerousMod,
  withAppBuildGradle,
} = require("@expo/config-plugins");

const PROGUARD_MARKER = "# Bydrop Play Store Release Hardening Rules";
const PROGUARD_RULES = `
${PROGUARD_MARKER}
-keepattributes LineNumberTable,SourceFile
-keep class io.agora.** { *; }
-dontwarn io.agora.**
-keep class com.facebook.hermes.** { *; }
-keep class com.facebook.jni.** { *; }
-keep class expo.modules.** { *; }
-keep class io.sentry.** { *; }
-dontwarn io.sentry.**
`;

// Remove Sentry Gradle plugin apply line to prevent source map upload task registration
// This is a profile-independent fix since disableAutoUpload config is ignored by the plugin
const SENTRY_APPLY_PATTERN = /apply from: new File\(\[.+?"sentry\.gradle"\]\)/;

function stripSentryGradleApply(buildGradle) {
  if (buildGradle.includes("sentry.gradle")) {
    return buildGradle.replace(SENTRY_APPLY_PATTERN, "// Sentry upload disabled for Play Store builds");
  }
  return buildGradle;
}

function withAndroidHardening(config) {
  // 0. Strip Sentry's apply from: ... sentry.gradle line from app/build.gradle
  // This runs AFTER Sentry's withAppBuildGradle (precedence -2 dangerous runs first,
  // then appBuildGradle at 0), so our mod runs after Sentry injects the line
  config = withAppBuildGradle(config, (modConfig) => {
    if (modConfig.modResults.language === "groovy") {
      modConfig.modResults.contents = stripSentryGradleApply(modConfig.modResults.contents);
    }
    return modConfig;
  });

  // 1. Enforce allowBackup=false and usesCleartextTraffic=false in AndroidManifest.xml
  config = withAndroidManifest(config, (modConfig) => {
    const app = modConfig.modResults.manifest.application?.[0];
    if (app && app.$) {
      app.$["android:allowBackup"] = "false";
      const isDevClient =
        process.env.EAS_BUILD_PROFILE === "development" ||
        process.env.EXPO_ALLOW_CLEARTEXT === "true";
      app.$["android:usesCleartextTraffic"] = isDevClient ? "true" : "false";
    }
    return modConfig;
  });

  // 2. Enable R8/ProGuard minification and resource shrinking for release builds
  config = withGradleProperties(config, (modConfig) => {
    const props = modConfig.modResults;
    const upsert = (key, value) => {
      const idx = props.findIndex((p) => p.type === "property" && p.key === key);
      if (idx >= 0) {
        props[idx].value = value;
      } else {
        props.push({ type: "property", key, value });
      }
    };
    upsert("android.enableMinifyInReleaseBuilds", "true");
    upsert("android.enableShrinkResourcesInReleaseBuilds", "true");
    return modConfig;
  });

  // 3. Append safe keep rules for Hermes, Agora, Expo Modules, and Sentry
  config = withDangerousMod(config, [
    "android",
    async (modConfig) => {
      const proguardPath = path.join(
        modConfig.modRequest.platformProjectRoot,
        "app",
        "proguard-rules.pro"
      );
      if (fs.existsSync(proguardPath)) {
        const existing = fs.readFileSync(proguardPath, "utf8");
        if (!existing.includes(PROGUARD_MARKER)) {
          fs.writeFileSync(proguardPath, existing.trimEnd() + "\n" + PROGUARD_RULES);
        }
      }

      // 4. Create sentry.properties with org/project for source map uploads (optional)
      // Note: With disableAutoUpload: true and SENTRY_DISABLE_AUTO_UPLOAD=true,
      // the Sentry Gradle plugin upload task is skipped. This file is kept for
      // potential future use or manual uploads.
      const sentryPropsPath = path.join(
        modConfig.modRequest.platformProjectRoot,
        "sentry.properties"
      );
      const sentryOrg = process.env.SENTRY_ORG;
      const sentryProject = process.env.SENTRY_PROJECT;
      if (sentryOrg && sentryProject) {
        // Format: defaults.org and defaults.project for sentry-cli compatibility
        const sentryContent = `defaults.org = ${sentryOrg}\ndefaults.project = ${sentryProject}\nauthToken = \n`;
        fs.writeFileSync(sentryPropsPath, sentryContent);
      }

      return modConfig;
    },
  ]);

  return config;
}

module.exports = withAndroidHardening;