const fs = require("fs");
const path = require("path");
const {
  withAndroidManifest,
  withGradleProperties,
  withDangerousMod,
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

function withAndroidHardening(config) {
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

      // 4. Create sentry.properties with org/project for local builds
      // This is needed for Sentry Gradle plugin to resolve native stack traces
      const sentryPropsPath = path.join(
        modConfig.modRequest.platformProjectRoot,
        "sentry.properties"
      );
      const sentryOrg = process.env.SENTRY_ORG;
      const sentryProject = process.env.SENTRY_PROJECT;
      if (sentryOrg && sentryProject) {
        // Empty authToken disables source map upload
        const sentryContent = `org = ${sentryOrg}\nproject = ${sentryProject}\nauthToken = \n`;
        fs.writeFileSync(sentryPropsPath, sentryContent);
      }

      // 5. Add sentry block configuration to disable source map upload in build.gradle
      // This prevents the "An organization ID or slug is required" error during build
      const buildGradlePath = path.join(
        modConfig.modRequest.platformProjectRoot,
        "app",
        "build.gradle"
      );
      if (fs.existsSync(buildGradlePath)) {
        let buildGradle = fs.readFileSync(buildGradlePath, "utf8");

        // Check if we already added the Sentry disable configuration
        if (!buildGradle.includes("sentry {")) {
          // Create a sentry block before dependencies block with upload disabled
          const org = process.env.SENTRY_ORG || '';
          const proj = process.env.SENTRY_PROJECT || '';
          const sentryBlock = `  // Sentry configuration - disable uploads during build
  // Source maps are handled separately via EAS
  sentry {
    organization = "${org}"
    project = "${proj}"
    sourceMapUploadEnabled = false
    nativeSymbolUploadEnabled = false
  }
`;
          // Insert before dependencies block or before the closing brace of android block
          if (buildGradle.includes("dependencies {")) {
            buildGradle = buildGradle.replace(
              /(\s+)dependencies\s*\{/,
              `${sentryBlock}$1dependencies {$`
            );
          } else {
            // Insert before the closing brace of android block
            buildGradle = buildGradle.replace(
              /(\s+)\}/,
              `${sentryBlock}$1}`
            );
          }
          fs.writeFileSync(buildGradlePath, buildGradle);
        } else {
          // Sentry block exists - add upload disable if not already present
          if (!buildGradle.includes("sourceMapUploadEnabled = false")) {
            const disableConfig = `    sourceMapUploadEnabled = false
    nativeSymbolUploadEnabled = false
`;
            // Add inside the sentry block, after the opening brace
            buildGradle = buildGradle.replace(
              /sentry\s*\{/,
              `sentry {\n${disableConfig}`
            );
            fs.writeFileSync(buildGradlePath, buildGradle);
          }
        }
      }

      return modConfig;
    },
  ]);

  return config;
}

module.exports = withAndroidHardening;