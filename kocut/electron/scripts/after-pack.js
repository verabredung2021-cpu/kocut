// FILE: electron/scripts/after-pack.js
// Runs after electron-builder packs the app.
// Creates a Python venv inside the package and installs backend deps.
// This avoids bundling 2GB of ML models — they're downloaded on first run instead.

const { execSync } = require('child_process')
const path = require('path')
const fs = require('fs')

module.exports = async function afterPack({ appOutDir, electronPlatformName }) {
  console.log('\n[after-pack] Setting up Python venv in bundled backend…')

  const IS_WIN = electronPlatformName === 'win32'
  const backendDir = path.join(appOutDir, IS_WIN
    ? 'resources\\backend'
    : 'Cutback.app/Contents/Resources/backend'
  )

  if (!fs.existsSync(backendDir)) {
    console.warn('[after-pack] Backend dir not found:', backendDir)
    return
  }

  const python = IS_WIN ? 'python' : 'python3'
  const venvDir = path.join(backendDir, 'venv')
  const pip = IS_WIN
    ? path.join(venvDir, 'Scripts', 'pip.exe')
    : path.join(venvDir, 'bin', 'pip3')

  try {
    // Create venv
    execSync(`${python} -m venv "${venvDir}"`, { stdio: 'inherit' })
    console.log('[after-pack] ✓ venv created')

    // Install core deps (excluding large ML models — downloaded at runtime)
    const reqs = path.join(backendDir, 'requirements.txt')
    execSync(`"${pip}" install --no-cache-dir -r "${reqs}"`, { stdio: 'inherit' })
    console.log('[after-pack] ✓ Python deps installed')
  } catch (e) {
    console.error('[after-pack] Python setup failed:', e.message)
    console.error('Users will need Python 3.11+ installed separately.')
  }
}
