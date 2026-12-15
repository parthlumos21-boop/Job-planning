const { spawn, spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

const rootDir = path.resolve(__dirname, '..');
const serverDir = path.join(rootDir, 'server-py');
const isWin = process.platform === 'win32';

const externalVenvPython = isWin
  ? path.join(os.homedir(), '.venvs', 'job-planning-server-py', 'Scripts', 'python.exe')
  : path.join(os.homedir(), '.venvs', 'job-planning-server-py', 'bin', 'python');
const venvPythonWin = path.join(serverDir, 'venv', 'Scripts', 'python.exe');
const venvPythonUnix = path.join(serverDir, 'venv', 'bin', 'python');
const envFile = path.join(serverDir, '.env');

function isPythonRunnable(executable) {
  if (!executable) return false;
  if (path.isAbsolute(executable) && !fs.existsSync(executable)) return false;
  const result = spawnSync(executable, ['--version'], { stdio: 'ignore' });
  return result.status === 0;
}

function hasRequiredPackages(executable) {
  const result = spawnSync(executable, ['-c', 'import uvicorn, fastapi'], { stdio: 'ignore' });
  return result.status === 0;
}

function resolvePython() {
  const preferredVenvs = [
    process.env.BACKEND_VENV_PYTHON || null,
    externalVenvPython,
    isWin ? venvPythonWin : venvPythonUnix
  ].filter(Boolean);

  const systemCandidates = isWin ? ['python', 'py'] : ['python3', 'python'];
  const candidates = [...preferredVenvs, ...systemCandidates];

  let runnableWithoutDeps = null;

  for (const candidate of candidates) {
    if (!isPythonRunnable(candidate)) continue;
    if (hasRequiredPackages(candidate)) {
      if (!preferredVenvs.includes(candidate)) {
        console.warn(
          '[server-py] WARNING: Using system Python (' +
          candidate +
          ') because no dedicated venv was found. Run "npm run setup:server" for an isolated environment.'
        );
      }
      return candidate;
    }
    if (!runnableWithoutDeps) {
      runnableWithoutDeps = candidate;
    }
  }

  if (runnableWithoutDeps) {
    console.error(
      `[server-py] ERROR: Python interpreter (${runnableWithoutDeps}) is missing required backend packages (uvicorn, fastapi).`
    );
  } else {
    console.error('[server-py] ERROR: No working Python interpreter found.');
  }
  console.error(
    '[server-py] Fix permanently by running:\n' +
    '  npm run setup:server\n' +
    '[server-py] This creates an OneDrive-safe venv at:\n' +
    `  ${path.dirname(path.dirname(externalVenvPython))}\n` +
    '  (Or pass "-- --local" to create server-py/venv instead.)'
  );
  process.exit(1);
}

if (!fs.existsSync(envFile)) {
  console.warn(
    '[server-py] WARNING: server-py/.env not found. Using defaults from app/core/config.py. ' +
    'Copy server-py/.env.example to server-py/.env (or run "npm run setup:server") to configure DATABASE_URL and JWT_SECRET.'
  );
}

const scriptArgs = process.argv.slice(2);
const targetArgs = scriptArgs.length > 0 ? scriptArgs : ['run.py'];

const pythonExe = resolvePython();
console.log(`[server-py] Running ${targetArgs.join(' ')} using: ${pythonExe}`);

const child = spawn(pythonExe, targetArgs, {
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
