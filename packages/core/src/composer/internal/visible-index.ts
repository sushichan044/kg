/**
 * 各位置から見て、その位置以降で最初に行に現れる文字の位置。残りがすべて行頭や行末で消えるアキなら末尾を指す。
 */
export function nextVisibleIndexes(
  characters: ReadonlyArray<Readonly<{ sourceGap: boolean }>>,
): readonly number[] {
  const next = Array.from<number>({ length: characters.length + 1 }).fill(characters.length);
  for (let index = characters.length - 1; index >= 0; index -= 1) {
    next[index] =
      characters[index]?.sourceGap === true ? (next[index + 1] ?? characters.length) : index;
  }
  return next;
}
