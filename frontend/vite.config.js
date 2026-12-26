import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'
import { execSync } from 'child_process'

// The app version shown on Feedback reports (__APP_VERSION__): Render's deployed commit, else the local HEAD.
function appVersion() {
  if (process.env.RENDER_GIT_COMMIT) return process.env.RENDER_GIT_COMMIT.slice(0, 7)
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
  } catch {
    return 'dev'
  }
}

// VITE_RULES_ENABLED=false leaves the D&D rules out: '#rules-routes' (App.jsx) becomes a stub, so nothing imports them.
const rulesRoutes = (mode) => {
  const off = loadEnv(mode, __dirname, 'VITE_').VITE_RULES_ENABLED === 'false'
  return path.resolve(__dirname, off ? './src/rulesRoutes.off.jsx' : './src/rulesRoutes.jsx')
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],
  define: {
    __APP_VERSION__: JSON.stringify(appVersion()),
  },
  server: {
    port: 5173,
    // Fail loudly if 5173 is already taken instead of silently drifting to
    // 5174+. A stale dev server should be killed (scripts/restart-frontend.sh),
    // not worked around on a new port.
    strictPort: true,
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "#rules-routes": rulesRoutes(mode),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.js'],
    css: false,
  },
}))
