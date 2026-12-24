import { expect, test } from "vite-plus/test";

import { decodeText } from "./decode-text";

const bytes = (...values: number[]) => new Uint8Array(values).buffer;

test("reads UTF-8 without its byte order mark", () => {
  const manuscript = new TextEncoder().encode("\u{FEFF}吾輩は猫である。").buffer;

  const text = decodeText(manuscript);

  expect(text).toBe("吾輩は猫である。");
});

test("reads Shift_JIS, including the characters Windows adds to it", () => {
  // 「猫①髙ｱ」と改行
  const manuscript = bytes(0x94, 0x4c, 0x87, 0x40, 0xfb, 0xfc, 0xb1, 0x0d, 0x0a);

  const text = decodeText(manuscript);

  expect(text).toBe("猫①髙ｱ\r\n");
});

test("keeps reading damaged UTF-8 as UTF-8", () => {
  // 最後の文字が途中で切れている
  const manuscript = new TextEncoder().encode("吾輩は猫である").slice(0, -1).buffer;

  const text = decodeText(manuscript);

  expect(text).toBe("吾輩は猫であ\u{FFFD}");
});
