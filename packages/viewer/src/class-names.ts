export function joinClassNames(...names: Array<string | false | undefined>): string {
  return names.filter((name) => name !== undefined && name !== "").join(" ");
}
