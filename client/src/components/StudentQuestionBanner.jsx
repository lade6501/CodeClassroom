import { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  BookOpen,
  CheckCircle2,
  XCircle,
  Code2,
  Terminal,
} from 'lucide-react';

const OPTION_LETTERS = ['A', 'B', 'C', 'D'];

export default function StudentQuestionBanner({
  questions = [],
  activeQuestionId,
  disabled = false,
  onSubmitMcq,
  onLoadStarterCode,
  onLoadSampleInput,
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [selectedId, setSelectedId] = useState(activeQuestionId);

  useEffect(() => {
    if (activeQuestionId) {
      setSelectedId(activeQuestionId);
      setCollapsed(false);
    }
  }, [activeQuestionId]);

  if (questions.length === 0) return null;

  const current =
    questions.find((q) => q.id === selectedId) ||
    questions.find((q) => q.id === activeQuestionId) ||
    questions[0];

  return (
    <div
      style={{
        background: 'var(--panel)',
        borderBottom: '1px solid var(--border)',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          padding: '7px 14px',
          background: 'var(--panel-header)',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: '0.82rem',
              fontWeight: 700,
              color: 'var(--text)',
            }}
          >
            <BookOpen size={14} color="var(--accent)" />
            Questions ({questions.length})
          </span>

          {questions.map((q, idx) => {
            const isSel = q.id === current.id;
            return (
              <button
                key={q.id}
                type="button"
                className={`peer-chip ${isSel ? 'selected' : ''}`}
                onClick={() => {
                  setSelectedId(q.id);
                  setCollapsed(false);
                }}
              >
                {q.type === 'mcq' ? `MCQ ${idx + 1}` : `Q${idx + 1}`}
                {q.id === activeQuestionId ? ' ★' : ''}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          className="btn"
          style={{ padding: '4px 10px', fontSize: '0.76rem' }}
          onClick={() => setCollapsed((c) => !c)}
        >
          {collapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
          {collapsed ? 'Show Question' : 'Hide'}
        </button>
      </div>

      {!collapsed && current && (
        <div style={{ padding: '10px 14px', maxHeight: 240, overflowY: 'auto' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
            <span className="badge accent">
              {current.type === 'mcq' ? 'Multiple Choice' : 'Coding Practice'}
            </span>
            <strong style={{ fontSize: '0.94rem' }}>{current.title}</strong>
          </div>

          {current.type === 'code' ? (
            <div style={{ display: 'grid', gap: 8 }}>
              {current.prompt && (
                <div style={{ fontSize: '0.85rem', color: 'var(--text)', lineHeight: 1.45, whiteSpace: 'pre-wrap' }}>
                  {current.prompt}
                </div>
              )}

              {(current.sampleInput || current.expectedOutput) && (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                    gap: 8,
                  }}
                >
                  {current.sampleInput && (
                    <div
                      style={{
                        padding: 8,
                        borderRadius: 8,
                        background: 'var(--surface-code)',
                        border: '1px solid var(--border)',
                        fontSize: '0.78rem',
                      }}
                    >
                      <div style={{ color: 'var(--muted)', fontWeight: 600, marginBottom: 3 }}>
                        Sample Input (stdin):
                      </div>
                      <pre style={{ margin: 0, fontFamily: 'var(--font-mono)', whiteSpace: 'pre-wrap' }}>
                        {current.sampleInput}
                      </pre>
                    </div>
                  )}
                  {current.expectedOutput && (
                    <div
                      style={{
                        padding: 8,
                        borderRadius: 8,
                        background: 'var(--surface-code)',
                        border: '1px solid var(--border)',
                        fontSize: '0.78rem',
                      }}
                    >
                      <div style={{ color: 'var(--muted)', fontWeight: 600, marginBottom: 3 }}>
                        Expected Output:
                      </div>
                      <pre style={{ margin: 0, fontFamily: 'var(--font-mono)', whiteSpace: 'pre-wrap' }}>
                        {current.expectedOutput}
                      </pre>
                    </div>
                  )}
                </div>
              )}

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {current.starterCode && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ padding: '5px 11px', fontSize: '0.78rem' }}
                    disabled={disabled}
                    onClick={() => onLoadStarterCode?.(current.starterCode)}
                  >
                    <Code2 size={13} /> Load Starter Code into Editor
                  </button>
                )}
                {current.sampleInput && (
                  <button
                    type="button"
                    className="btn"
                    style={{ padding: '5px 11px', fontSize: '0.78rem' }}
                    onClick={() => onLoadSampleInput?.(current.sampleInput)}
                  >
                    <Terminal size={13} /> Use Sample Input
                  </button>
                )}
              </div>

              {current.revealed && current.solutionCode && (
                <div
                  style={{
                    padding: 10,
                    borderRadius: 8,
                    background: 'var(--green-bg)',
                    border: '1px solid var(--green-border)',
                    display: 'grid',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--green-text)' }}>
                      Solution Revealed by Teacher
                    </span>
                    <button
                      type="button"
                      className="btn btn-success"
                      style={{ padding: '4px 9px', fontSize: '0.74rem' }}
                      disabled={disabled}
                      onClick={() => onLoadStarterCode?.(current.solutionCode)}
                    >
                      <Code2 size={12} /> Load Solution into Editor
                    </button>
                  </div>
                  <pre
                    style={{
                      margin: 0,
                      padding: 8,
                      borderRadius: 6,
                      background: 'var(--surface-code)',
                      border: '1px solid var(--border)',
                      fontFamily: 'var(--font-mono)',
                      fontSize: '0.78rem',
                      overflowX: 'auto',
                    }}
                  >
                    {current.solutionCode}
                  </pre>
                </div>
              )}
            </div>
          ) : (
            <div style={{ display: 'grid', gap: 8 }}>
              {current.codeSnippet && (
                <pre
                  style={{
                    margin: 0,
                    padding: 8,
                    borderRadius: 8,
                    background: 'var(--surface-code)',
                    border: '1px solid var(--border)',
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.8rem',
                    overflowX: 'auto',
                  }}
                >
                  {current.codeSnippet}
                </pre>
              )}

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                  gap: 8,
                }}
              >
                {current.options.map((opt, idx) => {
                  const isMine = current.myAnswer === idx;
                  const revealed = current.revealed;
                  const isCorrect = revealed && current.correctIndex === idx;
                  const isWrongPick = revealed && isMine && current.correctIndex !== idx;

                  let bg = 'var(--panel-2)';
                  let border = 'var(--border)';
                  if (isCorrect) {
                    bg = 'var(--green-bg)';
                    border = 'var(--green-border)';
                  } else if (isWrongPick) {
                    bg = 'var(--red-bg)';
                    border = 'var(--red-border)';
                  } else if (isMine) {
                    bg = 'rgba(56, 189, 248, 0.16)';
                    border = 'var(--accent)';
                  }

                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={disabled || revealed}
                      onClick={() => onSubmitMcq?.(current.id, idx)}
                      style={{
                        textAlign: 'left',
                        padding: '8px 10px',
                        borderRadius: 8,
                        background: bg,
                        border: `1px solid ${border}`,
                        color: 'var(--text)',
                        cursor: disabled || revealed ? 'default' : 'pointer',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                        fontSize: '0.83rem',
                      }}
                    >
                      <span>
                        <strong>{OPTION_LETTERS[idx]}.</strong> {opt}
                      </span>
                      {isCorrect && <CheckCircle2 size={15} color="var(--green)" />}
                      {isWrongPick && <XCircle size={15} color="var(--red)" />}
                      {!revealed && isMine && (
                        <span className="badge accent" style={{ fontSize: '0.68rem' }}>
                          Picked
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {current.revealed && current.explanation && (
                <div style={{ fontSize: '0.8rem', color: 'var(--green-text)', fontWeight: 500 }}>
                  Explanation: {current.explanation}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
