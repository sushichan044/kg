export type CompositionTracker = Readonly<{
  isActive: () => boolean;
  handleDOMEvents: Readonly<{
    compositionstart: () => boolean;
    compositionend: () => boolean;
  }>;
  dispose: () => void;
}>;

/**
 * IME の変換中かどうかを追い、確定した文字が文書に反映されたあとで onSettled を呼ぶ
 *
 * ProseMirror の view.composing は、WebKit では変換中に下りることがあるので使わない
 */
export function trackComposition(onSettled: () => void): CompositionTracker {
  let active = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    isActive: () => active,
    handleDOMEvents: {
      compositionstart: () => {
        clearTimeout(timer);
        active = true;
        return false;
      },
      compositionend: () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          active = false;
          onSettled();
        }, 0);
        return false;
      },
    },
    dispose: () => {
      clearTimeout(timer);
    },
  };
}
