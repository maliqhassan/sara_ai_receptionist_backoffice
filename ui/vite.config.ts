import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// npm run dev  -> http://localhost:5173, /api calls go to the Python API (python python -m backoffice.server on :8070)
// npm run build -> dist/, which the back office serves at http://localhost:8070
export default defineConfig({
  plugins: [react()],
  server: { proxy: { "/api": "http://127.0.0.1:8070" } },
  build: { outDir: "dist", sourcemap: false },
});
