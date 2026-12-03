window.DM = window.DM || {};

(function () {
  // ---------- small helpers ----------
  DM.$ = (sel, root = document) => root.querySelector(sel);
  DM.$$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  DM.esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  DM.clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // Normalise a place name for matching: strip accents, lower-case,
  // punctuation -> space. Keeps Hangul syllables intact.
  DM.normName = (s) => String(s ?? '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '').normalize('NFC')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9가-힣]+/g, ' ')
    .trim()
    .replace(/^the /, '');

  DM.levenshtein = (a, b) => {
    if (a === b) return 0;
    const m = a.length, n = b.length;
    if (!m) return n; if (!n) return m;
    let prev = new Array(n + 1), cur = new Array(n + 1);
    for (let j = 0; j <= n; j++) prev[j] = j;
    for (let i = 1; i <= m; i++) {
      cur[0] = i;
      for (let j = 1; j <= n; j++) {
        const c = a[i - 1] === b[j - 1] ? 0 : 1;
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + c);
      }
      [prev, cur] = [cur, prev];
    }
    return prev[n];
  };

  // ---------- colours ----------
  // 7 rainbow hues (red → violet) + extras for datasets with more diseases.
  DM.RAINBOW = ['#E53935', '#FB8C00', '#FDD835', '#43A047', '#1E88E5', '#3949AB', '#8E24AA'];
  DM.EXTRA_COLORS = ['#D81B60', '#00897B', '#6D4C41', '#546E7A', '#C0CA33', '#00ACC1', '#5E35B1', '#F4511E'];

  // era: 0 = light (old), 1 = medium, 2 = dark (recent)
  DM.shade = (base, era) => {
    if (era === 0) return d3.interpolateLab(base, '#ffffff')(0.58);
    if (era === 2) return d3.interpolateLab(base, '#000000')(0.38);
    return d3.color(base).formatHex();
  };
  DM.strokeFor = (fill) => d3.interpolateLab(fill, '#000000')(0.45);

  // ---------- persistence ----------
  const LS = 'dm.';
  DM.store = {
    get(key, fallback) {
      try { const v = localStorage.getItem(LS + key); return v == null ? fallback : JSON.parse(v); }
      catch { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem(LS + key, JSON.stringify(value)); return true; }
      catch (e) { console.warn('store.set failed', key, e); return false; }
    },
    del(key) { try { localStorage.removeItem(LS + key); } catch { /* ignore */ } },
  };

  // IndexedDB for big things (custom map images). Falls back to localStorage.
  let dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise((resolve) => {
      setTimeout(() => resolve(null), 3000); // some file:// contexts never answer
      try {
        const req = indexedDB.open('disease-map', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('maps', { keyPath: 'id' });
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch { resolve(null); }
    });
    return dbp;
  }
  DM.mapStore = {
    async all() {
      const d = await db();
      if (!d) return DM.store.get('maps', []);
      return new Promise((res) => {
        const r = d.transaction('maps').objectStore('maps').getAll();
        r.onsuccess = () => res(r.result || []);
        r.onerror = () => res([]);
      });
    },
    async put(map) {
      const d = await db();
      if (!d) { const all = DM.store.get('maps', []).filter((m) => m.id !== map.id); all.push(map); return DM.store.set('maps', all); }
      return new Promise((res) => {
        const tx = d.transaction('maps', 'readwrite');
        tx.objectStore('maps').put(map);
        tx.oncomplete = () => res(true);
        tx.onerror = () => res(false);
      });
    },
    async remove(id) {
      const d = await db();
      if (!d) return DM.store.set('maps', DM.store.get('maps', []).filter((m) => m.id !== id));
      return new Promise((res) => {
        const tx = d.transaction('maps', 'readwrite');
        tx.objectStore('maps').delete(id);
        tx.oncomplete = () => res(true);
        tx.onerror = () => res(false);
      });
    },
  };

  // ---------- toast ----------
  DM.toast = (msg, kind = 'info', ms = 3200) => {
    const box = DM.$('#toasts');
    const el = document.createElement('div');
    el.className = 'toast ' + kind;
    el.textContent = msg;
    box.appendChild(el);
    requestAnimationFrame(() => el.classList.add('show'));
    setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 300); }, ms);
  };

  // ---------- saving files (works in Electron, Edge/Chrome, and plain browsers) ----------
  // `make` is a Blob or a function returning one (or a promise of one). In the browser the Save dialog
  // must open right after the click, so it is shown first and the (possibly slow) image is made after.
  DM.saveBlob = async (make, suggestedName, description, mime, ext) => {
    const getBlob = async () => (typeof make === 'function' ? make() : make);
    if (window.desktop && window.desktop.saveFile) {   // Electron: native Save dialog
      const blob = await getBlob();
      return window.desktop.saveFile(suggestedName, description, ext, new Uint8Array(await blob.arrayBuffer()));
    }
    if (window.showSaveFilePicker) {
      let handle = null;
      try {
        handle = await window.showSaveFilePicker({
          suggestedName,
          types: [{ description, accept: { [mime]: ['.' + ext] } }],
        });
      } catch (e) {
        if (e && e.name === 'AbortError') return null;
        console.warn('showSaveFilePicker failed, falling back to download', e);
      }
      if (handle) {
        const blob = await getBlob();
        const w = await handle.createWritable();
        await w.write(blob);
        await w.close();
        return handle.name || suggestedName;
      }
    }
    const blob = await getBlob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = suggestedName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    return suggestedName;
  };

  DM.readFileAs = (file, how) => new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result);
    fr.onerror = () => reject(fr.error);
    if (how === 'dataURL') fr.readAsDataURL(file); else fr.readAsArrayBuffer(file);
  });

  DM.loadImage = (src) => new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('이미지를 불러올 수 없습니다.'));
    img.src = src;
  });

  DM.nextFrame = () => new Promise((r) => setTimeout(r, 0));
})();
