import react from "@vitejs/plugin-react";
import Icons from "unplugin-icons/vite";
import { defineConfig } from "vite-plus";
import type { TestProjectInlineConfiguration } from "vite-plus";
import { playwright } from "vite-plus/test/browser-playwright";

import { mockFrontend } from "./mock/vite-plugin";

// ポートは Go サーバーが持つ。フロントエンドの開発中、
// Vite は API と SSE ストリーム（/_/ 以下のすべて）をそのサーバーへプロキシする。
// Vite はこのフロントエンドのルートの外側にあるパスを監視してはならない。
const GO_SERVER = "http://localhost:6280";

// ブラウザーのテストでもコンパイル後のコードを動かすため、ビルドと同じ設定を使う
// プラグインはサーバー側の変換ではコンパイラーを動かさないので、Node で動く単体テストには付けない
const reactPlugin = () => react({ compiler: { panicThreshold: "all_errors" } });

const iconPlugin = () =>
  Icons({ compiler: "jsx", jsx: "react", collectionsNodeResolvePath: import.meta.dirname });

// ルートの vite.config.ts もこの一覧を読むので、どちらから実行しても同じプラグインになるよう宣言元の設定を継承しない
// 継承すると、単体テストにも React のプラグインが付き、どのプラグインも 2 回ずつ適用される
export const frontendTestProjects = [
  {
    extends: false,
    root: import.meta.dirname,
    plugins: [iconPlugin()],
    test: {
      name: "frontend-unit",
      include: ["src/**/*.test.ts", "src/**/*.test.tsx", "mock/**/*.test.ts"],
      exclude: ["src/**/*.browser.test.ts", "src/**/*.browser.test.tsx"],
    },
  },
  {
    extends: false,
    root: import.meta.dirname,
    plugins: [reactPlugin(), iconPlugin()],
    test: {
      name: "frontend-browser",
      include: ["src/**/*.browser.test.ts", "src/**/*.browser.test.tsx"],
      browser: {
        enabled: true,
        provider: playwright(),
        headless: true,
        instances: [{ browser: "chromium" }],
      },
    },
  },
] satisfies TestProjectInlineConfiguration[];

export default defineConfig(({ mode }) => ({
  cacheDir: mode === "mock" ? "node_modules/.vite-mock" : undefined,
  optimizeDeps: {
    include: ["react", "react-dom", "react-dom/client"],
    exclude: ["harfbuzzjs"],
  },
  // harfbuzzjs が top-level await を使うので、Worker は iife ではなく ES module でバンドルする
  worker: { format: "es" },
  resolve: {
    dedupe: ["react", "react-dom"],
  },
  run: {
    tasks: {
      build: {
        command: "vp build",
        dependsOn: [{ task: "build", from: "dependencies" }],
      },
      check: {
        command: "vp check",
        dependsOn: [{ task: "build", from: "dependencies" }],
      },
      "check:fix": {
        command: "vp check --fix",
        dependsOn: [{ task: "build", from: "dependencies" }],
        cache: false,
      },
      dev: {
        command: "vp dev",
        dependsOn: [{ task: "build", from: "dependencies" }],
        cache: false,
      },
      "dev:mock": {
        command: "vp dev --mode mock",
        dependsOn: [{ task: "build", from: "dependencies" }],
        cache: false,
      },
      preview: {
        command: "vp preview",
        dependsOn: ["build"],
        cache: false,
      },
      test: {
        command: "vp test",
        dependsOn: [{ task: "build", from: "dependencies" }],
      },
    },
  },
  test: {
    passWithNoTests: true,
    projects: frontendTestProjects,
  },

  plugins: [reactPlugin(), iconPlugin(), mode === "mock" && mockFrontend()],
  build: {
    // Go の embed.FS の元になるディレクトリへ直接ビルドする。
    outDir: "../static/dist",
    emptyOutDir: true,
  },
  server: {
    port: mode === "mock" ? 5174 : undefined,
    strictPort: mode === "mock",
    proxy:
      mode === "mock"
        ? undefined
        : {
            "/_/": {
              target: GO_SERVER,
              changeOrigin: true,
              // サーバーは、自分の Origin 以外からの書き込みを断る
              headers: { Origin: GO_SERVER },
            },
          },
  },
}));
