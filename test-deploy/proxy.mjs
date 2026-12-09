// A small sign-in front door for the TESTING deployment only (see README.md in this folder).
// It asks every visitor for a name and password (HTTP Basic), then passes the request on to the wiki with the person's email in a header.
// The wiki's own "trusted sign-in header" mode (TRUSTED_EMAIL_HEADER) does the rest. Whatever header a visitor sends themselves is thrown away.

import http from 'node:http';
import crypto from 'node:crypto';

// "email:password,email:password" -> Map(email -> password). The email is everything before the first colon.
export function parseUsers(text) {
  const users = new Map();
  String(text || '').split(',').forEach((entry) => {
    const at = entry.indexOf(':');
    if (at < 1) { return; }
    const email = entry.slice(0, at).trim().toLowerCase();
    const password = entry.slice(at + 1);
    if (email && password) { users.set(email, password); }
  });
  return users;
}

function digest(text) { return crypto.createHash('sha256').update(String(text)).digest(); }
function sameText(a, b) { return crypto.timingSafeEqual(digest(a), digest(b)); }

export function createProxy({ users, header, target, realm = 'Wiki test', maxFailures = 20, failureWindowMs = 10 * 60 * 1000 }) {
  const failures = new Map();   // ip -> [timestamps]: slows down guessing

  function tooManyFailures(ip, now) {
    const recent = (failures.get(ip) || []).filter((at) => now - at < failureWindowMs);
    failures.set(ip, recent);
    return recent.length >= maxFailures;
  }

  function whoIs(request) {
    const raw = String(request.headers.authorization || '');
    if (!/^basic /i.test(raw)) { return ''; }
    let decoded = '';
    try { decoded = Buffer.from(raw.slice(6).trim(), 'base64').toString('utf8'); } catch (error) { return ''; }
    const at = decoded.indexOf(':');
    if (at < 1) { return ''; }
    const email = decoded.slice(0, at).trim().toLowerCase();
    const password = decoded.slice(at + 1);
    return users.has(email) && sameText(users.get(email), password) ? email : '';
  }

  return http.createServer((request, response) => {
    if (request.url === '/__health') { response.writeHead(200, { 'Content-Type': 'text/plain' }); response.end('ok'); return; }

    // Sign out. Browsers remember a Basic sign-in, so the page sends a deliberately wrong one to make the browser forget the real one.
    if (request.url === '/__signout-reset') {
      response.writeHead(401, { 'WWW-Authenticate': 'Basic realm="' + realm + '", charset="UTF-8"', 'Content-Type': 'text/plain' });
      response.end('signed out');
      return;
    }
    if (request.url === '/__signout') {
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      response.end('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Signed out</title>'
        + '<body style="font-family:system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem">'
        + '<h1>You are signed out</h1><p>Close this window, or <a href="/">sign in again</a>.</p>'
        + '<script>fetch("/__signout-reset",{headers:{Authorization:"Basic "+btoa("signed-out:signed-out")}}).catch(function(){});</script>');
      return;
    }

    const ip = request.socket.remoteAddress || '';
    const now = Date.now();
    if (tooManyFailures(ip, now)) { response.writeHead(429, { 'Content-Type': 'text/plain' }); response.end('Too many wrong passwords. Try again in a few minutes.'); return; }

    const email = whoIs(request);
    if (!email) {
      failures.get(ip) ? failures.get(ip).push(now) : failures.set(ip, [now]);
      response.writeHead(401, { 'WWW-Authenticate': 'Basic realm="' + realm + '", charset="UTF-8"', 'Content-Type': 'text/plain' });
      response.end('Sign in to use the wiki test.');
      return;
    }

    const headers = Object.assign({}, request.headers);
    delete headers.authorization;                 // the password goes no further than this door
    delete headers[header.toLowerCase()];         // a visitor can never choose who they are
    headers[header.toLowerCase()] = email;
    headers['x-forwarded-for'] = ip;
    const upstream = http.request({ host: target.host, port: target.port, method: request.method, path: request.url, headers }, (reply) => {
      response.writeHead(reply.statusCode, reply.headers);
      reply.pipe(response);
    });
    upstream.on('error', () => {
      if (!response.headersSent) { response.writeHead(502, { 'Content-Type': 'text/plain' }); }
      response.end('The wiki is starting up or has stopped. Try again in a moment.');
    });
    request.pipe(upstream);
  });
}
