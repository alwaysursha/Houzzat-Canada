"use client";

import { useId, type CSSProperties, type FormEvent } from "react";
import { MessageCircle, Send } from "lucide-react";
import { quickQuestions, type InquiryKind } from "@/lib/listings/quick-questions";
import { shouldReplaceQuickInquiryDraft } from "@/lib/customer-chat/quick-inquiry-draft";
import styles from "./QuickPropertyInquiry.module.css";

type Props = {
  kind: InquiryKind;
  draft: string;
  onDraftChange: (value: string) => void;
  onRequestSend: () => void;
  busy?: boolean;
  error?: string;
  success?: string;
  theme?: CSSProperties;
  maxLength: number;
};

export function QuickPropertyInquiry({
  kind,
  draft,
  onDraftChange,
  onRequestSend,
  busy = false,
  error,
  success,
  theme,
  maxLength,
}: Props) {
  const titleId = useId();
  const messageId = useId();
  const errorId = useId();
  const successId = useId();
  const suggestions = quickQuestions(kind);
  const valid = draft.trim().length > 0 && draft.length <= maxLength;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (valid && !busy) onRequestSend();
  }

  function chooseSuggestion(question: string) {
    if (busy) return;
    const next = question.slice(0, maxLength);
    if (
      !shouldReplaceQuickInquiryDraft({
        draft,
        nextQuestion: next,
        suggestions,
      })
    ) {
      const replace = window.confirm(
        "Replace your typed question with this suggestion?",
      );
      if (!replace) return;
    }
    onDraftChange(next);
  }

  return (
    <section
      id="listing-ask"
      className={styles.card}
      style={theme}
      aria-labelledby={titleId}
      data-quick-property-inquiry=""
    >
      <h2 className={styles.heading} id={titleId}>
        <MessageCircle aria-hidden="true" strokeWidth={1.7} />
        Ask about this home
      </h2>
      <div className={styles.questions} aria-label="Suggested questions">
        {suggestions.map((question) => (
          <button
            className={styles.chip}
            type="button"
            key={question}
            disabled={busy}
            aria-pressed={draft === question}
            onClick={() => chooseSuggestion(question)}
          >
            {question}
          </button>
        ))}
      </div>
      <form className={styles.form} onSubmit={submit}>
        <label className={styles.visuallyHidden} htmlFor={messageId}>
          Your question about this property
        </label>
        <textarea
          id={messageId}
          className={styles.input}
          placeholder="Type your question…"
          value={draft}
          rows={2}
          maxLength={maxLength}
          disabled={busy}
          onChange={(event) => onDraftChange(event.target.value)}
          aria-describedby={error ? errorId : success ? successId : undefined}
        />
        {error ? (
          <p role="alert" id={errorId} className={styles.error}>
            {error}
          </p>
        ) : null}
        {success && !error ? (
          <p role="status" id={successId} className={styles.success}>
            {success}
          </p>
        ) : null}
        <button className={styles.send} type="submit" disabled={!valid || busy}>
          <span>{busy ? "Sending…" : "Send message"}</span>
          <Send aria-hidden="true" strokeWidth={1.65} />
        </button>
      </form>
    </section>
  );
}
