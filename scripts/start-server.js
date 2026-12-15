const { spawn, spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const rootDir = path.resolve(__dirname, '..');
const serverDir = path.join(rootDir, 'server-py');
const venvPythonWin = path.join(serverDir, 'venv', 'Scripts', 'python.exe');
const venvPythonUnix = path.join(serverDir, 'venv', 'bin', 'python');
const envFile = path.join(serverDir, '.env');

function isPythonRunnable(executable) {
  if (!executable) return false;
  if (path.isAbsolute(executable) && !fs.existsSync(executable)) return false;
  const result = spawnSync(executable, ['--version'], { stdio: 'ignore' });
  return result.status === 0;
}

function resolvePython() {
  const candidates = process.platform === 'win32'
    ? [venvPythonWin, 'python', 'py']
    : [venvPythonUnix, 'python3', 'python'];

  for (const candidate of candidates) {
    if (isPythonRunnable(candidate)) {
      if (candidate !== venvPythonWin && candidate !== venvPythonUnix) {
        console.warn(
          '[server-py] WARNING: Local venv is missing or broken. Falling back to system Python: ' +
          candidate +
          '\n[server-py] To fix permanently, recreate server-py/venv:\n' +
          '  Remove-Item -Recurse -Force server-py\\venv\n' +
          '  python -m venv server-py\\venv\n' +
          '  server-py\\venv\\Scripts\\python.exe -m pip install -r server-py\\requirements.txt'
        );
      }
      return candidate;
    }
  }

  console.error('[server-py] ERROR: No working Python interpreter found.');
  process.exit(1);
}

if (!fs.existsSync(envFile)) {
  console.warn(
    '[server-py] WARNING: server-py/.env not found. Using defaults from app/core/config.py. ' +
    'Copy server-py/.env.example to server-py/.env to configure DATABASE_URL and JWT_SECRET.'
  );
}

const pythonExe = resolvePython();
console.log(`[server-py] Starting FastAPI backend using: ${pythonExe}`);

const child = spawn(pythonExe, ['run.py'], {
  cwd: serverDir,
  stdio: 'inherit',
  env: { ...process.env }
});

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
  } else {
    process.exit(code ?? 0);
  }
});

child.on('error', (err) => {
  console.error('[server-py] Failed to start backend process:', err.message);
  process.exit(1);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    if (!child.killed) {
      child.kill(sig);
    }
  });
}
