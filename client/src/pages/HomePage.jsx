import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Code2, ArrowRight, ShieldCheck } from 'lucide-react';
import { useTheme, ThemeToggleButton } from '../utils/theme.jsx';

export default function HomePage() {
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();
  const [joinCode, setJoinCode] = useState('');

  function handleJoinRedirect(e) {
    e.preventDefault();
    const cleaned = joinCode.trim().split('/').pop();
    if (!cleaned) return;
    navigate(`/join/${cleaned}`);
  }

  return (
    <div className="page-shell">
      <header className="topbar">
        <span className="brand">
          <Code2 size={20} color="var(--accent)" />
          CodeClassroom
        </span>
        <div className="topbar-group">
          <Link to="/create" className="btn" style={{ textDecoration: 'none' }}>
            <ShieldCheck size={14} /> Teacher Portal
          </Link>
          <ThemeToggleButton theme={theme} onToggle={toggleTheme} />
        </div>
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
        <div className="card" style={{ maxWidth: 480, width: '100%' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
            <Code2 size={24} color="var(--accent)" />
            <h1 style={{ margin: 0, fontSize: '1.35rem' }}>Join a Coding Classroom</h1>
          </div>
          <p
            style={{
              margin: '0 0 18px',
              color: 'var(--muted)',
              fontSize: '0.9rem',
              lineHeight: 1.5,
            }}
          >
            Paste the Room ID or invite link your teacher shared with you to enter your live
            workspace.
          </p>

          <form onSubmit={handleJoinRedirect} style={{ display: 'grid', gap: 12 }}>
            <input
              className="input"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value)}
              placeholder="Room ID or URL (e.g. a1b2c3d4)"
              required
              autoFocus
            />
            <button
              className="btn btn-primary"
              type="submit"
              style={{ justifyContent: 'center', padding: '10px 14px' }}
            >
              Join Session <ArrowRight size={15} />
            </button>
          </form>

          <div
            style={{
              marginTop: 22,
              paddingTop: 14,
              borderTop: '1px solid var(--border)',
              fontSize: '0.8rem',
              color: 'var(--muted)',
              lineHeight: 1.55,
            }}
          >
            <div>
              <strong>Private by default:</strong> Only your teacher can see your code unless they
              enable <em>Peer View</em>.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
