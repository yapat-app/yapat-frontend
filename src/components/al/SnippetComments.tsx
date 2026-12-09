/**
 * SnippetComments — the comments view of the label section (Variant A).
 *
 * Opened from the comment icon beside the label search. It takes the label
 * section's place: choose what the note is about (All = the whole snippet,
 * or one or more of its labels), type it in the box where the search was, and
 * send. × or Esc goes back to the labels.
 */

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Button, Input, Popconfirm, Spin, Tooltip, message } from "antd";
import {
  CheckOutlined,
  CloseOutlined,
  DeleteOutlined,
  MessageOutlined,
  SendOutlined,
} from "@ant-design/icons";
import type { SnippetCommentsState } from "../../hooks/useSnippetComments";
import { getErrorMessage } from "../../services/api";
import {
  authorInitials,
  formatCommentTime,
  isLabelTargeted,
  keepTargetOnSnippet,
  toggleAllTarget,
  toggleCommentTarget,
  type CommentTarget,
} from "../../utils/snippetComments";

interface Props {
  /** The snippet's current labels; a comment can be about any of them. */
  labels: string[];
  comments: SnippetCommentsState;
  currentUserId: number | null;
  /** Read the comments but do not post (e.g. during the guided tour). */
  readOnly?: boolean;
  /** True while the panel is showing; it takes the keyboard focus then. */
  active: boolean;
  onClose: () => void;
}

const MAX_LENGTH = 2000;

export const SnippetComments: React.FC<Props> = ({
  labels,
  comments,
  currentUserId,
  readOnly = false,
  active,
  onClose,
}) => {
  const [target, setTarget] = useState<CommentTarget>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const inputRef = useRef<React.ComponentRef<typeof Input>>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // A label removed from the snippet can no longer be the target.
  const shownTarget = useMemo(() => keepTargetOnSnippet(target, labels), [target, labels]);
  const isAll = shownTarget !== null && shownTarget.length === 0;
  // Nothing selected: choose All or a label before writing.
  const nothingSelected = shownTarget === null;
  const targetText = shownTarget === null ? "" : isAll ? "All" : shownTarget.join(", ");

  useEffect(() => {
    if (active) inputRef.current?.focus({ preventScroll: true });
  }, [active]);

  const send = async () => {
    const body = draft.trim();
    if (!body || sending || readOnly || shownTarget === null) return;
    setSending(true);
    try {
      await comments.add(body, shownTarget);
      setDraft("");
      // The newest comment is at the top of the list.
      listRef.current?.scrollTo({ top: 0 });
      inputRef.current?.focus();
    } catch (err: unknown) {
      message.error(getErrorMessage(err));
    } finally {
      setSending(false);
    }
  };

  const remove = async (commentId: number) => {
    try {
      await comments.remove(commentId);
    } catch (err: unknown) {
      message.error(getErrorMessage(err));
    }
  };

  const chip = (
    text: string,
    selected: boolean,
    onClick: () => void,
    isAllChip = false,
  ) => (
    <button
      key={isAllChip ? "__all__" : text}
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={[
        // Same size as the label tags in the Labels section (text-xs, px-2 py-0.5).
        "inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-xs font-semibold transition-colors cursor-pointer select-none focus:outline-none focus:ring-2 focus:ring-blue-300",
        selected
          ? "bg-blue-600 text-white border-blue-600 shadow-sm"
          : isAllChip
            ? "bg-white text-gray-700 border-gray-300 hover:border-blue-400 hover:text-blue-700"
            : "bg-blue-50 text-blue-700 border-blue-100 hover:border-blue-400",
      ].join(" ")}
    >
      {selected && <CheckOutlined className="text-fs-10" />}
      <span className="truncate max-w-40">{text}</span>
    </button>
  );

  return (
    <div className="flex flex-col h-full min-h-0 gap-2">
      {/* Heading, in the place of "Labels" */}
      <div className="shrink-0 flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 text-fs-11 laptop:text-[9.5px]! laptop:tracking-wide! font-semibold text-gray-500 uppercase tracking-wider font-ibm-sans">
          <MessageOutlined />
          Comments
        </span>
        <Tooltip title="Back to labels (Esc)">
          <button
            type="button"
            aria-label="Back to labels"
            onClick={onClose}
            className="inline-flex items-center justify-center h-6 w-6 rounded text-gray-400 hover:text-gray-700 hover:bg-gray-100 cursor-pointer"
          >
            <CloseOutlined />
          </button>
        </Tooltip>
      </div>

      {/* What the note is about */}
      <div className="shrink-0 flex flex-wrap gap-1.5">
        {chip("All", isAll, () => setTarget(toggleAllTarget(shownTarget)), true)}
        {/* On All every label shows as selected; each chip toggles on and off. */}
        {labels.map((label) =>
          chip(label, isLabelTargeted(shownTarget, label), () =>
            setTarget(toggleCommentTarget(shownTarget, label, labels)),
          ),
        )}
      </div>

      {/* The search box's place: the comment box and Send */}
      <div className="shrink-0 flex items-center gap-2">
        <Input
          ref={inputRef}
          value={draft}
          maxLength={MAX_LENGTH}
          disabled={readOnly || nothingSelected}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            // Keep the feed's keyboard shortcuts out of the comment box.
            e.stopPropagation();
            if (e.key === "Enter") {
              e.preventDefault();
              void send();
            } else if (e.key === "Escape") {
              onClose();
            }
          }}
          placeholder={
            nothingSelected
              ? "Choose All or a label first"
              : isAll
                ? "Add a note about this snippet…"
                : `Add a note about ${targetText}…`
          }
          prefix={
            nothingSelected ? undefined : (
              <span className="max-w-32 truncate rounded bg-blue-50 px-1.5 py-px text-fs-10 font-medium text-blue-700">
                {targetText}
              </span>
            )
          }
        />
        <Tooltip title={readOnly ? undefined : "Send (Enter)"}>
          <Button
            type="primary"
            aria-label="Send comment"
            icon={<SendOutlined />}
            loading={sending}
            disabled={readOnly || nothingSelected || draft.trim().length === 0}
            onClick={() => void send()}
          />
        </Tooltip>
      </div>

      {/* Comments on this snippet, newest first */}
      <div ref={listRef} className="flex-1 min-h-0 overflow-y-auto pr-0.5">
        {comments.loading && comments.comments.length === 0 ? (
          <span className="inline-flex items-center gap-2 text-xs text-gray-400">
            <Spin size="small" /> Loading comments…
          </span>
        ) : comments.failed && comments.comments.length === 0 ? (
          <p className="m-0 text-xs text-red-500">Comments couldn&apos;t be loaded. Try again later.</p>
        ) : comments.comments.length === 0 ? (
          <p className="m-0 text-xs text-gray-400">
            No comments yet. Choose All or a label, then type your note.
          </p>
        ) : (
          <ul className="m-0 p-0 list-none flex flex-col">
            {comments.comments.map((c) => {
              const mine = currentUserId !== null && c.user_id === currentUserId;
              return (
                <li
                  key={c.id}
                  className="group/comment flex gap-2 py-1.5 border-t border-gray-100 first:border-t-0"
                >
                  <span
                    aria-hidden
                    className="shrink-0 flex h-6 w-6 items-center justify-center rounded-full bg-gray-100 text-fs-10 font-semibold text-gray-600"
                  >
                    {authorInitials(c.author_name)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-fs-11 leading-tight">
                      <span className="font-semibold text-gray-800">
                        {mine ? "You" : c.author_name}
                      </span>
                      <Tooltip title={new Date(c.created_at).toLocaleString()}>
                        <span className="text-gray-400">{formatCommentTime(c.created_at)}</span>
                      </Tooltip>
                      {c.labels.length === 0 ? (
                        <span className="rounded bg-gray-100 px-1.5 text-fs-10 text-gray-500">All</span>
                      ) : (
                        c.labels.map((label) => (
                          <span
                            key={label}
                            className="rounded bg-blue-50 px-1.5 text-fs-10 font-medium text-blue-700"
                          >
                            {label}
                          </span>
                        ))
                      )}
                      {mine && (
                        <Popconfirm
                          title="Delete this comment?"
                          okText="Delete"
                          okButtonProps={{ danger: true }}
                          onConfirm={() => remove(c.id)}
                        >
                          <button
                            type="button"
                            aria-label="Delete comment"
                            className="ml-auto inline-flex items-center text-gray-400 opacity-0 group-hover/comment:opacity-100 focus:opacity-100 hover:text-red-500 cursor-pointer"
                          >
                            <DeleteOutlined />
                          </button>
                        </Popconfirm>
                      )}
                    </div>
                    <p className="m-0 mt-0.5 text-xs text-gray-700 whitespace-pre-wrap break-words">
                      {c.body}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
};
