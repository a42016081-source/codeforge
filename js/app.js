/* ============================================================
   CodeForge — original logic preserved
   IDs, API calls, polling, tasks, resume/stop, ZIP viewer,
   key pool, password change — all intact.
   ============================================================ */
const API = (window.CODEFORGE_API || 'https://codeforge.vijayankush502.workers.dev').replace(/\/$/, '');

const AG = [
  ['architect', '🧠', 'Architect', 'Plan aur file list banata hai'],
  ['coder', '💻', 'Coder', 'Logic, backend aur tests'],
  ['ui', '🎨', 'UI Designer', 'Screens, CSS aur README'],
  ['tester', '🧪', 'Tester', 'Check karta aur errors theek karta hai'],
  ['reviewer', '📦', 'Packer', 'Final review aur ZIP']
];

const STATE = {
  queued: '⏳ line me',
  running: '⚙️ chal raha hai',
  done: '✅ ho gaya',
  failed: '❌ fail',
  cancelled: '⏹ roka gaya'
};

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}[c]));

/* webgl.js should provide HOLO. Fallback keeps old logic alive. */
const HOLO = window.HOLO || {
  set() {},
  busy() {},
  start() {},
  stop() {}
};

/* ====================== APP ====================== */
let TOK = sessionStorage.getItem('cf_tok') || '';
let timer = 0;
let chat = '';
let tasks = [];
let busyNow = false;

const rootOf = t => {
  const seen = new Set();
  while (t.parent && !seen.has(t.id)) {
    seen.add(t.id);
    const p = tasks.find(x => x.id === t.parent);
    if (!p) break;
    t = p;
  }
  return t.id;
};

const thread = id => tasks.filter(t => rootOf(t) === id).sort((a, b) => a.t - b.t);

const AGN = {
  architect: 'Architect',
  coder: 'Coder',
  ui: 'UI',
  tester: 'Tester',
  reviewer: 'Reviewer'
};

const kf = n => n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'k' : String(n);

function tokLine(t) {
  if (!t.tok) return '';
  let by = {};
  try { by = JSON.parse(t.split || '{}'); } catch (e) {}

  const parts = Object.entries(by)
    .filter(([, v]) => v > 0)
    .map(([k, v]) => `${AGN[k] || k} ${kf(v)}`)
    .join(' · ');

  return `\n⚡ ${t.tok.toLocaleString()} tokens${t.mode === 'quick' ? ' (quick)' : ''}${parts ? '\n' + parts : ''}`;
}

function render() {
  const chats = new Map();
  tasks.forEach(t => {
    const r = rootOf(t);
    if (!chats.has(r)) chats.set(r, thread(r));
  });

  $('recents').innerHTML = [...chats].map(([id, list]) =>
    `<div class="chat ${id === chat ? 'on' : ''}" data-chat="${esc(id)}" role="button" tabindex="0">
      <span>${esc(list[0].prompt.slice(0, 45))}</span>
      <span>${
        list.some(t => t.state === 'running' || t.state === 'queued')
          ? '⏳'
          : `<button class="sm stop x" data-delchat="${esc(id)}" aria-label="Chat hatao">✕</button>`
      }</span>
    </div>`
  ).join('') || '<div class="mu">Abhi koi chat nahi.</div>';

  const list = chat ? thread(chat) : [];
  $('th').textContent = list.length ? list[0].prompt.slice(0, 34) : 'Naya chat';
  $('run').textContent = list.length ? 'Bhejo' : 'Banao';

  const box = $('jobs');

  const html = list.map(t =>
    `<div class="msg me">${esc(t.prompt)}</div>
     <div class="msg ai">
       <span class="st ${esc(t.state)}">${esc(STATE[t.state] || t.state)}</span>
       ${esc(t.note || '')}${esc(tokLine(t))}
       ${
         t.state === 'queued' || t.state === 'running'
           ? `<br><button class="sm stop" data-stop="${esc(t.id)}">⏹ Roko</button>`
           : ''
       }
       ${
         t.state === 'failed' || t.state === 'cancelled'
           ? `<br><button class="sm go" data-resume="${esc(t.id)}">▶ Dobara chalao</button>`
           : ''
       }
       ${
         t.file
           ? `<br><button class="sm" data-view="${esc(t.id)}" data-name="${esc(t.file)}">👁 Files dekho</button>
              <button class="sm go" data-id="${esc(t.id)}" data-name="${esc(t.file)}">⬇ Download ZIP</button>`
           : ''
       }
     </div>`
  ).join('');

  if (box.dataset.html !== html) {
    box.dataset.html = html;
    box.innerHTML = html;
    box.scrollTop = box.scrollHeight;
  }
}

function open_(id) {
  chat = id;
  render();
  if (window.CFUI && window.CFUI.focusPanel) {
    window.CFUI.focusPanel('chat');
  }
}

$('new').onclick = () => {
  open_('');
  $('prompt').focus();
};

$('recents').onclick = async e => {
  const dc = e.target.dataset.delchat;
  if (dc) {
    if (confirm('Ye chat aur uski ZIPs hamesha ke liye hatayein?')) {
      try {
        await call('/api/delete', 'POST', { ids: thread(dc).map(t => t.id) });
        if (chat === dc) open_('');
        tick();
      } catch (x) {
        alert(x.message);
      }
    }
    return;
  }
  const c = e.target.closest('[data-chat]');
  if (c) open_(c.dataset.chat);
};

$('recents').onkeydown = e => {
  if (e.key === 'Enter') e.target.click();
};

async function call(path, method = 'GET', body) {
  const r = await fetch(API + path, {
    method,
    headers: {
      'content-type': 'application/json',
      authorization: 'Bearer ' + TOK
    },
    body: body ? JSON.stringify(body) : undefined
  });

  if (r.status === 401) {
    logout();
    throw new Error('auth');
  }

  const d = await r.json();
  if (!r.ok) throw new Error(d.error || r.status);
  return d;
}

$('lf').onsubmit = async e => {
  e.preventDefault();
  $('lerr').textContent = '';

  try {
    const r = await fetch(API + '/api/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password: $('pw').value })
    });

    const d = await r.json();

    if (!d.token) {
      $('lerr').textContent = d.error || 'Login fail';
      window.CFSound && window.CFSound.play('err');
      return;
    }

    TOK = d.token;
    sessionStorage.setItem('cf_tok', TOK);
    $('pw').value = '';
    window.CFSound && window.CFSound.play('ok');
    enter();
  } catch (e) {
    $('lerr').textContent = 'Server se connect nahi ho paya.';
    window.CFSound && window.CFSound.play('err');
  }
};

function logout() {
  sessionStorage.removeItem('cf_tok');
  TOK = '';
  clearTimeout(timer);
  HOLO.stop();
  $('app').classList.add('hide');
  $('login').classList.remove('hide');
}

$('out').onclick = logout;

function enter() {
  $('login').classList.add('hide');
  $('app').classList.remove('hide');
  build();
  HOLO.start();
  tick();
  schedule();
}

/* kaam chal raha ho to 3s, khali ho to 12s, tab chhupa ho to poll band */
function schedule() {
  clearTimeout(timer);
  if (!TOK) return;
  timer = setTimeout(async () => {
    if (!document.hidden) await tick();
    schedule();
  }, busyNow ? 3000 : 12000);
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && TOK) {
    tick();
    schedule();
  }
});

setInterval(() => {
  if (!document.hidden) {
    $('clk').textContent = new Date().toLocaleTimeString([], { hour12: false });
  }
}, 1000);

function build() {
  $('lanes').innerHTML = AG.map(a =>
    `<div class="lane" id="a_${a[0]}">
      <div class="av">${a[1]}</div>
      <div>
        <b>${a[2]}</b><span class="tag"></span>
        <div class="m">${a[3]}</div>
        <div class="bar hide"><i style="width:0"></i></div>
      </div>
    </div>`
  ).join('');
}

$('run').onclick = async () => {
  const prompt = $('prompt').value.trim();
  if (!prompt) return;

  const done = chat ? thread(chat).filter(t => t.state === 'done') : [];
  const busy = chat && thread(chat).some(t => t.state === 'queued' || t.state === 'running');

  if (busy) {
    alert('Pehla kaam khatam hone do.');
    return;
  }

  $('run').disabled = true;

  try {
    const r = await call('/api/tasks', 'POST', {
      prompt,
      parent: done.length ? done[done.length - 1].id : '',
      mode: $('qk').checked ? 'quick' : '',
      budget: +$('bd').value || 0
    });

    $('prompt').value = '';
    if (!done.length) chat = r.id;

    window.CFSound && window.CFSound.play('send');
    await tick();
    schedule();
  } catch (e) {
    window.CFSound && window.CFSound.play('err');
    alert(e.message);
  }

  $('run').disabled = false;
};

$('pf').onsubmit = async e => {
  e.preventDefault();
  const m = $('pmsg');

  if ($('pn').value !== $('pc').value) {
    m.textContent = 'Naye password match nahi karte.';
    window.CFSound && window.CFSound.play('err');
    return;
  }

  try {
    const d = await call('/api/password', 'POST', {
      old: $('po').value,
      next: $('pn').value
    });

    TOK = d.token;
    sessionStorage.setItem('cf_tok', TOK);
    $('pf').reset();
    m.textContent = 'Password badal gaya ✓';
    window.CFSound && window.CFSound.play('ok');
  } catch (err) {
    m.textContent = err.message;
    window.CFSound && window.CFSound.play('err');
  }
};

$('kadd').onclick = async () => {
  if (!$('kk').value.trim()) return;

  try {
    await call('/api/keys', 'POST', {
      label: $('kl').value,
      key: $('kk').value,
      limit: +$('kn').value
    });

    $('kk').value = '';
    $('kl').value = '';
    window.CFSound && window.CFSound.play('ok');
    tick();
  } catch (e) {
    window.CFSound && window.CFSound.play('err');
    alert(e.message);
  }
};

async function download(id, name) {
  try {
    const { data } = await call('/api/download/' + id);
    const url = URL.createObjectURL(
      new Blob(
        [Uint8Array.from(atob(data), c => c.charCodeAt(0))],
        { type: 'application/zip' }
      )
    );

    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  } catch (e) {
    alert(e.message);
  }
}

let seenT = 0;
let typeTimer = 0;
let typed = '';

function typeTo(t) {
  if (t === typed) return;
  typed = t;
  clearInterval(typeTimer);

  let i = 0;
  const el = $('now');

  typeTimer = setInterval(() => {
    el.textContent = t.slice(0, ++i);
    if (i >= t.length) clearInterval(typeTimer);
  }, 14);
}

async function tick() {
  let s;
  try {
    s = await call('/api/state');
  } catch (e) {
    return;
  }

  tasks = s.tasks.filter(t => t.state !== 'resumed');

  const running = tasks.find(t => t.state === 'running');
  const job = running || tasks[0];
  const ev = job ? s.events.filter(e => e.job === job.id) : [];
  const lastEv = {};
  ev.forEach(e => { lastEv[e.agent] = e; });
  const cur = ev[ev.length - 1];

  AG.forEach(([id, ic, nm, ds]) => {
    const e = lastEv[id];

    const st = !e
      ? 'idle'
      : e.status === 'err'
        ? 'err'
        : e.status === 'run'
          ? (running ? (cur.agent === id ? 'run' : 'wait') : 'done')
          : 'done';

    const show = st === 'run' && e.pct != null;
    HOLO.set(id, st, show ? e.pct : null);

    const l = $('a_' + id);
    if (!l) return;

    l.className = 'lane ' + st;
    l.querySelector('.tag').textContent = {
      run: 'kaam kar raha hai',
      wait: 'agli baari ka intezaar',
      err: 'error',
      done: 'ho gaya',
      idle: 'idle'
    }[st];

    l.querySelector('.m').textContent = e ? e.msg : ds;

    const b = l.querySelector('.bar');
    b.classList.toggle('hide', !show);
    if (show) b.firstChild.style.width = e.pct + '%';
  });

  const nowBusy = !!(running || tasks.some(t => t.state === 'queued'));
  HOLO.busy(!!running);

  if (nowBusy !== busyNow) {
    busyNow = nowBusy;
    schedule();
  }

  /* system state for CSS + aurora */
  const sys = running ? 'busy' : (cur && cur.status === 'err' ? 'error' : 'idle');
  if (document.body.dataset.sys !== sys) document.body.dataset.sys = sys;

  typeTo(
    running
      ? (cur ? `${AG.find(a => a[0] === cur.agent)?.[2] || cur.agent} → ${cur.msg}` : 'Shuru ho raha hai...')
      : cur
        ? `Last: ${cur.msg}`
        : 'Agents taiyar hain.'
  );

  const f = $('feed');
  const atEnd = f.scrollTop + f.clientHeight >= f.scrollHeight - 40;
  const top = s.events.length ? s.events[s.events.length - 1].t : 0;

  if (top !== seenT || !f.children.length) {
    const first = !seenT;

    f.innerHTML = s.events.map(e =>
      `<div class="${e.status === 'ok' ? 'ok' : e.status === 'err' ? 'er' : 'ru'}${!first && e.t > seenT ? ' new' : ''}">
        ${esc(new Date(e.t).toLocaleTimeString())} ${esc(e.agent)}: ${esc(e.msg)}
      </div>`
    ).join('') || '<div class="mu">Abhi koi activity nahi.</div>';

    seenT = top;
    if (atEnd || first) f.scrollTop = f.scrollHeight;
  }

  const kc = s.keys.find(k => !k.dead && k.used < k.limit);

  $('keys').innerHTML = s.keys.map(k =>
    `<div class="key ${kc && kc.id === k.id ? 'cur' : ''} ${k.dead || k.used >= k.limit ? 'dead' : ''}">
      <div>
        <b>${esc(k.label)} …${esc(k.tail)}</b>
        ${k.id.startsWith('env_') ? '' : `<button class="sm" data-del="${esc(k.id)}">Hatao</button>`}
      </div>
      <div class="bar"><i style="width:${Math.min(100, k.used / k.limit * 100)}%"></i></div>
      <div>
        <span>${k.used.toLocaleString()} / ${k.limit.toLocaleString()}</span>
        <span class="mu">${
          kc && kc.id === k.id
            ? 'chal rahi hai'
            : k.dead || k.used >= k.limit
              ? 'khatam'
              : 'line me'
        }</span>
      </div>
    </div>`
  ).join('') || '<div class="mu">Koi key nahi. Neeche jodo.</div>';

  const tot = s.keys.reduce((a, k) => a + k.limit, 0);
  const used = s.keys.reduce((a, k) => a + k.used, 0);

  $('mt').textContent = `Tokens: ${Math.max(0, tot - used).toLocaleString()} bache`;
  $('mb').style.width = Math.min(100, tot ? used / tot * 100 : 0) + '%';

  render();
}

$('keys').onclick = async e => {
  const id = e.target.dataset.del;
  if (id && confirm('Key hatayein?')) {
    await call('/api/keys/' + id, 'DELETE');
    tick();
  }
};

$('jobs').onclick = async e => {
  const d = e.target.dataset;

  if (d.id) download(d.id, d.name);
  if (d.view) viewFiles(d.view, d.name);

  if (d.resume) {
    try {
      const r = await call('/api/resume', 'POST', { id: d.resume });
      await tick();
      const nt = tasks.find(t => t.id === r.id);
      if (nt) chat = rootOf(nt);
      render();
      schedule();
    } catch (x) {
      alert(x.message);
    }
  }

  if (d.stop && confirm('Ye kaam roka jaye? (tokens bachenge)')) {
    try {
      await call('/api/cancel', 'POST', { id: d.stop });
      tick();
    } catch (x) {
      alert(x.message);
    }
  }
};

/* ====== ZIP ke andar ki files dekhna (download kiye bina) ====== */
async function readZip(buf) {
  const dv = new DataView(buf);
  const u8 = new Uint8Array(buf);
  const td = new TextDecoder();

  let e = u8.length - 22;
  while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('ZIP padh nahi paya');

  const n = dv.getUint16(e + 10, true);
  let p = dv.getUint32(e + 16, true);
  const out = [];

  for (let i = 0; i < n; i++) {
    const method = dv.getUint16(p + 10, true);
    const csz = dv.getUint32(p + 20, true);
    const nl = dv.getUint16(p + 28, true);
    const el = dv.getUint16(p + 30, true);
    const cl = dv.getUint16(p + 32, true);
    const off = dv.getUint32(p + 42, true);

    const name = td.decode(u8.subarray(p + 46, p + 46 + nl));
    p += 46 + nl + el + cl;

    if (name.endsWith('/')) continue;

    out.push({
      name,
      get: async () => {
        const s = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true);
        const data = u8.subarray(s, s + csz);

        if (method === 0) return td.decode(data);

        const r = new Response(
          new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
        );
        return td.decode(await r.arrayBuffer());
      }
    });
  }

  return out;
}

async function viewFiles(id, name) {
  const vw = $('vw');
  vw.classList.remove('hide');
  $('vt').textContent = name || 'Files';
  $('vl').textContent = 'Khul raha hai...';
  $('vc').textContent = '';

  try {
    const { data } = await call('/api/download/' + id);
    const files = await readZip(
      Uint8Array.from(atob(data), c => c.charCodeAt(0)).buffer
    );

    $('vl').innerHTML = '';

    files.forEach((f, i) => {
      const b = document.createElement('button');
      b.className = 'sm';
      b.textContent = f.name.split('/').slice(1).join('/') || f.name;

      b.onclick = async () => {
        [...$('vl').children].forEach(x => x.classList.remove('on'));
        b.classList.add('on');

        const t = await f.get();
        $('vc').textContent = t.length > 60000
          ? t.slice(0, 60000) + '\n...(aage ka ZIP me dekho)'
          : t;
      };

      $('vl').appendChild(b);
      if (i === 0) b.click();
    });
  } catch (e) {
    $('vl').textContent = '';
    $('vc').textContent =
      'Nahi khul paya: ' + (e.message || e) +
      ' (bada ZIP VPS ke projects/ folder me hai)';
  }
}

$('vx').onclick = () => $('vw').classList.add('hide');

if (TOK) enter();
