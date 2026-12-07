import React, { useState } from "react";
import type { ProjectQuestion } from "../../../../packages/shared-types/src";
export function QuestionCard({
  question: q,
  answer,
  disabled,
}: {
  question: ProjectQuestion;
  answer: (value: string) => Promise<void>;
  disabled: boolean;
}) {
  const [text, setText] = useState(""),
    [sending, setSending] = useState(false),
    [error, setError] = useState("");
  const submit = async (value: string) => {
    if (sending) return;
    setSending(true);
    setError("");
    try {
      await answer(value);
    } catch (e) {
      setError(String(e));
    } finally {
      setSending(false);
    }
  };
  return (
    <section className="approval question-card" aria-label="Project question">
      <strong>{q.question}</strong>
      {q.details && <pre className="question-details">{q.details}</pre>}
      <p className="small muted">
        Your answer applies to this question. CAD changes keep their separate
        review.
      </p>
      {q.status === "answered" ? (
        <>
          <p>Recorded answer: {q.answer}</p>
          {!q.resumedAt && (
            <button
              disabled={disabled || sending}
              onClick={() => void submit(q.answer!)}
            >
              Continue with this answer
            </button>
          )}
        </>
      ) : (
        <>
          <div className="reference-actions">
            {q.options.map((option) => (
              <button
                key={option}
                disabled={disabled || sending}
                onClick={() => void submit(option)}
              >
                {option}
              </button>
            ))}
          </div>
          {q.allowOther && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submit(text);
              }}
            >
              <label>
                Changes or another answer
                <textarea
                  aria-label="Question answer"
                  maxLength={5000}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  disabled={disabled || sending}
                />
              </label>
              <button disabled={disabled || sending || !text.trim()}>
                Submit answer
              </button>
            </form>
          )}
        </>
      )}
      {sending && <p role="status">Continuing…</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
