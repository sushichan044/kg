const REPLACEMENT_CHARACTER = "\u{FFFD}";

/**
 * 原稿のバイト列を読む UTF-8 でなければ、Windows の古いエディタが書く Shift_JIS とみなす
 */
export function decodeText(bytes: ArrayBuffer): string {
  const text = new TextDecoder("utf-8").decode(bytes);
  // 一部だけ壊れた UTF-8 も Shift_JIS として読めてしまうことがあるので、
  // UTF-8 で正しく読めた文字の方が多ければ UTF-8 のままにする
  return isMostlyBroken(text) ? new TextDecoder("shift_jis").decode(bytes) : text;
}

function isMostlyBroken(text: string): boolean {
  let broken = 0;
  let readable = 0;
  for (const character of text) {
    if (character === REPLACEMENT_CHARACTER) broken += 1;
    else if (character > "\u{7F}") readable += 1;
  }
  return broken > readable;
}
