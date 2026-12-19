/**
 * Bucket Storage - simulasi penyimpanan cloud untuk institusi pendidikan.
 * UAS Cloud Computing, Universitas Pamulang.
 *
 * Struktur data:
 *   state = { buckets: [{ name, items: [{ type, path, size, date, data? }] }], sel }
 *   type  : 'file' | 'folder'  (path folder diakhiri '/')
 */

/* ===== Berkas contoh & penyimpanan isi file ===== */
const MIME = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
};
const extOf = (n) => (n.split('.').pop() || '').toLowerCase();
function sampleBytes(name) {
  const bin = atob(SAMPLES[name] || '');
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
const sampleBlob = (name) =>
  new Blob([sampleBytes(name)], { type: MIME[extOf(name)] || 'application/octet-stream' });
const sampleSize = (name) => sampleBytes(name).length;

// Isi file disimpan di IndexedDB (cadangan: memori) agar file besar tidak rusak.
const blobMem = new Map();
const blobStore = {
  db: null,
  ready: null,
  open() {
    if (!this.ready) {
      this.ready = new Promise((res) => {
        try {
          const r = indexedDB.open('bucket-storage-files', 1);
          r.onupgradeneeded = () => r.result.createObjectStore('files');
          r.onsuccess = () => {
            this.db = r.result;
            res();
          };
          r.onerror = () => res();
        } catch (e) {
          res();
        }
      });
    }
    return this.ready;
  },
  async put(id, blob) {
    blobMem.set(id, blob);
    await this.open();
    if (!this.db) return;
    await new Promise((res) => {
      const tx = this.db.transaction('files', 'readwrite');
      tx.objectStore('files').put(blob, id);
      tx.oncomplete = tx.onerror = tx.onabort = () => res();
    });
  },
  async get(id) {
    if (blobMem.has(id)) return blobMem.get(id);
    await this.open();
    if (!this.db) return null;
    return new Promise((res) => {
      const rq = this.db.transaction('files').objectStore('files').get(id);
      rq.onsuccess = () => res(rq.result || null);
      rq.onerror = () => res(null);
    });
  },
  async del(id) {
    blobMem.delete(id);
    await this.open();
    if (this.db) this.db.transaction('files', 'readwrite').objectStore('files').delete(id);
  },
};
const dropBlobs = (items) => items.forEach((i) => i.id && blobStore.del(i.id));

/* ===== Konfigurasi & data awal ===== */
const KEY = 'bucket-storage-v1';
const ALLOWED = ['pdf', 'docx', 'xlsx', 'jpg', 'jpeg'];
const seedFiles = (arr) =>
  arr.map(([p]) => ({
    type: 'file',
    path: p,
    size: sampleSize(p.split('/').pop()),
    date: Date.now() - Math.random() * 6e8,
  }));
const seedDirs = (arr) =>
  arr.map((d) => ({ type: 'folder', path: d + '/', size: 0, date: Date.now() - 7e8 }));
function seed() {
  return [
    {
      name: 'bucket-akademik',
      items: [
        ...seedDirs(['Data_Mahasiswa', 'Data_Nilai', 'Kartu_Rencana_Studi', 'Transkrip_Nilai']),
        ...seedFiles([
          ['Data_Mahasiswa/data-mahasiswa-2026.xlsx', 48200],
          ['Data_Nilai/nilai-semester-ganjil.xlsx', 73100],
          ['Kartu_Rencana_Studi/krs-semester-5.pdf', 152000],
          ['Transkrip_Nilai/transkrip-nilai.pdf', 210400],
        ]),
      ],
    },
    {
      name: 'bucket-dosen',
      items: [
        ...seedDirs(['Data_Dosen', 'RPS', 'Materi_Pengajaran']),
        ...seedFiles([
          ['Data_Dosen/data-dosen.xlsx', 35800],
          ['RPS/rps-cloud-computing.docx', 96500],
          ['Materi_Pengajaran/pengantar-cloud.pdf', 840000],
        ]),
      ],
    },
    {
      name: 'bucket-materi',
      items: [
        ...seedDirs(['Cloud_Computing', 'Basis_Data', 'Jaringan_Komputer']),
        ...seedFiles([
          ['Cloud_Computing/modul-cloud-computing.pdf', 1250000],
          ['Basis_Data/modul-basis-data.pdf', 920000],
          ['Jaringan_Komputer/modul-jaringan.docx', 310000],
        ]),
      ],
    },
    {
      name: 'bucket-administrasi',
      items: [
        ...seedDirs(['Surat_Masuk', 'Surat_Keluar', 'Laporan_Keuangan']),
        ...seedFiles([
          ['Surat_Masuk/surat-undangan-rapat.pdf', 88000],
          ['Surat_Keluar/surat-tugas-dosen.docx', 54000],
          ['Laporan_Keuangan/laporan-keuangan-2026.xlsx', 129000],
        ]),
      ],
    },
    {
      name: 'bucket-arsip',
      items: [
        ...seedDirs(['Arsip_2024', 'Arsip_2025', 'Arsip_Alumni']),
        ...seedFiles([
          ['Arsip_2024/foto-wisuda-2024.jpg', 2400000],
          ['Arsip_2025/arsip-nilai-2025.pdf', 560000],
          ['Arsip_Alumni/data-alumni.xlsx', 99000],
        ]),
      ],
    },
  ];
}
/* ===== State aplikasi ===== */
let S;
try {
  S = JSON.parse(localStorage.getItem(KEY));
} catch (e) {
  S = null;
}
if (!S || !S.buckets) S = { buckets: seed(), sel: 'bucket-akademik' };
// Perbarui ukuran file bawaan (tanpa id) bila isi data dummy berubah.
S.buckets.forEach((b) =>
  b.items.forEach((i) => {
    const n = i.path.split('/').pop();
    if (i.type === 'file' && !i.id && SAMPLES[n]) i.size = sampleSize(n);
  }),
);
let cur = '',
  q = '';
/* ===== Fungsi bantu ===== */
const $ = (id) => document.getElementById(id);
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(S));
  } catch (e) {}
}
const B = () => S.buckets.find((b) => b.name === S.sel);
const split = (p) => {
  const t = p.endsWith('/') ? p.slice(0, -1) : p,
    i = t.lastIndexOf('/');
  return { parent: i < 0 ? '' : t.slice(0, i + 1), name: t.slice(i + 1) };
};
const ext = (n) => (n.split('.').pop() || '').toLowerCase();
const fmt = (n) =>
  n < 1024
    ? n + ' B'
    : n < 1048576
      ? (n / 1024).toFixed(1) + ' KB'
      : (n / 1048576).toFixed(1) + ' MB';
const files = (b) => b.items.filter((i) => i.type === 'file');
const esc = (s) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
let tt;
function toast(m) {
  const t = $('toast');
  t.textContent = m;
  t.classList.add('on');
  clearTimeout(tt);
  tt = setTimeout(() => t.classList.remove('on'), 2400);
}

/* ===== Render tampilan ===== */
const FUNGSI = {
  'bucket-akademik': 'Penyimpanan data mahasiswa',
  'bucket-dosen': 'Penyimpanan data dosen',
  'bucket-materi': 'Penyimpanan materi perkuliahan',
  'bucket-administrasi': 'Dokumen administrasi',
  'bucket-arsip': 'Penyimpanan arsip akademik',
};
const BUCKET_ICON =
  '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8c0-2 3.6-3 8-3s8 1 8 3-3.6 3-8 3-8-1-8-3z"/><path d="M4 8l1.6 10c.2 1.3 3 2 6.4 2s6.2-.7 6.4-2L20 8"/></svg>';
function renderSide() {
  $('blist').innerHTML = S.buckets
    .map(
      (b, i) =>
        `<li><button class="bk" title="${b.name}" style="--c:var(--c${i % 5})" data-b="${b.name}" aria-current="${b.name === S.sel}"><span class="bk-top"><span class="bk-ic">${BUCKET_ICON}</span><span class="bk-n">${files(b).length} file</span></span><span class="bk-name">${b.name}</span><span class="bk-fn">${FUNGSI[b.name] || 'Bucket kustom'}</span></button></li>`,
    )
    .join('');
  const all = S.buckets.reduce((a, b) => a + files(b).reduce((x, f) => x + f.size, 0), 0);
  $('total').textContent = `Terpakai ${fmt(all)} dari 100 MB di ${S.buckets.length} bucket`;
  const mt = $('meter');
  if (mt) mt.style.width = Math.max(3, Math.min(100, (all / 1e8) * 100)) + '%';
}
function render() {
  renderSide();
  if ($('q').value !== q) $('q').value = q;
  const m = $('main'),
    b = B();
  if (b) m.style.setProperty('--c', 'var(--c' + (S.buckets.indexOf(b) % 5) + ')');
  if (!b) {
    m.innerHTML = '<div class="empty">Belum ada bucket. Pilih Buat bucket untuk memulai.</div>';
    return;
  }
  const term = q.trim().toLowerCase();
  let rows;
  if (term) {
    rows = b.items.filter((i) => split(i.path).name.toLowerCase().includes(term));
  } else rows = b.items.filter((i) => split(i.path).parent === cur);
  rows.sort(
    (a, c) =>
      (a.type === c.type ? 0 : a.type === 'folder' ? -1 : 1) ||
      split(a.path).name.localeCompare(split(c.path).name),
  );
  const parts = cur.split('/').filter(Boolean);
  let acc = '',
    crumb = `<button data-go="">${b.name}</button>`;
  parts.forEach((p) => {
    acc += p + '/';
    crumb += ` / <button data-go="${acc}">${esc(p)}</button>`;
  });
  const rowHtml = (i) => {
    const { name, parent } = split(i.path),
      isF = i.type === 'folder',
      e = isF ? 'dir' : ext(name);
    return `<div class="row"><button class="nm ${isF ? 'f' : ''}" ${isF ? `data-go="${i.path}"` : ''}><span class="ic ${e}">${isF ? 'DIR' : e === 'jpeg' ? 'JPG' : e.toUpperCase().slice(0, 3)}</span><b>${esc(name)}</b>${term && parent ? `<small>${esc(b.name + '/' + parent)}</small>` : ''}</button><span>${isF ? 'Folder' : e.toUpperCase()}</span><span>${isF ? '-' : fmt(i.size)}</span><span class="act">${isF ? '' : `<button data-dl="${esc(i.path)}">Unduh</button>`}<button class="x" data-rm="${esc(i.path)}">Hapus</button></span></div>`;
  };
  const tileHtml = (i) => {
    const name = split(i.path).name,
      n = b.items.filter((f) => f.type === 'file' && f.path.startsWith(i.path)).length;
    return `<div class="tile"><button class="tile-open" data-go="${i.path}"><svg width="30" height="30" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6.5A2.5 2.5 0 0 1 5.5 4h4l2 2.5h7A2.5 2.5 0 0 1 21 9v8.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/></svg><span><b>${esc(name)}</b><small>${n} file</small></span></button><button class="tile-x" data-rm="${esc(i.path)}" aria-label="Hapus folder ${esc(name)}">Hapus</button></div>`;
  };
  const listHtml = (arr) =>
    `<div class="list"><div class="row head"><span>Nama</span><span>Jenis</span><span>Ukuran</span><span></span></div>${arr.map(rowHtml).join('')}</div>`;
  const folders = rows.filter((i) => i.type === 'folder'),
    fl = rows.filter((i) => i.type === 'file');
  let content;
  if (!rows.length) {
    content = `<div class="empty">${term ? `Tidak ada hasil untuk “${esc(q)}”.` : 'Folder ini kosong. Unggah file atau buat folder baru.'}</div>`;
  } else if (term) {
    content = `<p class="foot">${rows.length} hasil untuk “${esc(q)}” di ${b.name}</p>${listHtml(rows)}`;
  } else {
    content =
      (folders.length
        ? `<h3 class="sub">Folder</h3><div class="tiles">${folders.map(tileHtml).join('')}</div>`
        : '') + (fl.length ? `<h3 class="sub">File</h3>${listHtml(fl)}` : '');
  }
  m.innerHTML = `<div class="p-top"><div class="p-title"><h2>${b.name}</h2><div class="fn">${FUNGSI[b.name] || 'Bucket kustom'}</div><div class="crumb">${crumb}</div></div><div class="p-act"><button class="btn" id="nf">Folder baru</button><button class="btn pri" id="up">Unggah file</button><button class="btn del" id="rb">Hapus bucket</button></div></div>
  <div class="stats"><div class="stat"><b>${files(b).length}</b><span>file</span></div><div class="stat"><b>${b.items.filter((i) => i.type === 'folder').length}</b><span>folder</span></div><div class="stat"><b>${fmt(files(b).reduce((x, f) => x + f.size, 0))}</b><span>ukuran</span></div></div><div class="drop" id="drop">Seret file ke sini untuk mengunggah ke <b>${b.name}/${esc(cur)}</b></div>${content}`;
  $('nf').onclick = newFolder;
  $('up').onclick = () => $('file').click();
  $('rb').onclick = delBucket;
  const d = $('drop');
  ['dragenter', 'dragover'].forEach((ev) =>
    d.addEventListener(ev, (e) => {
      e.preventDefault();
      d.classList.add('on');
    }),
  );
  ['dragleave', 'drop'].forEach((ev) =>
    d.addEventListener(ev, (e) => {
      e.preventDefault();
      d.classList.remove('on');
    }),
  );
  d.addEventListener('drop', (e) => upload(e.dataTransfer.files));
}
/* ===== Dialog & aksi (bucket, folder, upload, hapus) ===== */
function ask(title, okLabel, bodyHtml, onOk) {
  $('dt').textContent = title;
  $('db').innerHTML = bodyHtml;
  $('de').textContent = '';
  $('dok').textContent = okLabel;
  $('dform').onsubmit = (e) => {
    e.preventDefault();
    const i = $('di');
    const r = onOk(i ? i.value.trim() : '');
    if (r) {
      $('de').textContent = r;
    } else $('dlg').close();
  };
  $('dc').onclick = () => $('dlg').close();
  $('dlg').showModal();
  const i = $('di');
  if (i) i.focus();
}
$('newB').onclick = () =>
  ask(
    'Buat bucket',
    'Buat bucket',
    '<input id="di" placeholder="bucket-nama" autocomplete="off">',
    (v) => {
      if (!/^[a-z0-9][a-z0-9-]{2,}$/.test(v))
        return 'Gunakan huruf kecil, angka, dan tanda hubung (minimal 3 karakter).';
      if (S.buckets.some((b) => b.name === v)) return 'Nama bucket sudah dipakai.';
      S.buckets.push({ name: v, items: [] });
      S.sel = v;
      cur = '';
      q = '';
      save();
      render();
      toast('Bucket ' + v + ' dibuat');
    },
  );
function newFolder() {
  ask(
    'Folder baru',
    'Buat folder',
    '<input id="di" placeholder="Nama_Folder" autocomplete="off">',
    (v) => {
      if (!/^[\w .-]+$/.test(v))
        return 'Nama folder hanya boleh huruf, angka, spasi, titik, tanda hubung, dan garis bawah.';
      const b = B(),
        p = cur + v + '/';
      if (b.items.some((i) => i.path.toLowerCase() === p.toLowerCase()))
        return 'Folder dengan nama itu sudah ada.';
      b.items.push({ type: 'folder', path: p, size: 0, date: Date.now() });
      save();
      render();
      toast('Folder ' + v + ' dibuat');
    },
  );
}
function delBucket() {
  const b = B();
  ask(
    'Hapus bucket',
    'Hapus bucket',
    `<p>Bucket <b>${b.name}</b> beserta ${files(b).length} file di dalamnya akan dihapus.</p>`,
    () => {
      dropBlobs(b.items);
      S.buckets = S.buckets.filter((x) => x.name !== b.name);
      S.sel = S.buckets[0]?.name || '';
      cur = '';
      q = '';
      save();
      render();
      toast('Bucket ' + b.name + ' dihapus');
    },
  );
}
function upload(list) {
  const b = B();
  if (!b) return;
  let ok = 0,
    bad = 0;
  [...list].forEach((f) => {
    if (!ALLOWED.includes(ext(f.name))) {
      bad++;
      return;
    }
    const old = b.items.filter((i) => i.path === cur + f.name);
    dropBlobs(old);
    const item = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
      type: 'file',
      path: cur + f.name,
      size: f.size,
      date: Date.now(),
    };
    b.items = b.items.filter((i) => i.path !== item.path);
    b.items.push(item);
    blobStore.put(item.id, f);
    ok++;
  });
  save();
  q = '';
  render();
  toast(
    ok
      ? `${ok} file diunggah ke ${b.name}/${cur}` +
          (bad ? `, ${bad} ditolak (hanya PDF, DOCX, XLSX, JPG)` : '')
      : 'Format tidak didukung. Gunakan PDF, DOCX, XLSX, atau JPG.',
  );
}
$('file').onchange = (e) => {
  upload(e.target.files);
  e.target.value = '';
};
async function download(it) {
  const name = split(it.path).name;
  let blob = it.id ? await blobStore.get(it.id) : null;
  if (!blob && it.data) blob = await (await fetch(it.data)).blob();
  if (!blob) blob = sampleBlob(name);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-b],[data-go],[data-rm],[data-dl]');
  if (!t) return;
  const b = B();
  if (t.dataset.b !== undefined) {
    S.sel = t.dataset.b;
    cur = '';
    q = '';
    save();
    render();
  } else if (t.dataset.go !== undefined) {
    cur = t.dataset.go;
    q = '';
    render();
  } else if (t.dataset.rm) {
    const p = t.dataset.rm,
      n = split(p).name;
    ask(
      'Hapus item',
      'Hapus',
      `<p>Hapus <b>${esc(n)}</b>${p.endsWith('/') ? ' beserta isinya' : ''}?</p>`,
      () => {
        dropBlobs(b.items.filter((i) => i.path.startsWith(p)));
        b.items = b.items.filter((i) => !i.path.startsWith(p));
        save();
        render();
        toast(n + ' dihapus');
      },
    );
  } else if (t.dataset.dl) {
    const it = b.items.find((i) => i.path === t.dataset.dl);
    if (!it) return;
    download(it);
  }
});
$('q').oninput = () => {
  q = $('q').value;
  render();
};
render();
