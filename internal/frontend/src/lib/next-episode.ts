const EPISODE = /^(?<prefix>[^0-9０-９]*)(?<number>[0-9０-９]+)(?<counter>[話章回節部幕]?)/u;

const toHalfWidth = (digits: string) => digits.normalize("NFKC");

const toFullWidth = (digits: string) =>
  digits.replaceAll(/\d/gu, (digit) => String.fromCodePoint(Number(digit) + 0xff10));

type Episode = Readonly<{ prefix: string; number: string; counter: string }>;

function readEpisode(name: string): Episode | null {
  const groups = EPISODE.exec(name)?.groups;
  if (groups === undefined) return null;
  const { prefix, number, counter } = groups;
  if (prefix === undefined || number === undefined || counter === undefined) return null;
  return { prefix, number, counter };
}

/**
 * 同じフォルダーの原稿の名前から、次の話の名前を考える
 * 番号の付け方は current に、無ければ最初に見つかった話にならう 番号の付いた原稿が無ければ空にする
 */
export function nextEpisodeName(names: readonly string[], current: string | null): string {
  if (names.length === 0) return "第1話";
  const episodes = names.map(readEpisode).filter((episode) => episode !== null);
  const model = (current === null ? null : readEpisode(current)) ?? episodes[0];
  if (model === undefined) return "";

  const last = Math.max(
    ...episodes
      .filter(({ prefix, counter }) => prefix === model.prefix && counter === model.counter)
      .map(({ number }) => Number(toHalfWidth(number))),
  );
  const next = String(last + 1).padStart(model.number.length, "0");
  const number = toHalfWidth(model.number) === model.number ? next : toFullWidth(next);
  return `${model.prefix}${number}${model.counter}`;
}
