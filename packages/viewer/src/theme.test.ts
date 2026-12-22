import { readFile } from "node:fs/promises";

import { expect, test } from "vite-plus/test";

const read = async (path: string) => readFile(new URL(path, import.meta.url), "utf8");

test("documents every public token with its default value", async () => {
  const [structural, theme, readme] = await Promise.all([
    read("./structural.css"),
    read("./theme.css"),
    read("../README.md"),
  ]);

  const declared = [structural, theme].flatMap((css) => {
    const block = /:where\(:root, :host\) \{(?<body>[^}]*)\}/.exec(css)?.groups?.["body"];
    expect.assert(block !== undefined, "missing the token block");
    return Array.from(block.matchAll(/(?<name>--kgv-[\w-]+): (?<value>[^;]+);/g), (match) => [
      match.groups?.["name"],
      match.groups?.["value"],
    ]);
  });
  const documented = Array.from(
    readme.matchAll(/^\| `(?<name>--kgv-[\w-]+)`\s*\| `(?<value>[^`]+)`/gm),
    (match) => [match.groups?.["name"], match.groups?.["value"]],
  );

  expect(new Map(documented as Array<[string, string]>)).toEqual(
    new Map(declared as Array<[string, string]>),
  );
});
