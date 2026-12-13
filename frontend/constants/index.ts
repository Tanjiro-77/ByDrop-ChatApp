const DEFAULT_PROD_API_URL = "https://bubbly-chatapp.onrender.com";

function resolveApiUrl(): string {
  const raw = (process.env.EXPO_PUBLIC_API_URL || "").trim().replace(/\/$/, "");
  if (!raw) return DEFAULT_PROD_API_URL;

  const isRelease = typeof __DEV__ !== "undefined" && !__DEV__;
  if (isRelease && raw.toLowerCase().startsWith("http://")) {
    // Release builds must never transmit credentials or traffic over cleartext HTTP
    return DEFAULT_PROD_API_URL;
  }
  return raw;
}

export const API_URL = resolveApiUrl();

export const CLOUDINARY_CLOUD_NAME =
  process.env.EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME || "dafb37rpe";

export const CLOUDINARY_UPLOAD_PRESET =
  process.env.EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET || "images_1";

export const AGORA_APP_ID =
  process.env.EXPO_PUBLIC_AGORA_APP_ID || "ff4f2dea21944c55b1512724e18448aa";

export const GOOGLE_WEB_CLIENT_ID =
  process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || "";

export const GOOGLE_ANDROID_CLIENT_ID =
  process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID ||
  "493253965375-eei3vn5udr0r1l0hdmitjiutqtg6v2ip.apps.googleusercontent.com";

export const GOOGLE_IOS_CLIENT_ID =
  process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || "";

export const SENTRY_DSN =
  process.env.EXPO_PUBLIC_SENTRY_DSN ||
  "https://f3e0f31bc94b594d4bb12368775c2d51@o4510986619584512.ingest.us.sentry.io/4512487548518400";
