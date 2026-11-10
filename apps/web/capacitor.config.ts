import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "app.driftmail.game",
  appName: "Driftmail",
  webDir: "dist",
  backgroundColor: "#06121F",
  // The native shell talks to the deployed API; set DRIFTMAIL_API_URL at build time.
  server: { androidScheme: "https" },
  plugins: {
    AdMob: { appIdAndroid: "ca-app-pub-3940256099942544~3347511713" }, // Google's official TEST app id
  },
};
export default config;
