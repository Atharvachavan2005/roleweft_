import { defineConfig } from "@playwright/test";

export default defineConfig({
  workers: 1,
  expect: {timeout: 10000},
  use: { baseURL: "http://127.0.0.1:3000", channel: process.platform === "win32" ? "msedge" : undefined },
  projects: [
    { name: "desktop", use: { viewport: { width: 1360, height: 900 } } },
    { name: "phone", use: { viewport: { width: 375, height: 812 } } },
  ],
});
