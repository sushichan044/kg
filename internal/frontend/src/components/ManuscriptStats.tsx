export function ManuscriptStats({ chars, pages }: Readonly<{ chars: number; pages: number }>) {
  return (
    <span className="manuscript-stats">
      <span>{chars}字</span>
      <span>{pages}ページ</span>
    </span>
  );
}
