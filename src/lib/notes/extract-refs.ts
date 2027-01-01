// Pure helper (no Prisma, no BlockNote import) so both the server and the editor can use it.
// Walks BlockNote's JSON: blocks have { type, props, content, children }; inline content is text,
// links, custom inline items (our `mention`) or, for tables, { type: 'tableContent', rows }.

export const LINK_TARGET_TYPES = ['note', 'task', 'project', 'client', 'label'] as const;
export type LinkTargetType = (typeof LINK_TARGET_TYPES)[number];

export interface NoteRef {
  targetType: LinkTargetType;
  targetId: string;
}

export interface ExtractedRefs {
  text: string;
  mentions: NoteRef[];
  taskIds: string[];
}

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isTargetType = (value: unknown): value is LinkTargetType =>
  typeof value === 'string' && (LINK_TARGET_TYPES as readonly string[]).includes(value);

export function extractRefs(blocks: unknown): ExtractedRefs {
  const lines: string[] = [];
  const mentions = new Map<string, NoteRef>();
  const taskIds = new Set<string>();

  const addMention = (targetType: unknown, targetId: unknown) => {
    if (!isTargetType(targetType) || typeof targetId !== 'string' || !targetId) return;
    mentions.set(`${targetType}:${targetId}`, { targetType, targetId });
  };

  const inlineText = (content: unknown): string => {
    if (!Array.isArray(content)) return '';
    let out = '';
    for (const item of content) {
      if (!isObject(item)) continue;
      if (item.type === 'text' && typeof item.text === 'string') out += item.text;
      else if (item.type === 'link') out += inlineText(item.content);
      else if (item.type === 'mention' && isObject(item.props)) {
        addMention(item.props.targetType, item.props.targetId);
        if (typeof item.props.label === 'string' && item.props.label) out += `@${item.props.label}`;
      }
    }
    return out;
  };

  const walk = (list: unknown, depth: number) => {
    // Corrupt or hostile content should not blow the stack
    if (!Array.isArray(list) || depth > 50) return;
    for (const block of list) {
      if (!isObject(block)) continue;
      const props = isObject(block.props) ? block.props : {};
      if (block.type === 'task' && typeof props.taskId === 'string' && props.taskId) {
        taskIds.add(props.taskId);
      } else if (block.type === 'page' && typeof props.noteId === 'string') {
        addMention('note', props.noteId);
      }

      const content = block.content;
      if (Array.isArray(content)) {
        const line = inlineText(content);
        if (line) lines.push(line);
      } else if (
        isObject(content) &&
        content.type === 'tableContent' &&
        Array.isArray(content.rows)
      ) {
        for (const row of content.rows) {
          if (!isObject(row) || !Array.isArray(row.cells)) continue;
          const cells = row.cells.map((cell) =>
            isObject(cell) && cell.type === 'tableCell'
              ? inlineText(cell.content)
              : inlineText(cell)
          );
          const line = cells.filter(Boolean).join(' | ');
          if (line) lines.push(line);
        }
      }
      walk(block.children, depth + 1);
    }
  };

  walk(blocks, 0);
  return { text: lines.join('\n'), mentions: [...mentions.values()], taskIds: [...taskIds] };
}

// Plain text to BlockNote paragraphs, one per non-empty line (for notes captured from a single field)
export function textToBlocks(text: string): Record<string, unknown>[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => ({
      type: 'paragraph',
      content: [{ type: 'text', text: line, styles: {} }],
    }));
}
