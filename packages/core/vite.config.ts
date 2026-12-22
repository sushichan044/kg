import { defineConfig, defineProject } from "vite-plus";

export const coreTestProjects = [
  defineProject({
    root: import.meta.dirname,
    test: {
      name: "core-unit",
      include: ["src/**/*.test.ts"],
    },
  }),
];

export default defineConfig({
  pack: [
    {
      attw: { level: "error", profile: "esm-only" },
      clean: true,
      // CommonJS なので、利用者の Vite の開発サーバーはそのままでは読み込めない。
      // 使わない言語の辞書も入っているので、英語の分だけを取り込む
      deps: { onlyBundle: ["hyphen"] },
      dts: {
        generator: "tsgo",
      },
      entry: ["src/index.ts", "src/lint.ts", "src/plugin.ts", "src/transfer.ts"],
      fixedExtension: true,
      format: "esm",
      fromVite: true,
      minify: "dce-only",
      nodeProtocol: true,
      publint: true,
      sourcemap: false,
      treeshake: true,
    },
  ],
  run: {
    tasks: {
      build: "vp pack",
      check: "vp check",
      "check:fix": {
        command: "vp check --fix",
        cache: false,
      },
      dev: {
        command: "vp pack --watch",
        cache: false,
      },
      test: "vp test",
    },
  },
  test: {
    projects: coreTestProjects,
  },
});
