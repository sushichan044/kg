import react from "@vitejs/plugin-react";
import { defineConfig, defineProject } from "vite-plus";
import { playwright } from "vite-plus/test/browser-playwright";

// ブラウザーのテストでもコンパイル後のコードを動かすため、pack と同じ設定を使う。
// プラグインはサーバー側の変換ではコンパイラーを動かさないので、Node で動く単体テストには付けない。
function reactPlugin() {
  return react({
    // SEE: https://tsdown.dev/recipes/react-support#native-oxc-support-experimental
    compiler: {
      target: "19",
      panicThreshold: "all_errors",
    },
    // `dts: true` のときだけ必要。プラグインが生成された .d.ts ファイルを変換しないようにする
    exclude: [/node_modules/, /\.d\.ts$/],
  });
}

// `new URL()` の中のパスは pack が書き換えないので、配布する Worker の拡張子に合わせる。
// テストはソースのまま動かすので、ソースには `.ts` を書いておく。
function emittedWorkerUrl() {
  return {
    name: "emitted-worker-url",
    transform: {
      filter: { id: /\/src\/export\.ts$/ },
      handler: (code: string) => code.replace("./export.worker.ts", "./export.worker.mjs"),
    },
  };
}

export const viewerTestProjects = [
  defineProject({
    root: import.meta.dirname,
    optimizeDeps: { exclude: ["harfbuzzjs"] },
    test: {
      name: "viewer-unit",
      include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
      exclude: ["src/**/*.browser.test.ts", "src/**/*.browser.test.tsx"],
    },
  }),
  defineProject({
    root: import.meta.dirname,
    plugins: [reactPlugin()],
    optimizeDeps: {
      exclude: ["harfbuzzjs"],
      include: [
        "react-dom/client",
        "vite-plus/test/browser",
        "@base-ui/react/dialog",
        "@base-ui/react/tooltip",
        "@tiptap/core",
        "@tiptap/pm/model",
        "@tiptap/pm/state",
        "@tiptap/pm/transform",
        "@tiptap/pm/view",
        "@tiptap/starter-kit",
      ],
    },
    test: {
      name: "viewer-browser",
      include: ["src/**/*.browser.test.ts", "src/**/*.browser.test.tsx"],
      browser: {
        enabled: true,
        provider: playwright(),
        headless: true,
        // Chromium に加えて WebKit も使う。このパッケージは縦組、ルビ、
        // text-emphasis に依存しており、エンジンごとの差が出やすいのがまさにそこだからだ。
        instances: [{ browser: "chromium" }, { browser: "webkit" }],
      },
    },
  }),
  // 配布するファイルを利用者の Vite で動かす。Node から起動したブラウザーで開くので、
  // ブラウザーの入った環境で動かすよう `-browser` を付ける。
  defineProject({
    root: import.meta.dirname,
    test: {
      name: "viewer-consumer-browser",
      include: ["consumer/**/*.test.ts"],
    },
  }),
];

export default defineConfig({
  optimizeDeps: { exclude: ["harfbuzzjs"] },
  pack: [
    {
      attw: { level: "error", profile: "esm-only" },
      clean: true,
      dts: {
        generator: "tsgo",
      },
      // スタイルシートは src からそのまま素のアセットとして配布する（package.json の exports を
      // 参照）。pack は CSS のエントリーをすべて 1 つのファイルにまとめるので、
      // structural と theme の分割を表せず、これらのシートにはトランスパイルも要らない。
      entry: [
        "src/index.ts",
        "src/export.ts",
        "src/export-dialog.ts",
        "src/export.worker.ts",
        "src/tiptap.ts",
        "src/worker.ts",
      ],
      fixedExtension: true,
      format: "esm",
      fromVite: true,
      minify: "dce-only",
      nodeProtocol: true,
      plugins: [reactPlugin(), emittedWorkerUrl()],
      publint: true,
      sourcemap: false,
      treeshake: true,
      unused: {
        ignore: ["react-dom", "@types/react"],
      },
    },
  ],
  run: {
    tasks: {
      build: {
        command: "vp pack",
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
        command: "vp pack --watch",
        dependsOn: [{ task: "build", from: "dependencies" }],
        cache: false,
      },
      test: {
        command: "vp test",
        dependsOn: ["build"],
      },
    },
  },
  test: {
    // このパッケージの大半はブラウザーでしかテストできない。
    // そのため、`--project` で絞り込んだ実行では、該当するテストが 1 つもなくても正常である。
    passWithNoTests: true,
    projects: viewerTestProjects,
  },
});
