// Run with:  node --test test-deploy/test      (not part of the main project's npm test)
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createProxy, parseUsers } from '../proxy.mjs';

function listen(server) { return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port))); }
const basic = (email, password) => 'Basic ' + Buffer.from(email + ':' + password).toString('base64');

test('users are read from "email:password,email:password" (a password may contain a colon)', () => {
  const users = parseUsers('A@x.com:one,b@x.com:two:parts, bad ,c@x.com:');
  assert.equal(users.get('a@x.com'), 'one');
  assert.equal(users.get('b@x.com'), 'two:parts');
  assert.equal(users.size, 2);
});

test('the door asks for a password, tells the wiki who it is, and ignores a header the visitor made up', async () => {
  let seen = null;
  const upstream = http.createServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => { body += chunk; });
    request.on('end', () => { seen = { headers: request.headers, body, url: request.url }; response.writeHead(200, { 'Content-Type': 'text/plain' }); response.end('hello'); });
  });
  const upstreamPort = await listen(upstream);
  const door = createProxy({ users: parseUsers('Scott@Planetdds.com:secret'), header: 'x-test-user', target: { host: '127.0.0.1', port: upstreamPort } });
  const doorPort = await listen(door);
  const base = 'http://127.0.0.1:' + doorPort;

  assert.equal((await fetch(base + '/__health')).status, 200);                       // the health check needs no password
  assert.equal((await fetch(base + '/api/x')).status, 401);                           // no password
  const wrong = await fetch(base + '/api/x', { headers: { Authorization: basic('scott@planetdds.com', 'nope') } });
  assert.equal(wrong.status, 401);
  assert.match(wrong.headers.get('www-authenticate'), /Basic/);
  assert.equal(seen, null);                                                           // nothing reached the wiki

  const ok = await fetch(base + '/api/x?y=1', { method: 'POST', body: 'payload', headers: { Authorization: basic('scott@planetdds.com', 'secret'), 'X-Test-User': 'micah@planetdds.com' } });
  assert.equal(ok.status, 200);
  assert.equal(await ok.text(), 'hello');
  assert.equal(seen.headers['x-test-user'], 'scott@planetdds.com');                  // who they really are, not what they claimed
  assert.equal(seen.headers.authorization, undefined);                                // the password goes no further
  assert.equal(seen.body, 'payload');
  assert.equal(seen.url, '/api/x?y=1');
  door.close(); upstream.close();
});

test('too many wrong passwords are slowed down', async () => {
  const upstream = http.createServer((request, response) => { response.end('x'); });
  const upstreamPort = await listen(upstream);
  const door = createProxy({ users: parseUsers('a@x.com:pw'), header: 'x-test-user', target: { host: '127.0.0.1', port: upstreamPort }, maxFailures: 3 });
  const base = 'http://127.0.0.1:' + (await listen(door));
  for (let i = 0; i < 3; i += 1) { assert.equal((await fetch(base + '/', { headers: { Authorization: basic('a@x.com', 'bad') } })).status, 401); }
  assert.equal((await fetch(base + '/', { headers: { Authorization: basic('a@x.com', 'pw') } })).status, 429);
  door.close(); upstream.close();
});

test('a wiki that is not running gives a clear message', async () => {
  const door = createProxy({ users: parseUsers('a@x.com:pw'), header: 'x-test-user', target: { host: '127.0.0.1', port: 1 } });
  const base = 'http://127.0.0.1:' + (await listen(door));
  const reply = await fetch(base + '/', { headers: { Authorization: basic('a@x.com', 'pw') } });
  assert.equal(reply.status, 502);
  door.close();
});
