import { useEffect, useState } from 'react';
import {
  Play,
  Square,
  Terminal,
  ChevronDown,
  ChevronRight,
  Maximize2,
  Minimize2,
  PanelRightClose,
} from 'lucide-react';
import { runStudentCode, stopActiveExecution } from '../utils/runner.js';

export default function RunnerPane({
  sessionId,
  token,
  language,
  code,
  fileName = '',
  disabled = false,
  externalStdin = null,
  isExpanded = false,
  onToggleExpand,
  onCollapse,
}) {
  const [stdin, setStdin] = useState('');
  const [stdinOpen, setStdinOpen] = useState(true);

  useEffect(() => {
    if (!externalStdin?.nonce) return;
    setStdin(externalStdin.value ?? '');
    setStdinOpen(true);
  }, [externalStdin?.nonce, externalStdin?.value]);
  const [running, setRunning] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [result, setResult] = useState(null);
  const [previewHtml, setPreviewHtml] = useState(code);

  async function handleRun() {
    if (language === 'web') {
      setPreviewHtml(code);
      setResult({ provider: 'Sandboxed Browser Iframe', isHtmlPreview: true });
      return;
    }

    setRunning(true);
    setStatusMsg('Running...');
    try {
      const res = await runStudentCode({
        sessionId,
        token,
        language,
        code,
        input: stdin,
        onStatus: setStatusMsg,
      });
      setResult(res);
      setStatusMsg('');
    } catch (err) {
      setResult({
        stdout: '',
        stderr: err.message,
        exitCode: 1,
        provider: 'Error',
      });
      setStatusMsg('');
    } finally {
      setRunning(false);
    }
  }

  function handleStop() {
    stopActiveExecution();
    setRunning(false);
    setStatusMsg('Stopped');
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      <div className="pane-header">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <Terminal size={14} />
          {language === 'web' ? 'Live Preview' : 'Execution Console'}
          {fileName && <span className="badge accent">{fileName}</span>}
        </span>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          {result?.provider && <span className="badge">{result.provider}</span>}
          {running ? (
            <button className="btn btn-danger" onClick={handleStop}>
              <Square size={13} /> Stop
            </button>
          ) : (
            <button className="btn btn-primary" onClick={handleRun} disabled={disabled}>
              <Play size={13} /> Run
            </button>
          )}
          {onToggleExpand && (
            <button
              type="button"
              className="icon-btn"
              onClick={onToggleExpand}
              title={isExpanded ? 'Restore console size' : 'Expand console'}
            >
              {isExpanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            </button>
          )}
          {onCollapse && (
            <button
              type="button"
              className="icon-btn"
              onClick={onCollapse}
              title="Collapse console"
            >
              <PanelRightClose size={14} />
            </button>
          )}
        </div>
      </div>

      {language === 'web' ? (
        <iframe
          title="HTML Preview"
          sandbox="allow-scripts"
          srcDoc={previewHtml || code}
          style={{
            flex: 1,
            width: '100%',
            border: 'none',
            background: '#ffffff',
          }}
        />
      ) : (
        <>
          <div style={{ borderBottom: '1px solid var(--border)', background: 'var(--panel-header)' }}>
            <button
              type="button"
              onClick={() => setStdinOpen((o) => !o)}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '7px 10px',
                background: 'transparent',
                border: 'none',
                color: 'var(--muted)',
                fontSize: '0.76rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                {stdinOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                Standard Input (stdin)
              </span>
              {!stdinOpen && stdin.trim() && (
                <span className="badge accent" style={{ fontSize: '0.68rem', padding: '1px 6px' }}>
                  Has input
                </span>
              )}
            </button>

            {stdinOpen && (
              <div style={{ padding: '0 10px 10px' }}>
                <textarea
                  className="textarea"
                  rows={3}
                  placeholder="Optional input passed to scanf() / cin / input()..."
                  value={stdin}
                  onChange={(e) => setStdin(e.target.value)}
                />
              </div>
            )}
          </div>

          <div className="console-box">
            {running && <div style={{ color: 'var(--amber-text)' }}>{statusMsg || 'Running...'}</div>}
            {!running && !result && (
              <span style={{ color: 'var(--muted)' }}>
                Click <strong>Run</strong> to execute code.
              </span>
            )}
            {!running && result && (
              <>
                {result.stdout && <div style={{ color: 'var(--text-code)' }}>{result.stdout}</div>}
                {result.stderr && (
                  <div style={{ color: 'var(--red-text)', marginTop: result.stdout ? 8 : 0 }}>
                    {result.stderr}
                  </div>
                )}
                {!result.stdout && !result.stderr && (
                  <span style={{ color: 'var(--muted)' }}>(Program finished with no output)</span>
                )}
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
