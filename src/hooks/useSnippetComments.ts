import { useCallback, useEffect, useState } from "react";
import { snippetCommentsApi, type SnippetComment } from "../services/snippetCommentsApi";

// Comments already loaded this session, so going back to a snippet shows its
// comments (and counts) at once while they are refreshed.
const cache = new Map<string, SnippetComment[]>();

export interface SnippetCommentsState {
  comments: SnippetComment[];
  loading: boolean;
  /** True when loading failed; the label section keeps working regardless. */
  failed: boolean;
  add: (body: string, labels: string[]) => Promise<SnippetComment>;
  remove: (commentId: number) => Promise<void>;
}

/**
 * The comments of one snippet. Pass nulls to turn it off (nothing is fetched).
 */
export function useSnippetComments(
  datasetId: number | null,
  snippetId: number | null,
): SnippetCommentsState {
  const key = datasetId !== null && snippetId !== null ? `${datasetId}:${snippetId}` : null;
  const [state, setState] = useState<{
    key: string | null;
    comments: SnippetComment[];
    loading: boolean;
    failed: boolean;
  }>({ key: null, comments: [], loading: false, failed: false });

  useEffect(() => {
    if (key === null || datasetId === null || snippetId === null) return;
    let cancelled = false;
    // Until this resolves, the state below belongs to another snippet, so the
    // hook reports the cached comments as loading (see the return).
    snippetCommentsApi
      .list(datasetId, snippetId)
      .then((comments) => {
        cache.set(key, comments);
        if (!cancelled) setState({ key, comments, loading: false, failed: false });
      })
      .catch(() => {
        if (!cancelled) {
          setState((prev) => (prev.key === key ? { ...prev, loading: false, failed: true } : prev));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [key, datasetId, snippetId]);

  const update = useCallback(
    (forKey: string, change: (comments: SnippetComment[]) => SnippetComment[]) => {
      const next = change(cache.get(forKey) ?? []);
      cache.set(forKey, next);
      setState((prev) => (prev.key === forKey ? { ...prev, comments: next } : prev));
    },
    [],
  );

  const add = useCallback(
    async (body: string, labels: string[]) => {
      if (key === null || datasetId === null || snippetId === null) {
        throw new Error("No snippet selected");
      }
      const created = await snippetCommentsApi.add(datasetId, snippetId, body, labels);
      update(key, (comments) => [created, ...comments]);
      return created;
    },
    [key, datasetId, snippetId, update],
  );

  const remove = useCallback(
    async (commentId: number) => {
      if (key === null || datasetId === null || snippetId === null) return;
      await snippetCommentsApi.remove(datasetId, snippetId, commentId);
      update(key, (comments) => comments.filter((c) => c.id !== commentId));
    },
    [key, datasetId, snippetId, update],
  );

  const current = state.key === key;
  return {
    comments: current ? state.comments : key ? (cache.get(key) ?? []) : [],
    loading: current ? state.loading : key !== null,
    failed: current ? state.failed : false,
    add,
    remove,
  };
}
