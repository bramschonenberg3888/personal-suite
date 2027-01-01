import type { SnippetParts } from '@/lib/search/search-shared';

// The match is wrapped in <mark> as text, never as HTML, so note content cannot inject markup
export function Snippet({ parts, className }: { parts: SnippetParts; className?: string }) {
  return (
    <span className={className}>
      {parts.before}
      <mark className="bg-primary/20 text-foreground rounded-sm px-0.5">{parts.match}</mark>
      {parts.after}
    </span>
  );
}
