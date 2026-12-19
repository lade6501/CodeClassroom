import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Eye,
  EyeOff,
  Lock,
  Sparkles,
  X,
  ArrowLeft,
  Maximize2,
  Minimize2,
  PanelLeftOpen,
  PanelLeftClose,
  PanelRightOpen,
  PanelRightClose,
} from 'lucide-react';
import CollaborativeEditor from '../components/CollaborativeEditor.jsx';
import RunnerPane from '../components/RunnerPane.jsx';
import StudentQuestionBanner from '../components/StudentQuestionBanner.jsx';
import { useTheme, ThemeToggleButton } from '../utils/theme.jsx';

export default function StudentPage() {
  const { sessionId } = useParams();
  const { theme, toggleTheme } = useTheme();
  const storageKey = `cc_student_${sessionId}`;

  const [auth, setAuth] = useState(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [displayNameInput, setDisplayNameInput] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState('');
  const [sessionMeta, setSessionMeta] = useState({ loading: true, data: null, error: '' });

  const wsRef = useRef(null);
  const [session, setSession] = useState(null);
  const [students, setStudents] = useState([]);
  const [questions, setQuestions] = useState([]);
  const [myCode, setMyCode] = useState('');
  const [myFileName, setMyFileName] = useState('');
  const [replaceRequest, setReplaceRequest] = useState(null);
  const [externalStdin, setExternalStdin] = useState(null);
  const [selectedPeerId, setSelectedPeerId] = useState(null);
  const [editorCollapsed, setEditorCollapsed] = useState(false);
  const [consoleCollapsed, setConsoleCollapsed] = useState(false);
  const [peerCollapsed, setPeerCollapsed] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    setSessionMeta({ loading: true, data: null, error: '' });

    fetch(`/api/sessions/${sessionId}`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || 'Classroom session not found.');
        }
        if (active) {
          setSessionMeta({ loading: false, data, error: '' });
        }
      })
      .catch((err) => {
        if (active) {
          localStorage.removeItem(storageKey);
          setAuth(null);
          setSessionMeta({ loading: false, data: null, error: err.message });
        }
      });

    return () => {
      active = false;
    };
  }, [sessionId, storageKey]);

  async function handleJoin(e) {
    e.preventDefault();
    setJoinError('');
    setJoining(true);
    try {
      const res = await fetch(`/api/sessions/${sessionId}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          displayName: displayNameInput,
          clientToken: auth?.clientToken,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not join session');

      const creds = {
        participantId: data.participantId,
        clientToken: data.clientToken,
        displayName: data.displayName,
      };
      localStorage.setItem(storageKey, JSON.stringify(creds));
      setAuth(creds);
    } catch (err) {
      setJoinError(err.message);
    } finally {
      setJoining(false);
    }
  }

  useEffect(() => {
    if (!auth?.clientToken) return;

    const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${wsProtocol}//${window.location.host}/ws/control?sessionId=${encodeURIComponent(
      sessionId
    )}&token=${encodeURIComponent(auth.clientToken)}`;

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
          if (!msg.session.allowPeerView) {
            setSelectedPeerId(null);
          }
        } else if (msg.type === 'QUESTIONS_UPDATED') {
          setQuestions(msg.questions || []);
          setSession((prev) =>
            prev ? { ...prev, activeQuestionId: msg.activeQuestionId } : prev
          );
        } else if (msg.type === 'PEER_VIEW_UPDATED') {
          setSession((prev) => (prev ? { ...prev, allowPeerView: msg.allowPeerView } : prev));
          if (!msg.allowPeerView) {
            setSelectedPeerId((curr) => {
              if (curr) setNotice('Teacher turned off peer viewing.');
              return null;
            });
          } else {
            setNotice('Teacher enabled peer viewing — you can now inspect classmates’ code.');
          }
        } else if (msg.type === 'SESSION_STATUS_UPDATED') {
          setSession((prev) => (prev ? { ...prev, status: msg.status } : prev));
          if (msg.status === 'ended') {
            setSelectedPeerId(null);
            setNotice('Teacher ended this session. Your editor is now read-only.');
          }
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
        } else if (msg.type === 'PARTICIPANT_STATUS') {
          setStudents((prev) =>
            prev.map((s) =>
              s.id === msg.student.id ? { ...s, isOnline: msg.student.isOnline } : s
            )
          );
        }
      };

      ws.onclose = (event) => {
        if (cancelled) return;
        if (event.code === 4004) {
          localStorage.removeItem(storageKey);
          setAuth(null);
          setSessionMeta({
            loading: false,
            data: null,
            error: 'This classroom session was not found or has expired.',
          });
          return;
        }
        if (event.code === 4003) {
          // Stored token belongs to old/reset in-memory session; re-prompt name
          localStorage.removeItem(storageKey);
          setAuth(null);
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
  }, [sessionId, auth?.clientToken, storageKey]);

  if (sessionMeta.loading) {
    return (
      <div className="page-shell" style={{ justifyContent: 'center', alignItems: 'center' }}>
        <span style={{ color: 'var(--muted)' }}>Checking classroom status...</span>
      </div>
    );
  }

  if (sessionMeta.error) {
    return (
      <div className="page-shell" style={{ justifyContent: 'center', alignItems: 'center', padding: 24 }}>
        <div className="card" style={{ maxWidth: 440, width: '100%' }}>
          <h2 style={{ marginTop: 0 }}>Classroom Unavailable</h2>
          <p style={{ color: 'var(--red-text)', fontSize: '0.92rem' }}>{sessionMeta.error}</p>
          <p style={{ color: 'var(--muted)', fontSize: '0.85rem' }}>
            Check the invite link with your teacher or return to the home page.
          </p>
          <Link to="/" className="btn btn-primary" style={{ textDecoration: 'none' }}>
            <ArrowLeft size={14} /> Back to Home
          </Link>
        </div>
      </div>
    );
  }

  if (!auth && sessionMeta.data?.status === 'ended') {
    return (
      <div className="page-shell" style={{ justifyContent: 'center', alignItems: 'center', padding: 24 }}>
        <div className="card" style={{ maxWidth: 460, width: '100%' }}>
          <span
            className="badge"
            style={{
              color: 'var(--red-text)',
              background: 'var(--red-bg)',
              borderColor: 'var(--red-border)',
              marginBottom: 10,
            }}
          >
            <Lock size={12} /> Session Ended
          </span>
          <h2 style={{ marginTop: 6 }}>{sessionMeta.data.title}</h2>
          <p style={{ color: 'var(--muted)', fontSize: '0.92rem', lineHeight: 1.5 }}>
            This classroom session has already been ended by the teacher and is no longer accepting
            new participants.
          </p>
          <Link to="/" className="btn btn-primary" style={{ textDecoration: 'none' }}>
            <ArrowLeft size={14} /> Back to Home
          </Link>
        </div>
      </div>
    );
  }

  if (!auth) {
    return (
      <div className="page-shell" style={{ justifyContent: 'center', alignItems: 'center', padding: 24 }}>
        <div className="card" style={{ maxWidth: 420, width: '100%' }}>
          <h2 style={{ marginTop: 0 }}>Join Coding Classroom</h2>
          <p style={{ color: 'var(--muted)', fontSize: '0.9rem', marginBottom: 16 }}>
            Room ID: <strong style={{ color: 'var(--text)' }}>{sessionId}</strong>
          </p>
          <form onSubmit={handleJoin} style={{ display: 'grid', gap: 12 }}>
            <input
              className="input"
              value={displayNameInput}
              onChange={(e) => setDisplayNameInput(e.target.value)}
              placeholder="Enter your full name"
              required
              autoFocus
            />
            {joinError && <div style={{ color: 'var(--red-text)', fontSize: '0.85rem' }}>{joinError}</div>}
            <button className="btn btn-primary" type="submit" disabled={joining} style={{ justifyContent: 'center' }}>
              {joining ? 'Joining...' : 'Enter Workspace'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="page-shell" style={{ justifyContent: 'center', alignItems: 'center' }}>
        <span style={{ color: 'var(--muted)' }}>Loading your workspace...</span>
      </div>
    );
  }

  const otherStudents = students.filter((s) => s.id !== auth.participantId);
  const selectedPeer = otherStudents.find((s) => s.id === selectedPeerId);
  const spotlightStudent = otherStudents.find((s) => s.id === session.spotlightStudentId);
  const isEnded = session.status === 'ended';
  const isLocked = session.status !== 'active';
  const showPeerPane = Boolean(selectedPeer && session.allowPeerView);

  const isEditorExpanded =
    !editorCollapsed && consoleCollapsed && (!showPeerPane || peerCollapsed);
  const isConsoleExpanded =
    !consoleCollapsed && editorCollapsed && (!showPeerPane || peerCollapsed);
  const isPeerExpanded = showPeerPane && !peerCollapsed && editorCollapsed && consoleCollapsed;

  function toggleExpandEditor() {
    if (isEditorExpanded) {
      setConsoleCollapsed(false);
      setPeerCollapsed(false);
    } else {
      setEditorCollapsed(false);
      setConsoleCollapsed(true);
      setPeerCollapsed(true);
    }
  }

  function toggleExpandConsole() {
    if (isConsoleExpanded) {
      setEditorCollapsed(false);
      setPeerCollapsed(false);
    } else {
      setConsoleCollapsed(false);
      setEditorCollapsed(true);
      setPeerCollapsed(true);
    }
  }

  function toggleExpandPeer() {
    if (isPeerExpanded) {
      setEditorCollapsed(false);
      setConsoleCollapsed(false);
    } else {
      setPeerCollapsed(false);
      setEditorCollapsed(true);
      setConsoleCollapsed(true);
    }
  }

  const studentSplitCols = showPeerPane
    ? [
        editorCollapsed ? '44px' : '1.15fr',
        consoleCollapsed ? '44px' : '1fr',
        peerCollapsed ? '44px' : '0.9fr',
      ].join(' ')
    : [editorCollapsed ? '44px' : '1.4fr', consoleCollapsed ? '44px' : '1fr'].join(' ');

  return (
    <div className="page-shell" style={{ height: '100vh' }}>
      <header className="topbar">
        <div className="topbar-group">
          <span className="brand">{session.title}</span>
          <span className="badge">{session.language.toUpperCase()}</span>
          <span className="badge accent">{auth.displayName}</span>
          {isEnded ? (
            <span
              className="badge"
              style={{
                color: 'var(--red-text)',
                background: 'var(--red-bg)',
                borderColor: 'var(--red-border)',
              }}
            >
              <Lock size={12} /> Session Ended (Read-Only)
            </span>
          ) : (
            isLocked && (
              <span className="badge warn">
                <Lock size={12} /> Session Locked (Read-Only)
              </span>
            )
          )}
        </div>

        <div className="topbar-group">
          {session.allowPeerView ? (
            <span className="badge success">
              <Eye size={13} /> Peer View Enabled
            </span>
          ) : (
            <span className="badge">
              <EyeOff size={13} /> Private Workspace
            </span>
          )}
          <ThemeToggleButton theme={theme} onToggle={toggleTheme} />
        </div>
      </header>

      {isEnded && (
        <div
          style={{
            padding: '8px 14px',
            background: 'var(--red-bg)',
            borderBottom: '1px solid var(--red-border)',
            color: 'var(--red-text)',
            fontSize: '0.84rem',
            fontWeight: 600,
          }}
        >
          This session has been ended by the teacher. Your workspace is archived in read-only mode.
        </div>
      )}

      {notice && (
        <div
          style={{
            padding: '6px 14px',
            background: 'rgba(56, 189, 248, 0.12)',
            borderBottom: '1px solid rgba(56, 189, 248, 0.3)',
            fontSize: '0.82rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span>{notice}</span>
          <button
            onClick={() => setNotice('')}
            style={{ background: 'none', border: 'none', color: 'var(--text)', cursor: 'pointer' }}
          >
            <X size={14} />
          </button>
        </div>
      )}

      <StudentQuestionBanner
        questions={questions}
        activeQuestionId={session.activeQuestionId}
        disabled={isLocked}
        onSubmitMcq={(questionId, optionIndex) => {
          if (wsRef.current?.readyState === WebSocket.OPEN) {
            wsRef.current.send(
              JSON.stringify({ type: 'SUBMIT_MCQ_ANSWER', questionId, optionIndex })
            );
          }
        }}
        onLoadStarterCode={(code) => {
          setEditorCollapsed(false);
          setReplaceRequest({ nonce: Date.now(), code });
        }}
        onLoadSampleInput={(value) => {
          setConsoleCollapsed(false);
          setExternalStdin({ nonce: Date.now(), value });
        }}
      />

      {session.allowPeerView && (
        <div className="peer-strip">
          <span style={{ fontSize: '0.78rem', color: 'var(--muted)', fontWeight: 600, whiteSpace: 'nowrap' }}>
            Classmates (Read-Only):
          </span>
          {spotlightStudent && selectedPeerId !== spotlightStudent.id && (
            <button
              className="peer-chip"
              style={{
                borderColor: 'var(--green-border)',
                background: 'var(--green-bg)',
                color: 'var(--green-text)',
              }}
              onClick={() => {
                setPeerCollapsed(false);
                setSelectedPeerId(spotlightStudent.id);
              }}
            >
              <Sparkles size={12} /> Spotlight: {spotlightStudent.displayName}
            </button>
          )}
          {otherStudents.length === 0 ? (
            <span style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>
              No other students have joined yet.
            </span>
          ) : (
            otherStudents.map((peer) => (
              <button
                key={peer.id}
                className={`peer-chip ${selectedPeerId === peer.id ? 'selected' : ''}`}
                onClick={() => {
                  setPeerCollapsed(false);
                  setSelectedPeerId((curr) => (curr === peer.id ? null : peer.id));
                }}
              >
                <span className={`dot ${peer.isOnline ? 'online' : ''}`} />
                {peer.displayName}
              </button>
            ))
          )}
        </div>
      )}

      <div className="workspace-main">
        <div
          className={`split-panes ${showPeerPane ? 'with-peer' : ''}`}
          style={{ gridTemplateColumns: studentSplitCols }}
        >
          {editorCollapsed ? (
            <div
              className="collapsed-rail"
              onClick={() => setEditorCollapsed(false)}
              title="Expand your code editor"
            >
              <PanelLeftOpen size={16} color="var(--muted)" />
              <span className="collapsed-rail-label">Your Code</span>
            </div>
          ) : (
            <div className="pane">
              <div className="pane-header">
                <span>Your Code ({auth.displayName})</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span>{isLocked ? 'Locked' : 'Live Sync'}</span>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={toggleExpandEditor}
                    title={isEditorExpanded ? 'Restore panels' : 'Expand your code editor'}
                  >
                    {isEditorExpanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => setEditorCollapsed(true)}
                    title="Collapse code editor"
                  >
                    <PanelLeftClose size={14} />
                  </button>
                </div>
              </div>
              <CollaborativeEditor
                sessionId={sessionId}
                ownerId={auth.participantId}
                token={auth.clientToken}
                userName={auth.displayName}
                userColor="#0284c7"
                language={session.language}
                theme={theme}
                readOnly={isLocked}
                replaceRequest={replaceRequest}
                onTextChange={(code, name) => {
                  setMyCode(code);
                  if (name) setMyFileName(name);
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
                token={auth.clientToken}
                language={session.language}
                code={myCode}
                fileName={myFileName}
                disabled={isLocked}
                externalStdin={externalStdin}
                isExpanded={isConsoleExpanded}
                onToggleExpand={toggleExpandConsole}
                onCollapse={() => setConsoleCollapsed(true)}
              />
            </div>
          )}

          {showPeerPane &&
            (peerCollapsed ? (
              <div
                className="collapsed-rail"
                onClick={() => setPeerCollapsed(false)}
                title={`Expand ${selectedPeer.displayName}'s code`}
              >
                <PanelRightOpen size={16} color="var(--muted)" />
                <span className="collapsed-rail-label">{selectedPeer.displayName}</span>
              </div>
            ) : (
              <div className="pane">
                <div className="pane-header">
                  <span>Viewing: {selectedPeer.displayName}</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={toggleExpandPeer}
                      title={isPeerExpanded ? 'Restore panels' : 'Expand peer view'}
                    >
                      {isPeerExpanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => setPeerCollapsed(true)}
                      title="Collapse peer view"
                    >
                      <PanelRightClose size={14} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => setSelectedPeerId(null)}
                      title="Close peer view"
                    >
                      <X size={14} />
                    </button>
                  </div>
                </div>
                <CollaborativeEditor
                  key={selectedPeer.id}
                  sessionId={sessionId}
                  ownerId={selectedPeer.id}
                  token={auth.clientToken}
                  userName={auth.displayName}
                  userColor="#9333ea"
                  language={session.language}
                  theme={theme}
                  readOnly={true}
                  onAccessDenied={(reason) => {
                    setSelectedPeerId(null);
                    setNotice(reason);
                  }}
                />
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}
