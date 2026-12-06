import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";

export default {
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://localhost:4001",
        changeOrigin: true,
      },
      "/socket.io": {
        target: "http://localhost:4001",
        changeOrigin: true,
        ws: true,
      },
    },
  },
};
