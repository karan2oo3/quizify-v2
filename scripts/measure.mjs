// Measures the deployed build: request latency, leaderboard push latency and a small read load test.
// Usage: node scripts/measure.mjs [webUrl] [apiUrl]
// Creates one throwaway @example.com account and deletes it at the end.
import { io } from 'socket.io-client';

const web = process.argv[2] ?? 'https://quizify-v2.vercel.app';
const api = process.argv[3] ?? 'https://quizify-api-0y11.onrender.com';

const pct = (xs, p) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
};
const summary = (xs) =>
  `n=${xs.length} p50=${pct(xs, 50).toFixed(0)}ms p95=${pct(xs, 95).toFixed(0)}ms max=${Math.max(...xs).toFixed(0)}ms`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function timed(url, init) {
  const t = performance.now();
  const r = await fetch(url, init);
  await r.arrayBuffer();
  return { ms: performance.now() - t, status: r.status };
}

// 1. Wake the API (Render free plan sleeps) and record how long that took.
const wake = await timed(`${web}/health`);
console.log(`wake: ${wake.status} in ${wake.ms.toFixed(0)}ms`);

// 2. Sequential latency, warm.
for (const [name, url] of [
  ['health via Vercel', `${web}/health`],
  ['health direct to Render', `${api}/health`],
  ['leaderboard via Vercel', `${web}/api/leaderboard`],
]) {
  const xs = [];
  for (let i = 0; i < 50; i++) {
    const { ms, status } = await timed(url);
    if (status !== 200) throw new Error(`${name}: ${status}`);
    xs.push(ms);
  }
  console.log(`${name}: ${summary(xs)}`);
}

// 3. Push latency: finish request sent -> leaderboard:update with this player received.
let cookie = '';
async function call(path, body, method = 'POST') {
  const r = await fetch(web + path, {
    method,
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify(body),
  });
  const set = r.headers.getSetCookie();
  if (set.length) cookie = set.map((c) => c.split(';')[0]).join('; ');
  return { status: r.status, body: await r.json().catch(() => null) };
}
const email = `measure-${Date.now()}@example.com`;
const password = `measure-${Math.random().toString(36).slice(2)}-pass`;
const reg = await call('/api/auth/register', { email, password, displayName: 'Measure run' });
if (reg.status !== 201 && reg.status !== 200) throw new Error(`register: ${reg.status}`);
const me = reg.body.user.id;

const socket = io(api, { transports: ['websocket'] });
await new Promise((resolve, reject) => {
  socket.once('connect', resolve);
  socket.once('connect_error', reject);
});
try {
  const push = [];
  const response = [];
  for (let i = 0; i < 10; i++) {
    const start = await call('/api/attempts', { categoryId: null, difficulty: null });
    if (start.status !== 201 && start.status !== 200) throw new Error(`start: ${start.status}`);
    const { attempt } = start.body;
    const got = new Promise((resolve) => {
      const on = (u) => {
        if (u.entries.some((e) => e.userId === me)) {
          socket.off('leaderboard:update', on);
          resolve(performance.now());
        }
      };
      socket.on('leaderboard:update', on);
    });
    const t = performance.now();
    const fin = await call(`/api/attempts/${attempt.id}/finish`, {
      answers: attempt.questions.map((q) => q.choices[0]),
    });
    response.push(performance.now() - t);
    if (fin.status !== 200) throw new Error(`finish: ${fin.status}`);
    // A zero score leaves the player off the top ten, so no push names them.
    const arrived = await Promise.race([got, sleep(5000).then(() => null)]);
    if (arrived !== null) push.push(arrived - t);
  }
  console.log(`finish response: ${summary(response)}`);
  console.log(
    push.length ? `push received: ${summary(push)}` : 'push received: none (not in top ten)',
  );
} finally {
  socket.close();
  const del = await call('/api/me', { password }, 'DELETE');
  console.log(`cleanup: delete account ${del.status}`);
}

// 4. Load: C concurrent clients reading the leaderboard for D seconds.
const C = 10;
const D = 20_000;
const xs = [];
let errors = 0;
const until = performance.now() + D;
await Promise.all(
  Array.from({ length: C }, async () => {
    while (performance.now() < until) {
      const { ms, status } = await timed(`${web}/api/leaderboard`).catch(() => ({
        ms: 0,
        status: 0,
      }));
      if (status === 200) xs.push(ms);
      else errors++;
    }
  }),
);
console.log(
  `load ${C} clients x ${D / 1000}s on leaderboard: ${(xs.length / (D / 1000)).toFixed(1)} req/s, ${summary(xs)}, errors=${errors}`,
);
