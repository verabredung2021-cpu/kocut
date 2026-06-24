#!/usr/bin/env node
// FILE: scripts/dev-setup.js
// KoCut CEP dev setup.
const os = require('os')
const path = require('path')
const fs = require('fs')
const { execSync } = require('child_process')

const EXTENSION_ID = 'com.kocut'
const OLD_IDS = ['com.cutback.clone', 'com.cutback.clone.panel', 'com.cutback', 'cutback']
const ROOT = path.resolve(__dirname, '..')

function run(cmd) {
  try { execSync(cmd, { stdio: 'pipe' }); return true } catch (e) { return false }
}

function enablePlayerDebugMode() {
  if (process.platform === 'win32') {
    for (const v of ['CSXS.11', 'CSXS.12']) {
      run(`reg add "HKCU\\Software\\Adobe\\${v}" /v PlayerDebugMode /t REG_SZ /d 1 /f`)
    }
    console.log('PlayerDebugMode enabled for CSXS.11/12')
  } else if (process.platform === 'darwin') {
    run('defaults write com.adobe.CSXS.11 PlayerDebugMode 1')
    run('defaults write com.adobe.CSXS.12 PlayerDebugMode 1')
    console.log('PlayerDebugMode enabled for CSXS.11/12')
  }
}

function getExtensionsDir() {
  if (process.platform === 'win32') return path.join(process.env.APPDATA, 'Adobe', 'CEP', 'extensions')
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support', 'Adobe', 'CEP', 'extensions')
  return null
}

function removePath(p) {
  try { if (fs.existsSync(p)) fs.rmSync(p, { recursive: true, force: true }) } catch (_) {}
}

function linkOrCopy(src, dest) {
  removePath(dest)
  try {
    fs.symlinkSync(src, dest, process.platform === 'win32' ? 'junction' : 'dir')
    console.log('Extension linked:', dest, '->', src)
  } catch (e) {
    console.warn('Junction failed, copying extension instead:', e.message)
    fs.cpSync(src, dest, { recursive: true, force: true })
    console.log('Extension copied:', dest)
  }
}

function installExtension() {
  const extDir = getExtensionsDir()
  if (!extDir) { console.log('Linux: manual CEP install required'); return }
  fs.mkdirSync(extDir, { recursive: true })
  for (const id of OLD_IDS) removePath(path.join(extDir, id))
  linkOrCopy(ROOT, path.join(extDir, EXTENSION_ID))
}

console.log('Setting up KoCut dev environment...')
enablePlayerDebugMode()
installExtension()
console.log('Done. Fully quit and restart Premiere Pro.')