// FILE: electron/main.js
// Electron tray application — auto-starts the Python FastAPI backend
// and provides a system tray icon for status/control.

const { app, Tray, Menu, nativeImage, BrowserWindow, shell, dialog } = require('electron')
const { spawn, execSync } = require('child_process')
const path = require('path')
const net = require('net')
const fs = require('fs')

const ROOT = path.resolve(__dirname, '..')
const IS_WINDOWS = process.platform === 'win32'

let tray = null
let backendProcess = null
let backendPort = 7860
let backendReady = false

// ── Port discovery ──────────────────────────────────────────────────────────

function findFreePort(start = 7860) {
  return new Promise((resolve) => {
    function tryPort(p) {
      const server = net.createServer()
      server.once('error', () => tryPort(p + 1))
      server.once('listening', () => {
        server.close()
        resolve(p)
      })
      server.listen(p, '127.0.0.1')
    }
    tryPort(start)
  })
}

// ── Python backend ──────────────────────────────────────────────────────────

async function startBackend() {
  backendPort = await findFreePort(7860)

  // Write port to env file so CEP panel can pick it up
  const envFile = path.join(app.getPath('userData'), '.cutback-port')
  fs.writeFileSync(envFile, String(backendPort))

  const pythonExe = IS_WINDOWS ? 'python' : 'python3'
  const backendDir = path.join(ROOT, 'services', 'api')

  // Check if bundled venv exists (production) else use system python
  const venvPython = IS_WINDOWS
    ? path.join(backendDir, 'venv', 'Scripts', 'python.exe')
    : path.join(backendDir, 'venv', 'bin', 'python3')

  const interpreter = fs.existsSync(venvPython) ? venvPython : pythonExe

  const logDir = path.join(app.getPath('userData'), '.cutback')
  fs.mkdirSync(logDir, { recursive: true })
  const logFile = fs.openSync(path.join(logDir, 'backend.log'), 'a')

  backendProcess = spawn(interpreter, ['-m', 'app.main'], {
    cwd: backendDir,
    env: {
      ...process.env,
      CUTBACK_PORT: String(backendPort),
      PYTHONUNBUFFERED: '1',
    },
    stdio: ['ignore', logFile, logFile],
  })

  backendProcess.on('error', (err) => {
    console.error('Backend failed to start:', err)
    updateTray('error')
    dialog.showErrorBox(
      'Cutback: Backend Error',
      `Python backend failed to start.\n${err.message}\n\nCheck ${path.join(logDir, 'backend.log')} for details.`
    )
  })

  backendProcess.on('exit', (code) => {
    console.log('Backend exited with code', code)
    if (code !== 0 && code !== null) {
      backendReady = false
      updateTray('error')
    }
  })

  // Poll until backend responds
  pollBackendReady()
}

function pollBackendReady(attempts = 0) {
  if (attempts > 30) {
    console.error('Backend did not start in 30s')
    updateTray('error')
    return
  }

  setTimeout(async () => {
    try {
      const { default: fetch } = await import('electron-fetch').catch(() => ({ default: null }))
      const fetchFn = fetch || globalThis.fetch
      if (!fetchFn) { pollBackendReady(attempts + 1); return }

      const res = await fetchFn(`http://127.0.0.1:${backendPort}/health`, { timeout: 1000 })
      if (res.ok) {
        backendReady = true
        updateTray('ready')
        console.log(`Backend ready on port ${backendPort}`)
      } else {
        pollBackendReady(attempts + 1)
      }
    } catch {
      pollBackendReady(attempts + 1)
    }
  }, 1000)
}

function stopBackend() {
  if (backendProcess) {
    backendProcess.kill(IS_WINDOWS ? undefined : 'SIGTERM')
    backendProcess = null
  }
}

// ── Tray ────────────────────────────────────────────────────────────────────

function createTray() {
  const iconName = IS_WINDOWS ? 'icon.ico' : 'icon.png'
  const iconPath = path.join(__dirname, 'icons', iconName)

  // Fallback to empty icon if not found
  const icon = fs.existsSync(iconPath)
    ? nativeImage.createFromPath(iconPath)
    : nativeImage.createEmpty()

  tray = new Tray(icon.resize({ width: 16, height: 16 }))
  tray.setToolTip('Cutback — 시작 중…')
  updateTray('starting')
}

function updateTray(state) {
  if (!tray) return

  const portLabel = backendPort ? `:${backendPort}` : ''
  const stateLabels = {
    starting: { label: '⏳ 시작 중…',   tip: 'Cutback — 백엔드 시작 중' },
    ready:    { label: `✅ 실행 중 ${portLabel}`, tip: `Cutback — 준비됨 (포트 ${backendPort})` },
    error:    { label: '❌ 오류',         tip: 'Cutback — 백엔드 오류' },
  }
  const s = stateLabels[state] || stateLabels.starting

  tray.setToolTip(s.tip)
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Cutback', enabled: false },
    { label: s.label, enabled: false },
    { type: 'separator' },
    {
      label: '로그 열기',
      click: () => shell.openPath(path.join(app.getPath('userData'), '.cutback', 'backend.log'))
    },
    {
      label: '백엔드 재시작',
      click: () => { stopBackend(); startBackend() }
    },
    { type: 'separator' },
    {
      label: 'Cutback 종료',
      click: () => { stopBackend(); app.quit() }
    },
  ]))
}

// ── App lifecycle ────────────────────────────────────────────────────────────

app.setName('Cutback')
app.dock?.hide()   // macOS: hide from dock (tray-only)

app.on('ready', async () => {
  createTray()
  await startBackend()
})

app.on('before-quit', () => {
  stopBackend()
})

// Prevent window from keeping app alive
app.on('window-all-closed', () => {
  // intentional no-op — tray keeps the app alive
})

// Single instance lock
if (!app.requestSingleInstanceLock()) {
  app.quit()
}
