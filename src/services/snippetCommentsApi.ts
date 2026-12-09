import api from "../axios/axiosInstance";

/** A note on a snippet. `labels` empty = about the whole snippet ("All"). */
export interface SnippetComment {
  id: number;
  dataset_id: number;
  snippet_id: number;
  user_id: number | null;
  author_name: string;
  body: string;
  labels: string[];
  created_at: string;
}

const base = (datasetId: number, snippetId: number) =>
  `/api/datasets/${datasetId}/snippets/${snippetId}/comments`;

export const snippetCommentsApi = {
  /** All comments on the snippet, newest first. */
  list: async (datasetId: number, snippetId: number): Promise<SnippetComment[]> => {
    const response = await api.get(base(datasetId, snippetId));
    return response.data;
  },

  add: async (
    datasetId: number,
    snippetId: number,
    body: string,
    labels: string[],
  ): Promise<SnippetComment> => {
    const response = await api.post(base(datasetId, snippetId), { body, labels });
    return response.data;
  },

  /** Only the author can delete a comment. */
  remove: async (datasetId: number, snippetId: number, commentId: number): Promise<void> => {
    await api.delete(`${base(datasetId, snippetId)}/${commentId}`);
  },
};
