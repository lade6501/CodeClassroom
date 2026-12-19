import { useEffect, useRef, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  Copy,
  Check,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  Sparkles,
  Users,
  Power,
  PlusCircle,
  LayoutGrid,
  PanelLeft,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightOpen,
  Maximize2,
  Minimize2,
  Search,
  BookOpen,
  ArrowLeft,
} from 'lucide-react';
import CollaborativeEditor from '../components/CollaborativeEditor.jsx';
import RunnerPane from '../components/RunnerPane.jsx';
import TeacherQuestionsDrawer from '../components/TeacherQuestionsDrawer.jsx';
import { useTheme, ThemeToggleButton } from '../utils/theme.jsx';

export default function TeacherPage() {
  const { sessionId } = useParams();
  const { theme, toggleTheme } = useTheme();
  const teacherToken =
    localStorage.getItem('cc_teacher_auth') ||
    localStorage.getItem(`cc_teacher_${sessionId}`) ||
    '';

  const wsRef = useRef(null);
  const [session, setSession] = useState(null);
  const [students, setStudents] = useState([]);
  const [questions, setQuestions] = useState([]);
  const [questionsOpen, setQuestionsOpen] = useState(false);
  const [selectedStudentId, setSelectedStudentId] = useState(null);
  const [viewMode, setViewMode] = useState('workspace'); // 'workspace' | 'grid'
  const [rosterCollapsed, setRosterCollapsed] = useState(false);
  const [editorCollapsed, setEditorCollapsed] = useState(false);
  const [consoleCollapsed, setConsoleCollapsed] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [focusedCode, setFocusedCode] = useState('');
  const [focusedFileName, setFocusedFileName] = useState('');
  const [copied, setCopied] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!teacherToken) {
      setError('Missing teacher token for this session. Open it from the browser where you created the room.');
      return;
    }

    const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${wsProtocol}//${window.location.host}/ws/control?sessionId=${encodeURIComponent(
      sessionId
    )}&token=${encodeURIComponent(teacherToken)}`;

    let cancelled = false;
    let reconnectTimer = null;

    function connect() {
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onmessage = (event) => {
        const msg = JSON.parse(event.data);

        if (msg.type === 'SESSION_STATE') {
          setSession(msg.session);
          setStudents(msg.students);
          setQuestions(msg.questions || []);
          setSelectedStudentId((curr) => {
            if (curr && msg.students.some((s) => s.id === curr)) return curr;
            return msg.students[0]?.id ?? null;
          });
        } else if (msg.type === 'QUESTIONS_UPDATED') {
          setQuestions(msg.questions || []);
          setSession((prev) =>
            prev ? { ...prev, activeQuestionId: msg.activeQuestionId } : prev
          );
        } else if (msg.type === 'PEER_VIEW_UPDATED') {
          setSession((prev) => (prev ? { ...prev, allowPeerView: msg.allowPeerView } : prev));
        } else if (msg.type === 'SESSION_STATUS_UPDATED') {
          setSession((prev) => (prev ? { ...prev, status: msg.status } : prev));
        } else if (msg.type === 'SPOTLIGHT_UPDATED') {
          setSession((prev) =>
            prev ? { ...prev, spotlightStudentId: msg.spotlightStudentId } : prev
          );
        } else if (msg.type === 'PARTICIPANT_JOINED') {
          setStudents((prev) => {
            if (prev.some((s) => s.id === msg.student.id)) return prev;
            return [...prev, msg.student].sort((a, b) =>
              a.displayName.localeCompare(b.displayName)
            );
          });
          setSelectedStudentId((curr) => curr ?? msg.student.id);
        } else if (msg.type === 'PARTICIPANT_STATUS') {
          setStudents((prev) =>
            prev.map((s) =>
              s.id === msg.student.id ? { ...s, isOnline: msg.student.isOnline } : s
            )
          );
        } else if (msg.type === 'DOC_PREVIEW_UPDATED') {
          setStudents((prev) =>
            prev.map((s) => (s.id === msg.ownerId ? { ...s, preview: msg.plainText } : s))
          );
        }
      };

      ws.onclose = (event) => {
        if (cancelled) return;
        if (event.code === 4003 || event.code === 4004) {
          setError(event.reason || 'Unauthorized teacher session');
          return;
        }
        reconnectTimer = setTimeout(connect, 1500);
      };
    }

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [sessionId, teacherToken]);

  function sendControl(payload) {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  }

  function handleTogglePeerView() {
    if (!session || session.status === 'ended') return;
    sendControl({ type: 'TOGGLE_PEER_VIEW', allowPeerView: !session.allowPeerView });
  }

  function handleToggleLock() {
    if (!session || session.status === 'ended') return;
    const nextStatus = session.status === 'locked' ? 'active' : 'locked';
    sendControl({ type: 'SET_STATUS', status: nextStatus });
  }

  function handleEndSession() {
    if (!session || session.status === 'ended') return;
    if (!confirmEnd) {
      setConfirmEnd(true);
      setTimeout(() => setConfirmEnd(false), 4000);
      return;
    }
    setConfirmEnd(false);
    sendControl({ type: 'SET_STATUS', status: 'ended' });
  }

  function handleToggleSpotlight(studentId) {
    if (!session) return;
    const next = session.spotlightStudentId === studentId ? null : studentId;
    sendControl({ type: 'SPOTLIGHT_STUDENT', studentId: next });
  }

  function copyInviteLink() {
    const link = `${window.location.origin}/join/${sessionId}`;
    navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  if (error) {
    return (
      <div className="page-shell" style={{ justifyContent: 'center', alignItems: 'center', padding: 24 }}>
        <div className="card" style={{ maxWidth: 460 }}>
          <h2 style={{ marginTop: 0 }}>Teacher Access Required</h2>
          <p style={{ color: 'var(--red-text)' }}>{error}</p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <Link to="/create" className="btn btn-primary" style={{ textDecoration: 'none' }}>
              Sign In to Teacher Portal
            </Link>
            <Link to="/" className="btn" style={{ textDecoration: 'none' }}>
              Back to Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="page-shell" style={{ justifyContent: 'center', alignItems: 'center' }}>
        <span style={{ color: 'var(--muted)' }}>Connecting to teacher dashboard...</span>
      </div>
    );
  }

  const onlineCount = students.filter((s) => s.isOnline).length;
  const activeStudent = students.find((s) => s.id === selectedStudentId) || students[0] || null;
  const inviteUrl = `${window.location.origin}/join/${sessionId}`;
  const isEnded = session.status === 'ended';

  const filteredStudents = students.filter((s) =>
    s.displayName.toLowerCase().includes(searchQuery.trim().toLowerCase())
  );

  const isEditorExpanded = !editorCollapsed && consoleCollapsed && rosterCollapsed;
  const isConsoleExpanded = !consoleCollapsed && editorCollapsed;

  function toggleExpandEditor() {
    if (isEditorExpanded) {
      setRosterCollapsed(false);
      setConsoleCollapsed(false);
    } else {
      setEditorCollapsed(false);
      setRosterCollapsed(true);
      setConsoleCollapsed(true);
    }
  }

  function toggleExpandConsole() {
    if (isConsoleExpanded) {
      setEditorCollapsed(false);
    } else {
      setConsoleCollapsed(false);
      setEditorCollapsed(true);
    }
  }

  const splitCols =
    editorCollapsed && consoleCollapsed
      ? '44px 44px'
      : editorCollapsed
      ? '44px 1fr'
      : consoleCollapsed
      ? '1fr 44px'
      : '1.4fr 1fr';

  function getSnippet(previewText) {
    if (!previewText) return 'Empty file';
    const firstNonEmpty = previewText
      .split('\n')
      .map((l) => l.trim())
      .find((l) => l.length > 0 && !l.startsWith('#include'));
    return firstNonEmpty || previewText.trim().split('\n')[0] || 'Empty file';
  }

  return (
    <div className="page-shell" style={{ height: '100vh' }}>
      <header className="topbar">
        <div className="topbar-group">
          <Link to="/create" className="btn" style={{ padding: '5px 10px', fontSize: '0.78rem', textDecoration: 'none' }}>
            <ArrowLeft size={13} /> All Sessions
          </Link>
          <span className="brand">Teacher Dashboard</span>
          <span className="badge accent">{session.title}</span>
          <span className="badge">{session.language.toUpperCase()}</span>
          <span className="badge">
            <Users size={13} /> {onlineCount} / {students.length} online
          </span>
        </div>

        <div className="topbar-group">
          <button
            className={`btn ${questions.length > 0 ? 'btn-primary' : ''}`}
            onClick={() => setQuestionsOpen(true)}
            title="Post coding practice questions & MCQs to the classroom"
          >
            <BookOpen size={14} /> Questions ({questions.length})
          </button>

          {students.length > 0 && (
            <button
              className="btn"
              onClick={() => setViewMode((m) => (m === 'workspace' ? 'grid' : 'workspace'))}
              title="Switch between Roster + Editor view and All-Students Grid overview"
            >
              {viewMode === 'workspace' ? <LayoutGrid size={14} /> : <PanelLeft size={14} />}
              {viewMode === 'workspace' ? 'Grid Overview' : 'Roster View'}
            </button>
          )}

          <button className="btn" onClick={copyInviteLink}>
            {copied ? <Check size={14} color="var(--green-text)" /> : <Copy size={14} />}
            {copied ? 'Link Copied!' : 'Copy Student Link'}
          </button>

          <button
            className={`toggle-pill ${session.allowPeerView ? 'active' : ''}`}
            onClick={handleTogglePeerView}
            disabled={isEnded}
            title="Allow students to view classmates' code in read-only mode"
          >
            {session.allowPeerView ? <Eye size={15} /> : <EyeOff size={15} />}
            Peer View: {session.allowPeerView ? 'ON' : 'OFF'}
          </button>

          <button
            className={`btn ${session.status === 'locked' ? 'btn-danger' : ''}`}
            onClick={handleToggleLock}
            disabled={isEnded}
            title="Freeze or unfreeze all student editors"
          >
            {session.status === 'locked' ? <Lock size={14} /> : <Unlock size={14} />}
            {isEnded ? 'Ended' : session.status === 'locked' ? 'Locked' : 'Active'}
          </button>

          {isEnded ? (
            <Link to="/create" className="btn btn-primary" style={{ textDecoration: 'none' }}>
              <PlusCircle size={14} /> New Session
            </Link>
          ) : (
            <button
              className="btn btn-danger"
              onClick={handleEndSession}
              title="End class session and archive all editors in read-only mode"
            >
              <Power size={14} />
              {confirmEnd ? 'Confirm End?' : 'End Session'}
            </button>
          )}

          <ThemeToggleButton theme={theme} onToggle={toggleTheme} />
        </div>
      </header>

      {isEnded && (
        <div
          style={{
            padding: '8px 16px',
            background: 'var(--red-bg)',
            borderBottom: '1px solid var(--red-border)',
            color: 'var(--red-text)',
            fontSize: '0.84rem',
            fontWeight: 600,
          }}
        >
          This session has ended. All student editors are archived in read-only mode.
        </div>
      )}

      {students.length === 0 ? (
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <div className="card" style={{ maxWidth: 520, textAlign: 'center' }}>
            <h2 style={{ marginTop: 0 }}>Waiting for students to join...</h2>
            <p style={{ color: 'var(--muted)', fontSize: '0.9rem' }}>
              Share this invite link with your class:
            </p>
            <div
              style={{
                padding: '10px 12px',
                background: 'var(--surface-code)',
                border: '1px solid var(--border)',
                borderRadius: 8,
                fontFamily: 'var(--font-mono)',
                fontSize: '0.85rem',
                wordBreak: 'break-all',
                marginBottom: 14,
              }}
            >
              {inviteUrl}
            </div>
            <button className="btn btn-primary" onClick={copyInviteLink}>
              {copied ? <Check size={15} /> : <Copy size={15} />}
              {copied ? 'Copied!' : 'Copy Invite Link'}
            </button>
          </div>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid-container">
          {students.map((student) => {
            const isSpotlighted = session.spotlightStudentId === student.id;
            return (
              <div key={student.id} className="student-card">
                <div className="pane-header">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, color: 'var(--text)' }}>
                    <span className={`dot ${student.isOnline ? 'online' : ''}`} />
                    {student.displayName}
                  </span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      className={`btn ${isSpotlighted ? 'btn-success' : ''}`}
                      style={{ padding: '4px 8px', fontSize: '0.73rem' }}
                      onClick={() => handleToggleSpotlight(student.id)}
                      title="Highlight this student's code when Peer View is ON"
                    >
                      <Sparkles size={12} />
                      {isSpotlighted ? 'Spotlighted' : 'Spotlight'}
                    </button>
                    <button
                      className="btn btn-primary"
                      style={{ padding: '4px 9px', fontSize: '0.73rem' }}
                      onClick={() => {
                        setSelectedStudentId(student.id);
                        setFocusedCode(student.preview || '');
                        setViewMode('workspace');
                      }}
                    >
                      Open
                    </button>
                  </div>
                </div>
                <pre className="student-card-pre">{student.preview || '// Waiting for code...'}</pre>
              </div>
            );
          })}
        </div>
      ) : (
        <div className={`teacher-layout ${rosterCollapsed ? 'roster-collapsed' : ''}`}>
          {rosterCollapsed ? (
            <div
              className="collapsed-rail"
              onClick={() => setRosterCollapsed(false)}
              title="Expand students roster"
            >
              <PanelLeftOpen size={16} color="var(--muted)" />
              <span className="collapsed-rail-label">Students ({students.length})</span>
            </div>
          ) : (
            <aside className="roster-sidebar">
              <div className="pane-header">
                <span>Students ({students.length})</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span>{onlineCount} online</span>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => setRosterCollapsed(true)}
                    title="Collapse students sidebar"
                  >
                    <PanelLeftClose size={14} />
                  </button>
                </div>
              </div>
              <div style={{ padding: '8px 8px 4px' }}>
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                  <Search
                    size={14}
                    style={{ position: 'absolute', left: 10, color: 'var(--muted)', pointerEvents: 'none' }}
                  />
                  <input
                    className="input"
                    style={{ paddingLeft: 30, paddingTop: 6, paddingBottom: 6, fontSize: '0.82rem' }}
                    placeholder="Filter students..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>
              </div>

              <div className="roster-list">
                {filteredStudents.map((student) => {
                  const isSelected = activeStudent?.id === student.id;
                  const isSpotlighted = session.spotlightStudentId === student.id;
                  return (
                    <button
                      key={student.id}
                      type="button"
                      className={`roster-item ${isSelected ? 'selected' : ''}`}
                      onClick={() => {
                        setSelectedStudentId(student.id);
                        setFocusedCode(student.preview || '');
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontWeight: 600, fontSize: '0.86rem' }}>
                          <span className={`dot ${student.isOnline ? 'online' : ''}`} />
                          {student.displayName}
                        </span>
                        {isSpotlighted && (
                          <Sparkles size={13} color="var(--green)" title="Spotlighted" />
                        )}
                      </div>
                      <div className="roster-snippet">{getSnippet(student.preview)}</div>
                    </button>
                  );
                })}
              </div>
            </aside>
          )}

          {activeStudent && (
            <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
              <div className="pane-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span className={`dot ${activeStudent.isOnline ? 'online' : ''}`} />
                  <strong style={{ color: 'var(--text)' }}>{activeStudent.displayName}</strong>
                  <span className="badge accent">
                    {isEnded ? 'Archived (Read-Only)' : 'Live Collaborative Edit'}
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <button
                    className={`btn ${
                      session.spotlightStudentId === activeStudent.id ? 'btn-success' : ''
                    }`}
                    style={{ padding: '4px 10px', fontSize: '0.78rem' }}
                    onClick={() => handleToggleSpotlight(activeStudent.id)}
                  >
                    <Sparkles size={13} />
                    {session.spotlightStudentId === activeStudent.id ? 'Spotlighted' : 'Spotlight'}
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={toggleExpandEditor}
                    title={isEditorExpanded ? 'Restore all panels' : 'Expand code editor'}
                  >
                    {isEditorExpanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                  </button>
                </div>
              </div>

              <div className="workspace-main">
                <div className="split-panes" style={{ gridTemplateColumns: splitCols }}>
                  {editorCollapsed ? (
                    <div
                      className="collapsed-rail"
                      onClick={() => setEditorCollapsed(false)}
                      title="Expand code editor"
                    >
                      <PanelLeftOpen size={16} color="var(--muted)" />
                      <span className="collapsed-rail-label">Code Editor</span>
                    </div>
                  ) : (
                    <div className="pane">
                      <CollaborativeEditor
                        key={activeStudent.id}
                        sessionId={sessionId}
                        ownerId={activeStudent.id}
                        token={teacherToken}
                        userName="Teacher"
                        userColor="#d97706"
                        language={session.language}
                        theme={theme}
                        readOnly={isEnded}
                        onTextChange={(code, name) => {
                          setFocusedCode(code);
                          if (name) setFocusedFileName(name);
                        }}
                      />
                    </div>
                  )}

                  {consoleCollapsed ? (
                    <div
                      className="collapsed-rail"
                      onClick={() => setConsoleCollapsed(false)}
                      title="Expand execution console"
                    >
                      <PanelRightOpen size={16} color="var(--muted)" />
                      <span className="collapsed-rail-label">Console</span>
                    </div>
                  ) : (
                    <div className="pane">
                      <RunnerPane
                        sessionId={sessionId}
                        token={teacherToken}
                        language={session.language}
                        code={focusedCode}
                        fileName={focusedFileName}
                        disabled={isEnded}
                        isExpanded={isConsoleExpanded}
                        onToggleExpand={toggleExpandConsole}
                        onCollapse={() => setConsoleCollapsed(true)}
                      />
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      <TeacherQuestionsDrawer
        open={questionsOpen}
        onClose={() => setQuestionsOpen(false)}
        questions={questions}
        activeQuestionId={session.activeQuestionId}
        disabled={isEnded}
        onAddQuestion={(question) => sendControl({ type: 'ADD_QUESTION', question })}
        onDeleteQuestion={(questionId) => sendControl({ type: 'DELETE_QUESTION', questionId })}
        onSetActiveQuestion={(questionId) =>
          sendControl({ type: 'SET_ACTIVE_QUESTION', questionId })
        }
        onRevealMcq={(questionId, revealed) =>
          sendControl({ type: 'REVEAL_MCQ_ANSWER', questionId, revealed })
        }
      />
    </div>
  );
}
