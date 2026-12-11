/**
 * Agent quick replies for the lead chat composer.
 * Same records as the web picker: name, message, search, create, edit, delete.
 * Inserting a reply only fills the draft. It does not send.
 */

import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { mobileApiClient } from "../api/client";

const NAME_MAX = 80;
const BODY_MAX = 4000;

type QuickReply = {
  id: string;
  name: string;
  body: string;
};

type Mode =
  | { kind: "list" }
  | { kind: "create" }
  | { kind: "edit"; reply: QuickReply }
  | { kind: "delete"; reply: QuickReply };

function readReplies(payload: unknown): QuickReply[] {
  if (!payload || typeof payload !== "object") return [];
  const root = payload as {
    data?: { replies?: unknown };
    replies?: unknown;
  };
  const rows = root.data?.replies ?? root.replies;
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((row) => {
    if (!row || typeof row !== "object") return [];
    const item = row as { id?: unknown; name?: unknown; body?: unknown };
    if (typeof item.id !== "string" || typeof item.body !== "string") return [];
    return [{
      id: item.id,
      name: typeof item.name === "string" && item.name.trim() ? item.name.trim() : "Reply",
      body: item.body,
    }];
  });
}

function readReply(payload: unknown): QuickReply | null {
  if (!payload || typeof payload !== "object") return null;
  const root = payload as { data?: { reply?: unknown }; reply?: unknown };
  const rows = readReplies({ replies: [root.data?.reply ?? root.reply] });
  return rows[0] ?? null;
}

function preview(body: string): string {
  const normalized = body.replace(/\s+/g, " ").trim();
  if (normalized.length <= 72) return normalized;
  return `${normalized.slice(0, 71).trimEnd()}…`;
}

export function ChatQuickReplyPanel({
  endpoint,
  onInsert,
}: {
  endpoint: string;
  onInsert: (body: string) => boolean;
}) {
  const [replies, setReplies] = useState<QuickReply[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>({ kind: "list" });
  const [formName, setFormName] = useState("");
  const [formBody, setFormBody] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [insertError, setInsertError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    const res = await mobileApiClient.get<unknown>(endpoint, { cache: "reload" });
    setLoading(false);
    if (!res.ok) {
      setError(res.message || "Couldn’t load quick replies.");
      return;
    }
    setReplies(readReplies(res.data));
  }

  useEffect(() => {
    void load();
  }, [endpoint]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return replies;
    return replies.filter((reply) =>
      reply.name.toLowerCase().includes(needle) ||
      reply.body.toLowerCase().includes(needle),
    );
  }, [query, replies]);

  function openCreate() {
    setFormName("");
    setFormBody("");
    setFormError(null);
    setMode({ kind: "create" });
  }

  function openEdit(reply: QuickReply) {
    setFormName(reply.name);
    setFormBody(reply.body);
    setFormError(null);
    setMode({ kind: "edit", reply });
  }

  async function saveForm() {
    const name = formName.trim();
    const body = formBody.trim();
    if (!name || name.length > NAME_MAX) {
      setFormError(`Name is required (max ${NAME_MAX}).`);
      return;
    }
    if (!body || body.length > BODY_MAX) {
      setFormError(`Message is required (max ${BODY_MAX}).`);
      return;
    }
    setPending(true);
    setFormError(null);
    const res = mode.kind === "edit"
      ? await mobileApiClient.patch<unknown>(`${endpoint}/${encodeURIComponent(mode.reply.id)}`, { name, body })
      : await mobileApiClient.post<unknown>(endpoint, { name, body });
    setPending(false);
    if (!res.ok) {
      setFormError(res.message || "Couldn’t save this reply.");
      return;
    }
    const saved = readReply(res.data);
    if (saved && mode.kind === "edit") {
      setReplies((prev) => prev.map((row) => row.id === saved.id ? saved : row));
    } else if (saved) {
      setReplies((prev) => [...prev, saved]);
    } else {
      void load();
    }
    setMode({ kind: "list" });
  }

  async function confirmDelete() {
    if (mode.kind !== "delete") return;
    setPending(true);
    setFormError(null);
    const res = await mobileApiClient.delete<unknown>(
      `${endpoint}/${encodeURIComponent(mode.reply.id)}`,
    );
    setPending(false);
    if (!res.ok) {
      setFormError(res.message || "Couldn’t delete this reply.");
      return;
    }
    setReplies((prev) => prev.filter((row) => row.id !== mode.reply.id));
    setMode({ kind: "list" });
  }

  return (
    <View style={styles.panel}>
      <View style={styles.header}>
        <Text style={styles.title}>My Quick Replies</Text>
        {mode.kind === "list" ? (
          <TouchableOpacity onPress={openCreate} accessibilityRole="button" accessibilityLabel="New quick reply">
            <Text style={styles.link}>New</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity onPress={() => { setMode({ kind: "list" }); setFormError(null); }} accessibilityRole="button">
            <Text style={styles.back}>Back</Text>
          </TouchableOpacity>
        )}
      </View>

      {mode.kind === "list" ? (
        <>
          <TextInput
            style={styles.search}
            value={query}
            onChangeText={setQuery}
            placeholder="Search replies"
            placeholderTextColor="#94A3B8"
          />
          {loading ? (
            <View style={styles.pad}>
              <ActivityIndicator color="#0F6B4C" />
            </View>
          ) : error ? (
            <View style={styles.pad}>
              <Text style={styles.error}>{error}</Text>
              <TouchableOpacity onPress={() => void load()}>
                <Text style={styles.link}>Retry</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
              {filtered.length === 0 ? (
                <Text style={styles.empty}>
                  {replies.length === 0
                    ? "No saved replies yet. Create one for faster chat replies."
                    : "No replies match your search."}
                </Text>
              ) : filtered.map((reply) => (
                <View key={reply.id} style={styles.row}>
                  <TouchableOpacity
                    style={styles.rowMain}
                    onPress={() => {
                      setInsertError(null);
                      const ok = onInsert(reply.body);
                      if (!ok) setInsertError("Message is too long to insert this reply.");
                    }}
                  >
                    <Text style={styles.name} numberOfLines={1}>{reply.name}</Text>
                    <Text style={styles.body} numberOfLines={2}>{preview(reply.body)}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => openEdit(reply)}
                    accessibilityLabel={`Edit ${reply.name}`}
                    style={styles.mini}
                  >
                    <Text style={styles.miniText}>Edit</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => { setFormError(null); setMode({ kind: "delete", reply }); }}
                    accessibilityLabel={`Delete ${reply.name}`}
                    style={styles.mini}
                  >
                    <Text style={styles.deleteText}>Delete</Text>
                  </TouchableOpacity>
                </View>
              ))}
            </ScrollView>
          )}
          {insertError ? <Text style={styles.error}>{insertError}</Text> : null}
        </>
      ) : null}

      {mode.kind === "create" || mode.kind === "edit" ? (
        <View style={styles.form}>
          <Text style={styles.label}>Name</Text>
          <TextInput
            style={styles.input}
            value={formName}
            onChangeText={setFormName}
            maxLength={NAME_MAX}
          />
          <Text style={styles.label}>Message</Text>
          <TextInput
            style={[styles.input, styles.message]}
            value={formBody}
            onChangeText={setFormBody}
            maxLength={BODY_MAX}
            multiline
          />
          {formError ? <Text style={styles.error}>{formError}</Text> : null}
          <TouchableOpacity
            style={styles.save}
            disabled={pending}
            onPress={() => void saveForm()}
          >
            <Text style={styles.saveText}>{pending ? "Saving…" : "Save"}</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {mode.kind === "delete" ? (
        <View style={styles.form}>
          <Text style={styles.body}>Delete “{mode.reply.name}”?</Text>
          {formError ? <Text style={styles.error}>{formError}</Text> : null}
          <TouchableOpacity
            style={styles.save}
            disabled={pending}
            onPress={() => void confirmDelete()}
          >
            <Text style={styles.saveText}>{pending ? "Deleting…" : "Delete"}</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    maxHeight: 280,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#D8DEE6",
    borderRadius: 12,
    overflow: "hidden",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8F0",
  },
  title: {
    fontSize: 12,
    fontWeight: "700",
    color: "#1E2A38",
  },
  link: {
    fontSize: 12,
    fontWeight: "700",
    color: "#2B6CB0",
  },
  back: {
    fontSize: 12,
    fontWeight: "700",
    color: "#64748B",
  },
  search: {
    margin: 8,
    borderWidth: 1,
    borderColor: "#D8DEE6",
    borderRadius: 8,
    backgroundColor: "#F8FAFC",
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 14,
    color: "#1E2A38",
  },
  list: {
    maxHeight: 180,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingRight: 6,
  },
  rowMain: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  name: {
    fontSize: 12,
    fontWeight: "700",
    color: "#1E2A38",
  },
  body: {
    marginTop: 2,
    fontSize: 11,
    lineHeight: 15,
    color: "#64748B",
  },
  mini: {
    paddingHorizontal: 6,
    paddingVertical: 8,
  },
  miniText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#64748B",
  },
  deleteText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#BE123C",
  },
  empty: {
    paddingHorizontal: 12,
    paddingVertical: 16,
    textAlign: "center",
    fontSize: 12,
    color: "#64748B",
  },
  pad: {
    paddingVertical: 16,
    alignItems: "center",
  },
  form: {
    padding: 12,
    gap: 6,
  },
  label: {
    fontSize: 11,
    fontWeight: "700",
    color: "#64748B",
  },
  input: {
    borderWidth: 1,
    borderColor: "#D8DEE6",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
    color: "#1E2A38",
  },
  message: {
    minHeight: 88,
    textAlignVertical: "top",
  },
  save: {
    alignSelf: "flex-end",
    marginTop: 4,
    backgroundColor: "#0F6B4C",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  saveText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700",
  },
  error: {
    paddingHorizontal: 12,
    paddingBottom: 8,
    fontSize: 11,
    fontWeight: "600",
    color: "#BE123C",
  },
});
