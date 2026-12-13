"use strict";
/* ====================================================================
   tietkiem.js — SỔ TIẾT KIỆM NGÂN HÀNG: tiền gửi có kỳ hạn, lãi trả CUỐI KỲ.
   Không có sổ riêng: mỗi sổ là một VÍ có cờ w.stk = true (giống thẻ tín dụng ở thetindung.js), dùng nguyên cách tính số dư ví (state.js).
   - Gửi tiền = CHUYỂN VÍ từ tài khoản sang ví sổ: không phải chi, tổng số dư và Tài sản ròng không đổi.
   - Gốc = tiền đang nằm trong ví sổ. Lãi CHƯA nhận (tạm tính) chỉ để xem: không cộng vào số dư, Tài sản ròng.
   - Nhận lãi = khoản THU danh mục "Lãi tiết kiệm" (laiTietKiem, danh mục thường nên TÍNH vào Thu nhập), vào ví nhận,
     hoặc vào chính sổ khi tái tục cả gốc và lãi.
   - Rút trước hạn / tất toán = CHUYỂN VÍ từ sổ về ví nhận.
   Cấu hình trên ví sổ: stkLai (%/năm), stkKyHan (tháng, 1-60), stkNgay (ngày hiệu lực của KỲ ĐANG CHẠY), stkDaoHan ('rut' | 'goc' | 'goclai'),
   stkViNhan (ví nhận gốc / lãi; '' = ví mặc định), stkLaiKKH (%/năm khi rút trước hạn), stkXong (ngày đã tất toán; có thì sổ đã đóng).
   Lãi = tiền × lãi suất năm × số ngày thực tế ÷ 365, làm tròn về đồng (cách phần lớn ngân hàng tính; mỗi nơi có thể lệch vài đồng,
   nên mọi form ghi lãi đều điền sẵn số này để người dùng sửa theo số ngân hàng trả thật).
   Rút gốc linh hoạt: phần rút hưởng lãi KHÔNG KỲ HẠN từ ngày gửi tới ngày rút (nhận ngay lúc rút); phần còn lại giữ lãi suất kỳ hạn tới ngày đến hạn.
   Tiền vào sổ sau ngày hiệu lực tính lãi từ ngày vào; rút ra thì lấy phần vào sau cùng trước.
   Ví sổ luôn là ví để dành (deDanh): không tính vào "Hôm nay còn tiêu được", chuyển ra ở Sổ tay được hỏi lại.
   Cần state.js, vayno-tinh.js (ngayTraCuaKy, monthKeyAdd), vayno.js (vnF, vnSheetKhung), danhmuc.js (dmMoney, dmHead, dmSec), congcu.js (renderCongCu, ccSheetVe) load trước.
   ==================================================================== */

var STK_NHAC_NGAY = 7;       // chuông báo "sắp đến hạn" trước bao nhiêu ngày
var STK_LAI_KKH = 0.1;       // lãi không kỳ hạn mặc định khi rút trước hạn (%/năm)
var STK_DAO_HAN = { rut: 'Rút cả gốc và lãi', goc: 'Tái tục gốc, rút lãi', goclai: 'Tái tục cả gốc và lãi' };

function viLaSTK(w){ return !!(w && w.stk); }
function stkSoChu(x){ return (Math.round(x * 100) / 100).toString().replace('.', ','); }
// danh mục thu "Lãi tiết kiệm": danh mục thường (tính vào Thu nhập), không dùng cho dự trù vì lãi về theo kỳ hạn, không đều hằng tháng
function stkDamBaoDanhMuc(d){
  d = d || state.data;
  if (!d.categories.thu.some(function(c){ return c.id === 'laiTietKiem'; })) d.categories.thu.push({ id: 'laiTietKiem', ten: 'Lãi tiết kiệm', chiTieu: 0, khongDuTru: true });
}
// ép kiểu cấu hình của 1 ví (gọi trong normalizeData, sau khối thẻ tín dụng); ví nhận được kiểm sau khi đủ danh sách ví (stkChuanHoaViNhan)
function stkChuanHoa(w){
  var re = /^\d{4}-\d{2}-\d{2}$/;
  if (!w.stk){ ['stk', 'stkLai', 'stkKyHan', 'stkNgay', 'stkDaoHan', 'stkViNhan', 'stkLaiKKH', 'stkXong'].forEach(function(k){ delete w[k]; }); return; }
  w.stk = true; w.deDanh = true;
  delete w.the; delete w.hanMucThe; delete w.ngaySaoKe; delete w.ngayTraThe; delete w.tyLeToiThieu; delete w.laiSuatThe;
  w.stkLai = Math.min(100, numNonNeg(w.stkLai));
  w.stkKyHan = Math.max(1, Math.min(60, Math.round(num(w.stkKyHan)) || 12));
  if (!re.test(w.stkNgay || '')) w.stkNgay = todayStr();
  if (!STK_DAO_HAN[w.stkDaoHan]) w.stkDaoHan = 'rut';
  w.stkLaiKKH = (w.stkLaiKKH == null || w.stkLaiKKH === '') ? STK_LAI_KKH : Math.min(100, numNonNeg(w.stkLaiKKH));
  if (!re.test(w.stkXong || '')) delete w.stkXong;
}
function stkChuanHoaViNhan(d){
  d.wallets.forEach(function(w){
    if (!w.stk) return;
    var n = w.stkViNhan ? walletById(w.stkViNhan, d) : null;
    w.stkViNhan = (n && n.id !== w.id && !n.stk) ? n.id : '';
  });
  if (d.wallets.some(function(w){ return w.stk; })) stkDamBaoDanhMuc(d);
}
function stkDanhSach(d){ return ((d || state.data).wallets || []).filter(viLaSTK); }
function stkViNhan(w, d){ return (w.stkViNhan && walletById(w.stkViNhan, d)) ? w.stkViNhan : viMacDinhId(d); }
// ngày đến hạn của kỳ đang chạy: cùng ngày sau stkKyHan tháng (31 mà tháng đến hạn ngắn hơn thì về cuối tháng)
function stkDenHan(w){ return ngayTraCuaKy(monthKeyAdd(monthKey(w.stkNgay), w.stkKyHan), parseInt(w.stkNgay.slice(8, 10), 10)); }
function stkLaiTien(tien, laiNam, soNgay){ return tien * laiNam / 100 * soNgay / 365; }

// các lần tiền vào (+) / ra (−) ví sổ, theo ngày (cùng ngày: vào trước ra sau)
function stkDong(w, d){
  d = d || state.data;
  var out = [], start = d.settings.ngayBatDau || '';
  Object.keys(d.journal).forEach(function(date){
    if (start && date < start) return;
    var e = d.journal[date];
    entryItems(e).forEach(function(it){ if (viCuaItem(it, d) === w.id) out.push({ ngay: date, tien: (it.kind === 'thu' ? 1 : -1) * num(it.soTien) }); });
    (e.refs || []).forEach(function(r){ var m = REF_MAP[r.loai]; if (m && viCuaRef(r, d) === w.id) out.push({ ngay: date, tien: (m.kind === 'thu' ? 1 : -1) * num(r.soTien) }); });
  });
  (d.chuyenVi || []).forEach(function(t){
    if (start && t.ngay < start) return;
    if (t.tuVi === w.id) out.push({ ngay: t.ngay, tien: -num(t.soTien) });
    if (t.denVi === w.id) out.push({ ngay: t.ngay, tien: num(t.soTien) });
  });
  return out.sort(function(a, b){ return a.ngay < b.ngay ? -1 : (a.ngay > b.ngay ? 1 : (b.tien > 0) - (a.tien > 0)); });
}
// phần gốc của KỲ ĐANG CHẠY tính tới hết ngày den: lo = [{ngay (bắt đầu tính lãi), tien}] còn trong sổ,
// rut = [{ngay, tien, tuNgay}] phần đã rút TRƯỚC HẠN. Tiền vào / ra từ ngày đến hạn trở đi là việc của lúc tất toán, không tính ở đây.
function stkCacPhan(w, den, d){
  d = d || state.data;
  var han = stkDenHan(w), lo = [], rut = [];
  var goc0 = soDuTheoVi(w.id, w.stkNgay, d);
  if (goc0 > 0.5) lo.push({ ngay: w.stkNgay, tien: goc0 });
  stkDong(w, d).forEach(function(f){
    if (f.ngay <= w.stkNgay || f.ngay >= han || f.ngay > den) return;
    if (f.tien > 0){ lo.push({ ngay: f.ngay, tien: f.tien }); return; }
    var can = -f.tien;
    while (can > 0.5 && lo.length){
      var p = lo[lo.length - 1], lay = Math.min(p.tien, can);
      rut.push({ ngay: f.ngay, tien: lay, tuNgay: p.ngay });
      p.tien -= lay; can -= lay;
      if (p.tien < 0.5) lo.pop();
    }
  });
  return { lo: lo, rut: rut, han: han };
}
/* Tình trạng 1 sổ tại homNay: goc (gốc đang hưởng lãi kỳ hạn), han, soNgay (độ dài kỳ), daQua, conNgay (âm = quá hạn),
   laiTamTinh (tới homNay, chưa nhận), laiCuoiKy (nếu giữ tới hạn), lo, rut (đã rút trước hạn), xong */
function stkTinh(w, homNay, d){
  homNay = homNay || todayStr();
  var p = stkCacPhan(w, homNay, d), han = p.han, toi = homNay < han ? homNay : han, r = num(w.stkLai), goc = 0, cuoi = 0, tam = 0;
  p.lo.forEach(function(l){
    goc += l.tien;
    cuoi += stkLaiTien(l.tien, r, Math.max(0, daysBetween(l.ngay, han)));
    tam += stkLaiTien(l.tien, r, Math.max(0, daysBetween(l.ngay, toi)));
  });
  var soNgay = daysBetween(w.stkNgay, han);
  return { goc: goc, han: han, soNgay: soNgay, daQua: Math.max(0, Math.min(soNgay, daysBetween(w.stkNgay, homNay))), conNgay: daysBetween(homNay, han),
           laiTamTinh: Math.round(tam), laiCuoiKy: Math.round(cuoi), lo: p.lo, rut: p.rut, xong: !!w.stkXong };
}
// lãi KHÔNG KỲ HẠN nếu rút `tien` đồng ngày `ngay` (lấy phần vào sau cùng trước): { lai, ct:[{tien, tuNgay, soNgay}], laiSuat }
function stkLaiRutSom(w, tien, ngay, d){
  var lo = stkCacPhan(w, ngay, d).lo, can = tien, lai = 0, ct = [], kkh = num(w.stkLaiKKH);
  for (var i = lo.length - 1; i >= 0 && can > 0.5; i--){
    var lay = Math.min(lo[i].tien, can), n = Math.max(0, daysBetween(lo[i].ngay, ngay));
    lai += stkLaiTien(lay, kkh, n); ct.push({ tien: lay, tuNgay: lo[i].ngay, soNgay: n }); can -= lay;
  }
  return { lai: Math.round(lai), ct: ct, laiSuat: kkh };
}
// các sổ chưa tất toán mà ngày đến hạn trong vòng nNgay ngày (hoặc đã qua), gần hạn nhất trước
function stkSapDenHan(homNay, nNgay){
  homNay = homNay || todayStr(); nNgay = nNgay == null ? STK_NHAC_NGAY : nNgay;
  var out = [];
  stkDanhSach().forEach(function(w){
    if (w.stkXong) return;
    var t = stkTinh(w, homNay);
    if (t.conNgay <= nNgay) out.push({ w: w, t: t });
  });
  return out.sort(function(a, b){ return a.t.conNgay - b.t.conNgay; });
}

/* ---- ghi vào sổ (hàm thuần trên state.data, trả thông tin để hoàn tác) ---- */
// 1 khoản thu "Lãi tiết kiệm", kèm mẩu ghi chú ở cột Nội dung của ngày (như "Mua rồi" ở congcu.js)
function stkGhiLai(ngay, tien, viId, note){
  if (!(Math.round(tien) > 0)) return null;
  stkDamBaoDanhMuc();
  var it = entryAddItem(ngay, 'thu', 'laiTietKiem', Math.round(tien), note, viId);
  if (!it) return null;
  var gc = note + ' ' + fmt(Math.round(tien)), e = state.data.journal[ngay];
  e.ghiChu = e.ghiChu ? e.ghiChu + '; ' + gc : gc;
  it.gc = gc;
  return { ngay: ngay, iid: it.iid, gc: gc };
}
var STK_CAU_HINH = ['stk', 'stkLai', 'stkKyHan', 'stkNgay', 'stkDaoHan', 'stkViNhan', 'stkLaiKKH', 'stkXong', 'deDanh'];
function stkChup(w){ var o = {}; STK_CAU_HINH.forEach(function(k){ if (k in w) o[k] = w[k]; }); return o; }
// hoàn tác một lần ghi: gỡ lần chuyển ví, khoản lãi, ví mới tạo; trả cấu hình ví về như trước
function stkHoanTac(u){
  (u.ct || []).forEach(function(id){ chuyenViXoa(id); });
  if (u.lai){ var e = state.data.journal[u.lai.ngay]; if (e) journalRemoveNote(e, u.lai.gc); entryDeleteItem(u.lai.ngay, u.lai.iid); }
  if (u.viMoi){
    var i = state.data.wallets.findIndex(function(x){ return x.id === u.viMoi; });
    if (i >= 0) state.data.wallets.splice(i, 1);
    state.data.settings.soDuDauKy = state.data.wallets.reduce(function(s, x){ return s + num(x.soDuDauKy); }, 0);
  } else if (u.w && u.cu){
    STK_CAU_HINH.forEach(function(k){ delete u.w[k]; });
    Object.assign(u.w, u.cu);
  }
  invalidateBalanceCache();
}
/* mở sổ: o = { viCo (id ví có sẵn, '' = tạo ví mới), ten, tien, nguon ('dau' = số dư đầu kỳ của ví mới, hoặc id ví chuyển tiền vào),
   lai, kyHan, ngay, daoHan, viNhan, laiKKH }. Trả { w, u (hoàn tác) } hoặc { loi } */
function stkMo(o){
  var cuHinh = { stk: true, stkLai: o.lai, stkKyHan: o.kyHan, stkNgay: o.ngay, stkDaoHan: o.daoHan, stkViNhan: o.viNhan, stkLaiKKH: o.laiKKH };
  if (!(num(o.lai) > 0)) return { loi: 'Nhập lãi suất lớn hơn 0.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(o.ngay || '')) return { loi: 'Chọn ngày hiệu lực.' };
  var u = { ct: [] }, w;
  if (o.viCo){
    w = walletById(o.viCo);
    if (!w || viLaThe(w) || viLaSTK(w)) return { loi: 'Ví này không dùng làm sổ tiết kiệm được.' };
    u.w = w; u.cu = stkChup(w);
    if (o.ten && o.ten !== w.ten){
      if (state.data.wallets.some(function(x){ return x.id !== w.id && x.ten.trim().toLowerCase() === o.ten.toLowerCase(); })) return { loi: 'Đã có ví trùng tên "' + o.ten + '".' };
      u.tenCu = w.ten; w.ten = o.ten;
    }
    Object.assign(w, cuHinh);
  } else {
    var ten = String(o.ten || '').replace(/\s+/g, ' ').trim().slice(0, 60), tien = Math.round(numNonNeg(o.tien));
    if (!ten) return { loi: 'Nhập tên sổ.' };
    if (state.data.wallets.some(function(x){ return x.ten.trim().toLowerCase() === ten.toLowerCase(); })) return { loi: 'Đã có ví trùng tên "' + ten + '".' };
    if (!(tien > 0)) return { loi: 'Nhập số tiền gốc.' };
    var tu = o.nguon !== 'dau' ? walletById(o.nguon) : null;
    if (o.nguon !== 'dau' && (!tu || viLaSTK(tu))) return { loi: 'Chọn ví chuyển tiền vào sổ.' };
    w = Object.assign({ id: 'w_' + slugify(ten) + '_' + Date.now().toString(36), ten: ten, soDuDauKy: o.nguon === 'dau' ? tien : 0 }, cuHinh);
    state.data.wallets.push(w); u.viMoi = w.id;
    state.data.settings.soDuDauKy = state.data.wallets.reduce(function(s, x){ return s + num(x.soDuDauKy); }, 0);
    if (tu){
      var t = chuyenViThem(o.ngay, tu.id, w.id, tien, 'Gửi tiết kiệm ' + ten);
      if (t) u.ct.push(t.id);
    }
  }
  stkChuanHoa(w); stkChuanHoaViNhan(state.data);
  invalidateBalanceCache();
  return { w: w, u: u };
}
// rút trước hạn `tien` (lãi = tiền lãi ngân hàng trả cho phần rút); rút hết thì sổ coi như tất toán. Trả { u } hoặc { loi }
function stkRut(w, tien, ngay, viNhan, lai){
  tien = Math.round(numNonNeg(tien));
  var co = soDuTheoVi(w.id, ngay);
  if (!(tien > 0)) return { loi: 'Nhập số tiền rút.' };
  if (tien > co + 0.5) return { loi: 'Sổ chỉ còn ' + fmt(Math.round(co)) + ' tại ngày ' + ngayVN(ngay) + '.' };
  if (!walletById(viNhan) || viNhan === w.id) return { loi: 'Chọn ví nhận tiền.' };
  var u = { ct: [], w: w, cu: stkChup(w) };
  var t = chuyenViThem(ngay, w.id, viNhan, tien, 'Rút tiết kiệm ' + w.ten);
  if (t) u.ct.push(t.id);
  u.lai = stkGhiLai(ngay, lai, viNhan, 'Lãi rút trước hạn ' + w.ten);
  if (co - tien < 0.5) w.stkXong = ngay;
  invalidateBalanceCache();
  return { u: u };
}
// đến hạn: cach 'rut' (lãi + toàn bộ gốc về ví nhận, đóng sổ) | 'goc' (lãi về ví nhận, gốc sang kỳ mới) | 'goclai' (lãi nhập gốc, sang kỳ mới).
// Kỳ mới luôn bắt đầu từ NGÀY ĐẾN HẠN với lãi suất laiMoi. Lãi ghi vào ngày `ngay`. Trả { u } hoặc { loi }
function stkDaoHanGhi(w, cach, ngay, viNhan, lai, laiMoi){
  if (!STK_DAO_HAN[cach]) return { loi: 'Chọn cách xử lý khi đến hạn.' };
  var han = stkDenHan(w);
  if (ngay < han) return { loi: 'Ngày ghi phải từ ngày đến hạn ' + ngayVN(han) + ' trở đi.' };
  if (cach !== 'goclai' && (!walletById(viNhan) || viNhan === w.id)) return { loi: 'Chọn ví nhận tiền.' };
  if (cach !== 'rut' && !(num(laiMoi) > 0)) return { loi: 'Nhập lãi suất của kỳ mới.' };
  var u = { ct: [], w: w, cu: stkChup(w) };
  u.lai = stkGhiLai(ngay, lai, cach === 'goclai' ? w.id : viNhan, 'Lãi tiết kiệm ' + w.ten);
  if (cach === 'rut'){
    var co = soDuTheoVi(w.id, ngay);
    if (co > 0.5){ var t = chuyenViThem(ngay, w.id, viNhan, co, 'Tất toán tiết kiệm ' + w.ten); if (t) u.ct.push(t.id); }
    w.stkXong = ngay;
  } else {
    w.stkNgay = han; w.stkLai = Math.min(100, numNonNeg(laiMoi));
  }
  invalidateBalanceCache();
  return { u: u };
}

/* ---- hiển thị ---- */
// dòng ở thẻ Ví (Cài đặt)
function stkDongViHtml(w){
  if (w.stkXong) return '<span class="dm-s">Sổ tiết kiệm đã tất toán ' + ngayVN(w.stkXong) + '</span>';
  var t = stkTinh(w);
  return '<span class="dm-s">Gốc ' + fmt(Math.round(t.goc)) + ' · ' + stkSoChu(w.stkLai) + '%/năm · đến hạn ' + ngayVN(t.han) + '</span>'
    + '<span class="dm-s">Thông số sổ sửa ở Công cụ → Tiết kiệm</span>';
}
function stkTomTat(){
  var hom = todayStr(), ds = stkDanhSach().filter(function(w){ return !w.stkXong; });
  if (!ds.length) return { chu: 'Gửi có kỳ hạn: lãi tạm tính, ngày đến hạn' };
  var goc = 0, gan = null;
  ds.forEach(function(w){ var t = stkTinh(w, hom); goc += t.goc; if (!gan || t.han < gan.t.han) gan = { w: w, t: t }; });
  return { chu: ds.length + ' sổ · gốc ' + fmt(Math.round(goc)) + ' · ' + (gan.t.conNgay <= 0 ? gan.w.ten + ' đã đến hạn' : 'gần nhất đến hạn ' + ngayVN(gan.t.han)), canh: gan.t.conNgay <= 0 };
}
function stkTheHtml(w, hom){
  var t = stkTinh(w, hom), den = t.conNgay <= 0, pct = t.soNgay > 0 ? Math.round(t.daQua / t.soNgay * 100) : 100;
  var nhan = walletById(stkViNhan(w)), daRut = t.rut.reduce(function(s, r){ return s + r.tien; }, 0);
  var h = '<div class="cc-it">'
    + '<div class="cc-it-h"><b>' + esc(w.ten) + '</b><span class="cc-tag' + (den ? ' bad' : '') + '">' + (den ? (t.conNgay === 0 ? 'Đến hạn hôm nay' : 'Đã đến hạn ' + ngayNganVN(t.han)) : 'Còn ' + t.conNgay + ' ngày') + '</span></div>'
    + '<div class="cc-it-s"><span class="muted">Gốc <b>' + fmt(Math.round(t.goc)) + '</b> · ' + stkSoChu(w.stkLai) + '%/năm · kỳ hạn ' + w.stkKyHan + ' tháng</span></div>'
    + '<div class="dt-bar" aria-hidden="true"><i class="' + (den ? 'thu' : '') + '" style="width:' + Math.max(2, Math.min(100, pct)) + '%"></i></div>'
    + '<div class="cc-it-s"><span class="muted">Hiệu lực ' + ngayVN(w.stkNgay) + ' → đến hạn ' + ngayVN(t.han) + '</span></div>'
    + (den ? '' : '<div class="cc-r"><span>Lãi tạm tính tới hôm nay (chưa nhận)</span><b>' + fmt(t.laiTamTinh) + '</b></div>')
    + '<div class="cc-r"><span>Lãi cuối kỳ</span><b class="thu">' + fmt(t.laiCuoiKy) + '</b></div>'
    + '<div class="cc-r"><span>Khi đến hạn</span><b>' + STK_DAO_HAN[w.stkDaoHan] + '</b></div>'
    + (w.stkDaoHan !== 'goclai' && nhan ? '<div class="cc-r"><span>Tiền về ví</span><b>' + esc(nhan.ten) + '</b></div>' : '')
    + (daRut > 0 ? '<div class="cc-it-s"><span class="muted">Đã rút trước hạn ' + fmt(Math.round(daRut)) + ' trong kỳ này (' + t.rut.length + ' lần)</span></div>' : '')
    + '<div class="cc-it-b">'
    + (den ? '<button type="button" class="btn sm" data-act="stkDh" data-id="' + esc(w.id) + '">Đến hạn: tất toán / tái tục</button>'
           : '<button type="button" class="btn secondary sm" data-act="stkRut" data-id="' + esc(w.id) + '">Rút trước hạn</button>')
    + '<button type="button" class="btn secondary sm" data-act="stkSua" data-id="' + esc(w.id) + '">' + icon('pencil') + ' Sửa</button></div></div>';
  return h;
}
function stkPageHtml(){
  var hom = todayStr(), ds = stkDanhSach(), dang = ds.filter(function(w){ return !w.stkXong; }), xong = ds.filter(function(w){ return w.stkXong; });
  var h = '<div class="card dm-card cc-card">' + dmHead('Tiết kiệm', '<button class="btn secondary sm" data-act="stkMo">+ Mở sổ</button>')
    + '<div class="dm-sub">Tiền gửi ngân hàng có kỳ hạn, lãi trả cuối kỳ. Gửi và rút là chuyển giữa các ví, không tính là thu / chi; chỉ tiền lãi nhận về mới là thu nhập.</div>';
  if (!ds.length) return h + '<div class="empty">Chưa có sổ nào. Bấm "+ Mở sổ": nhập số tiền gốc, lãi suất, kỳ hạn và ngày hiệu lực như trên app ngân hàng. Đã có ví đang giữ tiền tiết kiệm thì chọn ví đó, không phải nhập lại.</div></div>';
  if (dang.length){
    var goc = 0, tam = 0, cuoi = 0, ts = dang.map(function(w){ var t = stkTinh(w, hom); goc += t.goc; tam += t.laiTamTinh; cuoi += t.laiCuoiKy; return t; });
    var kpi = function(nhan, v, lop, phu){ return '<div><small>' + nhan + '</small><b' + (lop ? ' class="' + lop + '"' : '') + '>' + v + '</b>' + (phu ? '<em class="muted">' + phu + '</em>' : '') + '</div>'; };
    h += '<div class="bd-kpi" style="margin-top:8px">' + kpi('Đang gửi', fmt(Math.round(goc)), '', dang.length + ' sổ') + kpi('Lãi tạm tính', fmt(tam), 'thu', 'chưa nhận, không cộng vào số dư') + '</div>'
      + '<div class="cc-r" style="margin-top:10px"><span>Lãi cuối kỳ của các sổ</span><b class="thu">' + fmt(cuoi) + '</b></div>';
    dang.forEach(function(w){ h += stkTheHtml(w, hom); });
    var w0 = dang[0], t0 = ts[0], l0 = t0.lo[0];
    var ct = [{ ten: 'Lãi cuối kỳ', ct: 'Gốc × lãi suất năm × số ngày thực tế từ ngày hiệu lực tới ngày đến hạn ÷ 365, làm tròn về đồng. Tiền vào sổ sau ngày hiệu lực tính từ ngày vào. Mỗi ngân hàng có thể lệch vài đồng; lúc ghi lãi app điền sẵn số này để bạn sửa theo số thật.',
      pt: l0 ? esc(w0.ten) + ': ' + soGt(l0.tien) + ' × ' + stkSoChu(w0.stkLai) + '% × ' + daysBetween(l0.ngay, t0.han) + ' ÷ 365 = ' + soGt(stkLaiTien(l0.tien, w0.stkLai, daysBetween(l0.ngay, t0.han))) : null },
      { ten: 'Lãi tạm tính', ct: 'Như lãi cuối kỳ nhưng chỉ tính tới hôm nay. Đây là lãi CHƯA nhận: rút trước hạn thì phần rút chỉ được lãi không kỳ hạn, nên số này không cộng vào số dư hay Tài sản ròng.',
      pt: l0 ? soGt(l0.tien) + ' × ' + stkSoChu(w0.stkLai) + '% × ' + Math.max(0, daysBetween(l0.ngay, hom < t0.han ? hom : t0.han)) + ' ÷ 365 = ' + soGt(stkLaiTien(l0.tien, w0.stkLai, Math.max(0, daysBetween(l0.ngay, hom < t0.han ? hom : t0.han)))) : null }];
    h += giaiThichSo(ct, 'Cách tính các số này');
  } else h += '<div class="empty">Không còn sổ nào đang gửi.</div>';
  if (xong.length){
    h += dmSec('Đã tất toán');
    xong.forEach(function(w){ h += '<div class="cc-r"><span>' + esc(w.ten) + '</span><b class="muted">' + ngayVN(w.stkXong) + '</b></div>'; });
  }
  return h + ghiChuGon('Mỗi sổ là một ví (xem ở Cài đặt → Ví, Sổ tay): số dư ví là tiền gốc đang gửi. Mở sổ bằng tiền ở ví khác là một lần chuyển ví. '
    + 'Tới ngày đến hạn chuông sẽ nhắc; bấm vào để ghi lãi và tất toán hoặc tái tục theo đúng số ngân hàng trả. Lãi ghi vào danh mục thu "Lãi tiết kiệm", tính vào Thu nhập của tháng nhận. '
    + 'Rút trước hạn (rút gốc linh hoạt): phần rút chỉ được lãi không kỳ hạn, phần còn lại giữ lãi suất cũ. Ví sổ không tính vào "Hôm nay còn tiêu được".', 'Sổ tiết kiệm hoạt động thế nào?') + '</div>';
}

/* ---- bảng trượt: ccForm = { loai:'stk', id: 'mo|' | 'sua|<id>' | 'rut|<id>' | 'dh|<id>' } ---- */
function stkViOpts(sel, boId){
  return (state.data.wallets || []).filter(function(x){ return !viLaSTK(x) && x.id !== boId; })
    .map(function(x){ return '<option value="' + esc(x.id) + '"' + (x.id === sel ? ' selected' : '') + '>' + esc(x.ten) + '</option>'; }).join('');
}
function stkCauHinhHtml(d){
  return '<div class="vn-2">' + vnF('Lãi suất <span class="mp-hint">(%/năm)</span>', '<input type="number" id="stk_lai" min="0" max="100" step="0.01" inputmode="decimal" value="' + (d.stkLai || '') + '" placeholder="VD: 7.75">')
    + vnF('Kỳ hạn <span class="mp-hint">(tháng)</span>', '<input type="number" id="stk_ky" min="1" max="60" inputmode="numeric" value="' + (d.stkKyHan || 12) + '">') + '</div>'
    + vnF('Ngày hiệu lực', '<input type="date" id="stk_ngay" value="' + esc(d.stkNgay || todayStr()) + '">', '', 'Ngày bắt đầu tính lãi của kỳ đang chạy. Ngày đến hạn tự tính: cùng ngày sau đủ số tháng kỳ hạn.')
    + vnF('Khi đến hạn', '<select id="stk_dh">' + Object.keys(STK_DAO_HAN).map(function(k){ return '<option value="' + k + '"' + (k === (d.stkDaoHan || 'rut') ? ' selected' : '') + '>' + STK_DAO_HAN[k] + '</option>'; }).join('') + '</select>')
    + vnF('Tiền về ví', '<select id="stk_vn">' + stkViOpts(d.stkViNhan || viMacDinhId(), d.id) + '</select>', '', 'Ví nhận gốc / lãi khi tất toán hoặc rút trước hạn.')
    + vnF('Lãi khi rút trước hạn <span class="mp-hint">(%/năm)</span>', '<input type="number" id="stk_kkh" min="0" max="100" step="0.01" inputmode="decimal" value="' + (d.stkLaiKKH != null ? d.stkLaiKKH : STK_LAI_KKH) + '">', '', 'Lãi không kỳ hạn ngân hàng trả cho phần rút ra sớm, thường 0,1 - 0,5%/năm.');
}
function stkSheetHtml(khoa){
  var p = String(khoa || '').split('|'), kieu = p[0], w = p[1] ? walletById(p[1]) : null;
  if (kieu === 'mo'){
    var co = (state.data.wallets || []).filter(function(x){ return !viLaThe(x) && !viLaSTK(x); });
    var h = vnF('Ví của sổ', '<select id="stk_vico"><option value="">Tạo ví mới cho sổ này</option>'
        + co.map(function(x){ return '<option value="' + esc(x.id) + '">Dùng ví có sẵn: ' + esc(x.ten) + ' (đang có ' + fmt(Math.round(soDuTheoVi(x.id, todayStr()))) + ')</option>'; }).join('') + '</select>', '', 'Đã có ví đang giữ khoản tiết kiệm này thì chọn ví đó: số dư ví là tiền gốc, không phải nhập lại.')
      + vnF('Tên sổ', '<input type="text" id="stk_ten" maxlength="60" placeholder="VD: Tiết kiệm VCB 12 tháng">', '', 'Dùng ví có sẵn: để trống thì giữ tên ví.')
      + '<div id="stk_moi_f">'
      +   vnF('Số tiền gốc', dmMoney('stk_tien', ''))
      +   vnF('Tiền lấy từ', '<select id="stk_nguon">' + stkViOpts(viDienSan()) + '<option value="dau">Đã gửi trước ngày bắt đầu dùng sổ (thành số dư đầu kỳ)</option></select>', '', 'Chọn ví là chuyển tiền từ ví đó sang sổ vào ngày hiệu lực: không tính là chi, tổng số dư không đổi.')
      + '</div>'
      + stkCauHinhHtml({});
    return vnSheetKhung('Mở sổ tiết kiệm', h, 'Lưu', 'stkMoLuu', 'mmHuy');
  }
  if (!w || !viLaSTK(w)) return '';
  if (kieu === 'sua'){
    var h2 = vnF('Tên sổ', '<input type="text" id="stk_ten" maxlength="60" value="' + esc(w.ten) + '">')
      + '<div class="vn-hint">Gốc là số dư của ví sổ: muốn gửi thêm thì chuyển ví ở Sổ tay. Ngày hiệu lực, lãi suất là của kỳ đang chạy; sau mỗi lần tái tục app tự chuyển sang kỳ mới.</div>'
      + stkCauHinhHtml(w)
      + (w.stkXong ? dmToggle('stk_molai', 'Mở lại sổ', 'Sổ đã tất toán ' + ngayVN(w.stkXong) + '. Bật nếu đánh dấu nhầm.', false) : '');
    return vnSheetKhung('Sửa sổ ' + esc(w.ten), h2, 'Cập nhật', 'stkSuaLuu', 'mmHuy');
  }
  var hom = todayStr(), t = stkTinh(w, hom), vn = stkViNhan(w);
  if (kieu === 'rut'){
    var goc = Math.round(soDuTheoVi(w.id, hom)), r = stkLaiRutSom(w, goc, hom);
    var h3 = '<div class="vn-sub">Gốc đang gửi: <b>' + fmt(goc) + '</b> · đến hạn ' + ngayVN(t.han) + ' (còn ' + t.conNgay + ' ngày). Rút trước hạn thì phần rút chỉ được lãi không kỳ hạn ' + stkSoChu(w.stkLaiKKH) + '%/năm; phần còn lại giữ ' + stkSoChu(w.stkLai) + '%/năm.</div>'
      + vnF('Số tiền rút', dmMoney('stk_tien', goc), '', 'Điền sẵn toàn bộ gốc (tất toán trước hạn). Rút một phần thì sửa số.')
      + vnF('Ngày', '<input type="date" id="stk_ngay" value="' + hom + '">')
      + vnF('Tiền về ví', '<select id="stk_vn">' + stkViOpts(vn, w.id) + '</select>')
      + vnF('Lãi nhận được', dmMoney('stk_lai_nhan', r.lai), '', 'Ước tính cho toàn bộ gốc rút hôm nay: ' + fmt(r.lai) + '. Rút một phần hoặc ngân hàng trả số khác thì sửa theo số thật. Ghi vào danh mục thu "Lãi tiết kiệm".');
    return vnSheetKhung('Rút trước hạn: ' + esc(w.ten), h3, 'Ghi', 'stkRutLuu', 'mmHuy');
  }
  if (kieu === 'dh'){
    var h4 = '<div class="vn-sub">Đến hạn ' + ngayVN(t.han) + ' · gốc <b>' + fmt(Math.round(t.goc)) + '</b> · lãi cuối kỳ khoảng <b>' + fmt(t.laiCuoiKy) + '</b>.</div>'
      + vnF('Lãi ngân hàng trả', dmMoney('stk_lai_nhan', t.laiCuoiKy), '', 'Điền sẵn số app tính; sửa theo số thật trên app ngân hàng.')
      + vnF('Cách xử lý', '<select id="stk_dh">' + Object.keys(STK_DAO_HAN).map(function(k){ return '<option value="' + k + '"' + (k === w.stkDaoHan ? ' selected' : '') + '>' + STK_DAO_HAN[k] + '</option>'; }).join('') + '</select>')
      + vnF('Tiền về ví', '<select id="stk_vn">' + stkViOpts(vn, w.id) + '</select>', '', 'Rút cả gốc và lãi: gốc + lãi về ví này. Tái tục gốc: chỉ lãi về ví này. Tái tục cả gốc và lãi: lãi nhập vào sổ.')
      + vnF('Lãi suất kỳ mới <span class="mp-hint">(%/năm, khi tái tục)</span>', '<input type="number" id="stk_lai" min="0" max="100" step="0.01" inputmode="decimal" value="' + w.stkLai + '">', '', 'Ngân hàng tái tục theo lãi suất đang áp dụng ở ngày đến hạn, có thể khác kỳ cũ.')
      + vnF('Ngày ghi', '<input type="date" id="stk_ngay" value="' + t.han + '">');
    return vnSheetKhung('Đến hạn: ' + esc(w.ten), h4, 'Ghi', 'stkDhLuu', 'mmHuy');
  }
  return '';
}

/* ---- sự kiện (handleCongCuAction chuyển tới đây) ---- */
function stkDocCauHinh(){
  var v = function(i){ return ((document.getElementById(i) || {}).value || ''); };
  return { lai: numNonNeg(v('stk_lai')), kyHan: Math.round(num(v('stk_ky'))), ngay: v('stk_ngay'), daoHan: v('stk_dh'), viNhan: v('stk_vn'), laiKKH: v('stk_kkh') === '' ? STK_LAI_KKH : numNonNeg(v('stk_kkh')) };
}
function stkXong(thongBao, u){
  state.ccForm = null; scheduleSave(); renderCongCu();
  toast(thongBao, { giay: 7, hoanTac: function(){ stkHoanTac(u); scheduleSave(); renderCongCu(); toast('Đã hoàn tác.'); } });
}
function handleTietKiemAction(act, el){
  el = el || {};
  var attr = function(k){ return (el.getAttribute && el.getAttribute(k)) || ''; };
  var val = function(i){ return ((document.getElementById(i) || {}).value || ''); };
  var p = String((state.ccForm && state.ccForm.id) || '').split('|'), w = p[1] ? walletById(p[1]) : null, kq;
  if (act === 'stkMo'){ state.ccForm = { loai: 'stk', id: 'mo|' }; ccSheetVe(); }
  else if (act === 'stkSua' || act === 'stkRut' || act === 'stkDh'){ state.ccForm = { loai: 'stk', id: { stkSua: 'sua|', stkRut: 'rut|', stkDh: 'dh|' }[act] + attr('data-id') }; ccSheetVe(); }
  else if (act === 'stkMoLuu'){
    var o = stkDocCauHinh();
    o.viCo = val('stk_vico'); o.ten = val('stk_ten').replace(/\s+/g, ' ').trim(); o.tien = docSo(val('stk_tien')); o.nguon = val('stk_nguon');
    kq = stkMo(o);
    if (kq.loi){ toast(kq.loi, { loai: 'warn' }); return true; }
    stkXong('Đã mở sổ "' + kq.w.ten + '": gốc ' + fmt(Math.round(soDuTheoVi(kq.w.id, '9999-12-31'))) + ', đến hạn ' + ngayVN(stkDenHan(kq.w)) + '.', kq.u);
  } else if (act === 'stkSuaLuu'){
    if (!w || !viLaSTK(w)) return true;
    var c = stkDocCauHinh(), ten = val('stk_ten').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!ten){ toast('Nhập tên sổ.', { loai: 'warn' }); return true; }
    if (state.data.wallets.some(function(x){ return x.id !== w.id && x.ten.trim().toLowerCase() === ten.toLowerCase(); })){ toast('Đã có ví trùng tên "' + ten + '".', { loai: 'warn' }); return true; }
    if (!(c.lai > 0)){ toast('Nhập lãi suất lớn hơn 0.', { loai: 'warn' }); return true; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(c.ngay)){ toast('Chọn ngày hiệu lực.', { loai: 'warn' }); return true; }
    w.ten = ten; w.stkLai = c.lai; w.stkKyHan = c.kyHan; w.stkNgay = c.ngay; w.stkDaoHan = c.daoHan; w.stkViNhan = c.viNhan; w.stkLaiKKH = c.laiKKH;
    if ((document.getElementById('stk_molai') || {}).checked) delete w.stkXong;
    stkChuanHoa(w); stkChuanHoaViNhan(state.data); invalidateBalanceCache();
    state.ccForm = null; scheduleSave(); renderCongCu(); toast('Đã lưu sổ "' + w.ten + '".');
  } else if (act === 'stkRutLuu'){
    if (!w || !viLaSTK(w)) return true;
    var ng = val('stk_ngay');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ng)){ toast('Chọn ngày.', { loai: 'warn' }); return true; }
    var tien = Math.round(numNonNeg(docSo(val('stk_tien')))), lai = numNonNeg(docSo(val('stk_lai_nhan')));
    kq = stkRut(w, tien, ng, val('stk_vn'), lai);
    if (kq.loi){ toast(kq.loi, { loai: 'warn' }); return true; }
    stkXong('Đã rút ' + fmt(tien) + ' từ "' + w.ten + '"' + (lai > 0 ? ', lãi ' + fmt(Math.round(lai)) : '') + (w.stkXong ? '. Sổ đã tất toán.' : '.'), kq.u);
  } else if (act === 'stkDhLuu'){
    if (!w || !viLaSTK(w)) return true;
    var cach = val('stk_dh'), lai2 = numNonNeg(docSo(val('stk_lai_nhan')));
    kq = stkDaoHanGhi(w, cach, val('stk_ngay'), val('stk_vn'), lai2, numNonNeg(val('stk_lai')));
    if (kq.loi){ toast(kq.loi, { loai: 'warn' }); return true; }
    stkXong((cach === 'rut' ? 'Đã tất toán "' + w.ten + '"' : 'Đã tái tục "' + w.ten + '" tới ' + ngayVN(stkDenHan(w))) + (lai2 > 0 ? ', lãi ' + fmt(Math.round(lai2)) + '.' : '.'), kq.u);
  } else return false;
  return true;
}
// form Mở sổ: chọn ví có sẵn thì ẩn phần số tiền gốc / nguồn tiền
function handleTietKiemChange(el){
  if (!el || el.id !== 'stk_vico') return false;
  var f = document.getElementById('stk_moi_f');
  if (f) f.hidden = !!el.value;
  return true;
}
