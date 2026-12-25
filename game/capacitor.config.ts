// The Capacitor 9 configuration of the Android app. The web bundle is game/dist-app (GAME_SERVE=app, scripts/game.sh); the
// app serves it from https://localhost. SystemBars keeps Capacitor 9's insets handling (native): the app's page has no
// viewport-fit=cover (vite.config.ts, appViewport), so the web view sits between Android's bars, whose icons are light on the
// game's dark background.
import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.footballreborn.game',
  appName: 'Football Reborn',
  webDir: 'dist-app',
  backgroundColor: '#0e0b09',
  plugins: { SystemBars: { style: 'DARK' } },
}

export default config
