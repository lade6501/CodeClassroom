// Execution engine:
// - JS: Isolated Web Worker with infinite-loop termination
// - Python: Pyodide WebAssembly inside a Web Worker (cached after first load)
// - C / C++: Queued backend proxy -> OnlineCompiler.io (or local dev fallback)

let activeWorker = null;

export function stopActiveExecution() {
  if (activeWorker) {
    activeWorker.terminate();
    activeWorker = null;
    return true;
  }
  return false;
}

function runJavaScriptInWorker(code, input) {
  return new Promise((resolve) => {
    stopActiveExecution();

    const workerSource = `
      self.onmessage = function(e) {
        const { code, input } = e.data;
        const logs = [];
        const errors = [];
        const stdinLines = (input || '').split('\\n');
        let stdinIdx = 0;

        const fmt = (args) => args.map(a => {
          if (typeof a === 'object') {
            try { return JSON.stringify(a, null, 2); } catch { return String(a); }
          }
          return String(a);
        }).join(' ');

        const console = {
          log: (...args) => logs.push(fmt(args)),
          info: (...args) => logs.push(fmt(args)),
          warn: (...args) => logs.push('[warn] ' + fmt(args)),
          error: (...args) => errors.push(fmt(args)),
        };

        const prompt = () => (stdinIdx < stdinLines.length ? stdinLines[stdinIdx++] : '');

        try {
          const fn = new Function('console', 'prompt', code);
          fn(console, prompt);
          self.postMessage({ stdout: logs.join('\\n'), stderr: errors.join('\\n'), exitCode: 0 });
        } catch (err) {
          errors.push(err && err.stack ? err.stack : String(err));
          self.postMessage({ stdout: logs.join('\\n'), stderr: errors.join('\\n'), exitCode: 1 });
        }
      };
    `;

    const blob = new Blob([workerSource], { type: 'application/javascript' });
    const url = URL.createObjectURL(blob);
    const worker = new Worker(url);
    activeWorker = worker;

    const timer = setTimeout(() => {
      if (activeWorker === worker) {
        worker.terminate();
        activeWorker = null;
        URL.revokeObjectURL(url);
        resolve({
          stdout: '',
          stderr: 'Execution stopped: exceeded 5-second timeout (possible infinite loop).',
          exitCode: 1,
          provider: 'Browser Web Worker',
        });
      }
    }, 5000);

    worker.onmessage = (e) => {
      clearTimeout(timer);
      if (activeWorker === worker) activeWorker = null;
      worker.terminate();
      URL.revokeObjectURL(url);
      resolve({ ...e.data, provider: 'Browser Web Worker' });
    };

    worker.onerror = (err) => {
      clearTimeout(timer);
      if (activeWorker === worker) activeWorker = null;
      worker.terminate();
      URL.revokeObjectURL(url);
      resolve({
        stdout: '',
        stderr: err.message || 'Runtime error',
        exitCode: 1,
        provider: 'Browser Web Worker',
      });
    };

    worker.postMessage({ code, input });
  });
}

function runPythonInPyodideWorker(code, input, onStatus) {
  return new Promise((resolve) => {
    stopActiveExecution();
    onStatus?.('Loading Pyodide WebAssembly runtime...');

    const workerSource = `
      importScripts('https://cdn.jsdelivr.net/pyodide/v0.27.2/full/pyodide.js');
      let pyodideReady = null;

      async function getPyodide() {
        if (!pyodideReady) {
          pyodideReady = loadPyodide({
            indexURL: 'https://cdn.jsdelivr.net/pyodide/v0.27.2/full/'
          });
        }
        return pyodideReady;
      }

      self.onmessage = async (e) => {
        const { code, input } = e.data;
        try {
          const pyodide = await getPyodide();
          const out = [];
          const err = [];
          pyodide.setStdout({ batched: (line) => out.push(line) });
          pyodide.setStderr({ batched: (line) => err.push(line) });

          pyodide.globals.set('__cc_stdin_raw', input || '');
          await pyodide.runPythonAsync(\`
import io, sys
sys.stdin = io.StringIO(__cc_stdin_raw)
\`);

          await pyodide.runPythonAsync(code);
          self.postMessage({
            stdout: out.join('\\n'),
            stderr: err.join('\\n'),
            exitCode: 0
          });
        } catch (ex) {
          self.postMessage({
            stdout: '',
            stderr: String(ex),
            exitCode: 1
          });
        }
      };
    `;

    const blob = new Blob([workerSource], { type: 'application/javascript' });
    const url = URL.createObjectURL(blob);
    const worker = new Worker(url);
    activeWorker = worker;

    const timer = setTimeout(() => {
      if (activeWorker === worker) {
        worker.terminate();
        activeWorker = null;
        URL.revokeObjectURL(url);
        resolve({
          stdout: '',
          stderr: 'Execution stopped: exceeded 15-second timeout.',
          exitCode: 1,
          provider: 'Pyodide (Browser WASM)',
        });
      }
    }, 15000);

    worker.onmessage = (e) => {
      clearTimeout(timer);
      if (activeWorker === worker) activeWorker = null;
      worker.terminate();
      URL.revokeObjectURL(url);
      resolve({ ...e.data, provider: 'Pyodide (Browser WASM)' });
    };

    worker.onerror = (err) => {
      clearTimeout(timer);
      if (activeWorker === worker) activeWorker = null;
      worker.terminate();
      URL.revokeObjectURL(url);
      resolve({
        stdout: '',
        stderr: err.message || 'Pyodide worker error',
        exitCode: 1,
        provider: 'Pyodide (Browser WASM)',
      });
    };

    worker.postMessage({ code, input });
  });
}

export async function runStudentCode({ sessionId, token, language, code, input, onStatus }) {
  if (language === 'js') {
    return runJavaScriptInWorker(code, input);
  }

  if (language === 'python') {
    return runPythonInPyodideWorker(code, input, onStatus);
  }

  if (language === 'web') {
    return {
      stdout: '',
      stderr: '',
      exitCode: 0,
      isHtmlPreview: true,
      provider: 'Sandboxed Browser Iframe',
    };
  }

  // C / C++ -> Backend queue -> OnlineCompiler.io
  onStatus?.('Compiling and running on server...');
  const res = await fetch('/api/execute', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId, token, language, code, input }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Execution request failed');
  }
  return data;
}
