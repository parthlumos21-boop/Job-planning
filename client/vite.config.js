import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

let lastProxyWarnAt = 0;

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5174,
    host: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
        timeout: 0,
        proxyTimeout: 0,
        configure: (proxy) => {
          proxy.on('error', (err, req, res) => {
            const now = Date.now();
            if (now - lastProxyWarnAt > 5000) {
              lastProxyWarnAt = now;
              console.warn(
                `[vite proxy] ${req?.url || '/api'} -> backend http://127.0.0.1:8000 unreachable (${err.code || err.message}). ` +
                'Waiting for server-py...'
              );
            }
            if (res && !res.headersSent && typeof res.writeHead === 'function') {
              res.writeHead(503, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ detail: 'Backend is starting or reloading. Please retry shortly.' }));
            }
          });
        },
      },
      '/uploads': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      }
    }
  },
  build: {
    chunkSizeWarningLimit: 2000,
  }
})
