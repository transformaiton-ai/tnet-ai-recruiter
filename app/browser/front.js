// "Take me there" for a tab in the user's own Chrome. Claude's extension has no way to switch tabs, so the
// computer itself does it, by the words Alo wrote into the title of that tab.
const { execFile } = require('node:child_process');
const path = require('node:path');

const run = (cmd, args) => new Promise(r => execFile(cmd, args, { timeout: 15000, windowsHide: true }, (e, out) => r(e ? '' : String(out).trim())));
const MAC = `on run argv
  tell application "Google Chrome"
    repeat with w in windows
      set n to 0
      repeat with t in tabs of w
        set n to n + 1
        if title of t contains (item 1 of argv) then
          set active tab index of w to n
          set index of w to 1
          activate
          return "found"
        end if
      end repeat
    end repeat
  end tell
  return "none"
end run`;
// True when the tab is in front now.
async function bring(mark, { platform = process.platform, exec = run } = {}) {
  const words = String(mark || '').replace(/["\r\n]/g, ' ').trim(); if (words.length < 6) return false;
  if (platform === 'win32') return await exec('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'front.ps1'), '-Mark', words]) === 'found';
  if (platform === 'darwin') return await exec('osascript', ['-e', MAC, words]) === 'found';
  return false;
}
module.exports = { bring };
