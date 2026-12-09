// Run with:  node --test test-deploy/test/git-sync.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createSync } from '../git-sync.mjs';

test('saved pages are copied to the repository and brought back after the disk is wiped', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'wiki-sync-'));
  const bare = path.join(base, 'remote.git');
  execFileSync('git', ['init', '--bare', '-b', 'main', bare]);
  const quiet = () => {};

  // First run: nothing to restore, then a page is saved and pushed
  const dirA = path.join(base, 'a');
  const first = createSync({ dir: dirA, repo: 'x/y', token: 'secret-token', remoteUrl: bare, log: quiet });
  first.restore();
  fs.mkdirSync(path.join(dirA, 'drafts', 'team'), { recursive: true });
  fs.writeFileSync(path.join(dirA, 'drafts', 'team', 'page1.json'), '{"title":"One"}');
  assert.equal(first.push(), true);
  assert.equal(first.push(), false);   // nothing new

  // A change is pushed again
  fs.writeFileSync(path.join(dirA, 'drafts', 'team', 'page2.json'), '{"title":"Two"}');
  assert.equal(first.push('Saved pages'), true);

  // The host restarts with an empty disk: everything comes back
  const dirB = path.join(base, 'b');
  const second = createSync({ dir: dirB, repo: 'x/y', token: 'secret-token', remoteUrl: bare, log: quiet });
  second.restore();
  assert.equal(fs.readFileSync(path.join(dirB, 'drafts', 'team', 'page1.json'), 'utf8'), '{"title":"One"}');
  assert.equal(fs.readFileSync(path.join(dirB, 'drafts', 'team', 'page2.json'), 'utf8'), '{"title":"Two"}');
  fs.rmSync(base, { recursive: true, force: true });
});

test('a bad repository is reported without the token in the message', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'wiki-sync-'));
  const messages = [];
  const sync = createSync({ dir: path.join(base, 'a'), repo: 'x/y', token: 'secret-token', remoteUrl: path.join(base, 'missing.git'), log: (m) => messages.push(m) });
  sync.restore();
  fs.writeFileSync(path.join(base, 'a', 'file.txt'), 'x');
  assert.equal(sync.push(), false);
  assert.ok(messages.length >= 1);
  assert.ok(!messages.join(' ').includes('secret-token'));
  fs.rmSync(base, { recursive: true, force: true });
});
