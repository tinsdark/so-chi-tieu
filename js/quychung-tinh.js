"use strict";
/* ====================================================================
   quychung-tinh.js — QUỸ CHUNG: phần LOGIC THUẦN (không đụng DOM, không gọi Drive). Giao diện ở quychung.js, Drive ở quychung-drive.js.

   Ý TƯỞNG
   - Hai người (vaiTro 'chong' | 'vo'), mỗi người một tài khoản Google, mỗi người tự ghi khoản chi / thu cho việc chung.
     Không ai chuyển bù cho ai: sau khi ĐỒNG BỘ, báo cáo lấy (Chồng + Vợ) ÷ 2, còn tiền trong ví vẫn là tiền thật.
   - Đồng bộ theo ĐỢT: một bên GỬI các khoản mới / đã sửa / đã xóa (so với lần chốt trước) + hạn mức đã sửa; bên kia CHẤP NHẬN
     CẢ ĐỢT (kèm các khoản chưa đồng bộ của chính mình) hoặc TỪ CHỐI. Chưa chốt thì không thấy khoản của người kia.
   - Hai chế độ app (settings.cheDo): 'full' = Sổ chi tiêu (đủ chức năng; khoản chung là dòng Sổ tay có it.quy = tên danh mục quỹ),
     'quy' = Sổ quỹ (chỉ Quỹ chung; khoản ghi ở đó cũng mang it.quy, nhưng tên danh mục quỹ lấy theo tên danh mục hiện tại của dòng).
     Cả hai chế độ: dòng KHÔNG có it.quy là tiền riêng (đổi chế độ qua lại không biến khoản riêng thành khoản chung). "Nạp ví quỹ" không bao giờ là khoản chung.

   DỮ LIỆU TRÊN MÁY: d.quyChung = {
     id, fileId,                 // mã quỹ + id file chung trên Drive (quychung-drive.js)
     vaiTro: 'chong' | 'vo', ten: { chong, vo },
     dm: { chi: [{ ten, ghep, hanMuc? }], thu: [{ ten, ghep }] },   // DANH MỤC QUỸ (chế độ Sổ chi tiêu): tên trùng bên kia, ghép vào danh mục cá nhân
     hmNhap: { tenDanhMucChi: soTien },                             // hạn mức mình vừa sửa, CHƯA đồng bộ (0 = bỏ hạn mức)
     chot: QC_CHOT,              // bản đã thống nhất, chép từ file chung ở lần đồng bộ gần nhất
     cho: null | QC_CHO,         // đợt đang chờ (chép từ file chung)
     lanDongBo: ms
   }
   QC_CHOT = { dot, luc, khoan: { chong: { key: P }, vo: { key: P } }, hanMuc: { ten: soTien }, danhMuc: QC_DSTEN, lichSu: [{ dot, luc, tu, n, chi, thu }] }
   QC_CHO  = { id, tu: vaiTro, luc, upsert: { key: P }, xoa: [key], hanMuc: { ten: soTien }, danhMuc: QC_DSTEN, tt: 'cho' | 'tuchoi' }
   QC_DSTEN = { chi: [tên], thu: [tên] }: tên danh mục quỹ. Đi theo đợt như khoản; tên MỚI xuất hiện trong chot thì máy nhận tự thêm
   (Sổ chi tiêu: vào danh mục quỹ, ghép sẵn nếu trùng tên danh mục cá nhân; Sổ quỹ: vào danh mục của mình). Xóa không lan sang bên kia.
   P (một khoản) = { n: 'YYYY-MM-DD', k: 'chi' | 'thu', c: tên danh mục quỹ, t: số tiền, g: ghi chú }; key = iid của dòng Sổ tay.

   FILE CHUNG TRÊN DRIVE = { v: 1, id, thanhVien: { chong: { ten }, vo: { ten } }, chot: QC_CHOT, cho: QC_CHO | null }

   CHIA ĐÔI TRONG SỔ CÁ NHÂN (chỉ chế độ Sổ chi tiêu) — qcTinhLaiRefs:
   sinh các ref loại 'quyBu' (state.js, refMap) trên journal, nên MỌI báo cáo đọc tiền theo danh mục tự thấy số đã chia đôi:
     - khoản chung của mình x (đã chốt, chưa sửa sau đó): danh mục của dòng −x/2, danh mục hệ thống quyChung +x/2
     - khoản của người kia y (đã chốt): danh mục cá nhân được ghép +y/2, quyChung −y/2
   Tổng thu / tổng chi của từng ngày không đổi -> số dư, từng ví, Dòng tiền vẫn là tiền thật.
   quyChung nằm trong CAT_HE_THONG nên không tính vào Thu nhập / Chi tiêu. Các ref này luôn được XÓA HẾT rồi sinh lại từ
   d.quyChung.chot + dòng Sổ tay hiện tại (không bao giờ sửa tay), gọi ở normalizeData và sau mỗi thay đổi (scheduleSave).

   Cần state.js load trước. normalizeData (state.js) gọi qcChuanHoa — hợp lệ vì chỉ gọi sau khi mọi file đã load.
   ==================================================================== */

var QC_DM = 'quyChung';          // id danh mục hệ thống (thu + chi) giữ phần bù chia đôi
var QC_NAP = 'napQuy';           // danh mục thu hệ thống "Nạp ví quỹ" (chế độ Sổ quỹ): tiền riêng bỏ vào ví quỹ, không chia
var QC_VAI = { chong: 'Chồng', vo: 'Vợ' };
var QC_RE_NGAY = /^\d{4}-\d{2}-\d{2}$/;

function qcCheDo(d){ d = d || state.data; return (d && d.settings && d.settings.cheDo === 'quy') ? 'quy' : 'full'; }
function qcLaSoQuy(d){ return qcCheDo(d) === 'quy'; }
function qcCo(d){ d = d || state.data; return !!(d && d.quyChung); }
function qcDaGhep(d){ d = d || state.data; return !!(d && d.quyChung && d.quyChung.fileId); }
function qcBenKia(vai){ return vai === 'chong' ? 'vo' : 'chong'; }
function qcTenVai(vai){ return QC_VAI[vai] || ''; }
function qcChotRong(){ return { dot: 0, luc: '', khoan: { chong: {}, vo: {} }, hanMuc: {}, danhMuc: { chi: [], thu: [] }, lichSu: [] }; }
function qcTien(v){ return Math.round(num(v)); }
function qcTenSach(s){ return String(s || '').replace(/\s+/g, ' ').trim().slice(0, 40); }
function qcTenKhop(a, b){ return qcTenSach(a).toLowerCase() === qcTenSach(b).toLowerCase(); }

/* ---- chuẩn hóa ---- */
function qcChuanHoaP(p){
  if (!p || typeof p !== 'object') return null;
  var k = p.k === 'thu' ? 'thu' : (p.k === 'chi' ? 'chi' : '');
  var t = qcTien(p.t), c = qcTenSach(p.c);
  if (!k || !(t > 0) || !c || !QC_RE_NGAY.test(p.n || '')) return null;
  return { n: p.n, k: k, c: c, t: t, g: String(p.g || '').slice(0, 120) };
}
function qcChuanHoaBoKhoan(o){
  var out = {};
  if (o && typeof o === 'object') Object.keys(o).forEach(function(key){ var p = qcChuanHoaP(o[key]); if (p && key) out[String(key).slice(0, 60)] = p; });
  return out;
}
function qcChuanHoaHanMuc(o){
  var out = {};
  if (o && typeof o === 'object') Object.keys(o).forEach(function(ten){ var t = qcTenSach(ten), v = qcTien(o[ten]); if (t && v >= 0) out[t] = v; });
  return out;
}
function qcChuanHoaDsTen(o){
  var out = { chi: [], thu: [] };
  o = (o && typeof o === 'object') ? o : {};
  ['chi', 'thu'].forEach(function(kind){
    (Array.isArray(o[kind]) ? o[kind] : []).forEach(function(t){
      t = qcTenSach(t);
      if (t && out[kind].length < 300 && !out[kind].some(function(x){ return qcTenKhop(x, t); })) out[kind].push(t);
    });
  });
  return out;
}
function qcCoTen(ds, t){ return ds.some(function(x){ return qcTenKhop(x, t); }); }
function qcChuanHoaChot(c){
  var r = qcChotRong();
  if (!c || typeof c !== 'object') return r;
  r.dot = Math.max(0, Math.round(num(c.dot)));
  r.luc = String(c.luc || '');
  var kh = c.khoan || {};
  r.khoan.chong = qcChuanHoaBoKhoan(kh.chong);
  r.khoan.vo = qcChuanHoaBoKhoan(kh.vo);
  r.hanMuc = qcChuanHoaHanMuc(c.hanMuc);
  Object.keys(r.hanMuc).forEach(function(t){ if (!r.hanMuc[t]) delete r.hanMuc[t]; });
  r.danhMuc = qcChuanHoaDsTen(c.danhMuc);
  r.lichSu = (Array.isArray(c.lichSu) ? c.lichSu : []).filter(function(x){ return x && x.dot > 0; }).slice(-60).map(function(x){
    return { dot: Math.round(num(x.dot)), luc: String(x.luc || ''), tu: QC_VAI[x.tu] ? x.tu : '', n: Math.round(num(x.n)), chi: qcTien(x.chi), thu: qcTien(x.thu) };
  });
  return r;
}
function qcChuanHoaCho(c){
  if (!c || typeof c !== 'object' || !QC_VAI[c.tu]) return null;
  return { id: String(c.id || ''), tu: c.tu, luc: String(c.luc || ''), upsert: qcChuanHoaBoKhoan(c.upsert),
           xoa: (Array.isArray(c.xoa) ? c.xoa : []).map(String).slice(0, 2000), hanMuc: qcChuanHoaHanMuc(c.hanMuc),
           danhMuc: qcChuanHoaDsTen(c.danhMuc), tt: c.tt === 'tuchoi' ? 'tuchoi' : 'cho' };
}
// ép kiểu file chung đọc từ Drive (dữ liệu do máy khác ghi: không tin)
function qcChuanHoaFile(f){
  f = (f && typeof f === 'object') ? f : {};
  var tv = f.thanhVien || {};
  return { v: 1, id: String(f.id || ''), thanhVien: { chong: { ten: qcTenSach((tv.chong || {}).ten) }, vo: { ten: qcTenSach((tv.vo || {}).ten) } },
           chot: qcChuanHoaChot(f.chot), cho: qcChuanHoaCho(f.cho) };
}
// danh mục quyChung KHÔNG nằm trong d.categories (không hiện ở form, Cài đặt; tên ở catTen). "Nạp ví quỹ" thì cần để ghi dòng.
function qcDamBaoDanhMuc(d){
  if (qcLaSoQuy(d) && !d.categories.thu.some(function(c){ return c.id === QC_NAP; }))
    d.categories.thu.push({ id: QC_NAP, ten: 'Nạp ví quỹ', chiTieu: 0, khongDuTru: true, coDinhChiTieu: false, khoanCoDinh: false });
}
// gọi cuối normalizeData (state.js)
function qcChuanHoa(d){
  // chế độ: tài khoản đã có dữ liệu mà chưa có lựa chọn = Sổ chi tiêu (người dùng cũ không bị hỏi). Sổ trống thì để trống: app hỏi lúc mở.
  if (d.settings.cheDo !== 'full' && d.settings.cheDo !== 'quy'){
    if (soChuaCoDuLieu(d) && !d.quyChung) delete d.settings.cheDo; else d.settings.cheDo = 'full';
  }
  var q = d.quyChung;
  if (q && typeof q === 'object'){
    q.id = String(q.id || '');
    q.fileId = String(q.fileId || '');
    q.vaiTro = QC_VAI[q.vaiTro] ? q.vaiTro : 'chong';
    q.ten = { chong: qcTenSach((q.ten || {}).chong), vo: qcTenSach((q.ten || {}).vo) };
    q.dm = q.dm && typeof q.dm === 'object' ? q.dm : {};
    ['chi', 'thu'].forEach(function(kind){
      var thay = {};
      q.dm[kind] = (Array.isArray(q.dm[kind]) ? q.dm[kind] : []).map(function(x){
        var ten = qcTenSach(x && x.ten);
        if (!ten || thay[ten.toLowerCase()]) return null;
        thay[ten.toLowerCase()] = 1;
        var ghep = (x.ghep && d.categories[kind].some(function(c){ return c.id === x.ghep && !CAT_HE_THONG[kind][c.id]; })) ? x.ghep : '';
        return { ten: ten, ghep: ghep };
      }).filter(Boolean);
    });
    q.hmNhap = qcChuanHoaHanMuc(q.hmNhap);
    q.chot = qcChuanHoaChot(q.chot);
    q.cho = qcChuanHoaCho(q.cho);
    q.lanDongBo = num(q.lanDongBo) || 0;
  } else delete d.quyChung;
  // dòng Sổ tay: it.quy = tên danh mục quỹ (giữ cả khi chưa tham gia quỹ: Sổ quỹ ghi được trước, tham gia rồi gửi một lượt)
  Object.keys(d.journal).forEach(function(date){
    entryItems(d.journal[date]).forEach(function(it){
      if (it.quy == null) return;
      var t = qcTenSach(it.quy);
      if (t && (it.kind === 'thu' || it.kind === 'chi') && it.catId !== QC_NAP) it.quy = t; else delete it.quy;
    });
  });
  qcDamBaoDanhMuc(d);
  qcTinhLaiRefs(d);
}

/* ---- khoản của mình ---- */
function qcCatTen(d, kind, id){
  var c = (d.categories[kind] || []).filter(function(x){ return x.id === id; })[0];
  return c ? c.ten : '';
}
function qcPCuaDong(d, date, it){
  var cat = qcLaSoQuy(d) ? qcCatTen(d, it.kind, it.catId) : it.quy;
  return qcChuanHoaP({ n: date, k: it.kind, c: cat, t: it.soTien, g: it.ghiChu });
}
function qcLaDongQuy(d, it){
  return !!(it && it.quy && (it.kind === 'thu' || it.kind === 'chi') && it.catId !== QC_NAP);
}
// { key(iid): { p, date, it } } — mọi khoản chung của mình đang có trong Sổ tay
function qcKhoanCuaToi(d){
  d = d || state.data;
  var out = {};
  if (!d || !d.quyChung) return out;
  Object.keys(d.journal).forEach(function(date){
    entryItems(d.journal[date]).forEach(function(it){
      if (!qcLaDongQuy(d, it)) return;
      var p = qcPCuaDong(d, date, it);
      if (p) out[it.iid] = { p: p, date: date, it: it };
    });
  });
  return out;
}
function qcGiong(a, b){ return !!a && !!b && a.n === b.n && a.k === b.k && a.c === b.c && a.t === b.t && a.g === b.g; }
// thay đổi CHƯA đồng bộ của mình so với bản đã chốt: { upsert, xoa, hanMuc, n }
function qcThayDoi(d){
  d = d || state.data;
  var q = d.quyChung, out = { upsert: {}, xoa: [], hanMuc: {}, danhMuc: { chi: [], thu: [] }, n: 0 };
  if (!q) return out;
  var cua = qcKhoanCuaToi(d), da = q.chot.khoan[q.vaiTro] || {};
  Object.keys(cua).forEach(function(k){ if (!qcGiong(cua[k].p, da[k])) out.upsert[k] = cua[k].p; });
  Object.keys(da).forEach(function(k){ if (!cua[k]) out.xoa.push(k); });
  Object.keys(q.hmNhap).forEach(function(t){ if (q.hmNhap[t] !== (q.chot.hanMuc[t] || 0)) out.hanMuc[t] = q.hmNhap[t]; });
  // danh mục quỹ của mình chưa có trong bản chốt: gửi kèm đợt để bên kia có
  ['chi', 'thu'].forEach(function(kind){
    qcDanhMucTen(d, kind).forEach(function(t){ if (!qcCoTen(q.chot.danhMuc[kind], t) && !qcCoTen(out.danhMuc[kind], t)) out.danhMuc[kind].push(qcTenSach(t)); });
  });
  out.n = Object.keys(out.upsert).length + out.xoa.length + Object.keys(out.hanMuc).length + out.danhMuc.chi.length + out.danhMuc.thu.length;
  return out;
}
// trạng thái đồng bộ của 1 dòng Sổ tay: '' (không phải khoản chung) | 'chua' | 'sua' (đã đồng bộ rồi sửa) | 'xong'
function qcTrangThaiDong(d, date, it){
  if (!d.quyChung || !qcLaDongQuy(d, it)) return '';
  var da = d.quyChung.chot.khoan[d.quyChung.vaiTro][it.iid];
  if (!da) return 'chua';
  return qcGiong(qcPCuaDong(d, date, it), da) ? 'xong' : 'sua';
}

/* ---- danh mục quỹ <-> danh mục cá nhân (chế độ Sổ chi tiêu) ---- */
// id danh mục cá nhân nhận phần chia đôi của khoản bên kia mang tên danh mục quỹ `ten`; '' = chưa ghép
function qcGhep(d, kind, ten){
  var q = d.quyChung;
  if (!q) return '';
  var dm = (q.dm[kind] || []).filter(function(x){ return qcTenKhop(x.ten, ten); })[0];
  if (dm && dm.ghep) return dm.ghep;
  // chưa khai báo: danh mục cá nhân trùng tên
  var c = (d.categories[kind] || []).filter(function(x){ return !CAT_HE_THONG[kind][x.id] && qcTenKhop(x.ten, ten); })[0];
  return c ? c.id : '';
}
// tên danh mục quỹ bên kia đang dùng mà mình chưa ghép được: [{ kind, ten }]
function qcChuaGhep(d){
  d = d || state.data;
  var q = d.quyChung, out = [], thay = {};
  if (!q || qcLaSoQuy(d)) return out;
  var kh = q.chot.khoan[qcBenKia(q.vaiTro)] || {};
  Object.keys(kh).forEach(function(k){
    var p = kh[k], key = p.k + ':' + p.c.toLowerCase();
    if (!thay[key] && !qcGhep(d, p.k, p.c)){ thay[key] = 1; out.push({ kind: p.k, ten: p.c }); }
  });
  return out;
}
// danh sách tên danh mục quỹ để chọn khi ghi (chế độ Sổ chi tiêu: danh mục quỹ đã khai; Sổ quỹ: danh mục của mình)
function qcDanhMucTen(d, kind){
  d = d || state.data;
  if (qcLaSoQuy(d)) return (d.categories[kind] || []).filter(function(c){ return !CAT_HE_THONG[kind][c.id]; }).map(function(c){ return c.ten; });
  return ((d.quyChung && d.quyChung.dm[kind]) || []).map(function(x){ return x.ten; });
}

/* ---- dòng chia đôi trên journal ---- */
function qcBoRefs(d){
  Object.keys(d.journal).forEach(function(date){
    var e = d.journal[date];
    if (!(e.refs || []).some(function(r){ return r.loai === 'quyBu'; })) return;
    e.refs = e.refs.filter(function(r){ return r.loai !== 'quyBu'; });
    entryTinhLai(e);
    if (entryIsEmpty(e)) delete d.journal[date];
  });
}
// true nếu ngày này chỉ có dòng chia đôi (không có khoản thật nào) — Sổ tay bỏ qua ngày này
function qcNgayChiCoBu(e){
  if (!e) return false;
  var refs = e.refs || [];
  return !entryItems(e).length && refs.length > 0 && refs.every(function(r){ return r.loai === 'quyBu'; });
}
// bản của 1 ngày KHÔNG có dòng chia đôi (thu/chi tính lại từ items + refs thật)
function qcBanThat(e){
  var o = {};
  Object.keys(e).forEach(function(k){ o[k] = e[k]; });
  o.refs = refsThat(e);
  var t = entryTinhLai({ items: entryItems(e), refs: o.refs });
  o.thu = t.thu; o.chi = t.chi;
  return o;
}
// Dòng chia đôi KHÔNG BAO GIỜ được ghi xuống file (Drive, nháp trên máy, sao lưu, xuất file): luôn sinh lại lúc nạp.
// Lý do: bản app cũ (chưa biết loại 'quyBu') mở file có số tổng đã chia đôi sẽ "chữa lệch" bằng cách sửa các dòng thật.
// JSON.stringify gọi toJSON của journal -> mọi chỗ ghi dữ liệu đều đi qua đây mà không phải sửa từng chỗ.
function qcJournalToJSON(){
  var j = this, out = {};
  Object.keys(j).forEach(function(date){
    var e = j[date];
    if (!(e.refs || []).some(function(r){ return r.loai === 'quyBu'; })){ out[date] = e; return; }
    if (qcNgayChiCoBu(e)) return;
    out[date] = qcBanThat(e);
  });
  return out;
}
function qcTinhLaiRefs(d){
  d = d || state.data;
  if (!d || !d.journal) return;
  if (d.journal.toJSON !== qcJournalToJSON) Object.defineProperty(d.journal, 'toJSON', { value: qcJournalToJSON, enumerable: false, configurable: true, writable: true });
  qcBoRefs(d);
  var q = d.quyChung;
  if (!q || qcLaSoQuy(d)) return;
  var cham = {};
  var them = function(date, ref){
    var e = d.journal[date] || blankEntry();
    e.refs = e.refs || []; e.items = Array.isArray(e.items) ? e.items : [];
    e.refs.push(ref);
    d.journal[date] = e; cham[date] = 1;
  };
  // khoản của mình đã chốt và chưa sửa sau đó: chỉ tính một nửa vào danh mục của dòng
  var cua = qcKhoanCuaToi(d), da = q.chot.khoan[q.vaiTro] || {};
  Object.keys(da).forEach(function(k){
    var x = cua[k];
    if (!x || !qcGiong(x.p, da[k])) return;
    var nua = x.p.t / 2, vi = x.it.walletId || '';
    them(x.date, { loanId: 'quy', loai: 'quyBu', kind: x.p.k, cat: x.it.catId, soTien: -nua, walletId: vi, qk: k, note: '' });
    them(x.date, { loanId: 'quy', loai: 'quyBu', kind: x.p.k, cat: QC_DM, soTien: nua, walletId: vi, qk: k, note: '' });
  });
  // khoản của người kia đã chốt: một nửa vào danh mục cá nhân đã ghép (chưa ghép thì bỏ qua, trang Quỹ chung báo)
  var kia = q.chot.khoan[qcBenKia(q.vaiTro)] || {}, viMd = (d.wallets && d.wallets[0]) ? viMacDinhId(d) : '';
  Object.keys(kia).forEach(function(k){
    var p = kia[k], cat = qcGhep(d, p.k, p.c);
    if (!cat) return;
    var nua = p.t / 2;
    them(p.n, { loanId: 'quy', loai: 'quyBu', kind: p.k, cat: cat, soTien: nua, walletId: viMd, qk: k, note: '' });
    them(p.n, { loanId: 'quy', loai: 'quyBu', kind: p.k, cat: QC_DM, soTien: -nua, walletId: viMd, qk: k, note: '' });
  });
  Object.keys(cham).forEach(function(date){ entryTinhLai(d.journal[date]); });
}

/* ---- đồng bộ: thao tác thuần trên FILE CHUNG (object), quychung-drive.js đọc/ghi Drive quanh các hàm này ---- */
function qcMaMoi(tienTo){ return tienTo + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function qcFileMoi(vaiTro, tenMinh){
  var f = { v: 1, id: qcMaMoi('quy_'), thanhVien: { chong: { ten: '' }, vo: { ten: '' } }, chot: qcChotRong(), cho: null };
  f.thanhVien[vaiTro].ten = qcTenSach(tenMinh);
  return f;
}
// tóm tắt một bộ khoản: { n, chi, thu, theoVai: { chong: { chi, thu }, vo: {...} } }
function qcTomTatBo(boTheoVai){
  var r = { n: 0, chi: 0, thu: 0, theoVai: { chong: { chi: 0, thu: 0, n: 0 }, vo: { chi: 0, thu: 0, n: 0 } } };
  ['chong', 'vo'].forEach(function(v){
    var bo = boTheoVai[v] || {};
    Object.keys(bo).forEach(function(k){ var p = bo[k]; r.n++; r[p.k] += p.t; r.theoVai[v][p.k] += p.t; r.theoVai[v].n++; });
  });
  return r;
}
// GỬI: đặt đợt chờ của mình lên file. Lỗi (trả chuỗi): 'ben-kia-dang-gui' (phải duyệt đợt bên kia trước), 'khong-co-gi'
function qcGui(f, vaiTro, td, luc){
  if (f.cho && f.cho.tu !== vaiTro && f.cho.tt === 'cho') return 'ben-kia-dang-gui';
  if (!td.n) return 'khong-co-gi';
  f.cho = { id: qcMaMoi('dot_'), tu: vaiTro, luc: luc, upsert: JSON.parse(JSON.stringify(td.upsert)), xoa: td.xoa.slice(), hanMuc: JSON.parse(JSON.stringify(td.hanMuc)),
            danhMuc: qcChuanHoaDsTen(td.danhMuc), tt: 'cho' };
  return '';
}
function qcApDung(boKhoan, upsert, xoa){
  xoa.forEach(function(k){ delete boKhoan[k]; });
  Object.keys(upsert).forEach(function(k){ boKhoan[k] = JSON.parse(JSON.stringify(upsert[k])); });
}
// CHẤP NHẬN đợt bên kia gửi, kèm thay đổi chưa đồng bộ của chính mình (td). Lỗi: 'khong-co-dot', 'dot-cua-minh', 'da-doi' (id đợt khác lúc xem)
function qcChapNhan(f, vaiTro, td, luc, idDaXem){
  var c = f.cho;
  if (!c || c.tt !== 'cho') return 'khong-co-dot';
  if (c.tu === vaiTro) return 'dot-cua-minh';
  if (idDaXem && c.id !== idDaXem) return 'da-doi';
  var kia = c.tu, ch = f.chot;
  var tsDot = { chong: {}, vo: {} };
  tsDot[kia] = c.upsert; tsDot[vaiTro] = td.upsert;
  var tt = qcTomTatBo(tsDot);
  qcApDung(ch.khoan[kia], c.upsert, c.xoa);
  qcApDung(ch.khoan[vaiTro], td.upsert, td.xoa);
  [c.hanMuc, td.hanMuc].forEach(function(hm){
    Object.keys(hm).forEach(function(t){ if (hm[t] > 0) ch.hanMuc[t] = hm[t]; else delete ch.hanMuc[t]; });
  });
  ch.danhMuc = qcChuanHoaDsTen({ chi: ch.danhMuc.chi.concat(c.danhMuc.chi, (td.danhMuc || {}).chi || []), thu: ch.danhMuc.thu.concat(c.danhMuc.thu, (td.danhMuc || {}).thu || []) });
  ch.dot++; ch.luc = luc;
  ch.lichSu.push({ dot: ch.dot, luc: luc, tu: kia, n: tt.n + c.xoa.length + td.xoa.length, chi: tt.chi, thu: tt.thu });
  if (ch.lichSu.length > 60) ch.lichSu = ch.lichSu.slice(-60);
  f.cho = null;
  return '';
}
function qcTuChoi(f, vaiTro){
  if (!f.cho || f.cho.tt !== 'cho') return 'khong-co-dot';
  if (f.cho.tu === vaiTro) return 'dot-cua-minh';
  f.cho.tt = 'tuchoi';
  return '';
}
function qcHuyGui(f, vaiTro){
  if (!f.cho || f.cho.tu !== vaiTro) return 'khong-co-dot';
  f.cho = null;
  return '';
}
// chép phần đã thống nhất của file chung về dữ liệu trên máy (sau mỗi lần đọc / ghi file)
function qcNhanFile(d, f, luc){
  var q = d.quyChung, dmCu = q.chot.danhMuc;
  q.chot = qcChuanHoaChot(JSON.parse(JSON.stringify(f.chot)));
  qcThemDanhMucMoi(d, dmCu, q.chot.danhMuc);
  q.cho = qcChuanHoaCho(f.cho ? JSON.parse(JSON.stringify(f.cho)) : null);
  q.id = f.id || q.id;
  ['chong', 'vo'].forEach(function(v){ if (f.thanhVien[v].ten) q.ten[v] = f.thanhVien[v].ten; });
  // hạn mức mình sửa đã được chốt đúng số đó: bỏ khỏi bản nháp
  Object.keys(q.hmNhap).forEach(function(t){ if (q.hmNhap[t] === (q.chot.hanMuc[t] || 0)) delete q.hmNhap[t]; });
  if (luc) q.lanDongBo = luc;
  qcTinhLaiRefs(d);
}

// tên danh mục quỹ vừa có trong bản chốt (không có ở bản chốt trước) mà máy này chưa có: thêm vào. Trả số đã thêm.
// Chỉ tên MỚI: danh mục mình đã xóa mà vẫn nằm trong bản chốt thì không bị thêm lại.
function qcThemDanhMucMoi(d, cu, moi){
  var q = d.quyChung, soQuy = qcLaSoQuy(d), n = 0;
  ['chi', 'thu'].forEach(function(kind){
    moi[kind].forEach(function(t){
      if (qcCoTen(cu[kind], t) || qcCoTen(qcDanhMucTen(d, kind), t)) return;
      if (soQuy) d.categories[kind].push({ id: 'qc_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), ten: t, chiTieu: 0, khongDuTru: false, coDinhChiTieu: false });
      else {
        var trung = d.categories[kind].filter(function(c){ return !CAT_HE_THONG[kind][c.id] && qcTenKhop(c.ten, t); })[0];
        q.dm[kind].push({ ten: t, ghep: trung ? trung.id : '' });
      }
      n++;
    });
  });
  return n;
}

/* ---- báo cáo quỹ ---- */
// khoản để XEM ở Dòng tiền / Báo cáo quỹ: [{ key, vai, p, chua? }]
// của người kia: chỉ số đã chốt; của mình: sổ hiện tại (khoản mới / đã sửa mang chua: true, khoản đã xóa không hiện)
function qcDsXem(d){
  d = d || state.data;
  var out = [];
  if (!d.quyChung) return out;
  var q = d.quyChung, toi = q.vaiTro, kia = qcBenKia(toi), boKia = q.chot.khoan[kia] || {}, da = q.chot.khoan[toi] || {}, cua = qcKhoanCuaToi(d);
  Object.keys(boKia).forEach(function(k){ out.push({ key: k, vai: kia, p: boKia[k] }); });
  Object.keys(cua).forEach(function(k){ out.push({ key: k, vai: toi, p: cua[k].p, chua: !qcGiong(cua[k].p, da[k]) }); });
  out.sort(function(a, b){ return a.p.n < b.p.n ? 1 : (a.p.n > b.p.n ? -1 : 0); });
  return out;
}
// mk = 'YYYY-MM' hoặc '' (mọi thời gian)
function qcBaoCao(d, mk){
  d = d || state.data;
  var ds = qcDsXem(d).filter(function(x){ return !mk || x.p.n.slice(0, 7) === mk; });
  var r = { mk: mk, ds: ds, chi: 0, thu: 0, chua: { n: 0, chi: 0, thu: 0 }, vai: { chong: { chi: 0, thu: 0, rong: 0, n: 0 }, vo: { chi: 0, thu: 0, rong: 0, n: 0 } }, theoCat: { chi: {}, thu: {} } };
  // gộp tên khác hoa / thường của hai người về một dòng; tên hiện: bản viết hoa chữ đầu nếu có, không thì bản gặp trước
  var tenHien = { chi: {}, thu: {} };
  ds.forEach(function(x){
    var l = x.p.c.toLowerCase(), cu = tenHien[x.p.k][l];
    if (!cu || (cu.charAt(0) === cu.charAt(0).toLowerCase() && x.p.c.charAt(0) !== x.p.c.charAt(0).toLowerCase())) tenHien[x.p.k][l] = x.p.c;
  });
  var tenCat = function(k, c){ return tenHien[k][c.toLowerCase()]; };
  ds.forEach(function(x){
    var p = x.p, ten = tenCat(p.k, p.c), o = r.theoCat[p.k][ten] = r.theoCat[p.k][ten] || { chong: 0, vo: 0, tong: 0 };
    o[x.vai] += p.t; o.tong += p.t;
    r[p.k] += p.t; r.vai[x.vai][p.k] += p.t; r.vai[x.vai].n++;
    if (x.chua){ r.chua.n++; r.chua[p.k] += p.t; }
  });
  ['chong', 'vo'].forEach(function(v){ r.vai[v].rong = r.vai[v].chi - r.vai[v].thu; });
  r.rong = r.chi - r.thu;
  r.moiNguoi = r.rong / 2;
  r.lech = r.vai.chong.rong - r.moiNguoi;       // > 0: Chồng trả nhiều hơn phần mình
  var hm = (d.quyChung && d.quyChung.chot.hanMuc) || {};
  r.hanMuc = Object.keys(hm).map(function(t){
    var o = r.theoCat.chi[tenHien.chi[t.toLowerCase()]] || { chong: 0, vo: 0, tong: 0 };
    return { ten: t, muc: hm[t], da: o.tong, chong: o.chong, vo: o.vo, pt: hm[t] > 0 ? o.tong / hm[t] * 100 : 0 };
  }).sort(function(a, b){ return b.pt - a.pt; });
  return r;
}
// dòng tiền quỹ theo ngày trong tháng mk: [{ ngay, thu, chi, luyKe }]
function qcDongTienNgay(d, mk){
  var ngay = {};
  qcDsXem(d).forEach(function(x){
    if (x.p.n.slice(0, 7) !== mk) return;
    var o = ngay[x.p.n] = ngay[x.p.n] || { ngay: x.p.n, thu: 0, chi: 0 };
    o[x.p.k] += x.p.t;
  });
  var lk = 0;
  return Object.keys(ngay).sort().map(function(n){ var o = ngay[n]; lk += o.thu - o.chi; o.luyKe = lk; return o; });
}
// theo tháng, n tháng gần nhất tính tới mk: [{ mk, thu, chi, moiNguoi }]
function qcDongTienThang(d, mk, soThang){
  var out = [];
  for (var i = soThang - 1; i >= 0; i--){
    var m = monthKeyAdd(mk, -i), b = qcBaoCao(d, m);
    out.push({ mk: m, thu: b.thu, chi: b.chi, moiNguoi: b.moiNguoi, chong: b.vai.chong.rong, vo: b.vai.vo.rong });
  }
  return out;
}

/* ---- số liệu cho Dòng tiền / Báo cáo quỹ (khoản qcDsXem) ---- */
// tháng sớm nhất có khoản ('' nếu chưa có)
function qcThangDau(d){
  var mn = '';
  qcDsXem(d).forEach(function(x){ var m = x.p.n.slice(0, 7); if (!mn || m < mn) mn = m; });
  return mn;
}
// các tháng để vẽ, tới mk: tối đa toiDa tháng, không lùi qua tháng có khoản đầu tiên; luôn có ít nhất mk
function qcDsThang(d, mk, toiDa){
  var dau = qcThangDau(d), out = [];
  for (var i = toiDa - 1; i >= 0; i--){
    var m = monthKeyAdd(mk, -i);
    if (i > 0 && (!dau || m < dau)) continue;
    out.push(m);
  }
  return out;
}
// theo ngày trong tháng mk: chi[], thu[] (chỉ số 0 = ngày 1), khoản từng ngày, ngày chi nhiều nhất
function qcTheoNgay(d, mk){
  var y = +mk.slice(0, 4), m = +mk.slice(5, 7), soNgay = new Date(y, m, 0).getDate();
  var r = { soNgay: soNgay, chi: [], thu: [], khoan: {}, nhieuNhat: '', soNgayChi: 0 };
  for (var i = 0; i < soNgay; i++){ r.chi.push(0); r.thu.push(0); }
  qcDsXem(d).forEach(function(x){
    if (x.p.n.slice(0, 7) !== mk) return;
    var i = +x.p.n.slice(8, 10) - 1;
    r[x.p.k][i] += x.p.t;
    (r.khoan[x.p.n] = r.khoan[x.p.n] || []).push(x);
  });
  var mx = 0;
  r.chi.forEach(function(v, i){ if (v > 0) r.soNgayChi++; if (v > mx){ mx = v; r.nhieuNhat = mk + '-' + pad2(i + 1); } });
  return r;
}
// cân bằng lũy kế từ tháng đầu tới hết tháng denMk: mỗi tháng Chồng trả ròng hơn / kém phần mình bao nhiêu, cộng dồn
function qcCanBang(d, denMk){
  var dau = qcThangDau(d), r = { thang: [], chi: 0, thu: 0, rong: 0, chong: 0, vo: 0, moiNguoi: 0, lech: 0 };
  if (!dau || denMk < dau) return r;
  for (var m = dau; m <= denMk; m = monthKeyAdd(m, 1)){
    var b = qcBaoCao(d, m);
    r.chi += b.chi; r.thu += b.thu; r.chong += b.vai.chong.rong; r.vo += b.vai.vo.rong;
    r.lech += b.lech;
    r.thang.push({ mk: m, lech: b.lech, luyKe: r.lech, moiNguoi: b.moiNguoi });
  }
  r.rong = r.chi - r.thu; r.moiNguoi = r.rong / 2;
  return r;
}
// điều đáng chú ý của tháng mk: [{ ic, tx }]
function qcDiemNhan(d, mk){
  var b = qcBaoCao(d, mk), out = [];
  if (!b.ds.length) return out;
  var chi = b.ds.filter(function(x){ return x.p.k === 'chi'; }).sort(function(a, c){ return c.p.t - a.p.t; });
  if (chi.length) out.push({ ic: 'arrow-up', tx: 'Khoản lớn nhất: ' + chi[0].p.c + (chi[0].p.g ? ' (' + chi[0].p.g + ')' : '') + ' ' + fmt(chi[0].p.t) + ', ' + qcTenVai(chi[0].vai) + ' trả ngày ' + chi[0].p.n.slice(8, 10) + '/' + chi[0].p.n.slice(5, 7) + '.' });
  var tr = qcBaoCao(d, monthKeyAdd(mk, -1)), tang = null;
  Object.keys(b.theoCat.chi).forEach(function(t){
    var truoc = 0;
    Object.keys(tr.theoCat.chi).forEach(function(u){ if (u.toLowerCase() === t.toLowerCase()) truoc = tr.theoCat.chi[u].tong; });
    var nay = b.theoCat.chi[t].tong;
    if (truoc > 0 && nay - truoc >= 100000 && nay / truoc >= 1.2 && (!tang || nay - truoc > tang.them)) tang = { ten: t, truoc: truoc, nay: nay, them: nay - truoc };
  });
  if (tang) out.push({ ic: 'trend', tx: tang.ten + ' tăng ' + Math.round((tang.nay / tang.truoc - 1) * 100) + '% so với tháng trước (' + fmt(tang.truoc) + ' → ' + fmt(tang.nay) + ').' });
  var ng = qcTheoNgay(d, mk);
  if (ng.nhieuNhat) out.push({ ic: 'calendar', tx: 'Ngày chi nhiều nhất: ' + ng.nhieuNhat.slice(8, 10) + '/' + ng.nhieuNhat.slice(5, 7) + ', ' + fmt(ng.chi[+ng.nhieuNhat.slice(8, 10) - 1]) + ' (' + ng.khoan[ng.nhieuNhat].filter(function(x){ return x.p.k === 'chi'; }).length + ' khoản).' });
  b.hanMuc.forEach(function(h){
    if (h.pt > 100) out.push({ ic: 'alert', tx: 'Vượt hạn mức ' + h.ten + ' ' + fmt(h.da - h.muc) + ' (' + Math.round(h.pt) + '%).' });
    else if (h.pt >= 85) out.push({ ic: 'alert', tx: h.ten + ' đã dùng ' + Math.round(h.pt) + '% hạn mức, còn ' + fmt(h.muc - h.da) + '.' });
  });
  if (Math.abs(b.lech) >= 1) out.push({ ic: 'scale', tx: 'Tháng này ' + qcTenVai(b.lech > 0 ? 'chong' : 'vo') + ' trả nhiều hơn phần mình ' + fmt(Math.round(Math.abs(b.lech))) + '.' });
  return out;
}
