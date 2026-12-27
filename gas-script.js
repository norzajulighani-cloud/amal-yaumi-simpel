/**
 * ════════════════════════════════════════════════════════════
 * AMAL YAUMI — Google Apps Script STANDALONE
 * SDIT Ihsanul Amal Alabio
 *
 * Cara deploy:
 * 1. Buka script.google.com → New Project → beri nama "Amal Yaumi API"
 * 2. Hapus kode default, paste seluruh kode ini
 * 3. Klik Deploy → New Deployment → Web App
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 4. Klik Deploy → Authorize → Copy URL
 * 5. Paste URL ke CONFIG.GAS_URL di app.js
 *
 * Fitur utama:
 * ✅ Auto-detect baris nama guru (cari di kolom nama)
 * ✅ Auto-detect kolom tanggal (cari di baris header)
 * ✅ Update 4 spreadsheet sekaligus dalam 1 request
 * ✅ Warnai cell: Y = hijau, T = merah
 * ════════════════════════════════════════════════════════════
 */

// ──────────────────────────────────────────────────────────────
// ⚙️  KONFIGURASI PENCARIAN DI SPREADSHEET
// ──────────────────────────────────────────────────────────────

const GAS_CONFIG = {
  /**
   * Di kolom berapa nama guru ditulis?
   * Dari screenshot: kolom B (2)
   */
  COL_NAMA: 2,

  /**
   * Dari baris berapa data nama guru dimulai?
   * Dari screenshot: baris 8 = Abdul Halim (baris pertama data)
   */
  ROW_MULAI_NAMA: 8,

  /**
   * Di baris berapa header angka tanggal (1, 2, ..., 31)?
   * Sesuaikan jika berbeda. Bisa isi beberapa baris: [7, 8]
   */
  ROWS_HEADER_TANGGAL: [7],

  /**
   * Dari kolom berapa data hari pertama?
   * Kolom C = 3 (kolom A=nomor urut, B=nama, C=hari-1)
   */
  COL_DATA_MULAI: 3,
};

// ──────────────────────────────────────────────────────────────
// 🌐  HANDLER HTTP
// ──────────────────────────────────────────────────────────────

/**
 * Handle POST dari web app.
 * Payload JSON:
 * {
 *   guru: "Nama Guru",
 *   tanggal: "2026-10-03",
 *   hari: "Sabtu",
 *   bulan: "Oktober",
 *   tahun: 2026,
 *   day: 3,              // nomor hari (1–31)
 *   spreadsheetIds: {
 *     qiyamul_lail: "...",
 *     isya_subuh: "...",
 *     dhuha: "...",
 *     tilawah: "...",
 *   },
 *   answers: {
 *     qiyamul_lail: "Y",
 *     isya_subuh: "T",
 *     dhuha: "Y",
 *     tilawah: "Y",
 *   }
 * }
 */
function doPost(e) {
  const output = ContentService.createTextOutput()
    .setMimeType(ContentService.MimeType.JSON);

  try {
    const payload = JSON.parse(e.postData.contents);
    const result  = prosesSemua(payload);
    output.setContent(JSON.stringify(result));
  } catch (err) {
    output.setContent(JSON.stringify({
      status:  'error',
      message: 'Parse error: ' + err.toString(),
    }));
  }
  return output;
}

/** GET — mendukung JSONP (?callback=xxx) dan JSON biasa */
function doGet(e) {
  const p      = (e && e.parameter) || {};
  const action = p.action   || '';
  const cb     = p.callback || ''; // JSONP callback name

  let result;
  try {
    if      (action === 'submit')   result = handleSubmit(p);
    else if (action === 'getNama')  result = handleGetNama();
    else result = { status: 'ok', service: 'Amal Yaumi API', version: '2.5' };
  } catch (err) {
    result = { status: 'error', message: err.toString() };
  }

  return makeResponse(result, cb);
}

/**
 * Buat ContentService response.
 * Jika ada callback (JSONP), balut dengan nama fungsi — bypass CORS sepenuhnya.
 * Jika tidak ada, kembalikan JSON biasa.
 */
function makeResponse(data, callback) {
  const json = JSON.stringify(data);
  if (callback) {
    // JSONP: browser inject <script>, tidak ada CORS
    return ContentService
      .createTextOutput(callback + '(' + json + ');')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService
    .createTextOutput(json)
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Proses submit via GET parameter.
 * Payload di-encode sebagai ?payload=<JSON>
 */
function handleSubmit(p) {
  const raw = p.payload;
  if (!raw) return { status: 'error', message: 'Parameter payload kosong.' };
  const payload = JSON.parse(decodeURIComponent(raw));
  return prosesSemua(payload);
}

/**
 * Baca daftar nama guru dari salah satu spreadsheet (qiyamul_lail).
 * Mengembalikan array nama yang sudah dibersihkan & diurutkan.
 */
function handleGetNama() {
  try {
    const SS_MASTER = '1EXAx00cVk3YEKjThT2opqd2-hGQEgBwWvo_N0GD5Va0';
    const ss    = SpreadsheetApp.openById(SS_MASTER);
    let sheet   = ss.getActiveSheet();
    const rowMulai = GAS_CONFIG.ROW_MULAI_NAMA;

    if (sheet.getLastRow() < rowMulai) {
      const allSheets = ss.getSheets();
      for (let s of allSheets) {
        if (s.getLastRow() >= rowMulai) {
          sheet = s;
          break;
        }
      }
    }

    const lastRow  = sheet.getLastRow();
    const colNama  = GAS_CONFIG.COL_NAMA;

    if (lastRow < rowMulai) return { status: 'error', message: 'Sheet kosong.' };

    const range  = sheet.getRange(rowMulai, colNama, lastRow - rowMulai + 1, 1);
    const values = range.getValues();

    const daftarNama = values
      .map(row => String(row[0]).trim())
      .filter(nama =>
        nama.length >= 3 && nama.length <= 60 &&
        !nama.includes('=') && !nama.includes(':') &&
        !/^\d/.test(nama) &&
        !/Persentasi|Jumlah|Rata-rata|Contoh|Utk|Untuk/i.test(nama)
      )
      .filter((nama, idx, arr) => arr.indexOf(nama) === idx);

    return { status: 'ok', data: daftarNama };
  } catch (err) {
    return { status: 'error', message: err.toString() };
  }
}


// ──────────────────────────────────────────────────────────────
// 🧠  LOGIKA UTAMA
// ──────────────────────────────────────────────────────────────

function prosesSemua(payload) {
  const { guru, day, days, spreadsheetIds, answers, bulan, tahun } = payload;

  // Normalisasi daftar tanggal: dukung array `days` (Banyak Hari) maupun `day` tunggal
  let targetDays = [];
  if (Array.isArray(days) && days.length > 0) {
    targetDays = days
      .map(d => parseInt(d, 10))
      .filter(d => !isNaN(d) && d >= 1 && d <= 31);
    targetDays = targetDays.filter((d, idx, arr) => arr.indexOf(d) === idx);
    targetDays.sort((a, b) => a - b);
  } else if (day !== undefined && day !== null) {
    const singleDay = parseInt(day, 10);
    if (!isNaN(singleDay) && singleDay >= 1 && singleDay <= 31) {
      targetDays = [singleDay];
    }
  }

  if (!guru || targetDays.length === 0 || !spreadsheetIds || !answers) {
    return { status: 'error', message: 'Payload tidak lengkap.' };
  }

  const log = [];
  const errors = [];

  // Proses tiap amal
  const amalList = ['qiyamul_lail', 'isya_subuh', 'dhuha', 'tilawah'];

  amalList.forEach(amalId => {
    const ssId = spreadsheetIds[amalId];
    const val  = answers[amalId];
    if (!val) {
      // Dilewati (wajar dalam Mode Pilihan)
      return;
    }
    if (!ssId) {
      errors.push(`${amalId}: Spreadsheet ID tidak ada.`);
      return;
    }

    try {
      const result = tulisBanyakHariKeSheet(ssId, guru, targetDays, val, amalId, bulan);
      log.push(`✅ ${amalId}: ${result}`);
    } catch (err) {
      errors.push(`❌ ${amalId}: ${err.toString()}`);
    }
  });

  if (errors.length > 0 && log.length === 0) {
    return { status: 'error', message: errors.join(' | ') };
  }

  return {
    status:  'ok',
    message: log.join('\n') + (errors.length ? '\nPeringatan: ' + errors.join(', ') : ''),
    detail:  { sukses: log, gagal: errors, daysCount: targetDays.length },
  };
}

// ──────────────────────────────────────────────────────────────
// 🔍  SMART CELL FINDER
// ──────────────────────────────────────────────────────────────

/**
 * Tulis nilai untuk satu atau banyak tanggal ke spreadsheet dalam sekali buka.
 * @param {string} ssId - Spreadsheet ID
 * @param {string} namaGuru - Nama lengkap guru
 * @param {number[]} days - Daftar nomor hari (1–31)
 * @param {string} val - 'Y' atau 'T'
 * @param {string} amalId - Untuk logging
 * @param {string} namaBulan - Nama bulan (misal "Desember") untuk memilih Sheet/Tab yang tepat
 * @returns {string} Pesan sukses
 */
function tulisBanyakHariKeSheet(ssId, namaGuru, days, val, amalId, namaBulan) {
  const ss = SpreadsheetApp.openById(ssId);

  // 0️⃣ Pilih sheet (tab) berdasarkan bulan (jangan fallback diam-diam jika namaBulan dikirim)
  let sheet = null;
  if (namaBulan) {
    sheet = ss.getSheetByName(String(namaBulan).toUpperCase())
      || ss.getSheetByName(String(namaBulan))
      || ss.getSheetByName(String(namaBulan).trim());
    if (!sheet) {
      throw new Error(`Tab bulan "${namaBulan}" belum tersedia di spreadsheet.`);
    }
  } else {
    sheet = ss.getActiveSheet();
  }

  // 1️⃣ Temukan baris guru (1x per spreadsheet)
  const barisGuru = cariBarisGuru(sheet, namaGuru);
  if (barisGuru < 0) {
    throw new Error(`Nama "${namaGuru}" tidak ditemukan di kolom nama.`);
  }

  // 2️⃣ Normalisasi nilai agar sesuai validasi dropdown Google Sheets
  let nilaiSheet = val;
  if (val === 'Y' || val === 'Y (Mengerjakan)') {
    nilaiSheet = 'Y (Mengerjakan)';
  } else if (val === 'T' || val === 'T (Tidak Mengerjakan)') {
    nilaiSheet = 'T (Tidak Mengerjakan)';
  }

  const isYa = nilaiSheet.startsWith('Y');
  const bgColor = isYa ? '#00b050' : '#ff0000';
  const ditulis = [];

  // 3️⃣ Tulis seluruh tanggal terpilih
  days.forEach(day => {
    const kolomTanggal = cariKolomTanggal(sheet, day);
    if (kolomTanggal < 0) {
      throw new Error(`Tanggal ke-${day} tidak ditemukan di baris header.`);
    }

    const cell = sheet.getRange(barisGuru, kolomTanggal);
    cell.setValue(nilaiSheet);
    cell.setBackground(bgColor);
    cell.setFontColor('#ffffff');
    cell.setFontWeight('bold');
    ditulis.push(day);
  });

  // Pastikan perubahan di-flush di sini agar error validasi tertangkap di blok try-catch
  SpreadsheetApp.flush();

  if (ditulis.length === 1) {
    return `Baris ${barisGuru}, Tgl ${ditulis[0]} → ${nilaiSheet}`;
  }
  return `Baris ${barisGuru}, ${ditulis.length} hari (${ditulis.join(', ')}) → ${nilaiSheet}`;
}

/**
 * Wrapper kompatibilitas untuk panggilan 1 tanggal.
 */
function tulisKeSheet(ssId, namaGuru, day, val, amalId, namaBulan) {
  return tulisBanyakHariKeSheet(ssId, namaGuru, [day], val, amalId, namaBulan);
}

// ──────────────────────────────────────────────────────────────
// 🔎  CARI BARIS NAMA GURU (Smart Search)
// ──────────────────────────────────────────────────────────────

/**
 * Mencari baris yang berisi nama guru di kolom nama.
 * Menggunakan pencarian fleksibel (trim + case-insensitive + partial match).
 * @param {Sheet} sheet
 * @param {string} namaGuru
 * @returns {number} Nomor baris (1-indexed), atau -1 jika tidak ditemukan
 */
function cariBarisGuru(sheet, namaGuru) {
  const lastRow = sheet.getLastRow();
  const colNama = GAS_CONFIG.COL_NAMA;
  const rowMulai= GAS_CONFIG.ROW_MULAI_NAMA;

  // Ambil semua nilai kolom nama sekaligus (efisien)
  const range  = sheet.getRange(rowMulai, colNama, lastRow - rowMulai + 1, 1);
  const values = range.getValues(); // [[val], [val], ...]

  const cariBersih = bersihkan(namaGuru);

  for (let i = 0; i < values.length; i++) {
    const selVal = String(values[i][0]);
    if (!selVal.trim()) continue;

    // Strategi 1: Exact match (case-insensitive, trimmed)
    if (bersihkan(selVal) === cariBersih) {
      return rowMulai + i;
    }
  }

  // Strategi 2: Partial match (nama di spreadsheet mengandung bagian dari nama yang dicari)
  for (let i = 0; i < values.length; i++) {
    const selVal = String(values[i][0]);
    if (!selVal.trim()) continue;
    const valBersih = bersihkan(selVal);
    if (valBersih.includes(cariBersih) || cariBersih.includes(valBersih)) {
      return rowMulai + i;
    }
  }

  // Strategi 3: Nama depan saja — hanya valid jika kandidat unik (tepat 1 orang)
  // untuk menghindari salah baris pada nama depan umum seperti Ahmad / Muhammad
  const namaDepan = cariBersih.split(' ')[0];
  const kandidatNamaDepan = [];
  for (let i = 0; i < values.length; i++) {
    const selVal = bersihkan(String(values[i][0]));
    if (!selVal) continue;
    const kataPertama = selVal.split(' ')[0];
    if (kataPertama === namaDepan) {
      kandidatNamaDepan.push(rowMulai + i);
    }
  }
  if (kandidatNamaDepan.length === 1) {
    return kandidatNamaDepan[0];
  }

  return -1;
}

/**
 * Bersihkan string: trim + lowercase + hapus karakter khusus
 */
function bersihkan(str) {
  return str.trim().toLowerCase()
    .replace(/[''`]/g, "'")   // normalize apostrof
    .replace(/\s+/g, ' ');     // normalize spasi
}

// ──────────────────────────────────────────────────────────────
// 🔎  CARI KOLOM TANGGAL (Smart Search)
// ──────────────────────────────────────────────────────────────

/**
 * Mencari kolom yang berisi angka tanggal di baris header.
 * Mendukung format header: angka (1,2,...), teks "1", "01", dll.
 * @param {Sheet} sheet
 * @param {number} day - Nomor hari yang dicari
 * @returns {number} Nomor kolom (1-indexed), atau -1
 */
function cariKolomTanggal(sheet, day) {
  const lastCol = sheet.getLastColumn();
  const colMulai= GAS_CONFIG.COL_DATA_MULAI;
  const rows    = GAS_CONFIG.ROWS_HEADER_TANGGAL;

  for (const rowHeader of rows) {
    const range  = sheet.getRange(rowHeader, colMulai, 1, lastCol - colMulai + 1);
    const values = range.getValues()[0]; // baris tunggal

    for (let i = 0; i < values.length; i++) {
      const cell = values[i];
      // Parse ke angka, cek apakah sama dengan day
      const num = parseInt(String(cell).trim(), 10);
      if (!isNaN(num) && num === day) {
        return colMulai + i;
      }
    }
  }

  // Fallback: asumsikan kolom = COL_DATA_MULAI + (day - 1)
  // Ini berlaku jika format header adalah angka berurutan mulai dari 1
  Logger.log(`Fallback: tidak ditemukan header day=${day}, gunakan kolom posisi = ${colMulai + day - 1}`);
  return colMulai + day - 1;
}

// ──────────────────────────────────────────────────────────────
// 🧪  TEST MANUAL (Jalankan dari GAS editor untuk debug)
// ──────────────────────────────────────────────────────────────

function testManual() {
  const payload = {
    guru:    'Abdul Halim, S.Pd.I., Gr',
    tanggal: '2026-10-03',
    hari:    'Sabtu',
    bulan:   'Oktober',
    tahun:   2026,
    days:    [3, 4],
    spreadsheetIds: {
      qiyamul_lail: '1EXAx00cVk3YEKjThT2opqd2-hGQEgBwWvo_N0GD5Va0',
      isya_subuh:   '1r8vJIxzg67Q0-G92g5SSvjXEJtAj0h9b_DqyzqnwQlI',
      dhuha:        '1_gV-vBlGDkVwuvwhCeJT1mPlZmWE-XcuoAfHIGSXu_c',
      tilawah:      '1fFlDpFonYR6eUC87TpBMqe0JOQyy6LjBtzCxBldQ1iA',
    },
    answers: {
      qiyamul_lail: 'Y',
      isya_subuh:   'Y',
      dhuha:        'T',
      tilawah:      'Y',
    },
  };

  const result = prosesSemua(payload);
  Logger.log(JSON.stringify(result, null, 2));
}

/**
 * Test pencarian nama saja — jalankan untuk validasi sebelum deploy
 */
function testCariNama() {
  const ssId = '1EXAx00cVk3YEKjThT2opqd2-hGQEgBwWvo_N0GD5Va0';
  const ss    = SpreadsheetApp.openById(ssId);
  const sheet = ss.getActiveSheet();

  const namaTes = [
    'Abdul Halim, S.Pd.I., Gr',
    'Abdurrahman',
    'Ahmad Fauzi, S.Pd',
  ];

  namaTes.forEach(nama => {
    const baris = cariBarisGuru(sheet, nama);
    Logger.log(`"${nama}" → baris ${baris}`);
  });
}

/**
 * Test pencarian kolom tanggal — jalankan untuk validasi
 */
function testCariKolom() {
  const ssId = '1EXAx00cVk3YEKjThT2opqd2-hGQEgBwWvo_N0GD5Va0';
  const ss    = SpreadsheetApp.openById(ssId);
  const sheet = ss.getActiveSheet();

  [1, 3, 15, 31].forEach(day => {
    const kolom = cariKolomTanggal(sheet, day);
    Logger.log(`Hari ke-${day} → kolom ${kolom}`);
  });
}
