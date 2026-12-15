const { spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

const rootDir = path.resolve(__dirname, '..');
const serverDir = path.join(rootDir, 'server-py');
const envExample = path.join(serverDir, '.env.example');
const envFile = path.join(serverDir, '.env');
const requirementsFile = path.join(serverDir, 'requirements.txt');

const isWin = process.platform === 'win32';
const defaultExternalVenvDir = path.join(os.homedir(), '.venvs', 'job-planning-server-py');
const localVenvDir = path.join(serverDir, 'venv');

function venvPythonPath(venvDir) {
  return isWin
    ? path.join(venvDir, 'Scripts', 'python.exe')
    : path.join(venvDir, 'bin', 'python');
}

function getBasePython() {
  const candidates = isWin ? ['python', 'py'] : ['python3', 'python'];
  for (const candidate of candidates) {
    const res = spawnSync(candidate, ['--version'], { stdio: 'ignore' });
    if (res.status === 0) return candidate;
  }
  return null;
}

function runChecked(command, args, opts = {}) {
  const res = spawnSync(command, args, { stdio: 'inherit', ...opts });
  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }
}

function ensureEnvFile() {
  if (fs.existsSync(envFile)) {
    console.log('[setup-server] server-py/.env already exists. Keeping existing file.');
    return;
  }
  if (!fs.existsSync(envExample)) {
    console.warn('[setup-server] WARNING: server-py/.env.example not found.');
    return;
  }
  fs.copyFileSync(envExample, envFile);
  console.log('[setup-server] Created server-py/.env from .env.example.');
}

function main() {
  const useLocalVenv = process.argv.includes('--local');
  const targetVenvDir = process.env.BACKEND_VENV_DIR
    ? path.resolve(process.env.BACKEND_VENV_DIR)
    : useLocalVenv
      ? localVenvDir
      : defaultExternalVenvDir;
  const targetPython = venvPythonPath(targetVenvDir);

  ensureEnvFile();

  const basePython = getBasePython();
  if (!basePython) {
    console.error('[setup-server] ERROR: No working system Python (3.11+) found in PATH.');
    process.exit(1);
  }

  if (!fs.existsSync(targetPython)) {
    console.log(`[setup-server] Creating virtual environment at: ${targetVenvDir}`);
    fs.mkdirSync(path.dirname(targetVenvDir), { recursive: true });
    runChecked(basePython, ['-m', 'venv', targetVenvDir]);
  } else {
    console.log(`[setup-server] Virtual environment already exists at: ${targetVenvDir}`);
  }

  console.log('[setup-server] Upgrading pip...');
  runChecked(targetPython, ['-m', 'pip', 'install', '--upgrade', 'pip']);

  console.log(`[setup-server] Installing dependencies from ${requirementsFile}...`);
  runChecked(targetPython, ['-m', 'pip', 'install', '-r', requirementsFile]);

  console.log('[setup-server] Verifying core imports...');
  runChecked(targetPython, [
    '-c',
    'import uvicorn, fastapi, sqlalchemy, asyncpg; print("OK: core backend packages imported successfully")'
  ]);

  console.log(`\n[setup-server] Setup complete! Backend Python: ${targetPython}`);
}

main();
