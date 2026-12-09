// Starts the wiki for the TESTING deployment: restore the pages, run the wiki on a private port, and put the sign-in door in front of it.
// Not part of the main project (see README.md in this folder).

import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createProxy, parseUsers } from './proxy.mjs';
import { createSync } from './git-sync.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const publicPort = Number(process.env.PORT || 10000);
const innerPort = Number(process.env.INNER_PORT || 3001);
const dataDir = process.env.DATA_DIR || '/data';
const header = 'x-test-user';

const users = parseUsers(process.env.TEST_USERS);
if (!users.size && process.env.ALLOW_OPEN !== '1') {
  console.error('TEST_USERS is empty. Set it to "email:password,email:password" (see test-deploy/README.md). Not starting without a sign-in.');
  process.exit(1);
}

const sync = process.env.DATA_REPO && process.env.DATA_REPO_TOKEN
  ? createSync({ dir: dataDir, repo: process.env.DATA_REPO, token: process.env.DATA_REPO_TOKEN, branch: process.env.DATA_BRANCH || 'main' })
  : null;
if (sync) { sync.restore(); } else { console.log('DATA_REPO is not set: saved pages will be lost whenever this host restarts.'); }

const child = spawn(process.execPath, ['server.js'], {
  cwd: root,
  stdio: 'inherit',
  env: Object.assign({}, process.env, {
    PORT: String(innerPort),
    DRAFTS_DIR: process.env.DRAFTS_DIR || dataDir + '/drafts',
    TEAMS_DIR: process.env.TEAMS_DIR || dataDir + '/teams',
    TRUSTED_EMAIL_HEADER: header,
    SIGN_OUT_URL: '/__signout',   // the wiki shows a Sign out button that goes to the door's sign-out page
    TRUSTED_PROXY_IPS: '127.0.0.1,::1,::ffff:127.0.0.1'   // only the door in front of it can talk to the wiki
  })
});
child.on('exit', (code) => { console.error('The wiki stopped (code ' + code + ').'); process.exit(code || 1); });

async function waitForWiki() {
  for (let i = 0; i < 60; i += 1) {
    try { const response = await fetch('http://127.0.0.1:' + innerPort + '/healthz'); if (response.ok) { return; } } catch (error) { /* not up yet */ }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error('The wiki did not start.');
}

await waitForWiki();
const door = createProxy({ users, header, target: { host: '127.0.0.1', port: innerPort } });
door.listen(publicPort, () => console.log('Sign-in door on port ' + publicPort + ' for ' + users.size + ' tester(s); the wiki runs behind it on port ' + innerPort + '.'));
const stopSync = sync ? sync.start(Number(process.env.SYNC_SECONDS || 60)) : () => {};

async function shutDown() {
  stopSync();
  if (sync) { sync.push('Final save'); }
  door.close();
  child.kill('SIGTERM');
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGTERM', shutDown);
process.on('SIGINT', shutDown);
