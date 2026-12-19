import { useState } from 'react';
import { X, PlusCircle, CheckCircle2, Eye, EyeOff, Trash2, Pin } from 'lucide-react';
import { C_TUTORIAL_PRESETS } from '../utils/sampleQuestions.js';

const OPTION_LETTERS = ['A', 'B', 'C', 'D'];

export default function TeacherQuestionsDrawer({
  open,
  onClose,
  questions = [],
  activeQuestionId,
  disabled = false,
  onAddQuestion,
  onDeleteQuestion,
  onSetActiveQuestion,
  onRevealMcq,
}) {
  const [tab, setTab] = useState(questions.length > 0 ? 'list' : 'code');
  const [title, setTitle] = useState('');
  const [prompt, setPrompt] = useState('');
  const [sampleInput, setSampleInput] = useState('');
  const [expectedOutput, setExpectedOutput] = useState('');
  const [starterCode, setStarterCode] = useState('');
  const [solutionCode, setSolutionCode] = useState('');

  // MCQ fields
  const [codeSnippet, setCodeSnippet] = useState('');
  const [options, setOptions] = useState(['', '', '', '']);
  const [correctIndex, setCorrectIndex] = useState(0);
  const [explanation, setExplanation] = useState('');

  if (!open) return null;

  function applyPreset(idxStr) {
    if (idxStr === '') return;
    const preset = C_TUTORIAL_PRESETS[Number(idxStr)];
    if (!preset) return;
    setTab(preset.type);
    setTitle(preset.title);
    if (preset.type === 'code') {
      setPrompt(preset.prompt || '');
      setSampleInput(preset.sampleInput || '');
      setExpectedOutput(preset.expectedOutput || '');
      setStarterCode(preset.starterCode || '');
      setSolutionCode(preset.solutionCode || '');
    } else {
      setCodeSnippet(preset.codeSnippet || '');
      setOptions(preset.options || ['', '', '', '']);
      setCorrectIndex(preset.correctIndex ?? 0);
      setExplanation(preset.explanation || '');
    }
  }

  function handleSubmitCode(e) {
    e.preventDefault();
    if (!title.trim()) return;
    onAddQuestion({
      type: 'code',
      title,
      prompt,
      sampleInput,
      expectedOutput,
      starterCode,
      solutionCode,
    });
    setTitle('');
    setPrompt('');
    setSampleInput('');
    setExpectedOutput('');
    setStarterCode('');
    setSolutionCode('');
    setTab('list');
  }

  function handleSubmitMcq(e) {
    e.preventDefault();
    if (!title.trim() || options.some((o) => !o.trim())) return;
    onAddQuestion({
      type: 'mcq',
      title,
      codeSnippet,
      options,
      correctIndex,
      explanation,
    });
    setTitle('');
    setCodeSnippet('');
    setOptions(['', '', '', '']);
    setCorrectIndex(0);
    setExplanation('');
    setTab('list');
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(15, 23, 42, 0.55)',
        zIndex: 50,
        display: 'flex',
        justifyContent: 'flex-end',
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: 'min(560px, 100vw)',
          height: '100%',
          background: 'var(--panel)',
          borderLeft: '1px solid var(--border)',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '-8px 0 30px rgba(0,0,0,0.18)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pane-header" style={{ padding: '12px 16px' }}>
          <strong style={{ fontSize: '0.95rem', color: 'var(--text)' }}>
            Classroom Questions &amp; MCQs ({questions.length})
          </strong>
          <button type="button" className="icon-btn" onClick={onClose} title="Close">
            <X size={16} />
          </button>
        </div>

        <div
          style={{
            display: 'flex',
            gap: 8,
            padding: '10px 16px',
            borderBottom: '1px solid var(--border)',
            background: 'var(--panel-header)',
            flexWrap: 'wrap',
          }}
        >
          <button
            type="button"
            className={`btn ${tab === 'list' ? 'btn-primary' : ''}`}
            onClick={() => setTab('list')}
          >
            Posted ({questions.length})
          </button>
          <button
            type="button"
            className={`btn ${tab === 'code' ? 'btn-primary' : ''}`}
            onClick={() => setTab('code')}
            disabled={disabled}
          >
            <PlusCircle size={14} /> Post Coding Question
          </button>
          <button
            type="button"
            className={`btn ${tab === 'mcq' ? 'btn-primary' : ''}`}
            onClick={() => setTab('mcq')}
            disabled={disabled}
          >
            <PlusCircle size={14} /> Post MCQ
          </button>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: 16 }}>
          {(tab === 'code' || tab === 'mcq') && (
            <div style={{ marginBottom: 14 }}>
              <label
                style={{
                  display: 'block',
                  fontSize: '0.76rem',
                  color: 'var(--muted)',
                  marginBottom: 4,
                  fontWeight: 600,
                }}
              >
                Quick Fill from C Tutorials (Day 1–13)
              </label>
              <select
                className="select"
                defaultValue=""
                onChange={(e) => applyPreset(e.target.value)}
              >
                <option value="">-- Choose a preset question (optional) --</option>
                {C_TUTORIAL_PRESETS.map((p, idx) => (
                  <option key={p.label} value={idx}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {tab === 'code' && (
            <form onSubmit={handleSubmitCode} style={{ display: 'grid', gap: 12 }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--muted)', marginBottom: 4 }}>
                  Question Title
                </label>
                <input
                  className="input"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Complete getMinMax() Using Pointers"
                  required
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--muted)', marginBottom: 4 }}>
                  Problem Instructions
                </label>
                <textarea
                  className="textarea"
                  rows={3}
                  style={{ fontFamily: 'var(--font-sans)' }}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Describe what students should implement..."
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--muted)', marginBottom: 4 }}>
                    Sample Input (stdin)
                  </label>
                  <textarea
                    className="textarea"
                    rows={3}
                    value={sampleInput}
                    onChange={(e) => setSampleInput(e.target.value)}
                    placeholder="Optional..."
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--muted)', marginBottom: 4 }}>
                    Expected Output
                  </label>
                  <textarea
                    className="textarea"
                    rows={3}
                    value={expectedOutput}
                    onChange={(e) => setExpectedOutput(e.target.value)}
                    placeholder="Optional..."
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--muted)', marginBottom: 4 }}>
                  Starter Code (students can load with 1 click)
                </label>
                <textarea
                  className="textarea"
                  rows={6}
                  value={starterCode}
                  onChange={(e) => setStarterCode(e.target.value)}
                  placeholder="#include <stdio.h>..."
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--muted)', marginBottom: 4 }}>
                  Solution Code (optional — hidden until you click Reveal Answer)
                </label>
                <textarea
                  className="textarea"
                  rows={6}
                  value={solutionCode}
                  onChange={(e) => setSolutionCode(e.target.value)}
                  placeholder="Full working solution..."
                />
              </div>

              <button className="btn btn-primary" type="submit" style={{ justifyContent: 'center' }}>
                <PlusCircle size={15} /> Post to Classroom
              </button>
            </form>
          )}

          {tab === 'mcq' && (
            <form onSubmit={handleSubmitMcq} style={{ display: 'grid', gap: 12 }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--muted)', marginBottom: 4 }}>
                  Question
                </label>
                <input
                  className="input"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. What does this C code print?"
                  required
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--muted)', marginBottom: 4 }}>
                  Code Snippet (optional)
                </label>
                <textarea
                  className="textarea"
                  rows={4}
                  value={codeSnippet}
                  onChange={(e) => setCodeSnippet(e.target.value)}
                  placeholder="int a = 5; ..."
                />
              </div>

              <div style={{ display: 'grid', gap: 8 }}>
                <label style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>
                  Options (pick the correct answer radio)
                </label>
                {options.map((opt, idx) => (
                  <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input
                      type="radio"
                      name="correctIndex"
                      checked={correctIndex === idx}
                      onChange={() => setCorrectIndex(idx)}
                      title={`Mark option ${OPTION_LETTERS[idx]} as correct`}
                    />
                    <span className="badge">{OPTION_LETTERS[idx]}</span>
                    <input
                      className="input"
                      value={opt}
                      onChange={(e) => {
                        const next = [...options];
                        next[idx] = e.target.value;
                        setOptions(next);
                      }}
                      placeholder={`Option ${OPTION_LETTERS[idx]}`}
                      required
                    />
                  </div>
                ))}
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--muted)', marginBottom: 4 }}>
                  Explanation (shown after revealing answer)
                </label>
                <input
                  className="input"
                  value={explanation}
                  onChange={(e) => setExplanation(e.target.value)}
                  placeholder="Optional 1-line explanation..."
                />
              </div>

              <button className="btn btn-primary" type="submit" style={{ justifyContent: 'center' }}>
                <PlusCircle size={15} /> Post MCQ Poll
              </button>
            </form>
          )}

          {tab === 'list' && (
            <div style={{ display: 'grid', gap: 12 }}>
              {questions.length === 0 ? (
                <div style={{ textAlign: 'center', color: 'var(--muted)', padding: '32px 12px' }}>
                  No questions posted yet. Click <strong>Post Coding Question</strong> or{' '}
                  <strong>Post MCQ</strong> above!
                </div>
              ) : (
                questions.map((q, idx) => {
                  const isActive = q.id === activeQuestionId;
                  return (
                    <div
                      key={q.id}
                      className="card"
                      style={{
                        padding: 14,
                        borderColor: isActive ? 'var(--accent)' : 'var(--border)',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'flex-start',
                          gap: 8,
                          marginBottom: 8,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <span className="badge accent">
                            #{idx + 1} {q.type === 'mcq' ? 'MCQ' : 'Coding'}
                          </span>
                          {isActive && <span className="badge success">Active</span>}
                        </div>

                        <div style={{ display: 'flex', gap: 6 }}>
                          {!isActive && (
                            <button
                              type="button"
                              className="btn"
                              style={{ padding: '4px 8px', fontSize: '0.74rem' }}
                              onClick={() => onSetActiveQuestion(q.id)}
                            >
                              <Pin size={12} /> Set Active
                            </button>
                          )}
                          <button
                            type="button"
                            className="icon-btn"
                            onClick={() => onDeleteQuestion(q.id)}
                            title="Delete question"
                          >
                            <Trash2 size={14} color="var(--red-text)" />
                          </button>
                        </div>
                      </div>

                      <div style={{ fontWeight: 600, fontSize: '0.92rem', marginBottom: 6 }}>
                        {q.title}
                      </div>

                      {q.type === 'code' ? (
                        <div style={{ display: 'grid', gap: 8 }}>
                          <div style={{ fontSize: '0.82rem', color: 'var(--muted)', whiteSpace: 'pre-wrap' }}>
                            {q.prompt}
                          </div>
                          {q.solutionCode && (
                            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                              <button
                                type="button"
                                className={`btn ${q.revealed ? 'btn-success' : ''}`}
                                style={{ padding: '4px 10px', fontSize: '0.76rem' }}
                                onClick={() => onRevealMcq(q.id, !q.revealed)}
                              >
                                {q.revealed ? <EyeOff size={13} /> : <Eye size={13} />}
                                {q.revealed ? 'Solution Revealed' : 'Reveal Answer'}
                              </button>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div style={{ display: 'grid', gap: 6 }}>
                          {q.codeSnippet && (
                            <pre
                              style={{
                                margin: '4px 0',
                                padding: 8,
                                borderRadius: 6,
                                background: 'var(--surface-code)',
                                border: '1px solid var(--border)',
                                fontFamily: 'var(--font-mono)',
                                fontSize: '0.76rem',
                                overflowX: 'auto',
                              }}
                            >
                              {q.codeSnippet}
                            </pre>
                          )}
                          {q.options.map((opt, optIdx) => {
                            const count = q.optionCounts?.[optIdx] || 0;
                            const total = q.totalResponses || 0;
                            const pct = total > 0 ? Math.round((count / total) * 100) : 0;
                            const isCorrect = q.correctIndex === optIdx;
                            return (
                              <div
                                key={optIdx}
                                style={{
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  alignItems: 'center',
                                  padding: '5px 8px',
                                  borderRadius: 6,
                                  fontSize: '0.8rem',
                                  background: isCorrect ? 'var(--green-bg)' : 'var(--panel-2)',
                                  border: `1px solid ${
                                    isCorrect ? 'var(--green-border)' : 'var(--border)'
                                  }`,
                                }}
                              >
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                  <strong>{OPTION_LETTERS[optIdx]}.</strong> {opt}
                                  {isCorrect && <CheckCircle2 size={13} color="var(--green)" />}
                                </span>
                                <span style={{ color: 'var(--muted)', fontSize: '0.75rem' }}>
                                  {count} ({pct}%)
                                </span>
                              </div>
                            );
                          })}
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              marginTop: 4,
                            }}
                          >
                            <span style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>
                              {q.totalResponses || 0} student response(s)
                            </span>
                            <button
                              type="button"
                              className={`btn ${q.revealed ? 'btn-success' : ''}`}
                              style={{ padding: '4px 10px', fontSize: '0.76rem' }}
                              onClick={() => onRevealMcq(q.id, !q.revealed)}
                            >
                              {q.revealed ? <EyeOff size={13} /> : <Eye size={13} />}
                              {q.revealed ? 'Answer Revealed' : 'Reveal Answer'}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
