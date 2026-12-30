"use strict";
/* ====================================================================
   quychung-baocao.js — Dòng tiền và Báo cáo của Quỹ chung (dùng ở Công cụ → Quỹ chung và ở tab của Sổ quỹ).
   Chỉ ĐỌC số đã chốt (qcBaoCao, qcTheoNgay, qcCanBang, qcDiemNhan… ở quychung-tinh.js), vẽ bằng hàm của bieudo.js.
   Cần state.js, quychung-tinh.js, bieudo.js, danhmuc.js (dmHead, dmSec), dongtien.js (dtNhanThang),
   quychung.js (qcThangXem, qcThangNavHtml, qcGio, qcTienHtml) nạp trước.
   Thêm vào state.qcUi: dt ('thang' | 'ngay' | 'dm'), ngay (ngày chọn ở lịch), bdVai ('' | 'chong' | 'vo'),
   bdKieu ('vong' | 'thanh'), bdSel (lát đang chọn), xhCat (danh mục ở Xu hướng, '' = tổng chi).
   ==================================================================== */

/* ---- tiện ích ---- */
function qcSegHtml(act, ds, cur, nhan){
  return '<div class="dt-mode qc-seg2" role="tablist" aria-label="' + nhan + '">' + ds.map(function(t){
    var on = t[0] === cur;
    return '<button type="button" role="tab" data-act="' + act + '" data-v="' + t[0] + '" class="' + (on ? 'on' : '') + '" aria-selected="' + on + '">' + t[1] + '</button>';
  }).join('') + '</div>';
}
function qcKpi(nhan, v, lop, phu){ return '<div><small>' + nhan + '</small><b' + (lop ? ' class="' + lop + '"' : '') + '>' + v + '</b>' + (phu ? '<em class="muted">' + phu + '</em>' : '') + '</div>'; }
// màu cố định theo tên danh mục chi (xếp theo tổng mọi lúc), để cùng danh mục cùng màu ở mọi biểu đồ
function qcMauBang(d){
  var tc = qcBaoCao(d, '').theoCat.chi, m = {};
  Object.keys(tc).sort(function(a, b){ return tc[b].tong - tc[a].tong; }).forEach(function(t, i){ m[t.toLowerCase()] = CAT_PALETTE[i % CAT_PALETTE.length]; });
  return function(t){ return m[t.toLowerCase()] || 'var(--bd-gray)'; };
}
function qcTimCat(theoCat, t){
  var l = t.toLowerCase(), k = Object.keys(theoCat).filter(function(u){ return u.toLowerCase() === l; })[0];
  return k != null ? theoCat[k] : null;
}
// % so với tháng trước (chi tăng = đỏ)
function qcChipSoSanh(nay, truoc){
  if (truoc == null) return '';
  if (!(truoc > 0)) return nay > 0 ? '<span class="cm up">mới so với tháng trước</span>' : '';
  var p = Math.round((nay - truoc) / truoc * 100);
  return '<span class="cm ' + (p > 0 ? 'up' : 'dn') + '">' + (p > 0 ? icon('arrow-up', 'ic-d') + ' ' : (p < 0 ? icon('arrow-down', 'ic-d') + ' ' : '= ')) + Math.abs(p) + '% so với tháng trước</span>';
}
function qcSoSanhChu(nay, truoc){
  if (!(truoc > 0)) return 'tháng trước chưa có';
  var p = Math.round((nay - truoc) / truoc * 100);
  return (p === 0 ? 'bằng' : (p > 0 ? 'tăng ' : 'giảm ') + Math.abs(p) + '% so với') + ' tháng trước (' + fmt(Math.round(truoc)) + ')';
}
// số ngày đã qua của tháng mk (tháng cũ: cả tháng, tháng sau: 0)
function qcNgayDaQua(mk, soNgay){
  var hn = todayStr(), mkNay = hn.slice(0, 7);
  return mk < mkNay ? soNgay : (mk === mkNay ? +hn.slice(8, 10) : 0);
}
function qcNgayNgan(n){ return n.slice(8, 10) + '/' + n.slice(5, 7); }
function qcLechChu(v){ return Math.abs(v) < 1 ? 'cân bằng' : qcTenVai(v > 0 ? 'chong' : 'vo') + ' +' + soGt(Math.abs(v)); }

/* ==================== DÒNG TIỀN ==================== */
// tháng có khoản của mình chưa đồng bộ (đã tính vào số): nhắc người kia chưa thấy, mở trang Đồng bộ
function qcChuaDbHtml(b){
  if (!b.chua.n) return '';
  return '<div class="vn-note">' + icon('alert') + '<span>Có <b>' + b.chua.n + ' khoản của bạn chưa đồng bộ</b>' + (b.chua.chi ? ' (chi ' + fmt(b.chua.chi) + (b.chua.thu ? ', thu ' + fmt(b.chua.thu) : '') + ')' : (b.chua.thu ? ' (thu ' + fmt(b.chua.thu) + ')' : ''))
    + ' đã tính vào đây. ' + qcTenVai(qcBenKia(state.data.quyChung.vaiTro)) + ' chưa thấy cho tới khi gửi và được chấp nhận. <a href="#" data-act="qcMoDongBo">Gửi đồng bộ</a></span></div>';
}
function qcDongTienHtml(){
  var d = state.data, mk = qcThangXem(), h = '', che = state.qcUi.dt || 'thang';
  if (qcLaSoQuy()) h += qcViDongTienHtml(mk);
  h += '<div class="card dm-card cc-card qc-card">' + dmHead('Dòng tiền quỹ chung', qcLaSoQuy() ? '' : qcThangNavHtml(mk))
    + qcSegHtml('qcDt', [['thang', 'Theo tháng'], ['ngay', 'Theo ngày'], ['dm', 'Danh mục']], che, 'Cách xem dòng tiền quỹ');
  if (!qcThangDau(d)) return h + '<div class="empty">Chưa có khoản nào. ' + (qcLaSoQuy() ? 'Ghi khoản bằng nút Chi / Thu ở trên.' : 'Ghi ở Sổ tay, tick "Ghi quỹ chung".') + ' Khoản của người kia hiện ở đây sau khi đồng bộ.</div></div>';
  h += qcChuaDbHtml(qcBaoCao(d, mk));
  h += che === 'ngay' ? qcDtNgayHtml(d, mk) : (che === 'dm' ? qcDtDanhMucHtml(d, mk) : qcDtThangHtml(d, mk));
  return h + '</div>';
}

// Theo tháng: số tháng đang xem, biểu đồ cột chi / thu tới 12 tháng, bảng từng tháng
function qcDtThangHtml(d, mk){
  var b = qcBaoCao(d, mk), tr = qcBaoCao(d, monthKeyAdd(mk, -1));
  var ds = qcDsThang(d, mk, 12), rows = ds.map(function(m){ return { mk: m, b: qcBaoCao(d, m) }; });
  var coDl = rows.filter(function(r){ return r.b.ds.length; }), tongChi = 0;
  coDl.forEach(function(r){ tongChi += r.b.chi; });
  var tb = coDl.length ? tongChi / coDl.length : 0;
  var h = '<div class="bd-kpi">' + qcKpi('Chi', fmt(b.chi), 'chi', b.ds.length ? qcSoSanhChu(b.chi, tr.chi) : 'chưa có khoản')
    + qcKpi('Thu', fmt(b.thu), 'thu', 'hoàn tiền, bán lại…') + qcKpi('Chi ròng', fmt(Math.round(b.rong)), '', 'chi − thu')
    + qcKpi('Mỗi người', fmt(Math.round(b.moiNguoi)), '', 'chi ròng ÷ 2') + '</div>';
  h += '<div class="bd-h">Chi / thu theo tháng<span>chạm cột để xem</span></div>'
    + bdCombo({ W: 340, H: 190, labels: ds.map(dtNhanThang), thu: rows.map(function(r){ return r.b.thu; }), chi: rows.map(function(r){ return r.b.chi; }),
      sel: ds.length - 1, avg: coDl.length > 1 ? tb : 0, thuaNhan: ds.length > 6, aria: 'Chi và thu quỹ chung theo tháng' });
  h += dmSec('Từng tháng') + '<div class="qc-tbl"><div class="qc-tr qc-th"><span>Tháng</span><span>Chi</span><span>Thu</span><span>Mỗi người</span></div>';
  rows.slice().reverse().forEach(function(r){
    var o = r.b;
    h += '<div class="qc-tr"><span>' + dtNhanThang(r.mk) + (o.ds.length ? '<small>Chồng ' + soGt(o.vai.chong.rong) + ' · Vợ ' + soGt(o.vai.vo.rong) + '</small>' : '') + '</span>'
      + '<span class="chi">' + soGt(o.chi) + '</span><span class="thu">' + soGt(o.thu) + '</span><span>' + soGt(o.moiNguoi) + '</span></div>';
  });
  h += '</div>';
  var cb = qcCanBang(d, mk);
  h += '<div class="dm-sub" style="margin-top:8px">Từ ' + monthLabel(qcThangDau(d)).toLowerCase() + ' tới hết ' + monthLabel(mk).toLowerCase() + ': chi ròng chung ' + fmt(Math.round(cb.rong)) + ', mỗi người ' + fmt(Math.round(cb.moiNguoi)) + '.</div>';
  return h + giaiThichSo([
    { ten: 'Chi ròng', ct: 'Tổng chi của cả hai − tổng thu của cả hai trong tháng.', pt: ptCong([b.chi, -b.thu], b.rong) },
    { ten: 'Mỗi người', ct: 'Chi ròng ÷ 2.', pt: soGt(b.rong) + ' ÷ 2 = ' + soGt(b.moiNguoi) },
    coDl.length > 1 ? { ten: 'Đường TB chi', ct: 'Trung bình chi của các tháng có khoản trên biểu đồ.', pt: soGt(tongChi) + ' ÷ ' + coDl.length + ' tháng = ' + soGt(tb) } : null
  ], 'Cách tính các số này');
}

// Theo ngày: lịch nhiệt chi từng ngày, chạm ngày xem khoản của ngày đó
function qcDtNgayHtml(d, mk){
  var ng = qcTheoNgay(d, mk), daQua = qcNgayDaQua(mk, ng.soNgay), tong = 0;
  ng.chi.forEach(function(v){ tong += v; });
  if (!daQua) return '<div class="empty">Tháng này chưa tới.</div>';
  var tb = tong / daQua, hn = todayStr();
  var sel = state.qcUi.ngay && state.qcUi.ngay.slice(0, 7) === mk ? state.qcUi.ngay : (ng.khoan[hn] ? hn : ng.nhieuNhat);
  var dau = (new Date(+mk.slice(0, 4), +mk.slice(5, 7) - 1, 1).getDay() + 6) % 7;
  var h = '<div class="bd-kpi">' + qcKpi('Đã chi', fmt(tong), 'chi', ng.soNgayChi + ' / ' + daQua + ' ngày có chi')
    + qcKpi('Trung bình mỗi ngày', fmt(Math.round(tb)), '', 'chia ' + daQua + ' ngày đã qua')
    + qcKpi('Ngày chi nhiều nhất', ng.nhieuNhat ? qcNgayNgan(ng.nhieuNhat) : '—', '', ng.nhieuNhat ? fmt(ng.chi[+ng.nhieuNhat.slice(8, 10) - 1]) : '')
    + qcKpi('Thu', fmt(ng.thu.reduce(function(a, v){ return a + v; }, 0)), 'thu', 'hoàn tiền, bán lại…') + '</div>';
  h += '<div class="bd-h">Chi từng ngày<span>màu đậm = chi nhiều · chấm xanh = có thu</span></div>'
    + bdHeat(mk, ng.chi, ng.thu, ng.soNgay, daQua, dau, sel ? +sel.slice(8, 10) : null, 'qcNgay');
  if (sel){
    var dt = new Date(+sel.slice(0, 4), +sel.slice(5, 7) - 1, +sel.slice(8, 10)), ds = ng.khoan[sel] || [];
    h += dmSec(BD_DAYS[dt.getDay()] + ', ' + qcNgayNgan(sel));
    if (!ds.length) h += '<div class="empty">Ngày này không có khoản nào.</div>';
    ds.slice().sort(function(a, b){ return b.p.t - a.p.t; }).forEach(function(x){
      h += '<div class="cc-r"><span>' + esc(x.p.c) + (x.p.g ? ' · ' + esc(x.p.g) : '') + '<small class="muted"> · ' + qcTenVai(x.vai) + ' trả</small>' + (x.chua ? ' <em class="qc-sua">chưa đồng bộ</em>' : '') + '</span>' + qcTienHtml(x.p.k === 'chi' ? -x.p.t : x.p.t, x.p.k) + '</div>';
    });
  }
  return h + giaiThichSo([{ ten: 'Trung bình mỗi ngày', ct: 'Chi của cả hai trong tháng ÷ số ngày đã qua (tháng cũ: cả tháng).', pt: soGt(tong) + ' ÷ ' + daQua + ' = ' + soGt(tb) }], 'Cách tính');
}

// Danh mục: chi / thu từng danh mục, thanh chia Chồng / Vợ, so với tháng trước
function qcDtDanhMucHtml(d, mk){
  var b = qcBaoCao(d, mk), tr = qcBaoCao(d, monthKeyAdd(mk, -1)), h = '';
  if (!b.ds.length) return '<div class="empty">Tháng này chưa có khoản nào.</div>';
  h += '<div class="qc-chu"><span><i class="c"></i>' + qcTenVai('chong') + '</span><span><i class="v"></i>' + qcTenVai('vo') + '</span></div>';
  ['chi', 'thu'].forEach(function(k){
    var tc = b.theoCat[k], tong = b[k], ds = Object.keys(tc).sort(function(x, y){ return tc[y].tong - tc[x].tong; });
    h += '<div class="bd-h" style="margin-top:14px">' + (k === 'chi' ? 'Chi theo danh mục' : 'Thu theo danh mục') + '<b class="bd-tot ' + k + '">' + fmt(tong) + '</b></div>';
    if (!ds.length){ h += '<div class="empty">Không có khoản ' + (k === 'chi' ? 'chi' : 'thu') + ' nào.</div>'; return; }
    h += '<div class="bd-hb">';
    ds.forEach(function(t){
      var o = tc[t], cu = qcTimCat(tr.theoCat[k], t);
      h += '<div class="bd-hb-r"><div class="top"><span>' + esc(t) + '</span><b>' + fmt(o.tong) + '</b></div>'
        + '<div class="bar qc-sb"><i class="c" style="width:' + (o.chong / tong * 100).toFixed(1) + '%"></i><i class="v" style="width:' + (o.vo / tong * 100).toFixed(1) + '%"></i></div>'
        + '<div class="vs"><span>' + Math.round(o.tong / tong * 100) + '% · ' + qcTenVai('chong') + ' ' + soGt(o.chong) + ' · ' + qcTenVai('vo') + ' ' + soGt(o.vo) + ' · mỗi người ' + soGt(o.tong / 2) + '</span>'
        + (k === 'chi' ? qcChipSoSanh(o.tong, tr.ds.length ? (cu ? cu.tong : 0) : null) : '') + '</div></div>';
    });
    h += '</div>';
  });
  return h + giaiThichSo([{ ten: 'Độ dài thanh', ct: 'Phần trăm của danh mục trong tổng chi (hoặc tổng thu) của tháng; phần xanh dương là ' + qcTenVai('chong') + ' trả, phần cam là ' + qcTenVai('vo') + ' trả.', pt: null }], 'Cách đọc');
}

/* ==================== BÁO CÁO ==================== */
function qcBaoCaoHtml(){
  var d = state.data, mk = qcThangXem();
  if (!qcThangDau(d)) return qcBcChungHtml(d, mk);
  return qcBcChungHtml(d, mk) + qcTongKetHtml(d, mk) + qcBdDanhMucHtml(d, mk) + qcXuHuongHtml(d, mk) + qcCanBangHtml(d, mk);
}

// thẻ đầu: Chung / Vợ / Chồng + hạn mức của tháng
function qcBcChungHtml(d, mk){
  var b = qcBaoCao(d, mk), q = d.quyChung;
  var h = '<div class="card dm-card cc-card qc-card">' + dmHead('Báo cáo quỹ', qcThangNavHtml(mk))
    + '<div class="dm-sub">Khoản của ' + qcTenVai(qcBenKia(q.vaiTro)) + ': đã đồng bộ (gần nhất ' + (q.chot.luc ? qcGio(q.chot.luc) : 'chưa có') + '). Khoản của bạn: tính cả khoản chưa đồng bộ.</div>'
    + qcChuaDbHtml(b);
  if (!b.ds.length) return h + '<div class="empty">Tháng này chưa có khoản nào.</div></div>';
  var kpi = function(nhan, v, lop, phu){ return '<div><small>' + nhan + '</small><b' + (lop ? ' class="' + lop + '"' : '') + '>' + v + '</b>' + (phu ? '<em class="muted">' + phu + '</em>' : '') + '</div>'; };
  h += dmSec('Chung') + '<div class="bd-kpi">' + kpi('Tổng chi', fmt(b.chi), 'chi', b.ds.length + ' khoản') + kpi('Tổng thu', fmt(b.thu), 'thu', 'hoàn tiền, bán lại…')
    + kpi('Chi ròng', fmt(Math.round(b.rong)), '', 'chi − thu') + kpi('Mỗi người', fmt(Math.round(b.moiNguoi)), '', 'chi ròng ÷ 2') + '</div>';
  ['vo', 'chong'].forEach(function(v){
    var o = b.vai[v], lech = o.rong - b.moiNguoi;
    h += dmSec(qcTenVai(v)) + '<div class="cc-r"><span>Đã chi</span>' + qcTienHtml(o.chi, 'chi') + '</div><div class="cc-r"><span>Đã thu</span>' + qcTienHtml(o.thu, 'thu') + '</div>'
      + '<div class="cc-r"><span>Đã trả ròng</span><b>' + fmt(Math.round(o.rong)) + '</b></div>'
      + '<div class="cc-r"><span>So với phần mình (' + fmt(Math.round(b.moiNguoi)) + ')</span><b class="muted">' + (Math.abs(lech) < 1 ? 'vừa đúng' : (lech > 0 ? 'trả nhiều hơn ' : 'trả ít hơn ') + fmt(Math.round(Math.abs(lech)))) + '</b></div>';
  });
  if (b.hanMuc.length){
    h += dmSec('Hạn mức (tổng hai người)');
    b.hanMuc.forEach(function(r){
      var muc = r.pt > 100 ? 'over' : (r.pt >= 85 ? 'warn' : '');
      h += '<div class="qc-hm"><div class="cc-r" style="border:none"><span>' + esc(r.ten) + '</span><b>' + fmt(r.da) + ' / ' + fmt(r.muc) + ' · ' + Math.round(r.pt) + '%</b></div>'
        + '<div class="hero-bar"><i class="' + muc + '" style="width:' + Math.min(100, Math.round(r.pt)) + '%"></i></div></div>';
    });
  }
  var hm0 = b.hanMuc[0];
  h += giaiThichSo([
    { ten: 'Chi ròng', ct: 'Tổng chi của cả hai − tổng thu của cả hai.', pt: ptCong([b.chi, -b.thu], b.rong) },
    { ten: 'Mỗi người', ct: 'Chi ròng ÷ 2. Báo cáo cá nhân của mỗi người (Sổ chi tiêu) dùng đúng số này cho phần chung.', pt: soGt(b.rong) + ' ÷ 2 = ' + soGt(b.moiNguoi) },
    { ten: qcTenVai('chong') + ' so với phần mình', ct: 'Chồng đã trả ròng − mỗi người. Chỉ để biết, không ai phải chuyển bù.', pt: ptCong([b.vai.chong.rong, -b.moiNguoi], b.lech) },
    hm0 ? { ten: 'Hạn mức ' + hm0.ten, ct: 'Chi của cả hai ở danh mục quỹ này ÷ hạn mức.', pt: soGt(hm0.chong) + ' + ' + soGt(hm0.vo) + ' = ' + soGt(hm0.da) + ' ÷ ' + soGt(hm0.muc) + ' = ' + Math.round(hm0.pt) + '%' } : null
  ], 'Cách tính các số này');
  return h + '</div>';
}


// Tổng kết tháng so với tháng trước + điều đáng chú ý
function qcTongKetHtml(d, mk){
  var b = qcBaoCao(d, mk), tr = qcBaoCao(d, monthKeyAdd(mk, -1));
  var h = '<div class="card dm-card cc-card qc-card">' + dmHead('Tổng kết ' + monthLabel(mk).toLowerCase());
  if (!b.ds.length) return h + '<div class="empty">Tháng này chưa có khoản nào.</div></div>';
  var ng = qcTheoNgay(d, mk), ngTr = qcTheoNgay(d, monthKeyAdd(mk, -1)), daQua = qcNgayDaQua(mk, ng.soNgay) || ng.soNgay;
  var tb = b.chi / daQua, tbTr = tr.chi / ngTr.soNgay;
  h += tkDong('Tổng chi chung', fmt(b.chi), qcSoSanhChu(b.chi, tr.chi), 'chi')
    + tkDong('Mỗi người', fmt(Math.round(b.moiNguoi)), qcSoSanhChu(b.moiNguoi, tr.moiNguoi))
    + tkDong('Chi trung bình mỗi ngày', fmt(Math.round(tb)), tr.chi > 0 ? qcSoSanhChu(tb, tbTr) : '')
    + tkDong('Số khoản', b.ds.length + ' khoản', qcTenVai('chong') + ' ' + b.vai.chong.n + ' · ' + qcTenVai('vo') + ' ' + b.vai.vo.n);
  var dn = qcDiemNhan(d, mk);
  if (dn.length) h += dmSec('Điều đáng chú ý') + '<div class="qc-dn">' + dn.map(function(x){ return '<div>' + icon(x.ic) + '<span>' + esc(x.tx) + '</span></div>'; }).join('') + '</div>';
  return h + '</div>';
}

// biểu đồ chi theo danh mục, lọc Chung / Vợ / Chồng, kiểu vòng hoặc thanh
function qcBdDanhMucHtml(d, mk){
  var b = qcBaoCao(d, mk), vai = state.qcUi.bdVai || '', vong = state.qcUi.bdKieu !== 'thanh', mau = qcMauBang(d);
  var h = '<div class="card dm-card cc-card qc-card">' + dmHead('Chi theo danh mục', '<span class="bd-tg" role="group" aria-label="Kiểu hiển thị">'
      + '<button type="button" data-act="qcBdKieu" data-v="vong" class="' + (vong ? 'on' : '') + '" aria-pressed="' + vong + '">Vòng</button>'
      + '<button type="button" data-act="qcBdKieu" data-v="thanh" class="' + (vong ? '' : 'on') + '" aria-pressed="' + !vong + '">Thanh</button></span>')
    + qcSegHtml('qcBdVai', [['', 'Chung'], ['vo', qcTenVai('vo')], ['chong', qcTenVai('chong')]], vai, 'Xem phần của ai');
  var items = Object.keys(b.theoCat.chi).map(function(t){ var o = b.theoCat.chi[t]; return { ten: t, v: vai ? o[vai] : o.tong, mau: mau(t) }; })
    .filter(function(x){ return x.v > 0; }).sort(function(a, c){ return c.v - a.v; });
  if (items.length > 7){
    var khac = items.slice(6).reduce(function(a, x){ return a + x.v; }, 0);
    items = items.slice(0, 6).concat([{ ten: 'Khác', v: khac, mau: 'var(--bd-gray)' }]);
  }
  var tong = items.reduce(function(a, x){ return a + x.v; }, 0);
  if (!items.length) return h + '<div class="empty">' + (vai ? qcTenVai(vai) + ' chưa có khoản chi nào' : 'Chưa có khoản chi nào') + ' trong tháng này.</div></div>';
  if (vong){
    var sel = state.qcUi.bdSel != null && state.qcUi.bdSel < items.length ? state.qcUi.bdSel : null;
    h += '<div class="bd-donut-wrap">' + bdDonut(items, sel, tong, 'qcBdPick') + '</div><div class="bd-leg">'
      + items.map(function(c, i){
          return '<div class="bd-leg-r' + (sel === i ? ' sel' : '') + '" data-act="qcBdPick" data-i="' + i + '"><i style="background:' + c.mau + '"></i><span>' + esc(c.ten) + '</span><b>' + bdTien(c.v) + '</b><span class="p">' + Math.round(c.v / tong * 100) + '%</span></div>';
        }).join('') + '</div>';
  } else {
    h += bdHBars(items, tong, { phanTram: true });
  }
  return h + '<div class="dm-sub" style="margin-top:8px">' + (vai ? 'Chỉ các khoản ' + qcTenVai(vai) + ' trả.' : 'Tổng chi của cả hai; mỗi người chịu một nửa.') + '</div></div>';
}

// Xu hướng: chi 6 tháng (tổng hoặc một danh mục), đường TB
function qcXuHuongHtml(d, mk){
  var ds = qcDsThang(d, mk, 6), h = '<div class="card dm-card cc-card qc-card">' + dmHead('Xu hướng chi');
  if (ds.length < 2) return h + '<div class="empty">Cần số đã đồng bộ của ít nhất 2 tháng để vẽ xu hướng.</div></div>';
  var bs = ds.map(function(m){ return qcBaoCao(d, m); }), tongCat = {};
  bs.forEach(function(b){ Object.keys(b.theoCat.chi).forEach(function(t){ var l = t.toLowerCase(); tongCat[l] = tongCat[l] || { ten: t, v: 0 }; tongCat[l].v += b.theoCat.chi[t].tong; }); });
  var cats = Object.keys(tongCat).map(function(l){ return tongCat[l]; }).sort(function(a, b){ return b.v - a.v; }).slice(0, 6);
  var cat = state.qcUi.xhCat || '';
  if (cat && !cats.some(function(c){ return c.ten.toLowerCase() === cat.toLowerCase(); })) cat = '';
  h += '<div class="qa-chips qc-xh">' + [{ ten: '' }].concat(cats).map(function(c){
    var on = c.ten.toLowerCase() === cat.toLowerCase();
    return '<button type="button" class="qa-chip' + (on ? ' on' : '') + '" data-act="qcXhCat" data-v="' + esc(c.ten) + '" aria-pressed="' + on + '">' + (c.ten ? esc(c.ten) : 'Tổng chi') + '</button>';
  }).join('') + '</div>';
  var vals = bs.map(function(b){ if (!cat) return b.chi; var o = qcTimCat(b.theoCat.chi, cat); return o ? o.tong : 0; });
  var tb = vals.reduce(function(a, v){ return a + v; }, 0) / vals.length, mx = 0;
  vals.forEach(function(v, i){ if (v > vals[mx]) mx = i; });
  h += bdLine({ W: 340, H: 180, labels: ds.map(dtNhanThang), sel: ds.length - 1, base: tb, baseLabel: 'TB ' + bdRut(tb), dots: true,
    series: [{ ten: 'Chi', vals: vals, cls: 'chi', fill: true }],
    tipTitle: function(i){ return monthLabel(ds[i]); }, aria: 'Xu hướng chi quỹ chung' });
  var nay = vals[vals.length - 1];
  return h + '<div class="dm-sub" style="margin-top:8px">' + (cat ? esc(cat) : 'Tổng chi') + ' ' + monthLabel(mk).toLowerCase() + ': ' + fmt(nay) + ' · TB ' + ds.length + ' tháng ' + fmt(Math.round(tb))
    + ' · cao nhất ' + dtNhanThang(ds[mx]) + ' (' + fmt(vals[mx]) + ').</div></div>';
}

// Cân bằng lũy kế: từ lúc lập quỹ, ai đã trả nhiều hơn phần mình (chỉ để biết, không chuyển bù)
function qcCanBangHtml(d, mk){
  var cb = qcCanBang(d, mk);
  if (!cb.thang.length) return '';
  var h = '<div class="card dm-card cc-card qc-card">' + dmHead('Cân bằng từ lúc lập quỹ')
    + '<div class="dm-sub">Tính tới hết ' + monthLabel(mk).toLowerCase() + '. Chỉ để biết, không ai phải chuyển bù.</div>';
  h += '<div class="qc-cb"><b>' + (Math.abs(cb.lech) < 1 ? 'Hai người đang cân bằng' : qcTenVai(cb.lech > 0 ? 'chong' : 'vo') + ' đã trả nhiều hơn phần mình') + '</b>'
    + (Math.abs(cb.lech) < 1 ? '' : '<span>' + fmt(Math.round(Math.abs(cb.lech))) + '</span>') + '</div>';
  h += '<div class="bd-kpi">' + qcKpi('Chi ròng chung', fmt(Math.round(cb.rong)), '', cb.thang.length + ' tháng') + qcKpi('Phần mỗi người', fmt(Math.round(cb.moiNguoi)), '', 'chi ròng ÷ 2')
    + qcKpi(qcTenVai('chong') + ' đã trả', fmt(Math.round(cb.chong)), '', 'chi − thu của ' + qcTenVai('chong')) + qcKpi(qcTenVai('vo') + ' đã trả', fmt(Math.round(cb.vo)), '', 'chi − thu của ' + qcTenVai('vo')) + '</div>';
  if (cb.thang.length >= 2){
    h += '<div class="bd-h">Lệch cộng dồn theo tháng<span>trên 0: ' + qcTenVai('chong') + ' trả nhiều hơn</span></div>'
      + bdLine({ W: 340, H: 170, labels: cb.thang.map(function(r){ return dtNhanThang(r.mk); }), sel: cb.thang.length - 1, base: 0, baseLabel: 'Cân bằng', dots: true,
        series: [{ ten: 'Lũy kế', vals: cb.thang.map(function(r){ return r.luyKe; }), cls: 'blue', fill: true }],
        tipTitle: function(i){ return monthLabel(cb.thang[i].mk); }, money: function(v){ return qcLechChu(v); }, aria: 'Lệch cộng dồn giữa hai người' });
  }
  h += dmSec('Từng tháng') + '<div class="qc-tbl"><div class="qc-tr qc-th qc-3"><span>Tháng</span><span>Tháng đó</span><span>Cộng dồn</span></div>';
  cb.thang.slice(-12).reverse().forEach(function(r){
    h += '<div class="qc-tr qc-3"><span>' + dtNhanThang(r.mk) + '</span><span>' + qcLechChu(r.lech) + '</span><span><b>' + qcLechChu(r.luyKe) + '</b></span></div>';
  });
  h += '</div>';
  var cuoi = cb.thang[cb.thang.length - 1];
  return h + giaiThichSo([
    { ten: 'Lệch của một tháng', ct: qcTenVai('chong') + ' đã trả ròng (chi − thu) − phần mỗi người của tháng đó. Dương: ' + qcTenVai('chong') + ' trả nhiều hơn; âm: ' + qcTenVai('vo') + ' trả nhiều hơn.', pt: null },
    { ten: 'Cộng dồn', ct: 'Cộng lệch của các tháng từ tháng đầu tiên có khoản tới tháng đang xem.', pt: soGt(cb.chong) + ' − ' + soGt(cb.moiNguoi) + ' = ' + soGt(cb.lech) },
    { ten: 'Tháng ' + dtNhanThang(cuoi.mk), ct: 'Lệch riêng tháng này.', pt: qcLechChu(cuoi.lech) }
  ], 'Cách tính');
}

// Sổ quỹ: ví quỹ của chính mình trong tháng (tiền thật: nạp, chi, thu, số dư)
function qcViDongTienHtml(mk){
  var d = state.data, nap = 0, chi = 0, thu = 0, rows = [];
  Object.keys(d.journal).filter(function(x){ return monthKey(x) === mk; }).sort().forEach(function(date){
    var r = { ngay: date, nap: 0, chi: 0, thu: 0 };
    entryItems(d.journal[date]).forEach(function(it){
      var v = num(it.soTien);
      if (it.kind === 'thu' && it.catId === QC_NAP) r.nap += v; else if (it.kind === 'thu') r.thu += v; else r.chi += v;
    });
    nap += r.nap; chi += r.chi; thu += r.thu; r.du = balanceAt(date); rows.push(r);
  });
  var dau = balanceBeforeMonth(mk), cuoi = balanceAtEndOfMonth(mk);
  var h = '<div class="card dm-card cc-card qc-card">' + dmHead('Ví quỹ của bạn', qcThangNavHtml(mk))
    + '<div class="bd-kpi"><div><small>Đầu tháng</small><b>' + fmt(Math.round(dau)) + '</b></div><div><small>Cuối tháng</small><b' + (cuoi < 0 ? ' class="chi"' : '') + '>' + fmt(Math.round(cuoi)) + '</b></div>'
    + '<div><small>Đã nạp</small><b>' + fmt(Math.round(nap)) + '</b></div><div><small>Chi / thu</small><b><span class="chi">' + soGt(chi) + '</span> / <span class="thu">' + soGt(thu) + '</span></b></div></div>';
  if (rows.length){
    h += '<div class="qc-tbl"><div class="qc-tr qc-5 qc-th"><span>Ngày</span><span>Nạp</span><span>Chi</span><span>Thu</span><span>Số dư</span></div>';
    rows.forEach(function(r){ h += '<div class="qc-tr qc-5"><span>' + ngayVN(r.ngay).slice(0, 5) + '</span><span>' + (r.nap ? soGt(r.nap) : '') + '</span><span class="chi">' + (r.chi ? soGt(r.chi) : '') + '</span><span class="thu">' + (r.thu ? soGt(r.thu) : '') + '</span><span>' + soGt(r.du) + '</span></div>'; });
    h += '</div>';
  }
  h += giaiThichSo([{ ten: 'Cuối tháng', ct: 'Đầu tháng + nạp + thu − chi.', pt: ptCong([dau, nap, thu, -chi], cuoi) }], 'Cách tính');
  return h + '</div>';
}

