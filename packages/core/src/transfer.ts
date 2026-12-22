// 組版した側と表示する側が別のスレッドにあるとき、組版結果を受け渡すためのもの。
// 1 回の編集で変わる段落は僅かなので、変わった段落だけを送り、残りは受け取る側のものを使い回す。

export { createManuscriptReceiver, createManuscriptSender } from "./composer/manuscript-transfer";
export type {
  ManuscriptMessage,
  ManuscriptReceiver,
  ManuscriptSender,
} from "./composer/manuscript-transfer";

// 本では、題などの文字を決める関数をスレッドの間で渡せない。組版の前と後を、関数を持つ側で行う。

export { arrangeBook } from "./book/arrange-book";
export { BookOutline } from "./book/book-outline";
export type { BookOutlinePart } from "./book/book-outline";
export { resolveOpenings } from "./book/resolve-openings";
