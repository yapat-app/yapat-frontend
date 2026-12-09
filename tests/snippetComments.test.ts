import test from "node:test";
import assert from "node:assert/strict";
import {
  authorInitials,
  commentCountFor,
  commentCountsByLabel,
  formatCommentTime,
  isLabelTargeted,
  keepTargetOnSnippet,
  toggleAllTarget,
  toggleCommentTarget,
} from "../src/utils/snippetComments.ts";

test("label counts ignore whole-snippet comments and case", () => {
  const counts = commentCountsByLabel([
    { labels: [] },
    { labels: ["Apium"] },
    { labels: ["apium", "Elymus"] },
    { labels: ["Apium", "APIUM"] },
  ]);
  assert.equal(commentCountFor(counts, "Apium"), 3);
  assert.equal(commentCountFor(counts, "Elymus"), 1);
  assert.equal(commentCountFor(counts, "Esonius"), 0);
});

test("on All, clicking a label leaves the others selected", () => {
  const labels = ["Apium", "Elymus", "Esonius"];
  assert.deepEqual(toggleCommentTarget([], "Apium", labels), ["Elymus", "Esonius"]);
  assert.deepEqual(toggleCommentTarget([], "Apium", ["Apium", "Elymus"]), ["Elymus"]);
});

test("selecting every label again is All", () => {
  assert.deepEqual(toggleCommentTarget(["Elymus"], "apium", ["Apium", "Elymus"]), []);
});

test("the last selected label can be deselected, leaving nothing selected", () => {
  assert.equal(toggleCommentTarget(["Apium"], "Apium", ["Apium", "Elymus"]), null);
  assert.equal(toggleCommentTarget([], "Apium", ["Apium"]), null);
});

test("from nothing selected, a label selects just that label", () => {
  assert.deepEqual(toggleCommentTarget(null, "Apium", ["Apium", "Elymus"]), ["Apium"]);
  assert.deepEqual(toggleCommentTarget(null, "Apium", ["Apium"]), []);
});

test("the All chip toggles All on and off", () => {
  assert.deepEqual(toggleAllTarget(null), []);
  assert.deepEqual(toggleAllTarget(["Apium"]), []);
  assert.equal(toggleAllTarget([]), null);
});

test("All targets every label, a pick only its own, nothing none", () => {
  assert.equal(isLabelTargeted([], "Apium"), true);
  assert.equal(isLabelTargeted(["Elymus"], "Apium"), false);
  assert.equal(isLabelTargeted(["Elymus"], "elymus"), true);
  assert.equal(isLabelTargeted(null, "Apium"), false);
});

test("a removed label drops out of the target", () => {
  const target = ["Apium", "Elymus"];
  assert.deepEqual(keepTargetOnSnippet(target, ["Elymus"]), ["Elymus"]);
  assert.equal(keepTargetOnSnippet(target, ["elymus", "apium"]), target);
  assert.equal(keepTargetOnSnippet(null, ["Apium"]), null);
});

test("comment times read naturally", () => {
  const now = Date.parse("2026-12-01T12:00:00Z");
  assert.equal(formatCommentTime("2026-12-01T11:59:40Z", now), "just now");
  assert.equal(formatCommentTime("2026-12-01T11:50:00Z", now), "10 min ago");
  assert.equal(formatCommentTime("2026-12-01T09:00:00Z", now), "3 h ago");
  assert.equal(formatCommentTime("2026-11-29T12:00:00Z", now), "2 d ago");
  assert.equal(formatCommentTime("not a date", now), "");
});

test("initials come from the first two words", () => {
  assert.equal(authorInitials("Priya N."), "PN");
  assert.equal(authorInitials("admin"), "A");
  assert.equal(authorInitials("  "), "?");
});
