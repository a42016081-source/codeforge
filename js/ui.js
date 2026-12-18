/* ============================================================
   CodeForge 2050 — UI layer:
   command palette, voice, parallax/tilt, timeline,
   counters, decrypt, dock, toasts, low-power
   ============================================================ */
(function () {
  'use strict';

  const $ = id => document.getElementById(id);
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const desktop = window.matchMedia('(min-width: 1050px)');

  const esc = s =>
    String(s ?? '').replace(/[&<>"']/g, c => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[c]));

  let lowPower = localStorage.getItem('cf_lowp') === '1';
  if (lowPower) document.body.classList.add('low-power');

  function isCalm() {
    return lowPower || reduce.matches;
  }

  /* ---------------- toast ---------------- */
  const toastEl = $('toast');
  let toastTimer = 0;

  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.remove('hide');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.add('hide'), 2400);
  }

  /* ---------------- sound toggle ---------------- */
  const sndBtn = $('snd');

  function paintSound() {
    if (!sndBtn) return;
    const m = window.CFSound ? window.CFSound.muted : false;
    sndBtn.setAttribute('aria-pressed', m ? 'true' : 'false');
    sndBtn.textContent = m ? '🔇' : '🔊';
    sndBtn.title = m ? 'Sound on' : 'Sound mute';
  }

  sndBtn && sndBtn.addEventListener('click', () => {
    window.CFSound && window.CFSound.toggle();
    paintSound();
  });
  paintSound();

  /* ---------------- low power ---------------- */
  const lowBtn = $('lowp');

  function paintLow() {
    document.body.classList.toggle('low-power', lowPower);
    if (lowBtn) {
      lowBtn.setAttribute('aria-pressed', lowPower ? 'true' : 'false');
      lowBtn.textContent = lowPower ? '◍' : '◐';
      lowBtn.title = lowPower ? 'Low-power mode on' : 'Low-power mode';
    }
    if (lowPower) {
      document.documentElement.style.setProperty('--px', '0');
      document.documentElement.style.setProperty('--py', '0');
    }
    document.dispatchEvent(new CustomEvent('cf:quality'));
  }

  lowBtn && lowBtn.addEventListener('click', () => {
    lowPower = !lowPower;
    localStorage.setItem('cf_lowp', lowPower ? '1' : '0');
    paintLow();
  });
  paintLow();

  /* ---------------- generic button sounds ---------------- */
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('button, .chat, [role="button"]');
    if (b && window.CFSound) window.CFSound.play('tap');
  }, true);

  /* ---------------- parallax + spotlight + tilt ---------------- */
  let px = 0, py = 0;
  let tpx = 0, tpy = 0;
  let pRaf = 0;
  let tilted = null;

  function stepParallax() {
    pRaf = 0;
    if (isCalm() || !desktop.matches) {
      px = py = tpx = tpy = 0;
      document.documentElement.style.setProperty('--px', '0');
      document.documentElement.style.setProperty('--py', '0');
      return;
    }
    px += (tpx - px) * 0.12;
    py += (tpy - py) * 0.12;
    document.documentElement.style.setProperty('--px', px.toFixed(3));
    document.documentElement.style.setProperty('--py', py.toFixed(3));
    if (Math.abs(tpx - px) > 0.002 || Math.abs(tpy - py) > 0.002) {
      pRaf = requestAnimationFrame(stepParallax);
    }
  }

  function setParallax(x, y) {
    tpx = x;
    tpy = y;
    if (!pRaf) pRaf = requestAnimationFrame(stepParallax);
  }

  window.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch') return;
    const x = (e.clientX / window.innerWidth - 0.5) * 2;
    const y = (e.clientY / window.innerHeight - 0.5) * 2;
    setParallax(x, y);

    const panel = e.target.closest && e.target.closest('.hp');
    if (panel && !isCalm()) {
      const r = panel.getBoundingClientRect();
      panel.style.setProperty('--mx', (e.clientX - r.left) + 'px');
      panel.style.setProperty('--my', (e.clientY - r.top) + 'px');

      if (desktop.matches) {
        if (tilted && tilted !== panel) {
          tilted.style.setProperty('--tilt-x', '0deg');
          tilted.style.setProperty('--tilt-y', '0deg');
        }
        tilted = panel;
        const rx = ((e.clientY - r.top) / r.height - 0.5) * -6;
        const ry = ((e.clientX - r.left) / r.width - 0.5) * 6;
        panel.style.setProperty('--tilt-x', rx.toFixed(2) + 'deg');
        panel.style.setProperty('--tilt-y', ry.toFixed(2) + 'deg');
      }
    } else if (tilted) {
      tilted.style.setProperty('--tilt-x', '0deg');
      tilted.style.setProperty('--tilt-y', '0deg');
      tilted = null;
    }
  }, { passive: true });

  window.addEventListener('deviceorientation', e => {
    if (e.gamma == null) return;
    const x = Math.max(-1, Math.min(1, e.gamma / 30));
    const y = Math.max(-1, Math.min(1, (e.beta - 45) / 30));
    setParallax(x, y);
  }, { passive: true });

  if (reduce.addEventListener) {
    reduce.addEventListener('change', () => {
      if (isCalm()) {
        document.documentElement.style.setProperty('--px', '0');
        document.documentElement.style.setProperty('--py', '0');
      }
    });
  }

  /* ---------------- command palette ---------------- */
  const pal = $('palette');
  const palInput = $('palInput');
  const palList = $('palList');

  let palOpen = false;
  let palItems = [];
  let palIndex = 0;
  let palPrevFocus = null;

  function paletteCommands() {
    const list = [];

    list.push({
      group: 'Task',
      title: 'Naya task likho',
      hint: 'prompt focus',
      run: () => {
        closePal();
        focusPanel('chat');
        const p = $('prompt');
        if (p) {
          p.focus();
          p.scrollIntoView({ block: 'center', behavior: isCalm() ? 'auto' : 'smooth' });
        }
      }
    });

    list.push({
      group: 'Chat',
      title: 'Naya chat',
      hint: 'khali chat',
      run: () => {
        closePal();
        const b = $('new');
        if (b) b.click();
      }
    });

    document.querySelectorAll('#recents .chat').forEach(ch => {
      const label = ch.querySelector('span') ? ch.querySelector('span').textContent : 'Chat';
      list.push({
        group: 'Chat',
        title: 'Chat: ' + label.slice(0, 44),
        hint: 'switch',
        run: () => {
          closePal();
          ch.click();
        }
      });
    });

    list.push({
      group: 'Keys',
      title: 'API key jodo',
      hint: 'key pool',
      run: () => {
        closePal();
        focusPanel('keys');
        const k = $('kk');
        if (k) {
          k.focus();
          k.scrollIntoView({ block: 'center', behavior: isCalm() ? 'auto' : 'smooth' });
        }
      }
    });

    list.push({
      group: 'System',
      title: 'Sound toggle',
      hint: 'mute / unmute',
      run: () => {
        closePal();
        sndBtn && sndBtn.click();
      }
    });

    list.push({
      group: 'System',
      title: 'Low-power mode toggle',
      hint: 'heavy effects off',
      run: () => {
        closePal();
        lowBtn && lowBtn.click();
      }
    });

    list.push({
      group: 'System',
      title: 'Logout',
      hint: 'session band',
      run: () => {
        closePal();
        const b = $('out');
        if (b) b.click();
      }
    });

    return list;
  }

  function renderPal() {
    if (!palList) return;
    const q = (palInput ? palInput.value : '').trim().toLowerCase();
    palItems = paletteCommands().filter(it => {
      if (!q) return true;
      return (it.title + ' ' + it.group + ' ' + (it.hint || '')).toLowerCase().includes(q);
    });

    if (palIndex >= palItems.length) palIndex = Math.max(0, palItems.length - 1);

    let prevGroup = '';
    let html = '';
    palItems.forEach((it, i) => {
      if (it.group !== prevGroup) {
        prevGroup = it.group;
        html += `<div class="pal-group">${esc(it.group)}</div>`;
      }
      html += `<button type="button" class="pal-item ${i === palIndex ? 'on' : ''}" data-i="${i}">
        <span>${esc(it.title)}</span>
        <kbd>${esc(it.hint || '')}</kbd>
      </button>`;
    });

    palList.innerHTML = html || '<div class="pal-empty">Kuch nahi mila.</div>';
  }

  function openPal() {
    if (!pal) return;
    palPrevFocus = document.activeElement;
    palItems = paletteCommands();
    palIndex = 0;
    if (palInput) palInput.value = '';
    renderPal();
    pal.classList.remove('hide');
    palOpen = true;
    window.CFSound && window.CFSound.play('open');
    setTimeout(() => palInput && palInput.focus(), 0);
  }

  function closePal() {
    if (!pal) return;
    pal.classList.add('hide');
    palOpen = false;
    window.CFSound && window.CFSound.play('close');
    if (palPrevFocus && palPrevFocus.focus) {
      try { palPrevFocus.focus(); } catch (e) {}
    }
    palPrevFocus = null;
  }

  const palBtn = $('pal');
  palBtn && palBtn.addEventListener('click', () => {
    palOpen ? closePal() : openPal();
  });

  palInput && palInput.addEventListener('input', () => {
    palIndex = 0;
    renderPal();
  });

  palList && palList.addEventListener('click', e => {
    const btn = e.target.closest && e.target.closest('.pal-item');
    if (!btn) return;
    const i = Number(btn.dataset.i);
    const it = palItems[i];
    if (it) it.run();
  });

  pal && pal.addEventListener('pointerdown', e => {
    if (e.target === pal) closePal();
  });

  window.addEventListener('keydown', e => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      palOpen ? closePal() : openPal();
      return;
    }

    if (!palOpen) {
      if (e.key === 'Escape') {
        const vw = $('vw');
        if (vw && !vw.classList.contains('hide')) {
          const vx = $('vx');
          if (vx) vx.click();
        }
      }
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      closePal();
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (palItems.length) {
        palIndex = (palIndex + 1) % palItems.length;
        renderPal();
      }
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (palItems.length) {
        palIndex = (palIndex - 1 + palItems.length) % palItems.length;
        renderPal();
      }
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      const it = palItems[palIndex];
      if (it) {
        closePal();
        it.run();
      }
    }
  }, true);

  /* ---------------- voice mic ---------------- */
  const mic = $('mic');
  let voiceActive = false;
  let voiceBase = '';

  function paintMic() {
    if (!mic) return;
    mic.classList.toggle('rec', voiceActive);
    mic.setAttribute('aria-pressed', voiceActive ? 'true' : 'false');
  }

  mic && mic.addEventListener('click', () => {
    if (!window.CFVoice || !window.CFVoice.supported) {
      toast('Voice is browser me nahi hai.');
      window.CFSound && window.CFSound.play('err');
      return;
    }

    if (voiceActive) {
      window.CFVoice.stop();
      voiceActive = false;
      paintMic();
      return;
    }

    const p = $('prompt');
    voiceBase = p ? p.value.trim() : '';
    voiceActive = true;
    paintMic();
    window.CFSound && window.CFSound.play('open');

    const started = window.CFVoice.start((text, final) => {
      if (p) {
        p.value = [voiceBase, text].filter(Boolean).join(' ');
        p.dispatchEvent(new Event('input', { bubbles: true }));
      }
      if (final) {
        voiceActive = false;
        paintMic();
        window.CFSound && window.CFSound.play('ok');
      }
    });

    if (!started) {
      voiceActive = false;
      paintMic();
      toast('Mic start nahi ho paya.');
    }
  });

  /* ---------------- timeline ---------------- */
  const timeline = $('timeline');
  const lanes = $('lanes');

  const TL_AGENTS = [
    ['architect', 'Architect'],
    ['coder', 'Coder'],
    ['ui', 'UI'],
    ['tester', 'Tester'],
    ['reviewer', 'Packer']
  ];

  function buildTimeline() {
    if (!timeline) return;
    let html = '';
    TL_AGENTS.forEach(([id, name], i) => {
      if (i) {
        html += `<span class="tl-conn" data-link="${TL_AGENTS[i - 1][0]}:${id}"></span>`;
      }
      html += `<span class="tl-step" data-agent="${id}"><i></i><b>${name}</b></span>`;
    });
    timeline.innerHTML = html;
  }

  function syncTimeline() {
    if (!timeline) return;

    TL_AGENTS.forEach(([id]) => {
      const lane = document.querySelector('#lanes #a_' + id);
      const step = timeline.querySelector(`.tl-step[data-agent="${id}"]`);
      if (!step) return;

      let cls = 'idle';
      if (lane) {
        if (lane.classList.contains('run')) cls = 'run';
        else if (lane.classList.contains('wait')) cls = 'wait';
        else if (lane.classList.contains('done')) cls = 'done';
        else if (lane.classList.contains('err')) cls = 'err';
      }
      step.className = 'tl-step ' + cls;
    });

    timeline.querySelectorAll('.tl-conn').forEach(conn => {
      const parts = (conn.dataset.link || '').split(':');
      const to = parts[1];
      const step = timeline.querySelector(`.tl-step[data-agent="${to}"]`);
      if (!step) return;
      const hot = step.classList.contains('run') || step.classList.contains('wait');
      const done = step.classList.contains('done');
      conn.classList.toggle('hot', hot);
      conn.classList.toggle('done', done);
    });
  }

  buildTimeline();

  if (lanes && window.MutationObserver) {
    new MutationObserver(() => {
      requestAnimationFrame(syncTimeline);
    }).observe(lanes, {
      subtree: true,
      attributes: true,
      attributeFilter: ['class'],
      childList: true
    });
  }

  /* ---------------- token counter ---------------- */
  const mt = $('mt');

  if (mt && window.MutationObserver) {
    let prev = null;
    let animating = false;
    let pending = null;
    let mtObs = null;

    function parseNum(text) {
      const m = String(text || '').match(/\d[\d,]*/);
      if (!m) return null;
      const n = parseInt(m[0].replace(/,/g, ''), 10);
      return isNaN(n) ? null : n;
    }

    function animateTo(from, to, formatText) {
      animating = true;
      const start = performance.now();
      const dur = 420;

      if (mtObs) mtObs.disconnect();

      function step(now) {
        const k = Math.min(1, (now - start) / dur);
        const eased = 1 - Math.pow(1 - k, 3);
        const val = Math.round(from + (to - from) * eased);
        mt.textContent = formatText.replace(/\d[\d,]*/, val.toLocaleString());

        if (k < 1) {
          requestAnimationFrame(step);
        } else {
          prev = to;
          animating = false;
          if (mtObs) {
            mtObs.observe(mt, { childList: true, characterData: true, subtree: true });
          }
          if (pending != null && pending !== to) {
            const p = pending;
            pending = null;
            const text = mt.textContent;
            animateTo(to, p, text);
          }
        }
      }

      requestAnimationFrame(step);
    }

    mtObs = new MutationObserver(() => {
      const target = parseNum(mt.textContent);
      if (target == null) return;
      if (animating) {
        pending = target;
        return;
      }
      if (prev === null || isCalm()) {
        prev = target;
        return;
      }
      if (target !== prev) {
        const fmt = mt.textContent;
        animateTo(prev, target, fmt);
      }
    });

    mtObs.observe(mt, { childList: true, characterData: true, subtree: true });
  }

  /* ---------------- decrypt text ---------------- */
  function scramble(el, text, dur) {
    if (isCalm()) {
      el.textContent = text;
      return;
    }
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%';
    const start = performance.now();

    function step(now) {
      const k = Math.min(1, (now - start) / dur);
      let out = '';
      for (let i = 0; i < text.length; i++) {
        if (text[i] === ' ') {
          out += ' ';
        } else if (i < k * text.length) {
          out += text[i];
        } else {
          out += chars[Math.floor(Math.random() * chars.length)];
        }
      }
      el.textContent = out;
      if (k < 1) requestAnimationFrame(step);
      else el.textContent = text;
    }

    requestAnimationFrame(step);
  }

  document.querySelectorAll('[data-decrypt]').forEach(el => {
    const final = el.textContent;
    scramble(el, final, 700 + Math.random() * 300);
  });

  /* ---------------- mobile dock ---------------- */
  const dock = $('dock');
  const panels = $('panels');

  function panelEl(name) {
    if (!panels) return null;
    return panels.querySelector(`[data-panel="${name}"]`);
  }

  function scrollToPanel(name) {
    if (!panels || desktop.matches) return;
    const el = panelEl(name);
    if (!el) return;
    const target = el.getBoundingClientRect().left - panels.getBoundingClientRect().left + panels.scrollLeft;
    panels.scrollTo({
      left: target,
      behavior: isCalm() ? 'auto' : 'smooth'
    });
  }

  function focusPanel(name) {
    scrollToPanel(name);
  }

  if (dock && panels) {
    const dockBtns = Array.from(dock.querySelectorAll('button[data-panel]'));

    dockBtns.forEach(b => {
      b.addEventListener('click', () => {
        scrollToPanel(b.dataset.panel);
      });
    });

    let scrollRaf = 0;
    panels.addEventListener('scroll', () => {
      if (scrollRaf) return;
      scrollRaf = requestAnimationFrame(() => {
        scrollRaf = 0;
        if (desktop.matches) return;

        const left = panels.scrollLeft;
        let best = 0;
        let bestD = 1e9;

        dockBtns.forEach((b, i) => {
          const el = panelEl(b.dataset.panel);
          if (!el) return;
          const d = Math.abs(el.offsetLeft - left);
          if (d < bestD) {
            bestD = d;
            best = i;
          }
        });

        dockBtns.forEach((b, i) => b.classList.toggle('on', i === best));
      });
    }, { passive: true });

    if (dockBtns[0]) dockBtns[0].classList.add('on');
  }

  /* ---------------- public UI API ---------------- */
  window.CFUI = {
    focusPanel,
    toast
  };

  /* ---------------- initial sync ---------------- */
  requestAnimationFrame(syncTimeline);
})();