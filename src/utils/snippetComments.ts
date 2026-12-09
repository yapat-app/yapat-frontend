/**
 * Pure helpers for snippet comments (no React, so they are unit-tested).
 *
 * A comment's `labels` lists the labels it is about; an empty list means the
 * whole snippet, shown as "All".
 */

const key = (label: string) => label.trim().toLowerCase();

/** How many comments are about each label (comments on "All" are not counted). */
export function commentCountsByLabel(
  comments: ReadonlyArray<{ labels: string[] }>,
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const comment of comments) {
    for (const label of new Set(comment.labels.map(key))) {
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
  }
  return counts;
}

export function commentCountFor(counts: Map<string, number>, label: string): number {
  return counts.get(key(label)) ?? 0;
}

/**
 * What a new comment is about:
 *  - `[]`      All: the whole snippet, every label shown as selected;
 *  - `[...]`   only those labels;
 *  - `null`    nothing selected yet (a comment can't be sent).
 */
export type CommentTarget = string[] | null;

/**
 * Click on a label chip: select or deselect it. Picks that cover every label
 * are All again, and deselecting the last pick leaves nothing selected.
 */
export function toggleCommentTarget(
  target: CommentTarget,
  label: string,
  snippetLabels: string[],
): CommentTarget {
  const current = target === null ? [] : target.length === 0 ? snippetLabels : target;
  const selected = current.some((l) => key(l) === key(label));
  const next = selected
    ? current.filter((l) => key(l) !== key(label))
    : [...current, label];
  if (next.length === 0) return null;
  const coversAll = snippetLabels.every((l) => next.some((t) => key(t) === key(l)));
  return coversAll ? [] : next;
}

/** Click on the All chip: select All, or deselect everything if it is on. */
export function toggleAllTarget(target: CommentTarget): CommentTarget {
  return target !== null && target.length === 0 ? null : [];
}

/** Is this label part of the comment's target? (All = every label.) */
export function isLabelTargeted(target: CommentTarget, label: string): boolean {
  return target !== null && (target.length === 0 || target.some((t) => key(t) === key(label)));
}

/** Drop target labels the snippet no longer has (e.g. a label was removed). */
export function keepTargetOnSnippet(
  target: CommentTarget,
  snippetLabels: string[],
): CommentTarget {
  if (target === null) return null;
  const present = new Set(snippetLabels.map(key));
  const kept = target.filter((l) => present.has(key(l)));
  return kept.length === target.length ? target : kept;
}

/** "just now", "5 min ago", "3 h ago", "2 d ago", then the date. */
export function formatCommentTime(iso: string, now: number = Date.now()): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const minutes = Math.floor(Math.max(0, now - then) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} d ago`;
  return new Date(then).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** One or two letters for the author's avatar: "Priya N." -> "PN". */
export function authorInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const letters = parts.length === 1 ? parts[0].slice(0, 1) : parts[0][0] + parts[1][0];
  return letters.toUpperCase();
}
