import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Code2, KeyRound, PlusCircle } from 'lucide-react';
import { useTheme, ThemeToggleButton } from '../utils/theme.jsx';

export default function CreateClassroomPage() {
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();
  const [passcode, setPasscode] = useState(
    () => sessionStorage.getItem('cc_teacher_passcode') || ''
  );
  const [title, setTitle] = useState('C Pointers Lab');
  const [language, setLanguage] = useState('c');
  const [starterCode, setStarterCode] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');

  async function handleCreate(e) {
    e.preventDefault();
    setError('');
    setCreating(true);
    try {
      const res = await fetch('/api/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode, title, language, starterCode }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create session');

      sessionStorage.setItem('cc_teacher_passcode', passcode.trim());
      localStorage.setItem(`cc_teacher_${data.sessionId}`, data.teacherToken);
      navigate(`/teacher/${data.sessionId}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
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
        <ThemeToggleButton theme={theme} onToggle={toggleTheme} />
      </header>

      <div
        style={{
          flex: 1,
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          padding: 24,
        }}
      >
        <div className="card" style={{ maxWidth: 520, width: '100%' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
            <KeyRound size={22} color="var(--accent)" />
            <h1 style={{ margin: 0, fontSize: '1.3rem' }}>Create a Coding Classroom</h1>
          </div>
          <p
            style={{
              margin: '0 0 18px',
              color: 'var(--muted)',
              fontSize: '0.88rem',
              lineHeight: 1.5,
            }}
          >
            Enter the teacher passcode from your <code>.env</code> (or server startup logs) to
            open a new classroom and generate a student invite link.
          </p>

          <form onSubmit={handleCreate} style={{ display: 'grid', gap: 12 }}>
            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: '0.8rem',
                  color: 'var(--muted)',
                  marginBottom: 5,
                }}
              >
                Teacher Passcode
              </label>
              <input
                className="input"
                type="password"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="Enter teacher passcode"
                required
                autoFocus
              />
            </div>

            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: '0.8rem',
                  color: 'var(--muted)',
                  marginBottom: 5,
                }}
              >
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
              <label
                style={{
                  display: 'block',
                  fontSize: '0.8rem',
                  color: 'var(--muted)',
                  marginBottom: 5,
                }}
              >
                Language / Runtime
              </label>
              <select
                className="select"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
              >
                <option value="c">C (Server Queue / OnlineCompiler.io)</option>
                <option value="cpp">C++ (Server Queue / OnlineCompiler.io)</option>
                <option value="python">Python (In-Browser Pyodide WASM)</option>
                <option value="js">JavaScript (In-Browser Web Worker)</option>
                <option value="web">HTML / CSS / JS (Sandboxed Iframe)</option>
              </select>
            </div>

            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: '0.8rem',
                  color: 'var(--muted)',
                  marginBottom: 5,
                }}
              >
                Starter Code (optional — defaults to a hello world template)
              </label>
              <textarea
                className="textarea"
                rows={4}
                value={starterCode}
                onChange={(e) => setStarterCode(e.target.value)}
                placeholder="Leave blank to use default starter template..."
              />
            </div>

            {error && <div style={{ color: 'var(--red-text)', fontSize: '0.85rem' }}>{error}</div>}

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
      </div>
    </div>
  );
}
