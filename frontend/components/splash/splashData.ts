export type BubbleSpec = {
  size: number;
  leftPct: `${number}%`;
  bottomPct: `${number}%`;
  delayMs: number;
  durationMs: number;
  driftY: number;
  swayX: number;
  tint: string;
  borderTint: string;
};

export type FireflySpec = {
  size: number;
  leftPct: `${number}%`;
  topPct: `${number}%`;
  delayMs: number;
  durationMs: number;
  driftY: number;
  color: string;
};

export type SplashTipIconKey =
  | "Lightning"
  | "BellSlash"
  | "LockKey"
  | "Waveform"
  | "Sparkle"
  | "Drop";

export type InsiderTip = {
  id: string;
  badge: string;
  title: string;
  detail: string;
  icon: SplashTipIconKey;
  accent: string;
};

export type OrbRarity = "honey" | "ember" | "hyper";

export type OrbRarityConfig = {
  rarity: OrbRarity;
  points: number;
  label: string;
  coreColor: string;
  glowColor: string;
  borderColor: string;
  size: number;
};

export const GLASS_BUBBLES: BubbleSpec[] = [
  { size: 86, leftPct: "3%", bottomPct: "12%", delayMs: 0, durationMs: 5600, driftY: -38, swayX: 10, tint: "rgba(250, 204, 21, 0.08)", borderTint: "rgba(250, 204, 21, 0.24)" },
  { size: 54, leftPct: "81%", bottomPct: "18%", delayMs: 380, durationMs: 4700, driftY: -34, swayX: -9, tint: "rgba(251, 146, 60, 0.09)", borderTint: "rgba(251, 146, 60, 0.26)" },
  { size: 32, leftPct: "15%", bottomPct: "70%", delayMs: 750, durationMs: 5100, driftY: -26, swayX: 8, tint: "rgba(253, 224, 71, 0.1)", borderTint: "rgba(253, 224, 71, 0.3)" },
  { size: 64, leftPct: "76%", bottomPct: "74%", delayMs: 220, durationMs: 5900, driftY: -32, swayX: -11, tint: "rgba(250, 204, 21, 0.07)", borderTint: "rgba(250, 204, 21, 0.22)" },
  { size: 24, leftPct: "46%", bottomPct: "8%", delayMs: 980, durationMs: 4300, driftY: -24, swayX: 7, tint: "rgba(254, 240, 138, 0.12)", borderTint: "rgba(254, 240, 138, 0.34)" },
  { size: 42, leftPct: "7%", bottomPct: "44%", delayMs: 560, durationMs: 5200, driftY: -30, swayX: 9, tint: "rgba(245, 158, 11, 0.08)", borderTint: "rgba(245, 158, 11, 0.26)" },
  { size: 34, leftPct: "88%", bottomPct: "47%", delayMs: 840, durationMs: 4800, driftY: -28, swayX: -8, tint: "rgba(250, 204, 21, 0.09)", borderTint: "rgba(250, 204, 21, 0.28)" },
  { size: 18, leftPct: "30%", bottomPct: "85%", delayMs: 480, durationMs: 4400, driftY: -22, swayX: 6, tint: "rgba(251, 191, 36, 0.12)", borderTint: "rgba(251, 191, 36, 0.36)" },
];

export const FIREFLY_SPECS: FireflySpec[] = [
  { size: 3, leftPct: "14%", topPct: "22%", delayMs: 0, durationMs: 3200, driftY: -18, color: "#FDE047" },
  { size: 4, leftPct: "82%", topPct: "20%", delayMs: 400, durationMs: 3600, driftY: -22, color: "#FACC15" },
  { size: 3, leftPct: "25%", topPct: "36%", delayMs: 900, durationMs: 2900, driftY: -16, color: "#FB923C" },
  { size: 4, leftPct: "73%", topPct: "39%", delayMs: 250, durationMs: 3400, driftY: -20, color: "#FEF08A" },
  { size: 3, leftPct: "11%", topPct: "60%", delayMs: 650, durationMs: 3800, driftY: -18, color: "#FACC15" },
  { size: 4, leftPct: "89%", topPct: "58%", delayMs: 1100, durationMs: 3100, driftY: -22, color: "#F59E0B" },
  { size: 3, leftPct: "38%", topPct: "16%", delayMs: 500, durationMs: 3500, driftY: -15, color: "#FDE047" },
  { size: 3, leftPct: "62%", topPct: "15%", delayMs: 1350, durationMs: 3300, driftY: -18, color: "#FB923C" },
  { size: 4, leftPct: "19%", topPct: "78%", delayMs: 750, durationMs: 3900, driftY: -20, color: "#FEF08A" },
  { size: 3, leftPct: "79%", topPct: "80%", delayMs: 300, durationMs: 3200, driftY: -17, color: "#FACC15" },
];

export const INSIDER_TIPS: InsiderTip[] = [
  {
    id: "quick-replies",
    badge: "PRO SHORTCUT",
    title: "Type / for Instant Replies",
    detail: "Fire saved snippets like /omw, /busy, or /thx inside any chat in one tap.",
    icon: "Lightning",
    accent: "#FACC15",
  },
  {
    id: "silent-send",
    badge: "NIGHT MODE",
    title: "Hold Send for Silent Delivery",
    detail: "Deliver late-night messages quietly without buzzing your friend's phone.",
    icon: "BellSlash",
    accent: "#38BDF8",
  },
  {
    id: "secret-vault",
    badge: "PRIVACY LOCK",
    title: "Long-Press Chats for Secret Vault",
    detail: "Hide private threads behind your custom Vault PIN right from the Home tab.",
    icon: "LockKey",
    accent: "#FB923C",
  },
  {
    id: "voice-studio",
    badge: "VOICE NOTES",
    title: "Seek -5s/+5s & 2x Playback",
    detail: "Breeze through long voice notes with precision scrubbing and speed toggles.",
    icon: "Waveform",
    accent: "#4ADE80",
  },
  {
    id: "interactive-cards",
    badge: "CHAT STUDIO",
    title: "Live Polls, Splits & Doodles",
    detail: "Tap + in any conversation to drop interactive checklists, bills, and sketches.",
    icon: "Sparkle",
    accent: "#F472B6",
  },
  {
    id: "drop-catcher",
    badge: "MINI GAME",
    title: "Pop Floating Honey Drops!",
    detail: "Tap glowing orbs around the screen or smash the logo to chain a combo streak.",
    icon: "Drop",
    accent: "#FDE047",
  },
];

export const TAP_REACTIONS = [
  "Charged! ⚡",
  "Pure Honey! 🍯",
  "Hyper Sync! 🔥",
  "Pulse Boost! ✨",
  "Warp Speed! 🚀",
  "Crystal Clear! 💎",
];

export const ORB_RARITIES: Record<OrbRarity, OrbRarityConfig> = {
  honey: {
    rarity: "honey",
    points: 1,
    label: "+1",
    coreColor: "#FACC15",
    glowColor: "rgba(250, 204, 21, 0.34)",
    borderColor: "rgba(254, 240, 138, 0.8)",
    size: 40,
  },
  ember: {
    rarity: "ember",
    points: 2,
    label: "+2 🔥",
    coreColor: "#FB923C",
    glowColor: "rgba(251, 146, 60, 0.36)",
    borderColor: "rgba(254, 215, 170, 0.85)",
    size: 36,
  },
  hyper: {
    rarity: "hyper",
    points: 5,
    label: "+5 ⚡",
    coreColor: "#38BDF8",
    glowColor: "rgba(56, 189, 248, 0.38)",
    borderColor: "rgba(224, 242, 254, 0.92)",
    size: 44,
  },
};
