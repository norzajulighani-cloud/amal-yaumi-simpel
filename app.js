/* ════════════════════════════════════════════════════════════
   AMAL YAUMI — app.js v2
   Alur: Pilih guru → Pilih tanggal + Isi 4 amal → Submit ke GAS
════════════════════════════════════════════════════════════ */

// ──────────────────────────────────────────────────────────────
// ⚙️  KONFIGURASI
// ──────────────────────────────────────────────────────────────

const CONFIG = {
  /**
   * URL Google Apps Script standalone Anda.
   * Setelah deploy GAS, paste URL-nya di sini.
   * Contoh: 'https://script.google.com/macros/s/AKfycb.../exec'
   */
  GAS_URL: 'https://script.google.com/macros/s/AKfycbzNabEbzqLFDW4CD2Lf3-mj6JuOcyZ5SG0_QMc3v-UhG8EvIJrujRWBftRvjQw1-Qzr/exec',

  /**
   * Spreadsheet ID untuk tiap jenis amal (bulan Oktober).
   * Ini akan dikirim ke GAS, GAS yang menentukan sheetnya.
   */
  SPREADSHEET_IDS: {
    qiyamul_lail: '1EXAx00cVk3YEKjThT2opqd2-hGQEgBwWvo_N0GD5Va0',
    isya_subuh:   '1r8vJIxzg67Q0-G92g5SSvjXEJtAj0h9b_DqyzqnwQlI',
    dhuha:        '1_gV-vBlGDkVwuvwhCeJT1mPlZmWE-XcuoAfHIGSXu_c',
    tilawah:      '1fFlDpFonYR6eUC87TpBMqe0JOQyy6LjBtzCxBldQ1iA',
  },
};

// ──────────────────────────────────────────────────────────────
// 👥  DAFTAR GURU — 27 nama (hardcode sebagai sumber utama)
//     GAS tetap dicoba untuk ambil nama terbaru dari spreadsheet.
// ──────────────────────────────────────────────────────────────

const NAMA_FALLBACK = [
  'Abdul Halim, S.Pd.I., Gr',
  'Abdurrahman',
  'Ahmad Fauzi, S.Pd',
  'Ahmad Hasbiyanor, S.Pd',
  'Ahmad Khuwailid, S.E',
  'Ahmad Rabiannor, S.Pd.I., Gr',
  'Ahmad Ridhani, S.Pd',
  'Ahdy Anugerah Putera, S.Kom',
  'Aulia Rahman',
  'Fahrianor, S.Pd',
  'Ilhamnor, S.Pd',
  'Johan Amrullah, AR',
  'M. Hidayatullah, S.Pd',
  'M.Yasir',
  'Muhammad Azma Musyayid, S.Pd',
  'Muhammad Hamidi, S.Pd',
  'Muhammad Kifli, S.H',
  'Muhammad Noor',
  'Muhammad Raihan Islami, S.Pd',
  'Muhammad Syahid, S.Pd., Gr',
  'Nasrullah, S,Pd',
  'Nor Zajuli Ghani',
  'Ramadhan, S.Pd.I., Gr',
  'Riadi, S.H., Gr',
  'Riduansyah, S.Sos., Gr',
  'Rudi, S.Pd',
  'Subhannor, S. Pd',
];

let DAFTAR_GURU = [...NAMA_FALLBACK];

/**
 * Coba ambil nama guru dari GAS (untuk sinkronisasi dengan spreadsheet).
 * Jika gagal (misal dibuka dari file://), gunakan NAMA_FALLBACK.
 */
async function fetchDaftarGuru() {
  if (location.protocol === 'file:') {
    console.info('Mode file://: pakai daftar nama lokal.');
    DAFTAR_GURU = [...NAMA_FALLBACK];
    return false;
  }

  try {
    const json = await callGasJsonp(
      CONFIG.GAS_URL + '?action=getNama'
    );
    if (json.status === 'ok' && Array.isArray(json.data) && json.data.length >= 5) {
      const namaSaja = json.data.filter(n =>
        n.length >= 3 && n.length <= 60 &&
        !n.includes('=') && !n.includes(':') &&
        !/^\d/.test(n)
      );
      if (namaSaja.length >= 5) {
        DAFTAR_GURU = namaSaja;
        console.info(`Nama dari GAS: ${namaSaja.length} orang.`);
        return true;
      }
    }
    DAFTAR_GURU = [...NAMA_FALLBACK];
    return false;
  } catch (err) {
    console.warn('fetchDaftarGuru error (pakai fallback):', err.message);
    DAFTAR_GURU = [...NAMA_FALLBACK];
    return false;
  }
}

// ──────────────────────────────────────────────────────────────
// 📋  JENIS AMAL
// ──────────────────────────────────────────────────────────────

const AMAL_LIST = [
  {
    id:    'qiyamul_lail',
    icon:  '🌙',
    nama:  'Qiyamul Lail',
    tanya: 'Apakah melaksanakan Qiyamul Lail malam ini?',
  },
  {
    id:    'isya_subuh',
    icon:  '🕌',
    nama:  'Isya & Subuh Berjama\'ah',
    tanya: 'Apakah Isya & Subuh berjama\'ah / tepat waktu?',
  },
  {
    id:    'dhuha',
    icon:  '☀️',
    nama:  'Sholat Dhuha',
    tanya: 'Apakah melaksanakan Sholat Dhuha?',
  },
  {
    id:    'tilawah',
    icon:  '📖',
    nama:  'Tilawah Al-Qur\'an',
    tanya: 'Apakah melakukan Tilawah Al-Qur\'an hari ini?',
  },
];

// ──────────────────────────────────────────────────────────────
// 🗂️  STATE
// ──────────────────────────────────────────────────────────────

const STATE = {
  guru:         '',
  tanggal:      new Date(),
  dateMode:     'single', // 'single' | 'multi'
  selectedDays: [],
  rangeMode:    false,
  rangeAnchor:  null,
  answers:      {},
  isSubmitting: false,
};

const STORAGE_KEYS = {
  THEME: 'amal_theme',
  GURU:  'amal_guru',
};

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ──────────────────────────────────────────────────────────────
// 🛠️  UTILITAS TANGGAL
// ──────────────────────────────────────────────────────────────

const HARI  = ['Minggu','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'];
const BULAN = ['Januari','Februari','Maret','April','Mei','Juni',
               'Juli','Agustus','September','Oktober','November','Desember'];

function formatTanggal(d) {
  return {
    day:   d.getDate(),
    hari:  HARI[d.getDay()],
    bulan: BULAN[d.getMonth()],
    tahun: d.getFullYear(),
    short: `${d.getDate()} ${BULAN[d.getMonth()]} ${d.getFullYear()}`,
    iso:   `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`,
  };
}

function today()     { const d = new Date(); d.setHours(0,0,0,0); return d; }
function yesterday() { const d = today(); d.setDate(d.getDate()-1); return d; }

function addDays(d, n) {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

/** Cek apakah tanggal sudah melewati bulan ini (tidak boleh isi bulan lalu) */
function isTooOld(d) {
  const now = today();
  const limit = new Date(now.getFullYear(), now.getMonth(), 1); // awal bulan ini
  return d < limit;
}

/** Cek apakah tanggal adalah masa depan */
function isFuture(d) {
  return d > today();
}

// ──────────────────────────────────────────────────────────────
// 🍞  TOAST
// ──────────────────────────────────────────────────────────────

let _toastTimer = null;
function toast(msg, type = 'warn', ms = 3500) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = `toast ${type} show`;
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

// ──────────────────────────────────────────────────────────────
// ⏳  LOADING
// ──────────────────────────────────────────────────────────────

function showLoading(title = 'Mengirim data…', sub = 'Mohon tunggu sebentar') {
  document.getElementById('loading-title').textContent = title;
  document.getElementById('loading-sub').textContent   = sub;
  document.getElementById('loading-overlay').classList.remove('hidden');
}
function hideLoading() {
  document.getElementById('loading-overlay').classList.add('hidden');
}

// ──────────────────────────────────────────────────────────────
// 📄  NAVIGASI
// ──────────────────────────────────────────────────────────────

function goTo(pageId) {
  document.querySelectorAll('.page').forEach(p => {
    if (p.classList.contains('active')) {
      p.classList.add('exit');
      p.classList.remove('active');
      setTimeout(() => p.classList.remove('exit'), 380);
    }
  });
  setTimeout(() => document.getElementById(pageId).classList.add('active'), 50);
}

// ──────────────────────────────────────────────────────────────
// 🏠  PAGE 1 — PILIH GURU
// ──────────────────────────────────────────────────────────────

function getInitials(name) {
  if (!name) return '👤';
  const clean = name.split(',')[0].trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
  return (parts[0][0] + (parts[1] ? parts[1][0] : parts[0][1] || '')).toUpperCase();
}

function setupCustomSelect() {
  const wrap = document.getElementById('custom-select-wrap');
  if (!wrap) return;

  const trigger = document.getElementById('custom-select-trigger');
  const dropdown = document.getElementById('custom-select-dropdown');
  const searchInput = document.getElementById('cs-search-input');
  const searchClear = document.getElementById('cs-search-clear');
  const optionsList = document.getElementById('cs-options-list');
  const emptyMsg = document.getElementById('cs-empty-message');
  const selectedText = document.getElementById('cs-selected-text');
  const avatar = document.getElementById('cs-avatar');
  const selNative = document.getElementById('select-guru');
  const btnNext = document.getElementById('btn-next-home');

  let filteredNames = [];
  let focusedIndex = -1;

  function positionDropdown() {
    if (!wrap.classList.contains('is-open')) return;
    const rect = trigger.getBoundingClientRect();
    const margin = 14;
    const spaceBelow = window.innerHeight - rect.bottom - margin;
    const spaceAbove = rect.top - margin;

    const shouldDropUp = spaceBelow < 270 && spaceAbove > spaceBelow;
    wrap.classList.toggle('drop-up', shouldDropUp);

    const availSpace = shouldDropUp ? spaceAbove : spaceBelow;
    const maxListHeight = Math.min(260, Math.max(130, availSpace - 78));
    optionsList.style.maxHeight = maxListHeight + 'px';
  }

  function updateFocusHighlight() {
    const items = optionsList.querySelectorAll('.cs-option');
    items.forEach((el, idx) => {
      const isFocused = idx === focusedIndex;
      el.classList.toggle('is-focused', isFocused);
      if (isFocused) {
        el.scrollIntoView({ block: 'nearest' });
      }
    });
  }

  function renderOptions(filter = '') {
    optionsList.innerHTML = '';
    const q = filter.trim().toLowerCase();
    filteredNames = DAFTAR_GURU.filter(nama => !q || nama.toLowerCase().includes(q));
    focusedIndex = -1;

    filteredNames.forEach((nama, idx) => {
      const isSelected = (STATE.guru === nama || selNative.value === nama);
      const initials = getInitials(nama);
      if (isSelected) focusedIndex = idx;

      const item = document.createElement('div');
      item.className = 'cs-option' + (isSelected ? ' selected' : '');
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', isSelected ? 'true' : 'false');
      item.dataset.value = nama;

      item.innerHTML = `
        <span class="cs-opt-initials">${escapeHtml(initials)}</span>
        <span class="cs-opt-name">${escapeHtml(nama)}</span>
        <svg class="cs-opt-check" viewBox="0 0 20 20" fill="currentColor" width="16" height="16">
          <path fill-rule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clip-rule="evenodd" />
        </svg>
      `;

      item.addEventListener('click', () => {
        selectGuru(nama);
        closeDropdown();
      });

      optionsList.appendChild(item);
    });

    emptyMsg.classList.toggle('visible', filteredNames.length === 0);
  }

  function selectGuru(nama, persist = true) {
    STATE.guru = nama;
    selNative.value = nama;
    btnNext.disabled = !nama;

    if (nama) {
      if (persist) localStorage.setItem(STORAGE_KEYS.GURU, nama);
      selectedText.textContent = nama;
      selectedText.classList.remove('is-placeholder');
      avatar.textContent = getInitials(nama);
    } else {
      selectedText.textContent = '— Pilih nama Anda —';
      selectedText.classList.add('is-placeholder');
      avatar.innerHTML = `
        <svg viewBox="0 0 20 20" fill="currentColor" width="16" height="16">
          <path fill-rule="evenodd" d="M10 9a3 3 0 100-6 3 3 0 000 6zm-7 9a7 7 0 1114 0H3z" clip-rule="evenodd" />
        </svg>`;
    }

    renderOptions(searchInput ? searchInput.value : '');
  }

  function openDropdown() {
    wrap.classList.add('is-open');
    trigger.setAttribute('aria-expanded', 'true');
    positionDropdown();
    if (searchInput) {
      searchInput.focus();
    }
    const selectedEl = optionsList.querySelector('.cs-option.selected');
    if (selectedEl) selectedEl.scrollIntoView({ block: 'nearest' });
  }

  function closeDropdown() {
    wrap.classList.remove('is-open', 'drop-up');
    trigger.setAttribute('aria-expanded', 'false');
    if (searchInput) {
      searchInput.value = '';
      if (searchClear) searchClear.classList.remove('visible');
    }
    renderOptions('');
  }

  function toggleDropdown() {
    if (wrap.classList.contains('is-open')) closeDropdown();
    else openDropdown();
  }

  wrap._refreshSelection = () => {
    selectGuru(STATE.guru || '', false);
  };

  if (wrap.dataset.initialized === '1') {
    wrap._refreshSelection();
    return;
  }
  wrap.dataset.initialized = '1';

  // Event trigger
  trigger.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleDropdown();
  });

  // Search input filter & keyboard nav
  if (searchInput) {
    searchInput.addEventListener('input', () => {
      const val = searchInput.value;
      if (searchClear) searchClear.classList.toggle('visible', val.length > 0);
      renderOptions(val);
      positionDropdown();
    });

    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (filteredNames.length > 0) {
          focusedIndex = (focusedIndex + 1) % filteredNames.length;
          updateFocusHighlight();
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (filteredNames.length > 0) {
          focusedIndex = focusedIndex <= 0 ? filteredNames.length - 1 : focusedIndex - 1;
          updateFocusHighlight();
        }
      } else if (e.key === 'Enter') {
        if (wrap.classList.contains('is-open') && filteredNames.length > 0) {
          e.preventDefault();
          const idx = focusedIndex >= 0 ? focusedIndex : 0;
          selectGuru(filteredNames[idx]);
          closeDropdown();
        }
      }
    });
  }

  if (searchClear) {
    searchClear.addEventListener('click', () => {
      searchInput.value = '';
      searchClear.classList.remove('visible');
      renderOptions('');
      searchInput.focus();
    });
  }

  if (dropdown) {
    dropdown.addEventListener('click', (e) => e.stopPropagation());
  }

  // Reposition on viewport resize or page scroll while open
  window.addEventListener('resize', positionDropdown);
  const pageHome = document.getElementById('page-home');
  if (pageHome) {
    pageHome.addEventListener('scroll', positionDropdown, { passive: true });
  }

  // Close on outside click
  document.addEventListener('click', (e) => {
    if (!wrap.contains(e.target)) {
      closeDropdown();
    }
  });

  // Close on Escape
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && wrap.classList.contains('is-open')) {
      closeDropdown();
      trigger.focus();
    }
  });

  // Initial population
  selectGuru(STATE.guru || '', false);
}

function initPageHome() {
  const sel = document.getElementById('select-guru');
  const btn = document.getElementById('btn-next-home');

  // Populate native select
  sel.innerHTML = '<option value="">— Pilih nama Anda —</option>';
  DAFTAR_GURU.forEach(nama => {
    const opt = document.createElement('option');
    opt.value = opt.textContent = nama;
    sel.appendChild(opt);
  });

  // Restore last selection from state or localStorage
  if (!STATE.guru) {
    const savedGuru = localStorage.getItem(STORAGE_KEYS.GURU);
    if (savedGuru && DAFTAR_GURU.includes(savedGuru)) {
      STATE.guru = savedGuru;
    }
  }

  if (STATE.guru) sel.value = STATE.guru;
  btn.disabled = !sel.value;

  sel.onchange = () => {
    STATE.guru = sel.value;
    if (STATE.guru) localStorage.setItem(STORAGE_KEYS.GURU, STATE.guru);
    btn.disabled = !sel.value;
  };

  btn.onclick = () => {
    if (!sel.value && !STATE.guru) return;
    STATE.guru = STATE.guru || sel.value;
    localStorage.setItem(STORAGE_KEYS.GURU, STATE.guru);
    initPageIsi();
    goTo('page-isi');
  };

  // Setup custom dropdown
  setupCustomSelect();
}

// ──────────────────────────────────────────────────────────────
// 📝  PAGE 2 — PILIH TANGGAL + ISI AMAL
// ──────────────────────────────────────────────────────────────

function initPageIsi() {
  STATE.answers = {};
  STATE.dateMode = 'single';
  STATE.selectedDays = [];
  STATE.rangeMode = false;
  STATE.rangeAnchor = null;

  // Nama guru di topbar
  document.getElementById('display-guru-name').textContent = STATE.guru;

  // Default tanggal = hari ini
  if (!STATE.tanggal || isFuture(STATE.tanggal)) {
    STATE.tanggal = today();
  }

  syncDateModeUI();
  renderDateDisplay();
  renderMultiCalendar();
  buildAmalCards();
  updateProgress();
  updateSubmitBtn();
}

function setDateMode(mode) {
  if (STATE.dateMode === mode) return;
  STATE.dateMode = mode;
  STATE.rangeMode = false;
  STATE.rangeAnchor = null;

  if (mode === 'multi' && STATE.selectedDays.length === 0) {
    // Default pilih tanggal yang sedang aktif di mode 1 hari agar terasa natural
    const curDay = STATE.tanggal.getDate();
    const maxDay = today().getDate();
    if (curDay >= 1 && curDay <= maxDay) {
      STATE.selectedDays = [curDay];
    }
  }

  syncDateModeUI();
  renderMultiCalendar();
  updateSubmitBtn();
}

function syncDateModeUI() {
  const isMulti = STATE.dateMode === 'multi';
  document.getElementById('mode-single-btn').classList.toggle('active', !isMulti);
  document.getElementById('mode-single-btn').setAttribute('aria-selected', String(!isMulti));
  document.getElementById('mode-multi-btn').classList.toggle('active', isMulti);
  document.getElementById('mode-multi-btn').setAttribute('aria-selected', String(isMulti));

  document.getElementById('date-single-panel').classList.toggle('hidden', isMulti);
  document.getElementById('date-multi-panel').classList.toggle('hidden', !isMulti);
}

function formatDayList(days) {
  if (!days || days.length === 0) return '';
  const sorted = [...days].sort((a, b) => a - b);
  const parts = [];
  let start = sorted[0];
  let end = sorted[0];

  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === end + 1) {
      end = sorted[i];
    } else {
      parts.push(start === end ? `${start}` : (end === start + 1 ? `${start}, ${end}` : `${start}–${end}`));
      start = end = sorted[i];
    }
  }
  parts.push(start === end ? `${start}` : (end === start + 1 ? `${start}, ${end}` : `${start}–${end}`));
  return parts.join(', ');
}

function renderMultiCalendar() {
  const now = today();
  const year = now.getFullYear();
  const month = now.getMonth();
  const maxDay = now.getDate();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstWeekday = new Date(year, month, 1).getDay();

  document.getElementById('multi-month-title').textContent = `${BULAN[month]} ${year}`;
  document.getElementById('multi-count-badge').textContent = `${STATE.selectedDays.length} hari dipilih`;

  const rangeBtn = document.getElementById('btn-multi-range');
  if (rangeBtn) {
    rangeBtn.classList.toggle('active', STATE.rangeMode);
  }

  const grid = document.getElementById('multi-cal-grid');
  grid.innerHTML = '';

  for (let i = 0; i < firstWeekday; i++) {
    const spacer = document.createElement('div');
    spacer.className = 'multi-cal-spacer';
    grid.appendChild(spacer);
  }

  const selectedSet = new Set(STATE.selectedDays);
  for (let d = 1; d <= daysInMonth; d++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'multi-cal-day';
    btn.textContent = d;

    if (d > maxDay) {
      btn.disabled = true;
    } else {
      if (d === maxDay) btn.classList.add('is-today');
      if (selectedSet.has(d)) btn.classList.add('is-selected');
      if (STATE.rangeMode && STATE.rangeAnchor === d) btn.classList.add('is-range-anchor');

      btn.addEventListener('click', () => handleMultiDayClick(d));
    }

    grid.appendChild(btn);
  }

  const summaryEl = document.getElementById('multi-selected-summary');
  if (STATE.rangeMode && STATE.rangeAnchor !== null) {
    summaryEl.textContent = `Pilih tanggal akhir rentang (awal: tgl ${STATE.rangeAnchor} ${BULAN[month]}).`;
  } else if (STATE.rangeMode) {
    summaryEl.textContent = 'Mode Rentang aktif: klik tanggal awal, lalu klik tanggal akhir.';
  } else if (STATE.selectedDays.length === 0) {
    summaryEl.textContent = 'Tap tanggal untuk memilih beberapa hari sekaligus.';
  } else {
    summaryEl.textContent = `Dipilih: tgl ${formatDayList(STATE.selectedDays)} ${BULAN[month]} ${year}`;
  }
}

function handleMultiDayClick(day) {
  if (STATE.rangeMode) {
    if (STATE.rangeAnchor === null) {
      STATE.rangeAnchor = day;
      renderMultiCalendar();
      return;
    }
    const start = Math.min(STATE.rangeAnchor, day);
    const end = Math.max(STATE.rangeAnchor, day);
    const merged = new Set(STATE.selectedDays);
    for (let d = start; d <= end; d++) merged.add(d);
    STATE.selectedDays = Array.from(merged).sort((a, b) => a - b);
    STATE.rangeAnchor = null;
    STATE.rangeMode = false;
  } else {
    const idx = STATE.selectedDays.indexOf(day);
    if (idx >= 0) {
      STATE.selectedDays.splice(idx, 1);
    } else {
      STATE.selectedDays.push(day);
      STATE.selectedDays.sort((a, b) => a - b);
    }
  }

  renderMultiCalendar();
  updateSubmitBtn();
}

function selectAllYa() {
  AMAL_LIST.forEach(amal => {
    STATE.answers[amal.id] = 'Y';
  });
  buildAmalCards();
  updateProgress();
  updateSubmitBtn();
}

/* ─── Date Display ─── */
function renderDateDisplay() {
  const t = formatTanggal(STATE.tanggal);

  document.getElementById('date-day').textContent  = t.day;
  document.getElementById('date-info').innerHTML   =
    `<strong style="color:var(--txt)">${t.hari}</strong><br>${t.bulan} ${t.tahun}`;

  // Prev / Next buttons
  const prev = addDays(STATE.tanggal, -1);
  const next = addDays(STATE.tanggal,  1);
  document.getElementById('btn-date-prev').disabled = isTooOld(prev);
  document.getElementById('btn-date-next').disabled = isFuture(next);

  // Chip active state
  const todayStr     = formatTanggal(today()).iso;
  const yesterdayStr = formatTanggal(yesterday()).iso;
  const curStr       = t.iso;
  document.getElementById('chip-today').classList.toggle('active',     curStr === todayStr);
  document.getElementById('chip-yesterday').classList.toggle('active', curStr === yesterdayStr);
  document.getElementById('chip-pick').classList.toggle('active',
    curStr !== todayStr && curStr !== yesterdayStr);

  // Hidden date input sync
  document.getElementById('input-date').value = t.iso;

  // Reset answers ketika tanggal berubah
  STATE.answers = {};
  buildAmalCards();
  updateProgress();
  updateSubmitBtn();
}

function setDate(d) {
  if (isTooOld(d)) { toast('⚠️ Tanggal ini sudah melewati batas pengisian bulan lalu.', 'warn'); return; }
  if (isFuture(d)) { toast('⚠️ Tidak bisa mengisi tanggal yang belum terjadi.', 'warn'); return; }
  STATE.tanggal = d;
  renderDateDisplay();
}

/* ─── Amal Cards (1-Kolom Rapi & Nyaman) ─── */
function buildAmalCards() {
  const container = document.getElementById('amal-cards');
  container.innerHTML = '';

  AMAL_LIST.forEach(amal => {
    const isAnswered = STATE.answers[amal.id];
    const card = document.createElement('div');
    card.className = 'amal-card' + (isAnswered ? ` answered-${isAnswered}` : '');
    card.id = `amal-card-${amal.id}`;
    card.innerHTML = `
      <div class="amal-main">
        <div class="amal-icon-wrap" id="amal-icon-${amal.id}">${amal.icon}</div>
        <div class="amal-info">
          <span class="amal-name">${amal.nama}</span>
        </div>
      </div>
      <div class="amal-btns">
        <button type="button" class="amal-ans ya${isAnswered === 'Y' ? ' active' : ''}" data-id="${amal.id}" data-val="Y" aria-label="Ya, ${amal.nama}">
          <svg viewBox="0 0 20 20" fill="currentColor" width="13" height="13">
            <path fill-rule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clip-rule="evenodd" />
          </svg>
          Ya
        </button>
        <button type="button" class="amal-ans tidak${isAnswered === 'T' ? ' active' : ''}" data-id="${amal.id}" data-val="T" aria-label="Tidak, ${amal.nama}">
          <svg viewBox="0 0 20 20" fill="currentColor" width="13" height="13">
            <path fill-rule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clip-rule="evenodd" />
          </svg>
          Tidak
        </button>
      </div>
    `;
    container.appendChild(card);
  });

  // Event delegation
  container.onclick = e => {
    const btn = e.target.closest('.amal-ans');
    if (!btn) return;
    handleAns(btn.dataset.id, btn.dataset.val);
  };
}

function handleAns(amalId, val) {
  STATE.answers[amalId] = val;

  const card = document.getElementById(`amal-card-${amalId}`);
  if (card) {
    card.className = `amal-card answered-${val}`;
    card.querySelectorAll('.amal-ans').forEach(b => {
      b.classList.toggle('active', b.dataset.val === val);
    });
  }

  updateProgress();
  updateSubmitBtn();
}

function updateProgress() {
  const filled = Object.keys(STATE.answers).length;
  const total  = AMAL_LIST.length;
  const pct    = total > 0 ? (filled / total * 100) : 0;

  document.getElementById('prog-fill').style.width = pct + '%';
  document.getElementById('label-amal-count').textContent = `${filled} / ${total} dipilih`;
  document.getElementById('submit-badge').textContent = `${filled}/${total}`;
}

function updateSubmitBtn() {
  const filled  = Object.keys(STATE.answers).length;
  const btn     = document.getElementById('btn-submit');
  const btnText = document.getElementById('submit-btn-text');
  const note    = document.getElementById('submit-note');

  const isMulti = STATE.dateMode === 'multi';
  const daysCount = STATE.selectedDays.length;

  if (isMulti) {
    btn.disabled = STATE.isSubmitting || filled < 1 || daysCount < 1;
    btnText.textContent = daysCount > 0 ? `Kirim Amal (${daysCount} Hari)` : 'Kirim Amal Yaumi';
    if (daysCount < 1) {
      note.style.opacity = '1';
      note.textContent = 'Pilih minimal 1 tanggal pada kalender di atas.';
    } else if (filled < 1) {
      note.style.opacity = '1';
      note.textContent = 'Pilih minimal 1 amal untuk dikirim.';
    } else {
      note.style.opacity = '0';
    }
  } else {
    btn.disabled = STATE.isSubmitting || filled < 1;
    btnText.textContent = 'Kirim Amal Yaumi';
    note.style.opacity = filled >= 1 ? '0' : '1';
    note.textContent = 'Pilih minimal 1 amal untuk dikirim.';
  }
}

// ──────────────────────────────────────────────────────────────
// 🔑  JSONP HELPER — Bypass CORS sepenuhnya
// ──────────────────────────────────────────────────────────────

/**
 * Panggil GAS endpoint menggunakan JSONP (inject <script> tag).
 * Tidak ada CORS karena tidak menggunakan fetch/XHR.
 * GAS harus mengembalikan: callbackName(jsonData);
 *
 * @param {string} url - URL GAS tanpa parameter callback
 * @param {number} [timeoutMs=20000] - Timeout dalam milidetik
 * @returns {Promise<object>} Data JSON yang dikembalikan GAS
 */
function callGasJsonp(url, timeoutMs = 20000) {
  return new Promise((resolve, reject) => {
    // Nama unik agar beberapa call tidak bertabrakan
    const cbName = '_gas_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);

    let timer;
    function cleanup() {
      clearTimeout(timer);
      delete window[cbName];
      if (script && script.parentNode) script.parentNode.removeChild(script);
    }

    // Timeout guard
    timer = setTimeout(() => {
      cleanup();
      reject(new Error('Timeout: GAS tidak merespons dalam ' + (timeoutMs/1000) + ' detik.'));
    }, timeoutMs);

    // Callback yang akan dipanggil oleh script GAS
    window[cbName] = function(data) {
      cleanup();
      resolve(data);
    };

    // Inject script tag
    const script = document.createElement('script');
    script.src = url + (url.includes('?') ? '&' : '?') + 'callback=' + cbName;
    script.onerror = function() {
      cleanup();
      reject(new Error('Script GAS gagal dimuat. Periksa GAS URL.'));
    };
    document.head.appendChild(script);
  });
}

// ──────────────────────────────────────────────────────────────
// 🚀  SUBMIT
// ──────────────────────────────────────────────────────────────

async function submitData() {
  if (STATE.isSubmitting) return;

  if (CONFIG.GAS_URL === 'PASTE_GAS_URL_DISINI') {
    toast('⚠️ GAS URL belum diisi!', 'err', 5000);
    return;
  }
  if (location.protocol === 'file:') {
    toast('⚠️ Buka via HTTPS agar bisa kirim data.', 'warn', 5000);
    return;
  }

  const filled = Object.keys(STATE.answers).length;
  if (filled < 1) {
    toast('⚠️ Belum ada amal yang diisi.', 'warn');
    return;
  }

  const isMulti = STATE.dateMode === 'multi';
  let targetDays = [];
  let tgl = formatTanggal(STATE.tanggal);

  if (isMulti) {
    if (STATE.selectedDays.length < 1) {
      toast('⚠️ Pilih minimal 1 tanggal terlebih dahulu.', 'warn');
      return;
    }
    targetDays = [...STATE.selectedDays].sort((a, b) => a - b);
    const now = today();
    const firstDate = new Date(now.getFullYear(), now.getMonth(), targetDays[0]);
    tgl = formatTanggal(firstDate);
  } else {
    targetDays = [tgl.day];
  }

  // Hanya kirim amal yang sudah diisi (Mode Pilihan mungkin tidak semua)
  // Format nilai sesuai aturan Data Validation (dropdown) spreadsheet sekolah
  const answersToSend = {};
  AMAL_LIST.forEach(a => {
    if (STATE.answers[a.id]) {
      const v = STATE.answers[a.id];
      answersToSend[a.id] = (v === 'Y') ? 'Y (Mengerjakan)' : 'T (Tidak Mengerjakan)';
    }
  });

  const payload = {
    guru:           STATE.guru,
    tanggal:        tgl.iso,
    hari:           tgl.hari,
    bulan:          tgl.bulan,
    tahun:          tgl.tahun,
    day:            targetDays[0],
    days:           targetDays,
    spreadsheetIds: CONFIG.SPREADSHEET_IDS,
    answers:        answersToSend,
  };

  const jumlahAmal = Object.keys(answersToSend).length;
  const subLabel = targetDays.length > 1
    ? `${STATE.guru} — ${targetDays.length} hari (${tgl.bulan} ${tgl.tahun})`
    : `${STATE.guru} — ${tgl.hari}, ${tgl.short}`;

  STATE.isSubmitting = true;
  updateSubmitBtn();
  showLoading(
    targetDays.length > 1
      ? `Mengirim ${jumlahAmal} amal untuk ${targetDays.length} hari…`
      : `Mengirim ${jumlahAmal} amal ke spreadsheet…`,
    subLabel
  );

  try {
    /**
     * 🔑 JSONP: Inject <script> tag ke GAS URL.
     * Tidak ada CORS karena browser tidak membatasi load script dari mana saja.
     * GAS mengembalikan: callbackName({ status, message, ... });
     */
    const url = CONFIG.GAS_URL
      + '?action=submit'
      + '&payload=' + encodeURIComponent(JSON.stringify(payload));

    const json = await callGasJsonp(url, targetDays.length > 5 ? 45000 : 20000);

    if (json.status !== 'ok') {
      hideLoading();
      toast(`❌ GAS: ${json.message || 'Terjadi kesalahan.'}`, 'err', 7000);
      return;
    }

    // Cek apakah GAS yang sedang aktif sudah mendukung batch `days[]` (v2.5)
    // atau masih GAS versi lama (v2.2) yang hanya menulis `day` pertama (targetDays[0])
    const gasHandledBatch = json.detail && json.detail.daysCount === targetDays.length;
    let usedLegacyFallback = false;

    if (targetDays.length > 1 && !gasHandledBatch) {
      usedLegacyFallback = true;
      const remaining = targetDays.slice(1);
      const succeededDays = [targetDays[0]];
      const failedDays = [];
      const chunkSize = 2;

      for (let i = 0; i < remaining.length; i += chunkSize) {
        const chunk = remaining.slice(i, i + chunkSize);
        showLoading(
          `Mengirim sisa ${remaining.length} hari (${succeededDays.length}/${targetDays.length})…`,
          `Tanggal ${chunk.join(', ')} ${tgl.bulan} ${tgl.tahun}`
        );

        const results = await Promise.allSettled(
          chunk.map(dayNum => {
            const dObj = formatTanggal(new Date(tgl.tahun, today().getMonth(), dayNum));
            const singlePayload = {
              guru:           STATE.guru,
              tanggal:        dObj.iso,
              hari:           dObj.hari,
              bulan:          dObj.bulan,
              tahun:          dObj.tahun,
              day:            dayNum,
              spreadsheetIds: CONFIG.SPREADSHEET_IDS,
              answers:        answersToSend,
            };
            const singleUrl = CONFIG.GAS_URL
              + '?action=submit'
              + '&payload=' + encodeURIComponent(JSON.stringify(singlePayload));
            return callGasJsonp(singleUrl, 25000).then(res => ({ dayNum, res }));
          })
        );

        results.forEach((r, idx) => {
          const dayNum = chunk[idx];
          if (r.status === 'fulfilled' && r.value.res && r.value.res.status === 'ok') {
            succeededDays.push(dayNum);
          } else {
            failedDays.push(dayNum);
          }
        });
      }

      hideLoading();

      if (failedDays.length > 0) {
        toast(`⚠️ Sebagian gagal: tgl ${failedDays.join(', ')}. Berhasil: ${succeededDays.length} hari.`, 'warn', 8000);
      }
      showPageSukses(
        {
          ...json,
          message: `${succeededDays.length} hari diproses (tgl ${formatDayList(succeededDays)}).` +
            (failedDays.length ? `\nGagal: tgl ${failedDays.join(', ')}.` : '') +
            `\nInfo: GAS di script.google.com masih versi lama — perbarui deployment gas-script.js ke v2.5 agar pengisian banyak hari selesai dalam 1 klik.`,
        },
        tgl,
        jumlahAmal,
        succeededDays
      );
      return;
    }

    hideLoading();
    showPageSukses(json, tgl, jumlahAmal, targetDays);

  } catch (err) {
    hideLoading();
    console.error('[Submit error]', err);
    toast(`❌ ${err.message}`, 'err', 7000);
  } finally {
    STATE.isSubmitting = false;
    updateSubmitBtn();
  }
}


// ──────────────────────────────────────────────────────────────
// ✅  PAGE 3 — SUKSES
// ──────────────────────────────────────────────────────────────

function showPageSukses(gasResult, tgl, jumlahAmal, targetDays = [tgl.day]) {
  const isMulti = targetDays.length > 1;
  document.getElementById('sukses-sub').textContent = isMulti
    ? `${jumlahAmal} amal yaumi untuk ${targetDays.length} hari (${tgl.bulan} ${tgl.tahun}) berhasil dicatat.`
    : `${jumlahAmal} amal yaumi ${tgl.hari}, ${tgl.short} berhasil dicatat.`;

  const amalSummary = AMAL_LIST
    .filter(a => STATE.answers[a.id])  // hanya yang dikirim
    .map(a => {
      const val  = STATE.answers[a.id];
      const icon = val === 'Y' ? '✅' : '❌';
      return `${icon} ${escapeHtml(a.nama)}: <strong>${val === 'Y' ? 'Ya' : 'Tidak'}</strong>`;
    }).join('<br>');

  const skipped = AMAL_LIST.filter(a => !STATE.answers[a.id]);
  const skipHtml = skipped.length
    ? `<br><br><span style="color:var(--txt-3)">⏭️ Dilewati: ${skipped.map(a => escapeHtml(a.nama)).join(', ')}</span>`
    : '';

  const tanggalSummary = isMulti
    ? `<div style="margin-bottom:6px;color:var(--txt)">📅 <strong>${targetDays.length} hari:</strong> tgl ${escapeHtml(formatDayList(targetDays))} ${escapeHtml(tgl.bulan)} ${tgl.tahun}</div>`
    : '';

  const gasMsgHtml = gasResult.message
    ? `<br><br><small style="color:var(--txt-3)">${escapeHtml(gasResult.message).replace(/\n/g, '<br>')}</small>`
    : '';

  document.getElementById('sukses-detail').innerHTML =
    `<strong style="color:var(--gold-2)">${escapeHtml(STATE.guru)}</strong><br>${tanggalSummary}${amalSummary}${skipHtml}${gasMsgHtml}`;

  goTo('page-sukses');
}

// ──────────────────────────────────────────────────────────────
// 🌗  TEMA (SIANG & MALAM)
// ──────────────────────────────────────────────────────────────

function initTheme() {
  const saved = localStorage.getItem(STORAGE_KEYS.THEME) || 'dark';
  applyTheme(saved);

  document.querySelectorAll('.theme-toggle-btn').forEach(btn => {
    btn.onclick = () => {
      const cur = document.documentElement.getAttribute('data-theme') || 'dark';
      const next = cur === 'dark' ? 'light' : 'dark';
      applyTheme(next);
    };
  });
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem(STORAGE_KEYS.THEME, theme);
  const iconText = theme === 'dark' ? '🌙' : '☀️';
  document.querySelectorAll('.theme-icon').forEach(icon => {
    icon.textContent = iconText;
  });
  const titleText = theme === 'dark' ? 'Ganti ke Tema Siang' : 'Ganti ke Tema Malam';
  document.querySelectorAll('.theme-toggle-btn').forEach(btn => {
    btn.title = titleText;
    btn.setAttribute('aria-label', titleText);
  });
}

// ──────────────────────────────────────────────────────────────
// 🔌  EVENT WIRING
// ──────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', async () => {

  /* Inisialisasi Tema (Siang / Malam) */
  initTheme();

  /* Tampilkan loading sementara fetch nama */
  const sel = document.getElementById('select-guru');
  sel.innerHTML = '<option value="">⏳ Memuat daftar nama…</option>';
  document.getElementById('btn-next-home').disabled = true;
  await fetchDaftarGuru();
  initPageHome();

  /* Tombol kembali dari page 2 */
  document.getElementById('btn-back-isi').addEventListener('click', () => {
    goTo('page-home');
    initPageHome();
  });

  /* Navigasi tanggal */
  document.getElementById('btn-date-prev').addEventListener('click', () => setDate(addDays(STATE.tanggal, -1)));
  document.getElementById('btn-date-next').addEventListener('click', () => setDate(addDays(STATE.tanggal,  1)));

  /* Shortcut chips */
  document.getElementById('chip-today').addEventListener('click',     () => setDate(today()));
  document.getElementById('chip-yesterday').addEventListener('click', () => setDate(yesterday()));
  document.getElementById('chip-pick').addEventListener('click', () => {
    document.getElementById('input-date').showPicker?.();
    document.getElementById('input-date').click();
  });
  document.getElementById('input-date').addEventListener('change', e => {
    const parts = e.target.value.split('-');
    if (parts.length !== 3) return;
    setDate(new Date(+parts[0], +parts[1]-1, +parts[2]));
  });

  /* Mode tanggal (1 Hari vs Banyak Hari) */
  document.getElementById('mode-single-btn').addEventListener('click', () => setDateMode('single'));
  document.getElementById('mode-multi-btn').addEventListener('click',  () => setDateMode('multi'));

  /* Kontrol Mode Banyak Hari */
  document.getElementById('btn-multi-range').addEventListener('click', () => {
    STATE.rangeMode = !STATE.rangeMode;
    STATE.rangeAnchor = null;
    renderMultiCalendar();
  });
  document.getElementById('btn-multi-7days').addEventListener('click', () => {
    const maxDay = today().getDate();
    const start = Math.max(1, maxDay - 6);
    STATE.rangeMode = false;
    STATE.rangeAnchor = null;
    STATE.selectedDays = [];
    for (let d = start; d <= maxDay; d++) STATE.selectedDays.push(d);
    renderMultiCalendar();
    updateSubmitBtn();
  });
  document.getElementById('btn-multi-all').addEventListener('click', () => {
    const maxDay = today().getDate();
    STATE.rangeMode = false;
    STATE.rangeAnchor = null;
    STATE.selectedDays = [];
    for (let d = 1; d <= maxDay; d++) STATE.selectedDays.push(d);
    renderMultiCalendar();
    updateSubmitBtn();
  });
  document.getElementById('btn-multi-clear').addEventListener('click', () => {
    STATE.rangeMode = false;
    STATE.rangeAnchor = null;
    STATE.selectedDays = [];
    renderMultiCalendar();
    updateSubmitBtn();
  });

  /* Tombol cepat Semua Ya */
  document.getElementById('btn-all-ya').addEventListener('click', selectAllYa);

  /* Submit */
  document.getElementById('btn-submit').addEventListener('click', submitData);

  /* Halaman sukses */
  document.getElementById('btn-isi-lagi').addEventListener('click', () => {
    STATE.answers = {};
    STATE.tanggal = today();
    initPageIsi();
    goTo('page-isi');
  });
  document.getElementById('btn-ganti-guru').addEventListener('click', () => {
    STATE.guru    = '';
    STATE.answers = {};
    localStorage.removeItem(STORAGE_KEYS.GURU);
    initPageHome();
    goTo('page-home');
  });

});
