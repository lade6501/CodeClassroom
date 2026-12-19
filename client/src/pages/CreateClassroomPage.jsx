import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Code2,
  KeyRound,
  PlusCircle,
  LogIn,
  LogOut,
  UserPlus,
  Copy,
  Check,
  Trash2,
  ExternalLink,
  Users,
  BookOpen,
} from 'lucide-react';
import { useTheme, ThemeToggleButton } from '../utils/theme.jsx';

const AUTH_KEY = 'cc_teacher_auth';

export default function CreateClassroomPage() {
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();

  const [authToken, setAuthToken] = useState(() => localStorage.getItem(AUTH_KEY) || '');
  const [teacher, setTeacher] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(Boolean(localStorage.getItem(AUTH_KEY)));

  // Auth form state
  const [authMode, setAuthMode] = useState('login'); // 'login' | 'register'
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passcode, setPasscode] = useState('');
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  // Create classroom state
  const [title, setTitle] = useState('C Pointers Lab');
  const [language, setLanguage] = useState('c');
  const [starterCode, setStarterCode] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  // Past sessions state
  const [sessions, setSessions] = useState([]);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [copiedId, setCopiedId] = useState(null);

  const loadTeacherData = useCallback(async (token) => {
    if (!token) {
      setTeacher(null);
      setCheckingAuth(false);
      return;
    }
    setCheckingAuth(true);
    setLoadingSessions(true);
    try {
      const meRes = await fetch('/api/teacher/me', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!meRes.ok) {
        localStorage.removeItem(AUTH_KEY);
        setAuthToken('');
        setTeacher(null);
        return;
      }
      const meData = await meRes.json();
      setTeacher(meData.teacher);

      const sessRes = await fetch('/api/teacher/sessions', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (sessRes.ok) {
        const sessData = await sessRes.json();
        setSessions(sessData.sessions || []);
      }
    } finally {
      setCheckingAuth(false);
      setLoadingSessions(false);
    }
  }, []);

  useEffect(() => {
    loadTeacherData(authToken);
  }, [authToken, loadTeacherData]);

  async function handleAuthSubmit(e) {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      const endpoint = authMode === 'register' ? '/api/teacher/register' : '/api/teacher/login';
      const body =
        authMode === 'register'
          ? { name, email, password, passcode }
          : { email, password };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Authentication failed');

      localStorage.setItem(AUTH_KEY, data.token);
      setAuthToken(data.token);
      setTeacher(data.teacher);
      setPassword('');
      setPasscode('');
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setAuthLoading(false);
    }
  }

  function handleLogout() {
    localStorage.removeItem(AUTH_KEY);
    setAuthToken('');
    setTeacher(null);
    setSessions([]);
  }

  async function handleCreate(e) {
    e.preventDefault();
    setCreateError('');
    setCreating(true);
    try {
      const res = await fetch('/api/sessions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ title, language, starterCode }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create session');

      localStorage.setItem(`cc_teacher_${data.sessionId}`, data.teacherToken);
      navigate(`/teacher/${data.sessionId}`);
    } catch (err) {
      setCreateError(err.message);
    } finally {
      setCreating(false);
    }
  }

  async function handleDeleteSession(sessionId) {
    const res = await fetch(`/api/sessions/${sessionId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (res.ok) {
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
    }
  }

  function copyStudentLink(sessionId) {
    navigator.clipboard.writeText(`${window.location.origin}/join/${sessionId}`);
    setCopiedId(sessionId);
    setTimeout(() => setCopiedId(null), 1600);
  }

  return (
    <div className="page-shell">
      <header className="topbar">
        <div className="topbar-group">
          <Link to="/" className="btn" style={{ textDecoration: 'none' }}>
            <ArrowLeft size={14} /> Student Join
          </Link>
          <span className="brand">
            <Code2 size={20} color="var(--accent)" />
            Teacher Portal
          </span>
        </div>

        <div className="topbar-group">
          {teacher && (
            <>
              <span className="badge accent">{teacher.name}</span>
              <button className="btn" onClick={handleLogout}>
                <LogOut size={14} /> Sign Out
              </button>
            </>
          )}
          <ThemeToggleButton theme={theme} onToggle={toggleTheme} />
        </div>
      </header>

      {checkingAuth ? (
        <div style={{ flex: 1, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
          <span style={{ color: 'var(--muted)' }}>Checking teacher session...</span>
        </div>
      ) : !teacher ? (
        <div
          style={{
            flex: 1,
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            padding: 24,
          }}
        >
          <div className="card" style={{ maxWidth: 460, width: '100%' }}>
            <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
              <button
                type="button"
                className={`btn ${authMode === 'login' ? 'btn-primary' : ''}`}
                style={{ flex: 1, justifyContent: 'center' }}
                onClick={() => {
                  setAuthMode('login');
                  setAuthError('');
                }}
              >
                <LogIn size={14} /> Sign In
              </button>
              <button
                type="button"
                className={`btn ${authMode === 'register' ? 'btn-primary' : ''}`}
                style={{ flex: 1, justifyContent: 'center' }}
                onClick={() => {
                  setAuthMode('register');
                  setAuthError('');
                }}
              >
                <UserPlus size={14} /> Register Teacher
              </button>
            </div>

            <h2 style={{ margin: '0 0 6px', fontSize: '1.25rem' }}>
              {authMode === 'login' ? 'Teacher Sign In' : 'Create Teacher Account'}
            </h2>
            <p style={{ margin: '0 0 16px', color: 'var(--muted)', fontSize: '0.86rem' }}>
              {authMode === 'login'
                ? 'Sign in to create classrooms and access all of your active and past sessions from any device.'
                : 'Enter the teacher passcode from your .env (or server logs) once to create your account.'}
            </p>

            <form onSubmit={handleAuthSubmit} style={{ display: 'grid', gap: 12 }}>
              {authMode === 'register' && (
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--muted)', marginBottom: 4 }}>
                    Full Name
                  </label>
                  <input
                    className="input"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Vishal Lade"
                    required
                  />
                </div>
              )}

              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--muted)', marginBottom: 4 }}>
                  Email
                </label>
                <input
                  className="input"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="teacher@example.com"
                  required
                  autoFocus
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--muted)', marginBottom: 4 }}>
                  Password
                </label>
                <input
                  className="input"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  required
                />
              </div>

              {authMode === 'register' && (
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--muted)', marginBottom: 4 }}>
                    <KeyRound size={12} style={{ verticalAlign: 'middle' }} /> Teacher Passcode
                  </label>
                  <input
                    className="input"
                    type="password"
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder="From .env TEACHER_PASSCODE"
                    required
                  />
                </div>
              )}

              {authError && <div style={{ color: 'var(--red-text)', fontSize: '0.85rem' }}>{authError}</div>}

              <button
                className="btn btn-primary"
                type="submit"
                disabled={authLoading}
                style={{ justifyContent: 'center', padding: '10px 14px' }}
              >
                {authLoading
                  ? 'Please wait...'
                  : authMode === 'login'
                  ? 'Sign In'
                  : 'Create Teacher Account'}
              </button>
            </form>
          </div>
        </div>
      ) : (
        <div
          style={{
            flex: 1,
            padding: 24,
            maxWidth: 1180,
            width: '100%',
            margin: '0 auto',
            display: 'grid',
            gap: 20,
            gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
            alignItems: 'start',
          }}
        >
          <div className="card">
            <h2 style={{ margin: '0 0 12px', fontSize: '1.2rem' }}>Create New Classroom</h2>
            <form onSubmit={handleCreate} style={{ display: 'grid', gap: 12 }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--muted)', marginBottom: 5 }}>
                  Session Title
                </label>
                <input
                  className="input"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Week 3: Linked Lists"
                  required
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--muted)', marginBottom: 5 }}>
                  Language / Runtime
                </label>
                <select className="select" value={language} onChange={(e) => setLanguage(e.target.value)}>
                  <option value="c">C (Server Queue / OnlineCompiler.io)</option>
                  <option value="cpp">C++ (Server Queue / OnlineCompiler.io)</option>
                  <option value="python">Python (In-Browser Pyodide WASM)</option>
                  <option value="js">JavaScript (In-Browser Web Worker)</option>
                  <option value="web">HTML / CSS / JS (Sandboxed Iframe)</option>
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--muted)', marginBottom: 5 }}>
                  Starter Code (optional — defaults to a hello world template)
                </label>
                <textarea
                  className="textarea"
                  rows={5}
                  value={starterCode}
                  onChange={(e) => setStarterCode(e.target.value)}
                  placeholder="Leave blank to use default starter template..."
                />
              </div>

              {createError && (
                <div style={{ color: 'var(--red-text)', fontSize: '0.85rem' }}>{createError}</div>
              )}

              <button
                className="btn btn-primary"
                type="submit"
                disabled={creating}
                style={{ justifyContent: 'center', padding: '10px 14px' }}
              >
                <PlusCircle size={16} />
                {creating ? 'Creating Classroom...' : 'Create Classroom'}
              </button>
            </form>
          </div>

          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h2 style={{ margin: 0, fontSize: '1.2rem' }}>Your Sessions ({sessions.length})</h2>
              <span style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>{teacher.email}</span>
            </div>

            {loadingSessions ? (
              <div style={{ color: 'var(--muted)', fontSize: '0.9rem' }}>Loading sessions...</div>
            ) : sessions.length === 0 ? (
              <div style={{ color: 'var(--muted)', fontSize: '0.9rem', padding: '18px 0' }}>
                No classrooms created yet. Use the form on the left to start your first session!
              </div>
            ) : (
              <div style={{ display: 'grid', gap: 10, maxHeight: 540, overflowY: 'auto' }}>
                {sessions.map((s) => {
                  const statusClass =
                    s.status === 'active' ? 'success' : s.status === 'locked' ? 'warn' : '';
                  const statusStyle =
                    s.status === 'ended'
                      ? {
                          color: 'var(--red-text)',
                          background: 'var(--red-bg)',
                          borderColor: 'var(--red-border)',
                        }
                      : undefined;

                  return (
                    <div
                      key={s.id}
                      style={{
                        padding: 12,
                        borderRadius: 10,
                        border: '1px solid var(--border)',
                        background: 'var(--panel-header)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: '0.95rem' }}>{s.title}</strong>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          <span className="badge">{s.language.toUpperCase()}</span>
                          <span className={`badge ${statusClass}`} style={statusStyle}>
                            {s.status.toUpperCase()}
                          </span>
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: 12, fontSize: '0.78rem', color: 'var(--muted)', flexWrap: 'wrap' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <Users size={12} /> {s.studentCount} student(s)
                        </span>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <BookOpen size={12} /> {s.questionCount} question(s)
                        </span>
                        <span>ID: {s.id}</span>
                        <span>{new Date(s.createdAt).toLocaleString()}</span>
                      </div>

                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <Link
                          to={`/teacher/${s.id}`}
                          className="btn btn-primary"
                          style={{ padding: '5px 10px', fontSize: '0.78rem', textDecoration: 'none' }}
                        >
                          <ExternalLink size={13} /> {s.status === 'ended' ? 'View Archive' : 'Open Dashboard'}
                        </Link>
                        {s.status !== 'ended' && (
                          <button
                            type="button"
                            className="btn"
                            style={{ padding: '5px 10px', fontSize: '0.78rem' }}
                            onClick={() => copyStudentLink(s.id)}
                          >
                            {copiedId === s.id ? <Check size={13} color="var(--green-text)" /> : <Copy size={13} />}
                            {copiedId === s.id ? 'Copied!' : 'Copy Student Link'}
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-danger"
                          style={{ padding: '5px 9px', fontSize: '0.78rem', marginLeft: 'auto' }}
                          onClick={() => handleDeleteSession(s.id)}
                          title="Delete session and all its code"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
