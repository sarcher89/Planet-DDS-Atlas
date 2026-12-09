// Keeps the wiki's saved pages in a private GitHub repository, for the TESTING deployment only (see README.md in this folder).
// A free host loses its disk when it sleeps or restarts, so: restore the pages from the repository before the wiki starts, then copy any change back every minute.
// Run exactly one copy of the wiki: this writes to the repository as if it were the only writer.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

function git(args, options = {}) {
  return execFileSync('git', args, { cwd: options.cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: Object.assign({}, process.env, { GIT_TERMINAL_PROMPT: '0' }) });
}

// Never write the token into a log
function hide(text, token) { return token ? String(text).split(token).join('***') : String(text); }

export function createSync({ dir, repo, token, branch = 'main', log = console.log, remoteUrl }) {
  const remote = remoteUrl || 'https://x-access-token:' + token + '@github.com/' + repo + '.git';   // remoteUrl is for the tests only
  const identity = ['-c', 'user.name=Wiki test backup', '-c', 'user.email=wiki-test-backup@users.noreply.github.com'];
  let busy = false;

  function safe(args, options) {
    try { return git(args, Object.assign({ cwd: dir }, options)); } catch (error) { throw new Error(hide(String(error.stderr || error.message).trim().slice(0, 400), token)); }
  }

  return {
    // Before the wiki starts: make the folder a working copy of the repository and bring the saved pages back
    restore() {
      fs.mkdirSync(dir, { recursive: true });
      if (!fs.existsSync(dir + '/.git')) { safe(['init', '-b', branch]); }
      try { safe(['remote', 'remove', 'origin']); } catch (error) { /* none yet */ }
      safe(['remote', 'add', 'origin', remote]);
      try {
        safe(['fetch', '--depth', '1', 'origin', branch]);
        safe(['reset', '--hard', 'FETCH_HEAD']);
        log('Restored the saved pages from ' + repo + '.');
      } catch (error) {
        log('Nothing to restore yet (' + error.message + '). Starting empty.');
      }
    },
    // Copy any change to the repository. Returns true when something was pushed.
    push(reason = 'Saved pages') {
      if (busy) { return false; }
      busy = true;
      try {
        safe(['add', '-A']);
        if (!safe(['status', '--porcelain']).trim()) { return false; }
        safe([...identity, 'commit', '-m', reason + ' · ' + new Date().toISOString()]);
        safe(['push', '--force', 'origin', 'HEAD:' + branch]);
        return true;
      } catch (error) {
        log('Backup did not go through: ' + error.message);
        return false;
      } finally { busy = false; }
    },
    start(seconds = 60) {
      const timer = setInterval(() => { this.push(); }, Math.max(10, seconds) * 1000);
      timer.unref();
      return () => clearInterval(timer);
    }
  };
}
