"use strict";
/* ====================================================================
   state.js — dữ liệu mặc định, state chung, các hàm tiện ích dùng khắp nơi
   (ngày tháng, định dạng tiền, số dư...). File này KHÔNG chứa logic
   render hay xử lý sự kiện của tab nào — chỉ là nền dùng chung.
   Phải load TRƯỚC mọi file js/ khác.

   LƯU Ý: normalizeData() có gọi tinhLichTraNo()/monthKeyAdd() ở vayno-tinh.js.
   Hợp lệ vì normalizeData chỉ được GỌI sau khi mọi file đã load xong
   (từ driveLoad), không phải lúc parse file này.
   ==================================================================== */

var DEFAULT_DATA = {
  settings: { soDuDauKy: 0, ngayBatDau: todayStr() },   // tài khoản mới: số dư đầu kỳ 0, bắt đầu từ hôm nay
  journal: {},
  categories: { thu: [
    { id: "luong", ten: "Lương", chiTieu: 0 },
    { id: "thuHoiChoVay", ten: "Thu hồi cho vay", chiTieu: 0 },
    { id: "nhanTienVay", ten: "Nhận tiền vay", chiTieu: 0, khongDuTru: true }
  ], chi: [
    { id: "an", ten: "Ăn", chiTieu: 0 },
    { id: "xang", ten: "Xăng", chiTieu: 0 },
    { id: "tieu", ten: "Tiêu", chiTieu: 0 },
    { id: "traNo", ten: "Trả nợ", chiTieu: 0 },
    { id: "choVay", ten: "Cho vay", chiTieu: 0, khongDuTru: true }
  ]},
  duTru: { thu: {}, chi: {} },
  vayNo: { choVay: [], vayNoPhaiTra: [] }
};

var state = {
  data: null,
  driveFileId: null,
  dirty: false,
  saving: false,
  loading: true,
  errorMsg: null,
  lastSync: null,
  tab: 'sotay',
  soTayMonth: null,   // "YYYY-MM"
  dongTienYear: null,
  dtMk: null,             // tháng đang xem ở màn Dòng tiền (Thực tế & dự kiến); null = tháng hiện tại
  dtMoDong: null, dtChiHet: false, dtHorizon: 12, dtBangNam: false,
  dtThang: null,          // tháng đang xem ở tab Dòng tiền trên điện thoại (mỗi lần 1 tháng)
  editingDate: null,
  soTaySearch: '',
  soTayFrom: '',
  soTayTo: '',
  coBanMoi: false,        // trên mạng đã có bản app mới hơn bản đang chạy (xem kiemTraBanMoi ở app.js)
  taiLoi: false,          // lần tải Drive gần nhất THẤT BẠI (khác với 'chưa có file'): cấm tạo file mới đè lên file thật
  offline: false,         // đang dùng dữ liệu trên máy, CHƯA kết nối Drive (không có token): thay đổi nằm trong nháp, bấm "Đồng bộ" để đẩy lên
  offlineTu: null,        // thời điểm của bản dữ liệu trên máy đang mở (ms)
  lanDongBoCuoi: null,    // lần đồng bộ Drive gần nhất của máy này (ms); null = chưa đồng bộ lần nào
  imp: null,              // nhập CSV/Excel đang làm dở ở Sổ tay (xem js/nhap.js)
  dmTab: 'danhmuc',       // phần đang xem ở tab Cài đặt: danhmuc | tien | kehoach | hienthi | ungdung (xem DM_TAB ở danhmuc.js)
  dmForm: null,           // bảng trượt sửa danh mục / ví / số dư đầu kỳ ở tab Cài đặt: { loai:'cat'|'cfg'|'vi', kind?, id? }
  mtForm: null,           // form mục tiêu tiết kiệm ở tab Cài đặt (như dkForm)
  dkForm: null,           // form giao dịch định kỳ ở tab Cài đặt: null = đóng, {id:''} = thêm mới, {id:'dk_x'} = sửa
  viFormOpen: false,      // form chuyển tiền giữa ví đang mở
  viChon: '',             // ví chọn gần nhất ở form nhập (mặc định: ví đầu tiên)
  backupMo: false,        // true = đang mở danh sách bản sao lưu
  backupDs: null,         // danh sách bản sao lưu đã tải ở tab Cài đặt (null = chưa tải)
  backupBusy: false,
  soTayCat: '',           // lọc bảng theo danh mục: '' | 'thu:<id>' | 'chi:<id>'
  soTayDetailDate: null,  // ngày đang bung chi tiết giao dịch
  fullFormOpen: false,    // form nhập đầy đủ ở Sổ tay đang mở (mặc định gấp lại, thẻ "Ghi nhanh" lo việc thường ngày)
  // thẻ "Ghi nhanh" ở đầu Sổ tay. Bản nháp (amt/note/date) giữ ở đây chứ không chỉ trong ô nhập,
  // để vẽ lại trang (poll Drive, đổi tab) không làm mất số vừa gõ.
  qa: { kind: 'chi', cat: {}, amt: '', note: '', date: '', wallet: '', open: false, khoa: false },   // open: bảng ghi khoản đang mở; khoa: mở từ màn khóa PIN (chỉ ghi vào hàng chờ, ẩn số dư / lịch sử)
  soTayEditIid: null,     // iid dòng chi tiết đang sửa (null = không sửa gì)
  dkSom: null,            // "id|mk" khoản định kỳ CHƯA tới hạn được mở từ chuông: thẻ định kỳ ở Sổ tay hiện thêm khoản này (ghi sớm)
  soTayGioiHan: {},       // số ngày đang hiện ở "Chi tiết theo ngày", theo tháng (thiếu = mặc định, xem SO_NGAY_HIEN ở sotay.js)
  khoaDuyet: null,        // bước duyệt khoản ghi lúc khóa: null = đóng, { ds: [khoản chờ], bo: { id: true } } (xem ghiKhoaDuyet* ở sotay.js)
  soTayVuaGhi: null,      // iid khoản vừa ghi bằng bảng ghi khoản: chỉ để hiện dần 1 lần ở lần vẽ kế tiếp
  nguoiMo: null,          // tab Vay - Nợ: khóa người đang mở ở thẻ "Sổ nợ theo đối tượng"
  nhanMo: null,           // tab Báo cáo: khóa nhãn đang mở ở thẻ "Theo nhãn" (null = gấp hết)
  hmMoHet: false,         // tab Báo cáo: mở hết nhóm "Ổn" ở thẻ Hạn mức (mặc định chỉ hiện 3)
  soTayOpenIid: null,     // iid khoản đang mở nút Sửa / Xóa trong danh sách ngày
  soTayLocMo: false,      // khung tìm kiếm & lọc ở "Chi tiết theo ngày" đang mở
  // bản nháp mô phỏng — CHỈ nằm trong RAM, không bao giờ ghi vào data/Drive.
  // Thoát trang / đăng xuất / tải lại từ Drive là mất sạch (cố ý).
  mp: { data: null, napLuc: null, horizon: 24, formOpen: false, editIdx: -1, dieuChinh: [] },
};

/* ====================================================================
   LIÊN KẾT journal <-> khoản vay/cho vay (refs)
   Mỗi entry journal có thêm mảng refs:
     [{ loanId, loai, soTien, note, ky }]
   loai cho biết số tiền đó nằm ở thu/chi và danh mục nào (REF_MAP).
   Nhờ refs mà xóa/sửa khoản vay biết chính xác phải sửa giao dịch nào,
   thay vì để lại giao dịch mồ côi làm số dư sai.
   ==================================================================== */
var REF_MAP = {
  nhanTienVay:  { kind: 'thu', cat: 'nhanTienVay'  },
  thuHoiChoVay: { kind: 'thu', cat: 'thuHoiChoVay' },
  choVay:       { kind: 'chi', cat: 'choVay'       },
  traNo:        { kind: 'chi', cat: 'traNo'        },
  tatToan:      { kind: 'chi', cat: 'traNo'        },
  // khoản đầu tư (dautu.js): tiền bỏ vốn / thu về. Cùng cơ chế ref như vay nợ nhưng loanId là id khoản đầu tư (d.dauTu)
  dauTuVon:     { kind: 'chi', cat: 'dauTuVon'     },
  dauTuThu:     { kind: 'thu', cat: 'dauTuThu'     },
  // Quỹ chung (quychung-tinh.js): dòng CHIA ĐÔI sau khi chốt đợt đồng bộ. Khác các loại trên: danh mục nằm ngay trên ref
  // (r.kind, r.cat) và số tiền có thể ÂM. Bảng này chỉ để các chỗ duyệt REF_MAP biết loại này có tồn tại; đọc ref thì dùng refMap(r).
  quyBu:        { kind: 'chi', cat: 'quyChung'     }
};
// kind / danh mục của 1 ref. Mọi chỗ cộng tiền từ refs phải đi qua hàm này (không đọc thẳng REF_MAP[r.loai]):
// ref Quỹ chung mang danh mục riêng của nó.
function refMap(r){
  if (!r) return null;
  if (r.loai === 'quyBu') return (r.kind === 'thu' || r.kind === 'chi') && r.cat ? { kind: r.kind, cat: r.cat } : null;
  return REF_MAP[r.loai] || null;
}
// refs của ngày TRỪ dòng chia đôi Quỹ chung (dòng đó không phải giao dịch thật, chỉ chỉnh số theo danh mục)
function refsThat(e){ return ((e && e.refs) || []).filter(function(r){ return r.loai !== 'quyBu'; }); }
// nhãn tiếng Việt của từng loại ref, dùng khi báo cho người dùng biết 1 ngày ở Sổ tay
// đang chứa giao dịch gì của khoản vay (sotay.js nhánh delDay).
var REF_LABEL = {
  nhanTienVay:  'Nhận tiền vay',
  thuHoiChoVay: 'Thu hồi cho vay',
  choVay:       'Cho vay (chi)',
  traNo:        'Trả nợ',
  tatToan:      'Tất toán',
  dauTuVon:     'Bỏ vốn đầu tư',
  dauTuThu:     'Thu về từ đầu tư',
  quyBu:        'Quỹ chung (chia đôi)'
};

function blankEntry(){ return { thu: {}, chi: {}, ghiChu: '', refs: [], items: [] }; }

// bỏ đúng 1 mẩu ghi chú do app tự sinh ra khỏi chuỗi "a; b; c".
// Chỉ bỏ MỘT mẩu (mẩu đầu khớp): 2 khoản giống hệt nhau trong ngày (cùng nội dung, cùng số tiền) sinh ra 2 mẩu
// giống nhau, xóa 1 khoản không được làm mất cả 2 mẩu.
function journalRemoveNote(entry, note){
  if (!note || !entry.ghiChu) return;
  var parts = entry.ghiChu.split('; ');
  var i = parts.indexOf(note);
  if (i < 0) return;
  parts.splice(i, 1);
  entry.ghiChu = parts.join('; ');
}
// mẩu ghi chú NGÀY mà 1 dòng chi tiết đã sinh ra. Dòng mới lưu sẵn trong it.gc; dòng cũ chưa có gc thì đoán theo
// cách ghi phổ biến "<nội dung> <số tiền>" (ghi nhanh, nhập file, định kỳ, form đầy đủ khi chỉ có 1 khoản).
function itemGhiChuNgay(it){
  return it.gc || (it.ghiChu ? it.ghiChu + ' ' + fmt(Math.round(num(it.soTien))) : '');
}
// xóa 1 dòng chi tiết thì mẩu ghi chú của nó trong cột Nội dung cũng phải đi theo (trước đây tiền trừ mà chữ vẫn còn).
// Gọi TRƯỚC khi bỏ it khỏi e.items. Mẩu dùng chung bởi nhiều dòng (1 lần lưu form đầy đủ nhiều danh mục) chỉ bị gỡ
// khi không còn dòng nào khác dùng nó: so số mẩu đang có với số dòng còn lại cùng mẩu.
function entryGoGhiChuCuaItem(e, it){
  var seg = itemGhiChuNgay(it);
  if (!seg || !e.ghiChu) return;
  var soMau = e.ghiChu.split('; ').filter(function(s){ return s === seg; }).length;
  if (!soMau) return;
  var conDung = entryItems(e).filter(function(x){ return x !== it && itemGhiChuNgay(x) === seg; }).length;
  if (soMau > conDung) journalRemoveNote(e, seg);
}

function entryIsEmpty(entry){
  var hasThu = Object.keys(entry.thu || {}).some(function(k){ return num(entry.thu[k]) !== 0; });
  var hasChi = Object.keys(entry.chi || {}).some(function(k){ return num(entry.chi[k]) !== 0; });
  return !hasThu && !hasChi && !(entry.ghiChu || '').trim() && !(entry.refs || []).length;
}

// ghi 1 giao dịch do khoản vay sinh ra: gắn ref (tiền vào danh mục do entryTinhLai) + thêm ghi chú
function journalAddRef(date, loanId, loai, soTien, note, extra){
  var m = REF_MAP[loai];
  if (!m || num(soTien) <= 0) return;
  var e = state.data.journal[date] || blankEntry();
  e.refs = e.refs || [];
  if (note) e.ghiChu = e.ghiChu ? (e.ghiChu + '; ' + note) : note;
  var ref = { loanId: loanId, loai: loai, soTien: num(soTien), note: note || '' };
  if (extra) Object.keys(extra).forEach(function(k){ ref[k] = extra[k]; });
  e.refs.push(ref);
  entryTinhLai(e);
  state.data.journal[date] = e;
}

// GẮN ref vào số tiền người dùng vừa nhập ở form Sổ tay (không thêm ghi chú) — dùng cho form có chọn
// khoản vay/cho vay. Số tiền đó thuộc tầng refs nên nơi gọi KHÔNG được tạo dòng items cho nó (đếm 2 lần).
function journalTagRef(date, loanId, loai, soTien, extra){
  var m = REF_MAP[loai];
  if (!m || num(soTien) <= 0) return;
  var e = state.data.journal[date];
  if (!e) return;
  e.refs = e.refs || [];
  var ref = { loanId: loanId, loai: loai, soTien: num(soTien), note: '' };
  if (extra) Object.keys(extra).forEach(function(k){ ref[k] = extra[k]; });
  e.refs.push(ref);
  entryTinhLai(e);
}

// xóa các ref khớp điều kiện (tiền tương ứng tự mất khỏi thu/chi qua entryTinhLai).
// loai/ky để null nếu muốn xóa tất cả. Trả về danh sách đã xóa để báo cho người dùng.
function journalRemoveRefs(loanId, loai, ky){
  var removed = [];
  Object.keys(state.data.journal).forEach(function(date){
    var e = state.data.journal[date];
    if (!e.refs || !e.refs.length) return;
    var keep = [];
    e.refs.forEach(function(r){
      var match = r.loanId === loanId
        && (loai == null || r.loai === loai)
        && (ky == null || num(r.ky) === num(ky));
      var m = refMap(r);
      if (!match || !m){ keep.push(r); return; }
      journalRemoveNote(e, r.note);
      removed.push({ date: date, loai: r.loai, soTien: num(r.soTien), ky: r.ky });
    });
    e.refs = keep;
    entryTinhLai(e);
    if (entryIsEmpty(e)) delete state.data.journal[date];
  });
  invalidateBalanceCache();
  return removed;
}

function journalRemoveLoanRefs(loanId){ return journalRemoveRefs(loanId, null, null); }

// sửa/ghi lại giao dịch "một lần duy nhất" của khoản vay (Nhận tiền vay, Cho vay):
// xóa bản cũ ở bất kỳ ngày nào rồi ghi lại theo số/ngày mới -> không bao giờ cộng dồn
function journalUpsertRef(date, loanId, loai, soTien, note){
  journalRemoveRefs(loanId, loai, null);
  journalAddRef(date, loanId, loai, soTien, note);
  invalidateBalanceCache();
}

// tổng tiền của 1 danh mục trong 1 ngày mà ĐANG bị ràng buộc bởi khoản vay
// (phần này không cho sửa tay ở Sổ tay, phải sửa từ tab Vay - Nợ)
function entryRefSum(entry, kind, cat){
  var s = 0;
  (entry.refs || []).forEach(function(r){
    var m = refMap(r);
    if (m && m.kind === kind && m.cat === cat) s += num(r.soTien);
  });
  return s;
}

/* ====================================================================
   TẦNG CHI TIẾT GIAO DỊCH (items) — NGUỒN SỰ THẬT CỦA TIỀN TRONG NGÀY
   entry.items[] = { iid, kind:'thu'|'chi', catId, soTien, ghiChu }
   CHỈ chứa các giao dịch NHẬP TAY. Phần tiền do khoản vay sinh ra nằm ở
   entry.refs[] và CỐ Ý không đưa vào items.

   Tiền của 1 ngày chỉ có 2 nguồn gốc: items (nhập tay) + refs (khoản vay).
   entry.thu / entry.chi là số TỔNG THEO DANH MỤC được TÍNH LẠI từ 2 nguồn đó bằng
   entryTinhLai(): cách đọc nhanh cho mọi phép tính (thuTotal, chiTotal, balanceCache,
   dòng tiền, biểu đồ, xuất Excel) và để các bản app cũ (chỉ đọc thu/chi) vẫn đọc được file.

     e[kind][cat] === itemsSum(e, kind, cat) + entryRefSum(e, kind, cat)

   => KHÔNG ghi thẳng vào e.thu / e.chi. Mọi thay đổi tiền đi qua entryAddItem /
      entryUpdateItem / entryDeleteItem (items) hoặc journalAddRef / journalTagRef /
      journalRemoveRefs (refs); các hàm đó tự gọi entryTinhLai. Nhờ vậy hết cảnh "2 nơi lệch nhau".
   Lúc NẠP file: migrateEntryItems + repairEntryItems coi số tổng đã lưu là đúng (không đổi số dư
   của người dùng) và đưa phần lệch vào dòng "(chưa chi tiết)", rồi entryTinhLai chốt lại.
   journalKiemTra() liệt kê ngày nào thu/chi lệch nguồn gốc (dùng trong test).
   ==================================================================== */
var _iidSeq = 0;
function newIid(){ return 'i' + (_iidSeq++).toString(36) + '_' + Date.now().toString(36); }

function entryItems(entry){ return (entry && Array.isArray(entry.items)) ? entry.items : []; }

function itemsSum(entry, kind, catId){
  var s = 0;
  entryItems(entry).forEach(function(it){
    if (it.kind === kind && it.catId === catId) s += num(it.soTien);
  });
  return s;
}

// Tính lại e.thu / e.chi từ nguồn gốc (items + refs). Danh mục về 0 thì bỏ key.
// Là NƠI DUY NHẤT sinh ra số trong e.thu / e.chi sau khi đã nạp (xem khối chú thích phía trên).
function entryTinhLai(e){
  var out = { thu: {}, chi: {} };
  function cong(kind, cat, v){ if (v) out[kind][cat] = (out[kind][cat] || 0) + v; }
  entryItems(e).forEach(function(it){
    if (it.kind === 'thu' || it.kind === 'chi') cong(it.kind, it.catId, num(it.soTien));
  });
  (e.refs || []).forEach(function(r){
    var m = refMap(r);
    if (m) cong(m.kind, m.cat, num(r.soTien));
  });
  // bỏ danh mục về 0. Danh mục hệ thống Quỹ chung được ÂM (bù phần chia đôi của khoản bên kia, xem quychung-tinh.js)
  ['thu', 'chi'].forEach(function(k){
    Object.keys(out[k]).forEach(function(c){ if (c === 'quyChung' ? Math.abs(out[k][c]) <= 0.004 : out[k][c] <= 0.004) delete out[k][c]; });
  });
  e.thu = out.thu; e.chi = out.chi;
  return e;
}
var _soNgayLechLucNap = 0;   // số ngày file lệch số lúc nạp lần gần nhất (chỉ để chẩn đoán / test)
// các chỗ thu/chi của ngày lệch so với nguồn gốc (items + refs): [{ date, kind, catId, daLuu, tinhLai }]
function journalKiemTra(journal){
  var ds = [];
  var j = journal || state.data.journal;
  Object.keys(j).forEach(function(date){
    var e = j[date], t = entryTinhLai({ items: e.items, refs: e.refs });
    ['thu', 'chi'].forEach(function(kind){
      var cats = {};
      Object.keys(e[kind] || {}).forEach(function(c){ cats[c] = 1; });
      Object.keys(t[kind]).forEach(function(c){ cats[c] = 1; });
      Object.keys(cats).forEach(function(c){
        var a = num((e[kind] || {})[c]), b = num(t[kind][c]);
        if (Math.abs(a - b) > 0.01) ds.push({ date: date, kind: kind, catId: c, daLuu: a, tinhLai: b });
      });
    });
  });
  return ds;
}

// giờ ghi của một dòng chi tiết ("07:42"), chỉ đặt cho khoản ghi bằng Ghi nhanh: it.gio. luc = thời điểm ghi (ms).
// Chỉ nhận khi khoản thuộc ĐÚNG NGÀY ghi (ghi bù cho hôm qua thì giờ ghi không nói gì về lúc tiêu nên bỏ); không có giờ thì KHÔNG có trường.
function itemDatGio(it, ngay, luc){
  var d = new Date(luc);
  var homNay = d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  if (isFinite(d.getTime()) && ngay === homNay) it.gio = pad2(d.getHours()) + ':' + pad2(d.getMinutes()); else delete it.gio;
}
// giờ ghi để HIỆN ra của một khoản trong ngày `ngay`: it.gio nếu có (khoản ghi trên màn khóa), không thì suy từ it.iid
// (iid = 'i' + số thứ tự + '_' + thời điểm tạo ms base36, có từ commit đầu tiên nên khoản cũ cũng có). Chỉ nhận khi khoản được tạo
// đúng NGÀY của nó (ghi bù ngày khác thì giờ tạo không nói gì về lúc tiêu). Trả '' nếu không có.
function itemGioHien(it, ngay){
  if (!it) return '';
  if (it.gio && /^\d{2}:\d{2}$/.test(it.gio)) return it.gio;
  var m = /^i[0-9a-z]+_([0-9a-z]+)$/.exec(String(it.iid || ''));
  if (!m) return '';
  var t = parseInt(m[1], 36);
  if (!(t > 1.6e12 && t < 4.1e12)) return '';      // ngoài 2020 – 2100: không phải dấu thời gian
  var d = new Date(t);
  var homTao = d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  return homTao === ngay ? pad2(d.getHours()) + ':' + pad2(d.getMinutes()) : '';
}
function entryFindItem(entry, iid){
  var arr = entryItems(entry);
  for (var i=0;i<arr.length;i++){ if (arr[i].iid === iid) return arr[i]; }
  return null;
}

function entryAddItem(date, kind, catId, soTien, ghiChu, walletId){
  var v = num(soTien);
  if (!date || !catId || (kind !== 'thu' && kind !== 'chi') || v <= 0) return null;
  var e = state.data.journal[date] || blankEntry();
  e.thu = e.thu || {}; e.chi = e.chi || {}; e.refs = e.refs || [];
  e.items = Array.isArray(e.items) ? e.items : [];
  var it = { iid: newIid(), kind: kind, catId: catId, soTien: v, ghiChu: ghiChu || '',
             walletId: walletById(walletId) ? walletId : viMacDinhId() };
  e.items.push(it);
  entryTinhLai(e);
  state.data.journal[date] = e;
  invalidateBalanceCache();
  return it;
}

// sửa 1 dòng: đổi được cả số tiền, nội dung, loại thu/chi và danh mục.
// Trừ hết ở chỗ cũ rồi cộng vào chỗ mới -> không bao giờ cộng dồn sai.
// sửa 1 dòng chi tiết (đổi số tiền / nội dung) thì mẩu ghi chú của nó trong cột Nội dung của ngày cũng đổi theo.
// segCu = mẩu cũ (tính TRƯỚC khi sửa dòng), segMoi = mẩu mới ('' nếu dòng không còn nội dung).
//  - mẩu của riêng dòng này: thay tại chỗ (giữ nguyên thứ tự), hoặc bỏ nếu không còn nội dung
//  - mẩu dùng chung với dòng khác (1 lần lưu form đầy đủ nhiều danh mục): để nguyên cho các dòng kia, dòng này có mẩu riêng
//  - không tìm thấy mẩu cũ (người dùng đã tự sửa chữ ở ngày): KHÔNG đụng vào chữ đó
//  - dòng trước đó chưa có nội dung mà giờ có: thêm mẩu mới vào cuối
function entryDoiGhiChuCuaItem(e, it, segCu, segMoi){
  if (segMoi === segCu) return;
  var mau = e.ghiChu ? e.ghiChu.split('; ') : [];
  var viTri = segCu ? mau.indexOf(segCu) : -1;
  if (segCu && viTri >= 0){
    var soMau = mau.filter(function(s){ return s === segCu; }).length;
    var conDung = entryItems(e).filter(function(x){ return x !== it && itemGhiChuNgay(x) === segCu; }).length;
    if (soMau > conDung){
      if (segMoi) mau[viTri] = segMoi; else mau.splice(viTri, 1);
      e.ghiChu = mau.join('; ');
    } else if (segMoi){
      e.ghiChu = e.ghiChu ? e.ghiChu + '; ' + segMoi : segMoi;
    }
  } else if (!segCu && segMoi){
    e.ghiChu = e.ghiChu ? e.ghiChu + '; ' + segMoi : segMoi;
  }
  if (segMoi) it.gc = segMoi; else delete it.gc;
}

function entryUpdateItem(date, iid, soTien, ghiChu, kindMoi, catIdMoi, walletIdMoi){
  var e = state.data.journal[date];
  if (!e) return false;
  var it = entryFindItem(e, iid);
  if (!it) return false;
  var v = num(soTien);
  if (v <= 0) return false;
  var kindM = (kindMoi === 'thu' || kindMoi === 'chi') ? kindMoi : it.kind;
  var catM  = catIdMoi || it.catId;
  var segCu = itemGhiChuNgay(it);
  it.kind = kindM; it.catId = catM; it.soTien = v;
  if (ghiChu != null) it.ghiChu = ghiChu;
  entryDoiGhiChuCuaItem(e, it, segCu, it.ghiChu ? it.ghiChu + ' ' + fmt(Math.round(v)) : '');
  if (walletIdMoi && walletById(walletIdMoi)) it.walletId = walletIdMoi;
  entryTinhLai(e);
  invalidateBalanceCache();
  return true;
}

function entryDeleteItem(date, iid){
  var e = state.data.journal[date];
  if (!e || !Array.isArray(e.items)) return false;
  var idx = -1;
  for (var i=0;i<e.items.length;i++){ if (e.items[i].iid === iid){ idx = i; break; } }
  if (idx < 0) return false;
  var it = e.items[idx];
  entryGoGhiChuCuaItem(e, it);
  e.items.splice(idx, 1);
  entryTinhLai(e);
  if (entryIsEmpty(e)) delete state.data.journal[date];
  invalidateBalanceCache();
  return true;
}

// dữ liệu cũ chưa có items -> sinh 1 item cho mỗi danh mục có tiền nhập tay.
// Chi tiết thật của quá khứ không tách được (chưa từng được lưu), lấy ghi chú của ngày.
function migrateEntryItems(e){
  if (Array.isArray(e.items)) return false;
  e.items = [];
  ['thu','chi'].forEach(function(kind){
    var bucket = e[kind];
    if (!bucket || typeof bucket !== 'object') return;
    Object.keys(bucket).forEach(function(catId){
      var conLai = num(bucket[catId]) - entryRefSum(e, kind, catId);
      if (conLai > 0.004){
        e.items.push({ iid: newIid(), kind: kind, catId: catId, soTien: conLai, ghiChu: e.ghiChu || '' });
      }
    });
  });
  return true;
}

// chữa lệch giữa số tổng đã LƯU trong file và items + refs, CHỈ dùng lúc nạp file / sau khi form đầy đủ
// sửa tổng theo danh mục. Thiếu -> thêm dòng "(chưa chi tiết)"; thừa -> trừ dần từ dòng mới nhất.
// Coi số tổng đã lưu là đúng để không đổi số dư của người dùng; xong thì gọi entryTinhLai để chốt.
function repairEntryItems(e){
  e.items = Array.isArray(e.items) ? e.items : [];
  ['thu','chi'].forEach(function(kind){
    var bucket = e[kind];
    if (!bucket || typeof bucket !== 'object') return;
    var cats = {};
    Object.keys(bucket).forEach(function(c){ cats[c] = 1; });
    e.items.forEach(function(it){ if (it.kind === kind) cats[it.catId] = 1; });
    Object.keys(cats).forEach(function(catId){
      var lech = (num(bucket[catId]) - entryRefSum(e, kind, catId)) - itemsSum(e, kind, catId);
      if (lech > 0.004){
        e.items.push({ iid: newIid(), kind: kind, catId: catId, soTien: lech, ghiChu: '(chưa chi tiết)', walletId: viMacDinhId() });
      } else if (lech < -0.004){
        var con = -lech;
        for (var i = e.items.length - 1; i >= 0 && con > 0.004; i--){
          var it = e.items[i];
          if (it.kind !== kind || it.catId !== catId) continue;
          var tru = Math.min(con, num(it.soTien));
          it.soTien = num(it.soTien) - tru;
          con -= tru;
          if (num(it.soTien) <= 0.004) e.items.splice(i, 1);
        }
      }
    });
  });
}

// tên danh mục để hiển thị. Danh mục đã bị xóa khỏi settings mà journal còn tiền
// -> trả về chính id trong ngoặc để không biến mất khỏi bảng chi tiết.
// màu danh mục: màu người dùng chọn (c.mau) hoặc màu mặc định theo vị trí trong danh sách,
// để biểu đồ và chấm màu luôn nhất quán giữa các lần vẽ (trước đây màu theo thứ tự lọc, đổi mỗi lần)
var CAT_PALETTE = ['#3d7ea6','#d98a00','#7b5ea7','#8a5a1c','#4f4a9c','#9c3f63','#2b8a9e','#9b8a76'];   // không có xanh lá / đỏ: hai màu này chỉ báo thu / chi
function catMau(kind, catId){
  var arr = (state.data.categories[kind] || []);
  for (var i = 0; i < arr.length; i++){
    if (arr[i].id === catId) return /^#[0-9a-f]{6}$/i.test(arr[i].mau || '') ? arr[i].mau : CAT_PALETTE[i % CAT_PALETTE.length];
  }
  return '#9ca3af';
}
function catDot(kind, catId){
  return '<span class="cat-dot" style="background:'+catMau(kind, catId)+'"></span>';
}

function catTen(kind, catId){
  var arr = (state.data.categories[kind] || []);
  for (var i=0;i<arr.length;i++){ if (arr[i].id === catId) return arr[i].ten; }
  if (catId === 'quyChung') return 'Quỹ chung (chia đôi)';
  return '(' + catId + ')';
}

// danh mục do tab Vay - Nợ sinh/dùng: xóa đi là tiền khoản vay mất chỗ hiển thị
// quyChung: phần chia đôi của Quỹ chung (quychung-tinh.js); napQuy: tiền nạp vào ví quỹ ở chế độ Sổ quỹ (không phải thu nhập)
var CAT_HE_THONG = { thu: { nhanTienVay: 1, thuHoiChoVay: 1, dieuChinh: 1, dauTuThu: 1, quyChung: 1, napQuy: 1 }, chi: { choVay: 1, traNo: 1, dieuChinh: 1, dauTuVon: 1, quyChung: 1 } };
// số NGÀY trong Sổ tay còn tiền ở danh mục này (>0 thì không được xóa danh mục)
// các khoản định kỳ đang trỏ vào danh mục này (bật hay tắt đều tính): xóa danh mục sẽ làm chúng mồ côi
function catDangDuocDinhKyDung(kind, catId){
  return (state.data.dinhKy || []).filter(function(dk){ return dk.kind === kind && dk.catId === catId; });
}
function catDangCoTien(kind, catId){
  var n = 0;
  Object.keys(state.data.journal).forEach(function(d){
    var e = state.data.journal[d];
    if (num((e[kind] || {})[catId]) > 0 || entryItems(e).some(function(it){ return it.kind === kind && it.catId === catId; })) n++;
  });
  return n;
}

// đoạn giải thích dài gấp lại sau nút ⓘ: nhìn số liệu trước, đọc luật sau (CSS .giai-thich).
// noiDung là HTML do code tự dựng, KHÔNG đưa text người dùng vào đây.
function ghiChuGon(noiDung, nhan){
  return '<details class="giai-thich"><summary>ⓘ '+(nhan || 'Giải thích')+'</summary><div>'+noiDung+'</div></details>';
}

/* GIẢI THÍCH CÓ SỐ THẬT: mỗi con số quan trọng được giải thích bằng 2 phần — cách tính bằng chữ, và PHÉP TÍNH bằng chính số trên màn hình
   (VD "80.000 − 1.212.600 = −1.132.600"), để người dùng tự đối chiếu. Dùng:
     giaiThichSo([ { ten:'Để dành được', ct:'Thu nhập − Chi tiêu', pt: ptCong([thu, -chi], thu - chi) }, ... ], 'Cách tính các số này')
   soGt: số nguyên có dấu chấm ngăn nghìn, âm ghi "−". ptCong: các số hạng có dấu cộng / trừ rồi "= kết quả" (số hạng 0 ở sau bị bỏ). */
function soGt(n){ var r = Math.round(Number(n) || 0); return (r < 0 ? '−' : '') + Math.abs(r).toLocaleString('vi-VN'); }
function ptCong(ds, kq){
  var s = '';
  ds.forEach(function(v, i){
    var r = Math.round(Number(v) || 0);
    if (i === 0) s += soGt(r);
    else if (r !== 0) s += (r < 0 ? ' − ' : ' + ') + Math.abs(r).toLocaleString('vi-VN');
  });
  return s + ' = ' + soGt(kq);
}
function gtDong(x){
  return '<div class="gt-d"><b>'+x.ten+'</b>' + (x.ct ? '<span class="gt-ct">'+x.ct+'</span>' : '') + (x.pt != null ? '<span class="gt-pt">'+x.pt+'</span>' : '') + '</div>';
}
// tổng của 2 số: chỉ viết phép cộng khi cả hai khác 0 (tránh "50.000.000 = 50.000.000")
function ptTong2(a, b){ return Math.round(b) === 0 ? soGt(a) : (Math.round(a) === 0 ? soGt(b) : ptCong([a, b], a + b)); }
function giaiThichSo(ds, nhan){
  var dong = ds.filter(function(x){ return x; }).map(gtDong).join('');
  return dong ? ghiChuGon(dong, nhan || 'Cách tính') : '';
}
// VÍ DỤ BẰNG SỐ THẬT cho các ghi chú giải thích khái niệm (tab Cài đặt, Dòng tiền): lời giải thích chung + "Với số của bạn: ..."
// (ds rỗng thì chỉ có lời giải thích chung). Cách dùng: ghiChuGon(noiDung + gtViDu([ {ten, ct, pt} ]), nhan)
function gtViDu(ds){
  var d = ds.filter(function(x){ return x; });
  return d.length ? '<div class="gt-vd"><div class="gt-vd-h">Với số của bạn</div>' + d.map(gtDong).join('') + '</div>' : '';
}
// số gợi ý tháng tới của 1 danh mục = trung bình các tháng ĐÃ HOÀN CHỈNH gần nhất (tối đa 3), viết thành phép tính; null nếu chưa có tháng nào
function gtTrungBinh(kind, catId){
  var months = forecastEligibleMonths().slice(-3);
  if (!months.length) return null;
  var vals = months.map(function(mk){ return actualCatInMonth(kind, catId, mk); }), tong = 0;
  vals.forEach(function(v){ tong += v; });
  return { thang: months.map(function(m){ return 'T' + parseInt(m.slice(5, 7), 10); }).join(', '),
           pt: '(' + vals.map(soGt).join(' + ') + ') ÷ ' + vals.length + ' = ' + soGt(tong / vals.length), tb: tong / vals.length };
}

/* ====================================================================
   BỘ ICON — nét mảnh 1.8px, tô bằng currentColor (đổi màu theo chữ, sáng/tối đều đúng).
   Thay cho emoji: emoji mỗi máy một kiểu, màu chói và là dấu hiệu "app làm bằng máy" dễ thấy nhất.
   Dùng: icon('trash') -> chuỗi <svg>. Icon thuần trang trí (aria-hidden): nút bấm vẫn phải có title/aria-label/chữ.
   ==================================================================== */
var ICON_PATHS = {
  'user': "<circle cx=\"12\" cy=\"8\" r=\"3.5\"/><path d=\"M5 20c0-3.6 3.1-6 7-6s7 2.4 7 6\"/>",
  'book': "<path d=\"M5 4.5A1.5 1.5 0 0 1 6.5 3H19v14H6.5A1.5 1.5 0 0 0 5 18.5z\"/><path d=\"M5 18.5A1.5 1.5 0 0 0 6.5 20H19v-3\"/><path d=\"M9 7h6\"/>",
  'trend': "<path d=\"M3 17l5.5-6 4 4L21 6\"/><path d=\"M15 6h6v6\"/>",
  'scale': "<path d=\"M12 4v16\"/><path d=\"M6.5 20h11\"/><path d=\"M5 7h14\"/><path d=\"M5 7l-2.5 6a3 3 0 0 0 5 0z\"/><path d=\"M19 7l-2.5 6a3 3 0 0 0 5 0z\"/>",
  'cart': "<circle cx=\"8\" cy=\"21\" r=\"1\"/><circle cx=\"19\" cy=\"21\" r=\"1\"/><path d=\"M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12\"/>",
  'flag': "<path d=\"M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z\"/><path d=\"M4 22v-7\"/>",
  'gift': "<rect x=\"3\" y=\"8\" width=\"18\" height=\"4\" rx=\"1\"/><path d=\"M12 8v13\"/><path d=\"M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7\"/><path d=\"M7.5 8a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8s1-5 4.5-5a2.5 2.5 0 0 1 0 5\"/>",
  'package': "<path d=\"M7.5 4.3l9 5.2\"/><path d=\"M21 8a2 2 0 0 0-1-1.7l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.7l7 4a2 2 0 0 0 2 0l7-4a2 2 0 0 0 1-1.7z\"/><path d=\"M3.3 7L12 12l8.7-5\"/><path d=\"M12 22V12\"/>",
  'wrench': "<path d=\"M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z\"/>",
  'sliders': "<path d=\"M4 7h9\"/><path d=\"M17 7h3\"/><circle cx=\"15\" cy=\"7\" r=\"2\"/><path d=\"M4 17h3\"/><path d=\"M11 17h9\"/><circle cx=\"9\" cy=\"17\" r=\"2\"/>",
  'backspace': "<path d=\"M21 5H9l-6 7 6 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1z\"/><path d=\"M13 9.5l5 5\"/><path d=\"M18 9.5l-5 5\"/>",
  'pie': "<path d=\"M12 3.5a8.5 8.5 0 1 0 8.5 8.5H12z\"/><path d=\"M15 3.9A8.5 8.5 0 0 1 20.1 9H15z\"/>",
  'list': "<path d=\"M9 6h11\"/><path d=\"M9 12h11\"/><path d=\"M9 18h11\"/><path d=\"M4.5 6h.01\"/><path d=\"M4.5 12h.01\"/><path d=\"M4.5 18h.01\"/>",
  'refresh': "<path d=\"M20 12a8 8 0 1 1-2.3-5.7\"/><path d=\"M20 4v5h-5\"/>",
  'sun': "<circle cx=\"12\" cy=\"12\" r=\"4\"/><path d=\"M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4\"/>",
  'moon': "<path d=\"M20 14.5A8 8 0 1 1 9.5 4 6.5 6.5 0 0 0 20 14.5z\"/>",
  'contrast': "<circle cx=\"12\" cy=\"12\" r=\"8.5\"/><path d=\"M12 3.5v17a8.5 8.5 0 0 0 0-17z\" fill=\"currentColor\"/>",
  'pencil': "<path d=\"M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z\"/><path d=\"M14.5 6.5l3 3\"/>",
  'trash': "<path d=\"M4 7h16\"/><path d=\"M9 7V4.5h6V7\"/><path d=\"M6.5 7l1 13h9l1-13\"/><path d=\"M10 11v5M14 11v5\"/>",
  'check': "<path d=\"M5 12.5l4.5 4.5L19 7\"/>",
  'undo': "<path d=\"M9 14L4 9l5-5\"/><path d=\"M4 9h9a6 6 0 0 1 0 12h-2\"/>",
  'alert': "<path d=\"M12 4l9.5 16.5h-19z\"/><path d=\"M12 10v4.5\"/><path d=\"M12 17.5h.01\"/>",
  'clock': "<circle cx=\"12\" cy=\"12\" r=\"8.5\"/><path d=\"M12 7.5V12l3 2\"/>",
  'repeat': "<path d=\"M17 3l3.5 3.5L17 10\"/><path d=\"M3.5 11V9.5a3 3 0 0 1 3-3H20\"/><path d=\"M7 21l-3.5-3.5L7 14\"/><path d=\"M20.5 13v1.5a3 3 0 0 1-3 3H4\"/>",
  'plus': "<path d=\"M12 5v14M5 12h14\"/>",
  'qr': "<path d=\"M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4z\"/><path d=\"M14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2z\"/>",
  'dots': "<circle cx=\"5.5\" cy=\"12\" r=\"1.4\"/><circle cx=\"12\" cy=\"12\" r=\"1.4\"/><circle cx=\"18.5\" cy=\"12\" r=\"1.4\"/>",
  'chev': "<path d=\"M6 9.5l6 6 6-6\"/>",
  'x': "<path d=\"M6 6l12 12M18 6L6 18\"/>",
  'up-right': "<path d=\"M7 17L17 7\"/><path d=\"M8 7h9v9\"/>",
  'lock': "<rect x=\"5\" y=\"11\" width=\"14\" height=\"9\" rx=\"1.5\"/><path d=\"M8 11V8a4 4 0 0 1 8 0v3\"/>",
  'search': "<circle cx=\"11\" cy=\"11\" r=\"6.5\"/><path d=\"M16 16l4.5 4.5\"/>",
  'calendar': "<rect x=\"4\" y=\"5.5\" width=\"16\" height=\"14.5\" rx=\"2\"/><path d=\"M4 10h16\"/><path d=\"M8.5 3.5v4M15.5 3.5v4\"/>",
  'download': "<path d=\"M12 4v11\"/><path d=\"M7.5 11L12 15.5 16.5 11\"/><path d=\"M5 20h14\"/>",
  'upload': "<path d=\"M12 15V4\"/><path d=\"M7.5 8L12 3.5 16.5 8\"/><path d=\"M5 20h14\"/>",
  'transfer': "<path d=\"M4 8h14\"/><path d=\"M14.5 4.5L18 8l-3.5 3.5\"/><path d=\"M20 16H6\"/><path d=\"M9.5 12.5L6 16l3.5 3.5\"/>",
  'arrow-right': "<path d=\"M4 12h16\"/><path d=\"M14 6l6 6-6 6\"/>",
  'arrow-up': "<path d=\"M12 19V5\"/><path d=\"M6 11l6-6 6 6\"/>",
  'arrow-down': "<path d=\"M12 5v14\"/><path d=\"M18 13l-6 6-6-6\"/>",
  'eye': "<path d=\"M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/>",
  'bank': "<path d=\"M3 9.5L12 4l9 5.5\"/><path d=\"M5.5 10.5v7M10 10.5v7M14 10.5v7M18.5 10.5v7\"/><path d=\"M3 20h18\"/>",
  'eye-off': "<path d=\"M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/><path d=\"M4 4l16 16\"/>"
};
function icon(ten, lop){
  var d = ICON_PATHS[ten];
  if (!d) return '';
  return '<svg class="ic'+(lop ? ' '+lop : '')+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+d+'</svg>';
}

// Tài khoản Google đang đăng nhập {ten, email} (drive-sync.js ghi, thẻ Tài khoản ở Cài đặt đọc); null nếu chưa có
var TAI_KHOAN_KEY = 'chitieu_tai_khoan_v1';
function docTaiKhoan(){
  try{
    var o = JSON.parse(localStorage.getItem(TAI_KHOAN_KEY) || 'null');
    return (o && (o.ten || o.email)) ? o : null;
  }catch(e){ return null; }
}

// escape khi nhồi text người dùng vào innerHTML
function esc(s){
  return String(s == null ? '' : s)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

function normalizeData(d){
  d.settings = d.settings || { soDuDauKy: 0, ngayBatDau: "2026-01-01" };
  d.journal = d.journal || {};
  d.planItems = d.planItems || [];
  d.categories = d.categories || { thu: [], chi: [] };
  d.categories.thu = d.categories.thu || [];
  d.categories.chi = d.categories.chi || [];
  d.categories.thu.forEach(function(c){ if (c.chiTieu==null) c.chiTieu = 0; if (c.khongDuTru==null) c.khongDuTru = false; if (c.coDinhChiTieu==null) c.coDinhChiTieu = false; });
  d.categories.chi.forEach(function(c){ if (c.chiTieu==null) c.chiTieu = 0; if (c.khongDuTru==null) c.khongDuTru = false; if (c.coDinhChiTieu==null) c.coDinhChiTieu = false; });
  // "Khoản cố định" (tiền nhà, điện nước...: không tính vào chi hằng ngày, xem catChiCoDinh ở sotay.js) là công tắc người dùng tự bật.
  // Dữ liệu cũ chưa có công tắc: bật sẵn MỘT LẦN cho danh mục đã có "Ngày chi hằng tháng"; sau đó giữ đúng lựa chọn của người dùng.
  d.categories.chi.forEach(function(c){
    if (c.khoanCoDinh == null){ var n = Math.round(num(c.ngay)); c.khoanCoDinh = n >= 1 && n <= 31; }
    else c.khoanCoDinh = !!c.khoanCoDinh;
  });
  // nhắc theo ÂM LỊCH (nhachan.js): ngayAm 1–30; thangAm 0 = hằng tháng âm, 1–12 = hằng năm. Sai khuôn thì bỏ cả hai.
  ['thu', 'chi'].forEach(function(kind){
    d.categories[kind].forEach(function(c){
      var na = Math.round(num(c.ngayAm));
      if (na >= 1 && na <= 30){ var tm = Math.round(num(c.thangAm)); c.ngayAm = na; c.thangAm = (tm >= 1 && tm <= 12) ? tm : 0; }
      else { delete c.ngayAm; delete c.thangAm; }
    });
  });
  d.duTru = d.duTru || { thu: {}, chi: {} };
  d.duTru.thu = d.duTru.thu || {};
  d.duTru.chi = d.duTru.chi || {};
  d.vayNo = d.vayNo || { choVay: [], vayNoPhaiTra: [] };
  d.vayNo.choVay = d.vayNo.choVay || [];
  d.vayNo.vayNoPhaiTra = d.vayNo.vayNoPhaiTra || [];
  if (!d.categories.thu.some(function(c){ return c.id === 'thuHoiChoVay'; })){
    d.categories.thu.push({ id: 'thuHoiChoVay', ten: 'Thu hồi cho vay', chiTieu: 0 });
  }
  if (!d.categories.thu.some(function(c){ return c.id === 'nhanTienVay'; })){
    d.categories.thu.push({ id: 'nhanTienVay', ten: 'Nhận tiền vay', chiTieu: 0, khongDuTru: true });
  }
  // danh mục chi "Cho vay": tiền ra khỏi ví khi cho vay, đối xứng với "Nhận tiền vay"
  if (!d.categories.chi.some(function(c){ return c.id === 'choVay'; })){
    d.categories.chi.push({ id: 'choVay', ten: 'Cho vay', chiTieu: 0, khongDuTru: true });
  }
  // khoản đầu tư (dautu.js): chỉ giữ tên + ngày mở; tiền nằm ở journal (refs). Danh mục hệ thống chỉ có khi đã dùng tới đầu tư
  d.dauTu = (Array.isArray(d.dauTu) ? d.dauTu : []).filter(function(x){ return x && String(x.ten || '').trim(); });
  d.dauTu.forEach(function(x){
    if (!x.id) x.id = 'dt_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    x.ten = String(x.ten).replace(/\s+/g, ' ').trim().slice(0, 60);
    x.ngayMo = /^\d{4}-\d{2}-\d{2}$/.test(x.ngayMo || '') ? x.ngayMo : todayStr();
    x.dong = !!x.dong;
    if (x.dong && !/^\d{4}-\d{2}-\d{2}$/.test(x.ngayDong || '')) x.ngayDong = x.ngayMo; else if (!x.dong) delete x.ngayDong;
    x.ghiChu = String(x.ghiChu || '').slice(0, 120);
  });
  if (d.dauTu.length) dauTuDamBaoDanhMuc(d);
  // mốc bắt đầu tính dự trù: tháng ĐẦY ĐỦ đầu tiên. Nếu ngayBatDau không phải ngày 01
  // thì tháng đó là tháng lẻ (số liệu không phản ánh đúng cả tháng) -> bỏ, lấy tháng sau.
  // Cố ý tách khỏi ngayBatDau để khóa sổ KHÔNG làm mất lịch sử dùng cho dự trù.
  if (!d.settings.thangBatDauDuTru){
    var nb = d.settings.ngayBatDau || todayStr();
    d.settings.thangBatDauDuTru = (nb.slice(8,10) === '01') ? monthKey(nb) : monthKeyAdd(monthKey(nb), 1);
  }
  // migrate dữ liệu cũ: thu là số đơn -> chuyển thành object theo danh mục (giữ nguyên tổng)
  var soNgayLech = 0;
  Object.keys(d.journal).forEach(function(date){
    var e = d.journal[date];
    if (!e.thu || typeof e.thu !== 'object'){
      var oldVal = num(e.thu);
      e.thu = oldVal ? { _khac: oldVal } : {};
    }
    e.chi = e.chi || {};
    e.refs = e.refs || [];
    // sinh items[] cho dữ liệu cũ. PHẢI chạy SAU bước scalar->object ở trên
    // vì migrateEntryItems đọc Object.keys(e.thu).
    // file ĐÃ có items mà số tổng không khớp items + refs = bản app cũ ghi lệch hoặc file sửa tay (khác với file cũ
    // chưa có items: lệch hiển nhiên và được migrate bình thường) -> đếm để báo, không chữa âm thầm.
    var daCoItems = Array.isArray(e.items);
    if (daCoItems && journalKiemTra((function(o){ o[date] = e; return o; })({})).length) soNgayLech++;
    migrateEntryItems(e);
    // tự chữa lệch invariant (file sửa tay, bản cũ ghi thiếu item...) -> hiện
    // thành dòng "(chưa chi tiết)" thay vì làm số liệu sai âm thầm.
    repairEntryItems(e);
    // chốt: thu/chi = items + refs (sau repair thì khớp số đã lưu, không đổi số dư)
    entryTinhLai(e);
  });
  _soNgayLechLucNap = soNgayLech;
  if (soNgayLech) console.warn('[chitieu] ' + soNgayLech + ' ngày trong file có số tổng thu/chi không khớp các dòng chi tiết + khoản vay; đã chữa theo số tổng đã lưu (phần chênh nằm ở dòng "(chưa chi tiết)").');
  // migrate khoản vay: daTraGoc (1 số tổng) -> traNo[] (từng kỳ, có số tiền thực trả).
  // Suy ra các kỳ đã trả ĐỦ từ daTraGoc cũ; các kỳ này không sinh giao dịch Sổ tay
  // (chúng đã xảy ra trước khi có ref) nên gắn cờ truocKhiDungApp để khỏi hiểu nhầm.
  d.vayNo.vayNoPhaiTra.forEach(function(loan){
    // khoản cũ chưa có "ngày trả hàng tháng" (field nhập tay riêng, tách biệt ngày vay)
    // -> tạm lấy ngày-trong-tháng của ngày vay làm mặc định, sửa lại sau nếu khác
    if (!loan.ngayTraHangThang){
      loan.ngayTraHangThang = loan.ngayVay ? parseInt(loan.ngayVay.slice(8,10),10) : 1;
    }
    if (!Array.isArray(loan.traNo)){
      loan.traNo = [];
      var daTra = num(loan.daTraGoc);
      if (daTra > 0){
        var sch = tinhLichTraNo(loan), cum = 0;
        for (var i=0;i<sch.length;i++){
          cum += sch[i].goc;
          if (cum > daTra + 0.01) break;
          loan.traNo.push({ ky: i, mk: sch[i].mk, soTien: sch[i].tongTra, ngay: loan.ngayVay || '', truocKhiDungApp: true });
        }
      }
    }
    // dongKy: trước đây cứ ghi nhận là coi như xong kỳ, không có khái niệm trả một
    // phần -> bản ghi cũ đều là kỳ ĐÃ ĐÓNG. rid để xóa đúng LẦN trả nào khi xóa
    // ngày ở Sổ tay (1 kỳ giờ có thể có nhiều lần trả).
    loan.traNo.forEach(function(r, i){
      if (r.dongKy == null) r.dongKy = true;
      if (!r.rid) r.rid = 'r' + num(r.ky) + '_' + i + '_' + (r.ngay || '');
    });
    delete loan.daTraGoc;
    if (loan.tatToan) loan.trangThai = 'da_tra_het';
  });
  // khoản cho vay đã tất toán (bỏ phần không đòi được) -> không còn chờ thu
  d.vayNo.choVay.forEach(function(c){
    if (c.daThu == null) c.daThu = 0;
    // các lần xóa nợ một phần (xem tongDaBo ở vayno-tinh.js): bỏ mục hỏng (số âm / không phải số) để không làm lệch còn phải thu
    c.daBo = Array.isArray(c.daBo) ? c.daBo.filter(function(x){ return x && num(x.soTien) > 0; }) : [];
    // trạng thái luôn SUY RA từ số liệu (choVayCapNhatTrangThai): trạng thái lưu từ bản cũ / lần nhập / đồng bộ có thể lệch
    // (vd 'da_thu_du' mà còn phải thu > 0) làm Vay - Nợ và dự báo Dòng tiền ra hai con số cho vay chờ thu khác nhau
    choVayCapNhatTrangThai(c);
  });
  // ví / nguồn tiền: dữ liệu cũ chỉ có 1 số dư đầu kỳ -> thành 1 ví mang đúng số đó (tổng không đổi)
  if (!Array.isArray(d.wallets) || !d.wallets.length){
    d.wallets = [{ id: 'w_chinh', ten: 'Tài khoản chính', soDuDauKy: num(d.settings.soDuDauKy) }];
  }
  d.wallets.forEach(function(w){
    w.soDuDauKy = num(w.soDuDauKy);
    w.deDanh = !!w.deDanh;
    // ví loại thẻ tín dụng / trả sau (xem thetindung.js): chỉ ví thẻ mới mang các trường này
    if (w.the){
      w.the = true;
      w.hanMucThe = numNonNeg(w.hanMucThe);
      w.ngaySaoKe = Math.max(1, Math.min(31, Math.round(num(w.ngaySaoKe)) || 1));
      w.ngayTraThe = Math.max(1, Math.min(31, Math.round(num(w.ngayTraThe)) || 1));
      w.deDanh = false;
      w.tyLeToiThieu = Math.min(100, numNonNeg(w.tyLeToiThieu)); if (!(w.tyLeToiThieu > 0)) delete w.tyLeToiThieu;
      w.laiSuatThe = Math.min(100, numNonNeg(w.laiSuatThe)); if (!(w.laiSuatThe > 0)) delete w.laiSuatThe;
    } else {
      delete w.the; delete w.hanMucThe; delete w.ngaySaoKe; delete w.ngayTraThe; delete w.tyLeToiThieu; delete w.laiSuatThe;
    }
    stkChuanHoa(w);       // ví loại sổ tiết kiệm (tietkiem.js): chỉ ví sổ mới mang các trường stk*
    if (!w.ten) w.ten = 'Ví';
    if (!w.id) w.id = 'w_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  });
  stkChuanHoaViNhan(d);
  // ví mặc định đã tích chọn mà ví đó không còn (khôi phục bản sao lưu cũ, xóa ví...) -> bỏ, quay về ví đầu tiên
  if (d.settings.viMacDinh && !d.wallets.some(function(w){ return w.id === d.settings.viMacDinh; })) d.settings.viMacDinh = '';
  d.chuyenVi = Array.isArray(d.chuyenVi) ? d.chuyenVi : [];
  // giao dịch định kỳ: chỉ là MẪU để nhắc, không phải tiền thật (xem khối GIAO DỊCH ĐỊNH KỲ)
  d.dinhKy = Array.isArray(d.dinhKy) ? d.dinhKy : [];
  // quy tắc tự phân loại (từ khóa trong ghi chú -> danh mục) và cách ghép cột đã lưu cho từng kiểu file sao kê (nhap.js)
  d.settings.mauNhap = (d.settings.mauNhap && typeof d.settings.mauNhap === 'object') ? d.settings.mauNhap : {};
  d.settings.maDaNhap = Array.isArray(d.settings.maDaNhap) ? d.settings.maDaNhap.filter(function(x){ return typeof x === 'string'; }).slice(-2000) : [];   // mã các khoản ghi nhanh đã nhập (nhập lại file cũ không nhân đôi, xóa khoản rồi cũng không sống lại)
  ['thu', 'chi'].forEach(function(k){
    d.categories[k].forEach(function(c){ if (c.mau && !/^#[0-9a-f]{6}$/i.test(c.mau)) c.mau = ''; });
  });
  // mục tiêu tiết kiệm (xem khối MỤC TIÊU TIẾT KIỆM)
  // món muốn mua (xem congcu.js): chỉ giữ dòng có tên + giá, ép kiểu các trường
  d.muonMua = (Array.isArray(d.muonMua) ? d.muonMua : []).filter(function(m){ return m && m.ten && num(m.soTien) > 0; });
  d.muonMua.forEach(function(m){
    if (!m.id) m.id = 'mm_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    m.soTien = num(m.soTien); m.thang = Math.max(0, Math.round(num(m.thang))); m.lai = numNonNeg(m.lai); m.giu = numNonNeg(m.giu);
    m.soNgayCho = Math.max(0, Math.round(num(m.soNgayCho))) || 7;
    if (m.tt !== 'mua' && m.tt !== 'bo') m.tt = 'cho';
    m.viId = (m.viId && d.wallets.some(function(w){ return w.id === m.viId; })) ? m.viId : '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(m.ngayThem || '')) m.ngayThem = todayStr();
    m.ngayXong = /^\d{4}-\d{2}-\d{2}$/.test(m.ngayXong || '') ? m.ngayXong : '';
  });
  // lời hứa (xem loihua.js): giữ dòng có danh mục + ngày hợp lệ; cài đặt giờ công (giocong.js) ép về số
  var reNgay = /^\d{4}-\d{2}-\d{2}$/;
  d.loiHua = (Array.isArray(d.loiHua) ? d.loiHua : []).filter(function(h){ return h && (h.catId || String(h.tuKhoa || '').replace(/[,;\s]/g, '')) && reNgay.test(h.tuNgay || '') && reNgay.test(h.denNgay || '') && h.denNgay >= h.tuNgay; });
  d.loiHua.forEach(function(h){
    if (!h.id) h.id = 'lh_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    h.catId = h.catId || '';
    h.tuKhoa = String(h.tuKhoa || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    h.kieu = h.kieu === 'tien' ? 'tien' : 'lan';
    h.gioiHan = numNonNeg(h.gioiHan); if (h.kieu === 'lan') h.gioiHan = Math.round(h.gioiHan);
    h.cau = String(h.cau || '').trim().slice(0, 120) || 'Mình đã hứa với bản thân.';
    if (!reNgay.test(h.ngayTao || '')) h.ngayTao = h.tuNgay;
  });
  // khoản tiền cần xác nhận từ QR (qr.js): giữ mục hợp lệ, tối đa 50
  d.qrCho = (Array.isArray(d.qrCho) ? d.qrCho : []).filter(function(x){ return x && typeof x.id === 'string' && (x.loai === 'no' || x.loai === 'ngoai') && num(x.tien) > 0; }).slice(-50).map(function(x){
    return { id: x.id, loai: x.loai, tien: Math.round(num(x.tien)), ghiChu: String(x.ghiChu || '').slice(0, 25), cvId: typeof x.cvId === 'string' ? x.cvId : '', ngay: String(x.ngay || '') };
  });
  // tài khoản nhận QR (qr.js): { bin: 6 số, stk } hợp lệ thì giữ, sai thì bỏ
  var qrTk = d.settings.qr;
  if (qrTk && typeof qrTk === 'object' && /^\d{6}$/.test(String(qrTk.bin)) && /^[0-9A-Za-z]{1,19}$/.test(String(qrTk.stk))) d.settings.qr = { bin: String(qrTk.bin), stk: String(qrTk.stk) };
  else delete d.settings.qr;
  if (d.settings.gioCong && typeof d.settings.gioCong === 'object'){
    d.settings.gioCong = { thuNhapThang: numNonNeg(d.settings.gioCong.thuNhapThang), gioThang: Math.min(400, Math.round(numNonNeg(d.settings.gioCong.gioThang))) };
  } else delete d.settings.gioCong;
  // sổ mừng và quà (somung.js), sổ đồ đạc (dodac.js): bỏ dòng hỏng, ép kiểu
  d.quaTang = (Array.isArray(d.quaTang) ? d.quaTang : []).filter(function(q){ return q && String(q.nguoi || '').trim() && num(q.soTien) > 0 && reNgay.test(q.ngay || ''); });
  d.quaTang.forEach(function(q){
    if (!q.id) q.id = 'qt_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    q.nguoi = String(q.nguoi).replace(/\s+/g, ' ').trim().slice(0, 60); q.soTien = num(q.soTien);
    q.chieu = q.chieu === 'nhan' ? 'nhan' : 'cho';
    // dịp từng là khóa cố định (cuoi / hieu / sinhnhat / tet / khac): đổi sang chữ; giờ là ô tự gõ
    var dipCu = { cuoi: 'Cưới', hieu: 'Hiếu', sinhnhat: 'Sinh nhật', tet: 'Tết / mừng tuổi', khac: '' };
    q.dip = Object.prototype.hasOwnProperty.call(dipCu, q.dip) ? dipCu[q.dip] : String(q.dip || '').replace(/\s+/g, ' ').trim().slice(0, 30);
    q.ghiChu = String(q.ghiChu || '').slice(0, 120); q.ghiSo = /^\d{4}-\d{2}-\d{2}\|.+/.test(q.ghiSo || '') ? q.ghiSo : '';
  });
  d.doDac = (Array.isArray(d.doDac) ? d.doDac : []).filter(function(x){ return x && String(x.ten || '').trim() && num(x.gia) > 0; });
  d.doDac.forEach(function(x){
    if (!x.id) x.id = 'dd_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    x.ten = String(x.ten).trim().slice(0, 80); x.gia = num(x.gia);
    if (!reNgay.test(x.ngayMua || '')) x.ngayMua = todayStr();
    x.soNam = (num(x.soNam) > 0 && num(x.soNam) <= 50) ? num(x.soNam) : 3;
    x.baoHanhDen = reNgay.test(x.baoHanhDen || '') ? x.baoHanhDen : '';
    x.ghiChu = String(x.ghiChu || '').slice(0, 120);
    x.tt = (x.tt === 'het' && reNgay.test(x.ngayHet || '')) ? 'het' : 'dung';
    if (x.tt === 'het'){ x.giaBan = numNonNeg(x.giaBan); } else { x.ngayHet = ''; x.giaBan = 0; }
  });
  // thông báo đã xem (chuong.js): { khóa: 'YYYY-MM-DD' }, bỏ giá trị hỏng
  if (d.settings.thongBaoXem && typeof d.settings.thongBaoXem === 'object' && !Array.isArray(d.settings.thongBaoXem)){
    var xem = {};
    Object.keys(d.settings.thongBaoXem).forEach(function(k){ if (/^\d{4}-\d{2}-\d{2}$/.test(d.settings.thongBaoXem[k] || '')) xem[k] = d.settings.thongBaoXem[k]; });
    d.settings.thongBaoXem = xem;
  } else delete d.settings.thongBaoXem;
  d.mucTieu = Array.isArray(d.mucTieu) ? d.mucTieu : [];
  d.mucTieu.forEach(function(g){
    if (!g.id) g.id = 'mt_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    g.soTien = num(g.soTien); g.daGom = num(g.daGom);
    if (!g.hanChot || !/^\d{4}-\d{2}$/.test(g.hanChot)) g.hanChot = '';
    if (g.walletId && !d.wallets.some(function(w){ return w.id === g.walletId; })) g.walletId = '';
  });
  d.dinhKy.forEach(function(k){
    if (!k.id) k.id = 'dk_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    if (k.bat == null) k.bat = true;
    if (!Array.isArray(k.bo)) k.bo = [];
    k.ngay = Math.max(1, Math.min(31, Math.round(num(k.ngay)) || 1));
    k.soTien = num(k.soTien);
    k.kind = (k.kind === 'thu') ? 'thu' : 'chi';
    dinhKyChuanHoaKy(k, d);
  });
  dinhKyDongBoHanMuc(d);
  // settings.soDuDauKy luôn = tổng số dư đầu kỳ của các ví: mọi hàm số dư cũ vẫn đọc số này
  d.settings.soDuDauKy = d.wallets.reduce(function(s, w){ return s + w.soDuDauKy; }, 0);
  // gắn walletId tường minh cho mọi dòng/khoản vay còn thiếu, để sau này đổi ví mặc định
  // (hoặc thêm ví) không âm thầm xếp lại lịch sử sang ví khác
  var viMd = d.wallets[0].id;
  var viCoThat = function(id){ return !!id && d.wallets.some(function(w){ return w.id === id; }); };
  Object.keys(d.journal).forEach(function(date){
    (d.journal[date].items || []).forEach(function(it){ if (!viCoThat(it.walletId)) it.walletId = viMd; });
  });
  d.vayNo.vayNoPhaiTra.concat(d.vayNo.choVay).forEach(function(l){ if (!viCoThat(l.walletId)) l.walletId = viMd; });
  qcChuanHoa(d);                       // Quỹ chung + chế độ Sổ quỹ (quychung-tinh.js): sau khi ví và journal đã chuẩn
  invalidateBalanceCache();
  return d;
}

/* ====================================================================
   VÍ / NGUỒN TIỀN
   - wallets[] = [{id, ten, soDuDauKy}]: số dư đầu kỳ từng ví, cộng lại = settings.soDuDauKy. Ví thẻ tín dụng / trả sau
     có thêm the:true, hanMucThe, ngaySaoKe, ngayTraThe (xem thetindung.js): vẫn là ví thường, số dư âm = dư nợ.
   - Mỗi dòng nhập tay (items[]) mang walletId. Phần do khoản vay sinh ra (refs[])
     đi theo ví của khoản vay (loan.walletId) — đổi ví khoản vay là đổi cho cả lịch sử.
   - chuyenVi[] = [{id, ngay, tuVi, denVi, soTien, ghiChu}] nằm NGOÀI journal: chuyển
     tiền không phải thu cũng không phải chi, để vào journal sẽ làm phồng tổng thu/chi,
     biểu đồ và dự trù. Tổng số dư không đổi nên balanceAt() & mọi hàm tổng khỏi sửa.
   - Số dư theo ví chỉ tính từ ngayBatDau (cùng mốc khóa sổ với số dư tổng).
   ==================================================================== */
// Ví do người dùng TÍCH CHỌN làm mặc định ở tab Cài đặt (settings.viMacDinh); '' nếu chưa chọn / ví đó không còn.
function viMacDinhDaChon(d){
  d = d || state.data;
  var id = d && d.settings && d.settings.viMacDinh;
  return (id && walletById(id, d)) ? id : '';
}
// Ví mặc định cho mọi thứ MỚI (dòng nhập, khoản vay, khoản định kỳ...): ví đã tích chọn, chưa chọn thì ví đầu tiên.
// Dòng/khoản ĐÃ có walletId thì không đổi theo — đổi mặc định không xếp lại lịch sử.
function viMacDinhId(d){
  d = d || state.data;
  var dm = viMacDinhDaChon(d);
  if (dm) return dm;
  return (d && d.wallets && d.wallets[0]) ? d.wallets[0].id : undefined;
}
// Ví điền sẵn ở các form nhập: có ví mặc định đã tích chọn thì LUÔN là ví đó (mỗi lần nhập mới quay về mặc định);
// chưa tích chọn thì giữ cách cũ: ví vừa chọn gần nhất.
function viDienSan(){
  var dm = viMacDinhDaChon();
  if (dm) return dm;
  return walletById(state.viChon) ? state.viChon : viMacDinhId();
}
function walletById(id, d){
  d = d || state.data;
  var a = (d && d.wallets) || [];
  for (var i = 0; i < a.length; i++){ if (a[i].id === id) return a[i]; }
  return null;
}
function viTen(id){ var w = walletById(id); return w ? w.ten : '(ví đã xóa)'; }
// ví của 1 dòng nhập tay; walletId thiếu/không còn tồn tại -> ví mặc định (ví đầu tiên)
function viCuaItem(it, d){
  var w = (it && it.walletId) ? walletById(it.walletId, d) : null;
  return w ? w.id : viMacDinhId(d);
}
// ví của 1 ref: ref.walletId > ví của khoản vay/cho vay > ví mặc định
function viCuaRef(r, d){
  d = d || state.data;
  var loan = null;
  if (r.loanId){
    var vn = (d.vayNo && d.vayNo.vayNoPhaiTra) || [], cv = (d.vayNo && d.vayNo.choVay) || [];
    loan = vn.find(function(l){ return l.id === r.loanId; }) || cv.find(function(l){ return l.id === r.loanId; }) || null;
  }
  var id = r.walletId || (loan && loan.walletId);
  var w = id ? walletById(id, d) : null;
  return w ? w.id : viMacDinhId(d);
}
// số dư 1 ví tính tới hết ngày dateStr
function soDuTheoVi(walletId, dateStr, d){
  d = d || state.data;
  var w = walletById(walletId, d);
  if (!w) return 0;
  var start = d.settings.ngayBatDau || '';
  var bal = num(w.soDuDauKy);
  Object.keys(d.journal).forEach(function(date){
    if ((start && date < start) || date > dateStr) return;
    var e = d.journal[date];
    entryItems(e).forEach(function(it){
      if (viCuaItem(it, d) !== walletId) return;
      bal += (it.kind === 'thu' ? 1 : -1) * num(it.soTien);
    });
    (e.refs || []).forEach(function(r){
      var m = refMap(r);
      if (!m || viCuaRef(r, d) !== walletId) return;
      bal += (m.kind === 'thu' ? 1 : -1) * num(r.soTien);
    });
  });
  (d.chuyenVi || []).forEach(function(t){
    if ((start && t.ngay < start) || t.ngay > dateStr) return;
    if (t.tuVi === walletId) bal -= num(t.soTien);
    if (t.denVi === walletId) bal += num(t.soTien);
  });
  return bal;
}
// Cảnh báo khi lấy tiền ra khỏi ví để dành, hoặc ví sắp ÂM: trả câu cảnh báo nếu một thay đổi (delta: âm = ví mất tiền) làm ví đang >= 0 thành < 0.
// Ví ĐÃ âm từ trước (thẻ tín dụng, nợ) thì không nhắc lại mỗi lần. Chỉ cảnh báo, không chặn.
function viCanhBaoAm(walletId, delta, d){
  d = d || state.data;
  var w = walletById(walletId, d) || walletById(viMacDinhId(d), d);
  if (!w || !(delta < 0)) return '';
  // ví thẻ tín dụng: ÂM là bình thường (đang nợ thẻ), chỉ cảnh báo khi dư nợ vượt hạn mức thẻ
  if (w.the){
    var bal = soDuTheoVi(w.id, '9999-12-31', d), noTruoc = Math.max(0, -bal), noSau = Math.max(0, -(bal + delta));
    if (!(num(w.hanMucThe) > 0) || noSau <= num(w.hanMucThe) || noSau <= noTruoc) return '';
    return 'Thẻ "' + w.ten + '" có hạn mức ' + fmt(Math.round(w.hanMucThe)) + ', sau khoản này dư nợ sẽ là ' + fmt(Math.round(noSau)) + ' (vượt ' + fmt(Math.round(noSau - w.hanMucThe)) + ').';
  }
  // ví để dành: lấy tiền ra là hỏi lại, kể cả khi ví vẫn đủ tiền
  if (w.deDanh){
    var mt = (d.mucTieu || []).filter(function(g){ return g.walletId === w.id; }).map(function(g){ return g.ten; });
    return 'Ví "' + w.ten + '" là ví để dành' + (mt.length ? ' (mục tiêu: ' + mt.join(', ') + ')' : '') + '. Khoản này lấy ' + fmt(Math.round(-delta)) + ' ra khỏi ví đó.';
  }
  var truoc = soDuTheoVi(w.id, '9999-12-31', d), sau = truoc + delta;
  if (truoc < 0 || sau >= 0) return '';
  return 'Ví "' + w.ten + '" hiện còn ' + fmt(Math.round(truoc)) + ', sau khoản này sẽ âm ' + fmt(Math.round(-sau)) + '.';
}
// số chỗ đang tham chiếu tới ví: dòng nhập tay + khoản vay/cho vay + lần chuyển tiền.
// > 0 thì không được xóa ví (xóa là làm mồ côi dữ liệu).
function viDangDung(id, d){
  d = d || state.data;
  var n = 0;
  Object.keys(d.journal).forEach(function(date){
    entryItems(d.journal[date]).forEach(function(it){ if (it.walletId === id) n++; });
  });
  ((d.vayNo && d.vayNo.vayNoPhaiTra) || []).concat((d.vayNo && d.vayNo.choVay) || []).forEach(function(l){ if (l.walletId === id) n++; });
  (d.chuyenVi || []).forEach(function(t){ if (t.tuVi === id || t.denVi === id) n++; });
  (d.mucTieu || []).forEach(function(g){ if (g.walletId === id) n++; });   // mục tiêu đang gắn ví này: xóa ví là làm mục tiêu tụt về 0
  return n;
}
// <option> chọn ví, dùng chung cho form Sổ tay / dòng chi tiết / khoản vay
function viOptionsHtml(sel){
  return (state.data.wallets || []).map(function(w){
    return '<option value="'+esc(w.id)+'"'+(w.id === sel ? ' selected' : '')+'>'+esc(w.ten)+'</option>';
  }).join('');
}
function chuyenViThem(ngay, tuVi, denVi, soTien, ghiChu){
  var v = num(soTien);
  if (!ngay || v <= 0 || tuVi === denVi || !walletById(tuVi) || !walletById(denVi)) return null;
  var t = { id: 'ct_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
            ngay: ngay, tuVi: tuVi, denVi: denVi, soTien: v, ghiChu: ghiChu || '' };
  state.data.chuyenVi = state.data.chuyenVi || [];
  state.data.chuyenVi.push(t);
  return t;
}
function chuyenViXoa(id){
  var a = state.data.chuyenVi || [];
  for (var i = 0; i < a.length; i++){
    if (a[i].id === id){ return a.splice(i, 1)[0]; }
  }
  return null;
}
// Khóa sổ: chốt số dư TỪNG ví tới hết dateStr làm số dư đầu kỳ mới. Tổng số dư thật
// (balanceAt) là nguồn sự thật: nếu cộng các ví lệch tổng thì dồn phần lệch vào ví đầu
// để tổng không đổi. PHẢI gọi TRƯỚC khi đổi settings.ngayBatDau (số dư tính theo mốc cũ).
function viChotSoDuDauKy(dateStr){
  var tong = balanceAt(dateStr);
  var moi = state.data.wallets.map(function(w){ return soDuTheoVi(w.id, dateStr); });
  var lech = tong - moi.reduce(function(s, x){ return s + x; }, 0);
  if (Math.abs(lech) > 0.5) moi[0] += lech;
  state.data.wallets.forEach(function(w, i){ w.soDuDauKy = moi[i]; });
  state.data.settings.soDuDauKy = tong;
}

/* ====================================================================
   GIAO DỊCH ĐỊNH KỲ — lương, tiền nhà, tiền net...
   dinhKy[] = [{id, ten, kind, catId, soTien, ngay(1-31), walletId, ghiChu, bat, bo[]}]
   App KHÔNG tự sinh tiền: "tiền thật chỉ nhập ở Sổ tay". Chỉ NHẮC khi tới ngày mà
   tháng đó chưa ghi, và điền hộ khi người dùng bấm "Ghi vào Sổ tay".
   Dòng được ghi mang dkId (+ dkMk) -> biết chắc khoản nào của tháng nào đã ghi, không
   đoán theo số tiền/danh mục. bo[] = các tháng đã chọn "Bỏ qua".
   Chỉ xét THÁNG HIỆN TẠI: khoản của tháng cũ mà quên thì không dồn nhắc mãi.
   Hàm ngayTraCuaKy (vayno-tinh.js) tự co ngày 31 về cuối tháng ngắn.
   ==================================================================== */
// KỲ của khoản định kỳ: dk.ky = [{tuMk, soTien}] sắp theo tuMk. Mỗi kỳ chạy từ tuMk đến hết tháng trước tuMk của kỳ sau;
// kỳ cuối chạy mãi (không có tháng kết thúc). Đổi mức = thêm kỳ mới, kỳ cũ tự đóng và thành "lưu trữ".
// soTien = 0 là "dừng từ tháng này". Tháng trước kỳ đầu thì khoản chưa có hiệu lực.
// dk.soTien chỉ còn là bản sao số tiền kỳ đang chạy (bản app cũ trên máy khác vẫn đọc được); code mới đọc qua dinhKySoTien.
// Mọi nơi dùng khoản định kỳ theo tháng mk phải qua dinhKyKy / dinhKySoTien / dinhKyTrongHan.
function dinhKyKy(dk, mk){
  if (!dk.ky || !dk.ky.length) return { tuMk: '', soTien: num(dk.soTien) };      // chưa chuẩn hóa (dữ liệu nạp thẳng): coi như 1 kỳ từ đầu
  var r = null;
  dk.ky.forEach(function(k){ if (k.tuMk <= mk) r = k; });
  return r;
}
function dinhKySoTien(dk, mk){ var k = dinhKyKy(dk, mk); return k ? num(k.soTien) : 0; }
function dinhKyTrongHan(dk, mk){ return dinhKySoTien(dk, mk) > 0; }
// kỳ đang chạy ở tháng mk (chưa có thì kỳ đầu tiên, để form có chỗ hiện / sửa)
function dinhKyKyHienTai(dk, mk){ return dinhKyKy(dk, mk) || (dk.ky || [])[0] || null; }
// dạng chuẩn: dữ liệu cũ (soTien phẳng, hoặc gioiHan/tuMk/soThang của bản trước) -> ky; duBao mặc định theo loại khoản
function dinhKyChuanHoaKy(k, d){
  var re = /^\d{4}-\d{2}$/, ky = [];
  (Array.isArray(k.ky) ? k.ky : []).forEach(function(x){
    if (x && re.test(x.tuMk || '')) ky.push({ tuMk: x.tuMk, soTien: Math.max(0, num(x.soTien)) });
  });
  if (!ky.length){
    var dau = monthKey((d.settings && d.settings.ngayBatDau) || todayStr());
    if (k.gioiHan && re.test(k.tuMk || '') && num(k.soThang) >= 1){
      ky.push({ tuMk: k.tuMk, soTien: num(k.soTien) });
      ky.push({ tuMk: monthKeyAdd(k.tuMk, Math.round(num(k.soThang))), soTien: 0 });
    } else ky.push({ tuMk: dau, soTien: num(k.soTien) });
  }
  ky.sort(function(a, b){ return a.tuMk < b.tuMk ? -1 : (a.tuMk > b.tuMk ? 1 : 0); });
  k.ky = ky.filter(function(x, i){ return i === ky.length - 1 || ky[i + 1].tuMk !== x.tuMk; });   // trùng tháng thì lấy kỳ sau
  delete k.gioiHan; delete k.tuMk; delete k.soThang;
  var cur = dinhKyKyHienTai(k, monthKey(todayStr()));
  k.soTien = cur ? cur.soTien : 0;
  if (k.duBao == null){
    var cat = ((d.categories && d.categories[k.kind]) || []).filter(function(c){ return c.id === k.catId; })[0];
    k.duBao = k.kind === 'thu' ? true : !!(cat && typeof catChiLaCoDinh === 'function' && catChiLaCoDinh(cat));
  }
  k.duBao = !!k.duBao;
}
// HẠN MỨC TỰ LẤY TỪ KẾ HOẠCH: danh mục có khoản định kỳ đang bật + "Dùng làm dự báo" thì Hạn mức/tháng = tổng số kỳ hiện tại
// của các khoản đó (cùng nguồn số với dự báo, không phải nhập 2 nơi). Ghi thẳng vào cat.chiTieu để mọi nơi đọc hạn mức không phải đổi.
function catHanMucTuKeHoach(kind, catId){
  return (state.data.dinhKy || []).some(function(dk){ return dk.bat && dk.duBao && dk.kind === kind && dk.catId === catId; });
}
function dinhKyDongBoHanMuc(d){
  d = d || state.data;
  if (!d || !d.categories) return;
  var mk = monthKey(todayStr()), tong = {};
  (d.dinhKy || []).forEach(function(dk){
    if (!dk.bat || !dk.duBao) return;
    var key = dk.kind + '|' + dk.catId;
    tong[key] = (tong[key] || 0) + dinhKySoTien(dk, mk);
  });
  ['thu', 'chi'].forEach(function(kind){
    (d.categories[kind] || []).forEach(function(c){
      var key = kind + '|' + c.id;
      if (CAT_HE_THONG[kind][c.id] || tong[key] == null) return;
      c.chiTieu = Math.round(tong[key]);
    });
  });
}
// thêm kỳ mới ("Đổi mức từ tháng…"): tháng bắt đầu phải SAU kỳ cuối; kỳ cuối tự đóng ở tháng liền trước. Trả về chuỗi lỗi ('' = ổn).
function dinhKyThemKy(dk, tuMk, soTien){
  if (!/^\d{4}-\d{2}$/.test(tuMk || '')) return 'Chọn tháng bắt đầu của kỳ mới.';
  if (!(soTien >= 0)) return 'Nhập số tiền mới (0 = dừng).';
  var cuoi = dk.ky[dk.ky.length - 1];
  // kỳ CHƯA BẮT ĐẦU (khai trước, số ước tính) trùng tháng thì được thay số; kỳ đã chạy thì không động tới (lịch sử)
  if (cuoi && cuoi.tuMk === tuMk && tuMk > monthKey(todayStr())){ cuoi.soTien = soTien; return ''; }
  if (cuoi && tuMk <= cuoi.tuMk) return 'Tháng bắt đầu kỳ mới phải sau ' + monthLabel(cuoi.tuMk).toLowerCase() + ' (đã có kỳ bắt đầu từ đó; kỳ chưa bắt đầu thì nhập đúng tháng của nó để thay số).';
  dk.ky.push({ tuMk: tuMk, soTien: soTien });
  return '';
}
// SỬA 1 kỳ trong danh sách ky (đang soạn trong form): tháng bắt đầu phải nằm giữa kỳ liền trước và kỳ liền sau (không đảo thứ tự). Trả về chuỗi lỗi ('' = ổn).
function dinhKySuaKy(ky, i, tuMk, soTien){
  if (!ky[i]) return 'Không tìm thấy kỳ cần sửa.';
  if (!/^\d{4}-\d{2}$/.test(tuMk || '')) return 'Chọn tháng bắt đầu của kỳ.';
  if (!(soTien >= 0)) return 'Nhập số tiền (0 = dừng).';
  var truoc = ky[i - 1], sau = ky[i + 1];
  if (truoc && tuMk <= truoc.tuMk) return 'Tháng bắt đầu phải sau ' + monthLabel(truoc.tuMk).toLowerCase() + ' (kỳ liền trước).';
  if (sau && tuMk >= sau.tuMk) return 'Tháng bắt đầu phải trước ' + monthLabel(sau.tuMk).toLowerCase() + ' (kỳ liền sau). Muốn dời xa hơn thì xóa kỳ sau rồi thêm lại.';
  ky[i].tuMk = tuMk; ky[i].soTien = soTien;
  return '';
}
// XÓA 1 kỳ (nhập nhầm): kỳ liền trước chạy tiếp qua phần tháng của kỳ bị xóa. Phải còn ít nhất 1 kỳ.
function dinhKyXoaKy(ky, i){
  if (!ky[i]) return 'Không tìm thấy kỳ cần xóa.';
  if (ky.length < 2) return 'Phải còn ít nhất 1 kỳ. Muốn bỏ cả khoản thì xóa khoản định kỳ.';
  ky.splice(i, 1);
  return '';
}
// 'luutru' = đã kết thúc (kỳ sau đã bắt đầu), 'saptoi' = chưa bắt đầu, 'dangchay' = còn lại
function dinhKyTrangThaiKy(ky, i, cur){
  if (ky[i + 1] && ky[i + 1].tuMk <= cur) return 'luutru';
  return ky[i].tuMk > cur ? 'saptoi' : 'dangchay';
}
function dinhKyDongBoSoTien(dk){
  var c = dinhKyKyHienTai(dk, monthKey(todayStr()));
  dk.soTien = c ? num(c.soTien) : 0;
}
// DỰ BÁO tháng mk của 1 danh mục từ các khoản định kỳ đang bật mà bật "Dùng làm dự báo" và có kỳ phủ tháng đó.
// null = không có khoản nào (danh mục dùng cách ước lượng thường); số (kể cả 0 = đã dừng) = thay hẳn ước lượng.
// Nhiều khoản cùng danh mục (2 việc) thì cộng lại; tháng đã bấm "Bỏ qua" tính 0.
function dinhKyDuBaoThang(kind, catId, mk){
  var co = false, s = 0;
  (state.data.dinhKy || []).forEach(function(dk){
    if (!dk.bat || !dk.duBao || dk.kind !== kind || dk.catId !== catId) return;
    var ky = dinhKyKy(dk, mk);
    if (!ky) return;
    co = true;
    if ((dk.bo || []).indexOf(mk) < 0) s += num(ky.soTien);
  });
  return co ? s : null;
}
// phần đã ghi TAY (không qua nút "Ghi vào Sổ tay" của định kỳ) của 1 danh mục trong tháng mk
function ghiTayTrongThang(kind, catId, mk){
  var tong = 0, qua = 0;
  Object.keys(state.data.journal).forEach(function(date){
    if (monthKey(date) !== mk) return;
    var e = state.data.journal[date];
    tong += num((e[kind] || {})[catId]);
    entryItems(e).forEach(function(it){ if (it.dkId && it.kind === kind && it.catId === catId) qua += num(it.soTien); });
  });
  return Math.max(0, tong - qua);
}
function dinhKyDaGhi(dk, mk){
  var da = false;
  Object.keys(state.data.journal).forEach(function(date){
    if (da || monthKey(date) !== mk) return;
    if (entryItems(state.data.journal[date]).some(function(it){ return it.dkId === dk.id; })) da = true;
  });
  return da;
}
// tổng các khoản định kỳ ĐANG BẬT của tháng mk mà chưa ghi Sổ tay và chưa bấm "Bỏ qua" — kể cả khoản CHƯA tới ngày
// (dùng cho dự báo cuối tháng). kind/catId bỏ trống = tính tất cả.
// Đã ghi TAY (không qua nút định kỳ) vào cùng danh mục thì trừ bớt: lương ghi tay 10tr thì không cộng thêm 10tr định kỳ nữa.
function dinhKyChuaGhiThang(mk, kind, catId, chiDuBao){
  var nhom = {}, le = 0;
  (state.data.dinhKy || []).forEach(function(dk){
    var tien = dinhKySoTien(dk, mk);
    if (!dk.bat || tien <= 0) return;
    if (kind && dk.kind !== kind) return;
    if (catId && dk.catId !== catId) return;
    if ((dk.bo || []).indexOf(mk) >= 0 || dinhKyDaGhi(dk, mk)) return;
    // khoản "Dùng làm dự báo" là toàn bộ khoản của danh mục (lương...): ghi tay rồi thì trừ bớt. Khoản chỉ để nhắc (tiền net trong Ăn)
    // nằm lẫn trong chi tiêu khác của danh mục nên không trừ.
    if (!dk.duBao){ if (!chiDuBao) le += tien; return; }
    var key = dk.kind + '|' + dk.catId;
    nhom[key] = (nhom[key] || 0) + tien;
  });
  var s = le;
  Object.keys(nhom).forEach(function(key){
    var p = key.split('|');
    s += Math.max(0, nhom[key] - ghiTayTrongThang(p[0], p[1], mk));
  });
  return s;
}
// các khoản đã tới ngày trong tháng của homNay mà chưa ghi / chưa bỏ qua
// phần ghi TAY của danh mục trong tháng + ngày ghi tay gần nhất: { tong, ngay }
function ghiTayChiTiet(kind, catId, mk){
  var ngay = '';
  Object.keys(state.data.journal).forEach(function(date){
    if (monthKey(date) !== mk || date < ngay) return;
    var e = state.data.journal[date], qua = 0;
    entryItems(e).forEach(function(it){ if (it.dkId && it.kind === kind && it.catId === catId) qua += num(it.soTien); });
    if (num((e[kind] || {})[catId]) - qua > 0) ngay = date;
  });
  return { tong: ghiTayTrongThang(kind, catId, mk), ngay: ngay };
}
// Khoản "Dùng làm dự báo" = toàn bộ khoản của danh mục (điện nước, tiền nhà, lương...): nếu tháng này đã ghi TAY vào danh mục đó
// (không qua nút định kỳ) thì vẫn nhắc nhưng kèm daGhi / ngayGhi để thẻ HỎI "ghi thêm hay chốt", không tự ghi và không tự ẩn.
// truoc (tuỳ chọn, mặc định 0): lấy cả khoản sẽ tới hạn trong `truoc` ngày tới (chuông báo trước, chỉ trong tháng của homNay)
function dinhKyDenHan(homNay, truoc){
  var mk = monthKey(homNay), out = [], gioiHan = truoc > 0 ? tnNgayCong(homNay, truoc) : homNay;
  (state.data.dinhKy || []).forEach(function(dk){
    if (!dk.bat || !dinhKyTrongHan(dk, mk)) return;
    var han = ngayTraCuaKy(mk, dk.ngay);
    if (gioiHan < han ||(dk.bo || []).indexOf(mk) >= 0 || dinhKyDaGhi(dk, mk)) return;
    var it = { dk: dk, mk: mk, han: han, tien: dinhKySoTien(dk, mk), daGhi: 0, ngayGhi: '' };
    if (dk.duBao){ var g = ghiTayChiTiet(dk.kind, dk.catId, mk); it.daGhi = g.tong; it.ngayGhi = g.ngay; }
    out.push(it);
  });
  out.sort(function(a, b){ return a.han < b.han ? -1 : (a.han > b.han ? 1 : 0); });
  return out;
}
// ngày dinhKyGhi sẽ ghi: ngày đến hạn; hạn nằm trước mốc khóa sổ (không còn tính vào số dư) thì hôm nay;
// CHƯA tới hạn (ghi sớm vì đã trả / nhận trước) thì hôm nay, không ghi vào ngày tương lai
function dinhKyNgayGhi(dk, mk, homNay){
  var han = ngayTraCuaKy(mk, dk.ngay);
  var start = state.data.settings.ngayBatDau || '';
  if (han > homNay) return homNay;
  return (!start || han >= start) ? han : homNay;
}
// ghi 1 khoản định kỳ vào Sổ tay, vào ngày dinhKyNgayGhi.
// Trả về {date, iid, note} để hoàn tác được; null nếu không ghi được.
// tien (tuỳ chọn): số tiền thật của kỳ này nếu khác số tiền mẫu; mẫu không bị đổi
function dinhKyGhi(dk, mk, homNay, tien){
  tien = tien > 0 ? tien : dinhKySoTien(dk, mk);
  var date = dinhKyNgayGhi(dk, mk, homNay);
  var it = entryAddItem(date, dk.kind, dk.catId, tien, dk.ghiChu || dk.ten, dk.walletId);
  if (!it) return null;
  it.dkId = dk.id; it.dkMk = mk;
  var e = state.data.journal[date];
  var note = dk.ten + ' ' + fmt(Math.round(tien));
  e.ghiChu = e.ghiChu ? e.ghiChu + '; ' + note : note;
  it.gc = note;       // xóa dòng này thì mẩu ghi chú ngày cũng đi theo (entryGoGhiChuCuaItem)
  return { date: date, iid: it.iid, note: note };
}
function dinhKyHoanTac(r){
  var e = state.data.journal[r.date];
  if (!e) return;
  journalRemoveNote(e, r.note);
  entryDeleteItem(r.date, r.iid);   // xóa luôn ngày nếu rỗng
}

/* ====================================================================
   MỤC TIÊU TIẾT KIỆM
   mucTieu[] = [{id, ten, soTien (đích), hanChot ('YYYY-MM' hoặc ''), walletId ('' = gom tay), daGom}]
   - Gắn ví: số đã gom = số dư HIỆN TẠI của ví đó (ví chuyên để dành, vd "Quỹ mua xe").
     Cộng tiền vào ví bằng giao dịch/chuyển tiền bình thường là mục tiêu tự tăng, không nhập 2 lần.
   - Không gắn ví: số đã gom do người dùng tự cộng tay (daGom).
   Thuần hiển thị: mục tiêu KHÔNG phải tiền, không đổi số dư/dự trù/biểu đồ.
   ==================================================================== */
function monthDiff(mk1, mk2){
  var a = mk1.split('-'), b = mk2.split('-');
  return (parseInt(b[0], 10) - parseInt(a[0], 10)) * 12 + (parseInt(b[1], 10) - parseInt(a[1], 10));
}
function mucTieuTienDo(g, homNay){
  var theoVi = !!(g.walletId && walletById(g.walletId));
  var da = Math.max(0, theoVi ? soDuTheoVi(g.walletId, homNay) : num(g.daGom));
  var dich = num(g.soTien);
  var conThieu = Math.max(0, dich - da);
  var xong = dich > 0 && da >= dich - 0.5;
  var r = { da: da, dich: dich, conThieu: conThieu, pct: dich > 0 ? da / dich : 0, xong: xong,
            theoVi: theoVi, quaHan: false, soThangCon: null, canMoiThang: null };
  if (g.hanChot && !xong){
    var diff = monthDiff(monthKey(homNay), g.hanChot);     // 0 = hạn chót ngay trong tháng này
    if (diff < 0) r.quaHan = true;
    else { r.soThangCon = diff + 1; r.canMoiThang = conThieu / (diff + 1); }
  }
  return r;
}

function thuTotal(entry){
  var s = 0;
  var thu = entry.thu;
  if (thu && typeof thu === 'object'){
    Object.keys(thu).forEach(function(k){ s += num(thu[k]); });
  } else {
    s = num(thu);
  }
  return s;
}
function chiTotal(entry){
  var s = 0;
  var chi = entry.chi || {};
  Object.keys(chi).forEach(function(k){ s += num(chi[k]); });
  return s;
}

/* ---------------- helpers chung ---------------- */
// VND không có phần lẻ: làm tròn ở đây để số tổng (cộng từ nhiều khoản chia lẻ như lãi) không hiện ",303"
function fmt(n){ return Math.round(Number(n)||0).toLocaleString('vi-VN') + ' ₫'; }
/* CHẾ ĐỘ ẨN SỐ TIỀN: ui.js gọi anSoChuoi cho từng đoạn chữ ĐANG HIỆN trên màn hình. KHÔNG sửa fmt(): fmt còn được dùng để
   ghi ghi chú vào dữ liệu (ghi định kỳ, nhập sao kê) — sửa fmt là lưu "•••••" vĩnh viễn lên Drive.
   Che: số có dấu chấm ngăn nghìn (1.234.000), số kèm ₫, số rút gọn ở trục biểu đồ (350k, 1,2tr, 2 tỷ). Giữ: %, ngày, giờ, số ngày. */
var AN_SO_RE = /[+\u2212-]?\d{1,3}(?:\.\d{3})+(?:\s?₫)?|[+\u2212-]?\d+\s?₫|[+\u2212-]?\d+(?:,\d+)?(?:tr|k|\s?tỷ)(?![0-9A-Za-zÀ-ỹ])/g;
function anSoChuoi(s){ return String(s).replace(AN_SO_RE, function(m){ return m.indexOf('₫') >= 0 ? '••••• ₫' : '•••••'; }); }
function num(v){ var n = parseFloat(v); return isNaN(n) ? 0 : n; }
// giống num() nhưng chặn số âm -> về 0 (dùng cho các ô nhập tiền)
function numNonNeg(v){ var n = num(v); return n < 0 ? 0 : n; }
function pad2(n){ return n<10 ? '0'+n : ''+n; }
// sổ chưa có gì để báo cáo / dự báo: không giao dịch, không khoản vay hay cho vay, không giao dịch định kỳ, chưa đặt hạn mức / kế hoạch cho danh mục nào
// (có hạn mức thì Dòng tiền vẫn dự báo được theo hạn mức nên không phải màn trống)
function soChuaCoDuLieu(d){
  d = d || state.data;
  if (!d) return true;
  var vn = d.vayNo || {}, cats = d.categories || {};
  var coHm = ['thu', 'chi'].some(function(k){ return (cats[k] || []).some(function(c){ return num(c.chiTieu) > 0; }); });
  return !Object.keys(d.journal || {}).length && !(vn.vayNoPhaiTra || []).length && !(vn.choVay || []).length && !(d.dinhKy || []).length && !coHm;
}
function todayStr(){ var d=new Date(); return d.getFullYear()+'-'+pad2(d.getMonth()+1)+'-'+pad2(d.getDate()); }
function monthKey(dateStr){ return dateStr.slice(0,7); }
var MONTH_NAMES = ['Th1','Th2','Th3','Th4','Th5','Th6','Th7','Th8','Th9','Th10','Th11','Th12'];
function monthLabel(mk){ var p=mk.split('-'); return 'Tháng ' + parseInt(p[1],10) + '/' + p[0]; }
// "YYYY-MM-DD" -> "DD/MM/YYYY", dùng hiển thị ngày trả/ngày thu cụ thể
// "YYYY-MM-DD" -> "DD/MM"
function ngayNganVN(d){ return d.slice(8,10)+'/'+d.slice(5,7); }
function ngayVN(d){ return d ? d.slice(8,10)+'/'+d.slice(5,7)+'/'+d.slice(0,4) : ''; }
function daysBetween(d1, d2){ return Math.round((new Date(d2) - new Date(d1)) / 86400000); }
function slugify(s){
  var out = s.toString().toLowerCase()
    .replace(/[àáạảãâầấậẩẫăằắặẳẵ]/g,'a').replace(/[èéẹẻẽêềếệểễ]/g,'e')
    .replace(/[ìíịỉĩ]/g,'i').replace(/[òóọỏõôồốộổỗơờớợởỡ]/g,'o')
    .replace(/[ùúụủũưừứựửữ]/g,'u').replace(/[ỳýỵỷỹ]/g,'y').replace(/đ/g,'d')
    .replace(/[^a-z0-9]+/g,'');
  return out || ('m' + Date.now());
}

function sortedJournalDates(){
  return Object.keys(state.data.journal).sort();
}
// các ngày được tính vào số dư: từ ngayBatDau (mốc khóa sổ) trở đi. Data trước mốc này
// vẫn còn nguyên trong journal (xem được ở Sổ tay, xuất Excel được) nhưng không cộng vào số dư nữa.
function balanceDates(){
  var start = state.data.settings.ngayBatDau || '';
  var dates = sortedJournalDates();
  return start ? dates.filter(function(d){ return d >= start; }) : dates;
}

/* ---------------- cache số dư ----------------
   Trước đây mỗi lần gọi balanceAt() là một lần quét + sort toàn bộ journal, mà hàm này
   được gọi cho TỪNG dòng bảng và từng dòng Excel -> O(n^2), chậm dần theo thời gian dùng.
   Giờ dựng 1 lần mảng ngày + prefix sum, rồi binary search. Cache phải được xóa mỗi khi
   dữ liệu đổi: invalidateBalanceCache() được gọi ở scheduleSave/driveLoad/renderAll. */
var _balCache = null;
function invalidateBalanceCache(){ _balCache = null; }
function balanceCache(){
  if (_balCache) return _balCache;
  var dates = balanceDates();
  var start = num(state.data.settings.soDuDauKy);
  var pre = new Array(dates.length);
  var bal = start;
  for (var i=0;i<dates.length;i++){
    var e = state.data.journal[dates[i]];
    bal += thuTotal(e) - chiTotal(e);
    pre[i] = bal;
  }
  _balCache = { dates: dates, pre: pre, start: start };
  return _balCache;
}
// số phần tử đầu mảng thỏa dates[i] <= key (dùng cho "tính tới hết ngày key")
function _countUpTo(dates, key){
  var lo = 0, hi = dates.length;
  while (lo < hi){ var mid = (lo+hi) >> 1; if (dates[mid] <= key) lo = mid+1; else hi = mid; }
  return lo;
}
// số phần tử đầu mảng thỏa dates[i] < key (dùng cho "tính tới TRƯỚC ngày key")
function _countBefore(dates, key){
  var lo = 0, hi = dates.length;
  while (lo < hi){ var mid = (lo+hi) >> 1; if (dates[mid] < key) lo = mid+1; else hi = mid; }
  return lo;
}
// balance at end of given date (inclusive), chỉ tính các phát sinh từ ngayBatDau trở đi
function balanceAt(dateStr){
  var c = balanceCache();
  var k = _countUpTo(c.dates, dateStr);
  return k === 0 ? c.start : c.pre[k-1];
}
function balanceBeforeMonth(mk){
  var c = balanceCache();
  var k = _countBefore(c.dates, mk + '-01');
  return k === 0 ? c.start : c.pre[k-1];
}
// số dư tính tới hết tháng mk (cộng dồn toàn bộ lịch sử, không phụ thuộc năm đang xem)
function balanceAtEndOfMonth(mk){
  var p = mk.split('-'); var y = parseInt(p[0],10), m = parseInt(p[1],10) + 1;
  if (m > 12){ m = 1; y++; }
  return balanceBeforeMonth(y + '-' + pad2(m));
}

// Đang gõ dở hoặc đang mở dropdown -> không cho poll ghi đè state.data.
// SELECT phải có trong danh sách: thiếu nó thì đổi "Loại vay" rồi ngồi nghĩ là
// mất trắng form đang điền khi poll 35s nổ.
function isTypingNow(){
  var el = document.activeElement;
  return !!(el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT'));
}
// đang có form mở dở (thêm/sửa khoản vay, sửa 1 ngày Sổ tay) -> cũng không được ghi đè.
// Hộp thoại (_modalDangMo, ui.js / vnDlMo) cũng tính: nơi mở nó giữ sẵn object khoản vay, nạp lại từ Drive lúc đó
// thì bấm OK sẽ sửa vào object cũ đã bị thay (tiền vào Sổ tay mà khoản vẫn mở).
function isFormOpen(){
  return !!((typeof _modalDangMo !== 'undefined' && _modalDangMo) || state.vnFormKind || state.editingDate || state.soTayEditIid
            || state.viFormOpen || state.dkForm || state.mtForm || state.dmForm || state.imp || state.fullFormOpen
            || (state.mp && state.mp.formOpen));
}

/* ====================================================================
   withData — chạy tạm 1 bộ dữ liệu KHÁC (bản nháp mô phỏng) rồi trả về
   nguyên trạng. Mọi hàm tính toán (thuTotal, balanceAt, duTru*, tongThu...)
   đều đọc thẳng state.data, nên đây là cách duy nhất để tính trên dữ liệu
   nháp mà KHÔNG phải sửa chữ ký của ~15 hàm.

   CỰC KỲ QUAN TRỌNG:
   - try/finally bắt buộc: nếu fn() throw mà không restore, app sẽ cầm dữ liệu
     nháp và ghi thẳng nó lên Drive -> mất data thật.
   - fn() KHÔNG được async. await sẽ nhả stack ra ngoài khối finally,
     lúc đó state.data đã bị trả lại -> tính sai, hoặc tệ hơn là timer khác
     chen vào đúng lúc đang swap.
   - state.dirty phải được giữ nguyên: tính toán trên nháp không được làm
     app tưởng data thật đã đổi rồi đẩy lên Drive.
   ==================================================================== */
function withData(d, fn){
  var goc = state.data;
  var keoDirty = state.dirty;
  state.data = d;
  invalidateBalanceCache();
  try { return fn(); }
  finally {
    state.data = goc;
    state.dirty = keoDirty;
    invalidateBalanceCache();
  }
}

