import PQueue from 'p-queue';
import { execFile } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

// OnlineCompiler.io free tier allows 4 concurrent runs per account.
// Queuing guarantees 30 students clicking Run together won't fail with 429/concurrency errors.
const executionQueue = new PQueue({
  concurrency: 4,
  intervalCap: 55,
  interval: 60_000,
});

// Simple per-client cooldown map (2s) to prevent accidental double-click spam
const lastRunByClient = new Map();

// Cache compiler list from OnlineCompiler.io so we pick valid C / C++ compiler IDs
let cachedCompilers = null;

async function resolveOnlineCompilerId(language, apiKey) {
  const overrideC = process.env.ONLINECOMPILER_C_ID?.trim();
  const overrideCpp = process.env.ONLINECOMPILER_CPP_ID?.trim();
  if (language === 'c' && overrideC) return overrideC;
  if (language === 'cpp' && overrideCpp) return overrideCpp;

  if (!cachedCompilers) {
    try {
      const res = await fetch('https://api.onlinecompiler.io/api/compilers/', {
        headers: { Authorization: apiKey },
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          cachedCompilers = data.map((item) =>
            typeof item === 'string' ? item : item?.id || item?.compiler || ''
          );
        }
      }
    } catch {
      // Fall back to known defaults below
    }
  }

  if (cachedCompilers?.length) {
    if (language === 'c') {
      const match = cachedCompilers.find((c) => /^gcc-\d+/i.test(c) || /^clang-\d+/i.test(c));
      if (match) return match;
    }
    if (language === 'cpp') {
      const match = cachedCompilers.find((c) => /^g\+\+-\d+/i.test(c));
      if (match) return match;
    }
  }

  return language === 'cpp' ? 'g++-15' : 'gcc-15';
}

async function runViaOnlineCompiler({ language, code, input }) {
  const apiKey = process.env.ONLINECOMPILER_API_KEY?.trim();
  if (!apiKey) {
    return null;
  }

  const compiler = await resolveOnlineCompilerId(language, apiKey);

  const response = await fetch('https://api.onlinecompiler.io/api/run-code-sync/', {
    method: 'POST',
    headers: {
      Authorization: apiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      compiler,
      code,
      input: input ?? '',
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`OnlineCompiler.io error (${response.status}): ${text}`);
  }

  const data = await response.json();
  return {
    stdout: data.output ?? data.stdout ?? '',
    stderr: data.error ?? data.stderr ?? '',
    exitCode: data.exit_code ?? (data.status === 'success' ? 0 : null),
    time: data.time ?? null,
    memory: data.memory ?? null,
    provider: `OnlineCompiler.io (${compiler})`,
  };
}

async function runViaLocalCompiler({ language, code, input }) {
  const dir = await mkdtemp(join(tmpdir(), 'codeclassroom-'));
  const ext = language === 'cpp' ? 'cpp' : 'c';
  const srcPath = join(dir, `main.${ext}`);
  const binPath = join(dir, 'main');
  const compilerBin = language === 'cpp' ? 'g++' : 'gcc';

  try {
    await writeFile(srcPath, code, 'utf8');

    try {
      await execFileAsync(compilerBin, [srcPath, '-O2', '-Wall', '-o', binPath], {
        timeout: 8000,
        maxBuffer: 1024 * 512,
      });
    } catch (compileErr) {
      return {
        stdout: '',
        stderr: compileErr.stderr || compileErr.message,
        exitCode: 1,
        provider: `local-${compilerBin}`,
      };
    }

    const child = execFileAsync(binPath, [], {
      timeout: 4000,
      maxBuffer: 1024 * 512,
    });
    if (input) {
      child.child.stdin.write(input);
    }
    child.child.stdin.end();

    try {
      const { stdout, stderr } = await child;
      return { stdout, stderr, exitCode: 0, provider: `local-${compilerBin}` };
    } catch (runErr) {
      return {
        stdout: runErr.stdout || '',
        stderr: runErr.killed
          ? 'Execution timed out (4s limit)'
          : runErr.stderr || runErr.message,
        exitCode: runErr.code ?? 1,
        provider: `local-${compilerBin}`,
      };
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function executeCode({ language, code, input, clientKey }) {
  if (!['c', 'cpp'].includes(language)) {
    throw new Error(
      `Language "${language}" should run directly in the student's browser (Pyodide / Web Worker).`
    );
  }

  if (typeof code !== 'string' || !code.trim()) {
    throw new Error('Source code is empty.');
  }
  if (code.length > 80_000) {
    throw new Error('Source code exceeds 80 KB limit.');
  }

  const now = Date.now();
  const prev = lastRunByClient.get(clientKey) || 0;
  if (now - prev < 1500) {
    const err = new Error('Please wait a moment before running again.');
    err.statusCode = 429;
    throw err;
  }
  lastRunByClient.set(clientKey, now);

  return executionQueue.add(async () => {
    const remoteResult = await runViaOnlineCompiler({ language, code, input });
    if (remoteResult) return remoteResult;

    if (process.env.ALLOW_LOCAL_COMPILER === 'true') {
      return runViaLocalCompiler({ language, code, input });
    }

    const err = new Error(
      'C/C++ execution is not configured yet. Set ONLINECOMPILER_API_KEY in .env (or ALLOW_LOCAL_COMPILER=true for local dev).'
    );
    err.statusCode = 503;
    throw err;
  });
}
