"use strict";
/* ====================================================================
   vayno.js — giao diện tab "Vay - Nợ" (bảng Cho vay / Vay-Nợ phải trả, bảng theo dõi trả nợ và thu tiền theo tháng, form thêm / sửa)
   và xử lý các hành động (thêm / sửa / xóa / tất toán / ghi nhận thu-trả) của tab này.
   Phần tính toán (lịch trả nợ, tiến độ, tài sản ròng, dự trù) nằm ở vayno-tinh.js. Cần vayno-tinh.js, state.js, drive-sync.js load trước.
   ==================================================================== */

// ví của khoản vay/cho vay lấy từ ô chọn trong form. Form chỉ có ô này khi có >= 2 ví;
// không có ô (1 ví) hoặc giá trị lạ -> giữ ví cũ của khoản đó, chưa có thì ví mặc định.
function vnViTuForm(selId, cu){
  var el = document.getElementById(selId);
  var v = el ? el.value : '';
  if (walletById(v)) return v;
  return (cu && walletById(cu.walletId)) ? cu.walletId : viMacDinhId();
}

/* ---- render ---- */
// nhãn tháng ngắn: "T9/2026"; dài: "tháng 2/2029"
function vnTMk(mk){ return 'T' + parseInt(mk.slice(5,7),10) + '/' + mk.slice(0,4); }
function vnMkDai(mk){ return 'tháng ' + parseInt(mk.slice(5,7),10) + '/' + mk.slice(0,4); }
function vnSo(n){ return Math.round(Number(n)||0).toLocaleString('vi-VN'); }
function vnChip(cls, noiDung){ return '<span class="vn-chip'+(cls ? ' '+cls : '')+'">'+noiDung+'</span>'; }
function vnTrangThaiHan(soNgay){
  if (soNgay < 0) return vnChip('red', 'Quá hạn '+(-soNgay)+' ngày');
  if (soNgay === 0) return vnChip('red', 'Hôm nay');
  if (soNgay <= 3) return vnChip('amber', 'Còn '+soNgay+' ngày');
  return vnChip('', 'Còn '+soNgay+' ngày');
}

// thẻ đầu: tổng nợ, cho vay chờ thu, tháng này cần trả bao nhiêu / đã trả bao nhiêu
function vnTongQuanHtml(){
  var vays = state.data.vayNo.vayNoPhaiTra, cvs = state.data.vayNo.choVay;
  if (!vays.length && !cvs.length) return '';
  var tongNo = 0, noGoc = 0, hetMk = '', curMk = monthKey(todayStr()), can = 0, da = 0;
  vays.filter(loanIsActive).forEach(function(v){
    tongNo += soTienConLaiPhaiTra(v);
    noGoc += noGocTaiNgay(v, todayStr());
    var m = thangDuKienHetNo(v);
    if (m && m > hetMk) hetMk = m;
    // kỳ của tháng này + kỳ các tháng trước mà chưa đóng (quá hạn, dồn vào tháng này như dự trù)
    tinhLichTraNo(v).forEach(function(row, i){
      if (row.mk > curMk) return;
      var dong = kyDaDong(v, i);
      if (row.mk < curMk && dong) return;
      var need = num(row.tongTra);
      can += need;
      da += dong ? need : Math.min(need, soTienTraKy(v, i));
    });
  });
  var phaiThu = 0;
  cvs.forEach(function(c){ phaiThu += conLaiPhaiThu(c); });
  var rong = tongNo - phaiThu;
  var pct = can > 0 ? Math.min(100, Math.round(da / can * 100)) : 0;
  var h = '<div class="card vn-tq"><div class="vn-lbl">Còn phải trả (gồm lãi)</div><div class="vn-big">'+fmt(tongNo)+'</div>'
    + (tongNo - noGoc >= 1 ? '<div class="vn-sub">gốc <b>'+fmt(noGoc)+'</b> · lãi <b>'+fmt(tongNo - noGoc)+'</b></div>' : '')
    + '<div class="vn-tq-r"><div><div class="vn-lbl">Cho vay chờ thu</div><b class="thu">'+fmt(phaiThu)+'</b></div>'
    + (phaiThu > 0 && Math.abs(rong) >= 1 ? vnChip(rong > 0 ? 'red' : 'ok', (rong > 0 ? 'Nợ sau khi trừ tiền cho vay ' : 'Tiền cho vay nhiều hơn nợ ')+fmt(Math.abs(rong))) : '')
    + '</div>';
  if (can > 0){
    h += '<div class="vn-th"><div class="vn-th-h"><span>'+monthLabel(curMk)+' cần trả</span><b>'+fmt(can)+'</b></div>'
      + '<div class="dt-track no"><i style="width:'+pct+'%"></i></div>'
      + '<div class="dt-b-f"><span><b>'+pct+'%</b> · đã trả '+fmt(da)+'</span><span>còn '+fmt(Math.max(0, can - da))+'</span></div></div>';
  } else if (vays.some(loanIsActive)){
    h += '<div class="vn-th"><div class="vn-sub">'+monthLabel(curMk)+' không có kỳ nào phải trả.</div></div>';
  }
  if (hetMk) h += '<div class="vn-het">'+icon('clock')+'<span>Dự kiến hết nợ: <b>'+vnMkDai(hetMk)+'</b></span></div>';
  return h + vnTongQuanGiaiThichHtml(vays.filter(loanIsActive), tongNo, phaiThu, rong, can, da, curMk) + '</div>';
}
// cách tính các số ở thẻ đầu Vay - Nợ, có phép tính bằng số thật (giaiThichSo ở state.js)
function vnTongQuanGiaiThichHtml(vays, tongNo, phaiThu, rong, can, da, curMk){
  var ds = [], noGoc = 0, today = todayStr();
  vays.forEach(function(v){ noGoc += noGocTaiNgay(v, today); });
  if (vays.length) ds.push({ ten: 'Còn phải trả (gồm lãi)', ct: 'Tổng các kỳ chưa đóng của từng khoản, GỒM lãi các kỳ chưa tới hạn, đã trừ phần trả dở của kỳ đang trả.',
    pt: vays.map(function(v){ return esc(v.ten) + ' ' + soGt(soTienConLaiPhaiTra(v)); }).join(' + ') + ' = ' + soGt(tongNo) });
  if (vays.length) ds.push({ ten: 'Còn phải trả so với nợ gốc ở Tài sản ròng thực tế', ct: 'Tài sản ròng thực tế (tab Báo cáo) chỉ trừ NỢ GỐC, chưa tính lãi chưa tới hạn; chênh lệch xấp xỉ phần lãi đó.',
    pt: soGt(tongNo) + ' − ' + soGt(noGoc) + ' ≈ ' + soGt(tongNo - noGoc) + ' (lãi chưa tới hạn)' });
  if (can > 0) ds.push({ ten: monthLabel(curMk) + ' cần trả', ct: 'Các kỳ đến hạn tới hết tháng này, cộng kỳ quá hạn chưa đóng của các tháng trước. "Đã trả" là tiền thật đã ghi cho các kỳ đó.',
    pt: 'cần ' + soGt(can) + ' − đã trả ' + soGt(da) + ' = còn ' + soGt(Math.max(0, can - da)) });
  if (Math.abs(rong) >= 1 || phaiThu > 0) ds.push({ ten: rong >= 0 ? 'Nợ sau khi trừ tiền cho vay' : 'Tiền cho vay nhiều hơn nợ', ct: 'Còn phải trả − cho vay chờ thu. Chưa tính tiền trong ví, nên khác Tài sản ròng ở Báo cáo.', pt: ptCong([tongNo, -phaiThu], rong) });
  return giaiThichSo(ds, 'Cách tính các số này');
}

// thẻ nhắc hạn ở đầu tab, gộp cả Cho vay + Vay-Nợ phải trả
function sapDenHanHtml(nNgay){
  var list = danhSachSapDenHan(nNgay);
  if (!list.length) return '';
  var h = '<div class="card k-act vn-sapc"><h3>'+icon('clock')+' Sắp đến hạn / quá hạn</h3>'
    + '<div class="vn-sub">Trong '+nNgay+' ngày tới · chạm để xem khoản đó ở bên dưới</div>';
  list.forEach(function(x){
    h += '<button type="button" class="vn-row vn-sap" data-act="vnCuonTo" data-loai="'+x.loai+'" data-id="'+esc(x.id)+'">'
      + '<span class="vn-r1"><b>'+esc(x.ten)+'</b><b>'+fmt(Math.round(x.soTien))+'</b></span>'
      + '<span class="vn-r2"><span>'+(x.loai === 'choVay' ? 'Thu hồi cho vay' : 'Trả nợ')+(x.soKy ? ' '+x.soKy+' kỳ · từ ' : ' · ')+ngayVN(x.ngay)+'</span>'+vnTrangThaiHan(x.soNgay)+'</span></button>';
  });
  return h + '</div>';
}

/* ---- khoản vay phải trả ---- */
function vnKyHtml(loan, row, idx, st, tienDo, lastClosedIdx){
  var coTien = st.trangThai !== 'chua';
  var chip, ghi = '';
  if (st.trangThai === 'du') chip = vnChip('ok', icon('check')+'đã trả đủ kỳ');
  else if (st.trangThai === 'thieu'){ chip = vnChip('ok', icon('check')+'xong kỳ'); ghi = '<span class="vn-bad">thiếu '+fmt(Math.round(-st.lech))+'</span>'; }
  else if (st.trangThai === 'motphan'){ chip = vnChip('bad', icon('alert')+'chưa trả đủ kỳ'); ghi = '<span class="vn-bad">còn '+fmt(Math.round(st.can - st.da))+'</span>'; }
  else chip = vnChip('', 'chưa trả');
  var ids = 'data-id="'+loan.id+'" data-ky="'+idx+'"';
  var acts = '';
  if (idx === tienDo.kyTiepIdx){
    acts = '<button class="btn sm" data-act="vnGhiNhanTra" '+ids+' data-mk="'+row.mk+'">'+(st.trangThai === 'motphan' ? 'Trả tiếp' : 'Ghi nhận đã trả')+'</button>';
    if (st.trangThai === 'motphan'){
      acts += '<details class="vn-mn"><summary aria-label="Thêm thao tác">'+icon('dots')+'</summary><div class="vn-mn-l">'
        + '<button type="button" data-act="vnDongKy" '+ids+' title="Coi kỳ này là đã thanh toán xong dù còn thiếu">Đóng kỳ</button>'
        + '<button type="button" data-act="vnHuyGhiNhanTra" '+ids+' title="Xóa hết các lần trả của kỳ này, hoàn lại giao dịch ở Sổ tay">Hủy ghi nhận</button></div></details>';
    }
  } else if (idx === lastClosedIdx){
    acts = '<details class="vn-mn"><summary aria-label="Thêm thao tác">'+icon('dots')+'</summary><div class="vn-mn-l">'
      + '<button type="button" data-act="vnMoLaiKy" '+ids+' title="Bỏ đánh dấu xong kỳ, giữ nguyên tiền đã trả">Mở lại kỳ</button>'
      + '<button type="button" data-act="vnHuyGhiNhanTra" '+ids+' title="Xóa hết các lần trả của kỳ này, hoàn lại giao dịch ở Sổ tay">Hủy ghi nhận</button></div></details>';
  }
  return '<div class="vn-ky '+st.trangThai+(idx === tienDo.kyTiepIdx ? ' next' : '')+'">'
    + '<div class="vn-ky-1"><b>Kỳ '+(idx+1)+' · '+vnTMk(row.mk)+'</b>'+chip+'</div>'
    + '<div class="vn-ky-n"><span>Ngày trả '+ngayVN(row.ngayTra)+'</span>'+ghi+'</div>'
    + '<div class="vn-ky-m"><span class="vn-ky-amt">'+fmt(Math.round(row.tongTra))+'</span>'
    + '<details class="vn-gl"><summary>Gốc / lãi</summary><div>Gốc '+fmt(Math.round(row.goc))+'<br>Lãi '+fmt(Math.round(row.lai))+'</div></details></div>'
    + '<div class="vn-ky-f"><span>Dư nợ sau kỳ '+fmt(Math.round(row.duNoConLai))+'</span>'+(coTien ? '<span>Đã trả '+fmt(Math.round(st.da))+'</span>' : '')+'</div>'
    + (acts ? '<div class="vn-ky-a">'+acts+'</div>' : '')
    + '</div>';
}

function vayNoScheduleHtml(loan){
  var tienDo = tienDoTraNo(loan), sch = tienDo.sch, n = sch.length;
  var lastClosedIdx = -1;
  for (var i=0;i<n;i++){ if (kyDaDong(loan, i)) lastClosedIdx = i; }
  // lịch dài: mặc định chỉ hiện quanh kỳ tiếp theo (2 kỳ trước + 4 kỳ sau)
  var tatCa = !!(state.vnLichAll && state.vnLichAll[loan.id]);
  var tam = tienDo.kyTiepIdx >= 0 ? tienDo.kyTiepIdx : n;
  var tu = tatCa ? 0 : Math.max(0, Math.min(tam - 2, n - 6));
  var den = tatCa ? n : Math.min(n, tu + 6);
  var an = n - (den - tu);
  var h = '<div class="vn-ls"><div class="vn-ls-h"><b>Lịch trả nợ</b><small>'
    + (an > 0 ? 'Kỳ '+(tu+1)+'–'+den+' / '+n : n+' kỳ')+'</small></div>';
  if (an > 0 || tatCa && n > 6){
    h += '<button type="button" class="vn-more" data-act="vnLichAll" data-id="'+loan.id+'">'
      + (tatCa ? 'Thu gọn' : (tu > 0 ? tu+' kỳ trước đã đóng · ' : '')+'Xem tất cả '+n+' kỳ')+'</button>';
  }
  for (var k = tu; k < den; k++) h += vnKyHtml(loan, sch[k], k, kyStatus(loan, k, sch), tienDo, lastClosedIdx);
  var lech = tongLechTraNo(loan);
  if (Math.abs(lech) >= 1){
    h += '<div class="vn-ghichu">'+(lech < 0 ? 'Trả thiếu ' : 'Trả thừa ')+'<b>'+fmt(Math.round(Math.abs(lech)))+'</b> ở các kỳ đã đóng. '
      + 'Không cộng ngược vào dư nợ — số tiền thực tế đã ghi ở Sổ tay. Kỳ còn đang trả dở thì phần thiếu vẫn nằm trong dư nợ.</div>';
  }
  if (sch.length && num(sch[0].lai) > 0 && (loan.hinhThuc === 'co_lai' || loan.hinhThuc === 'goc_deu' || (loan.hinhThuc === 'tra_co_dinh' && loan.cachGoc === 'giam'))){
    h += '<div class="vn-ghichu">Lãi kỳ đầu tính tròn một tháng. Ngân hàng thường tính theo số ngày thực kể từ ngày giải ngân nên kỳ đầu có thể chênh nhẹ so với lịch này; các kỳ sau thường khớp.</div>';
  }
  if (loan.tatToan){
    h += '<div class="vn-ghichu">Đã tất toán ngày '+(loan.tatToan.ngay ? ngayVN(loan.tatToan.ngay) : '')+' với số tiền <b>'+fmt(loan.tatToan.soTien)+'</b>.</div>';
  }
  return h + '</div>';
}

function vnVayCardHtml(v){
  var xong = !loanIsActive(v);
  var td = tienDoTraNo(v), ky = td.kyTiepTheo, idx = td.kyTiepIdx;
  var duNo = soTienConLaiPhaiTra(v), hetMk = thangDuKienHetNo(v);
  var st = ky ? kyStatus(v, idx, td.sch) : null;
  var quaHan = ky ? daysBetween(ky.ngayTra, todayStr()) : 0;
  var chip = v.tatToan ? vnChip('', 'Đã tất toán')
    : (xong ? vnChip('ok', 'Đã trả hết')
    : (quaHan > 0 ? vnChip('red', 'Quá hạn '+quaHan+' ngày') : vnChip('amber', 'Đang vay')));
  var pct = td.tongKy ? Math.round(td.daTraKy / td.tongKy * 100) : 0;
  var mo = state.vnDetailId === v.id;
  var h = '<div class="vn-c'+(xong ? ' xong' : '')+'" id="vn-vn-'+esc(v.id)+'">'
    + '<div class="vn-c-h"><b class="vn-c-t">'+esc(v.ten)+'</b>'+chip+'</div>'
    + '<div class="vn-tags"><span class="vn-tag">'+LOAI_VAY_LABEL[v.loaiVay]+'</span><span class="vn-tag">'+HINH_THUC_LABEL[v.hinhThuc]+'</span>'+(laiThucNam(v) != null ? '<span class="vn-tag" title="Lãi suất thực suy ra từ số tiền vay, số trả mỗi tháng và số kỳ">Lãi thực ≈ '+vnSoChuLai(laiThucNam(v))+'%/năm</span>' : '')+(nguoiCuaKhoan(v) ? '<span class="vn-tag">'+icon('user')+' '+esc(nguoiCuaKhoan(v))+'</span>' : '')+'</div>'
    + '<div class="vn-lbl">Dư nợ còn lại</div><div class="vn-big m">'+fmt(duNo)+'</div>'
    + '<div class="vn-prog"><div class="dt-track sm'+(xong ? '' : ' no')+'"><i style="width:'+pct+'%"></i></div><span>'+td.daTraKy+'/'+td.tongKy+' kỳ</span></div>';
  if (!xong){
    var motPhan = st && st.trangThai === 'motphan', qh = kyQuaHan(v);
    if (qh.n >= 2){
      // trễ nhiều kỳ: ghi đủ tổng đang trễ, không chỉ kỳ cũ nhất
      h += '<div class="vn-2c"><div><div class="vn-lbl">Quá hạn '+qh.n+' kỳ</div><b class="vn-bad">'+fmt(Math.round(qh.tong))+'</b>'
        + '<div class="vn-sub">Kỳ cũ nhất hạn '+ngayVN(qh.cuNhat)+'</div></div>';
    } else {
      h += '<div class="vn-2c"><div><div class="vn-lbl">'+(motPhan ? 'Kỳ '+(idx+1)+' còn thiếu' : (quaHan > 0 ? 'Kỳ quá hạn' : 'Kỳ tới'))+'</div>'
        + '<b'+(motPhan || quaHan > 0 ? ' class="vn-bad"' : '')+'>'+(ky ? fmt(Math.round(motPhan ? conThieuKy(v, idx, td.sch) : ky.tongTra)) : '—')+'</b>'
        + (ky ? '<div class="vn-sub">Hạn '+ngayVN(ky.ngayTra)+'</div>' : '')+'</div>';
    }
    h += '<div><div class="vn-lbl">Dự kiến hết nợ</div><b>'+(hetMk ? monthLabel(hetMk) : '—')+'</b></div></div>';
  }
  h += '<div class="vn-act"><button type="button" class="vn-lich-b'+(mo ? ' mo' : '')+'" data-act="vnToggleDetail" data-id="'+v.id+'" aria-expanded="'+mo+'">'
    + (mo ? 'Thu gọn' : 'Lịch trả')+icon('chev')+'</button><span class="sp"></span>'
    + (loanIsActive(v) ? '<button class="btn sm secondary" data-act="vnTatToan" data-id="'+v.id+'" title="Tất toán sớm toàn bộ khoản vay">Tất toán</button>' : '')
    + (v.tatToan ? '<button class="btn sm secondary" data-act="vnHuyTatToan" data-id="'+v.id+'" title="Hủy tất toán, hoàn lại giao dịch Sổ tay">Hủy tất toán</button>' : '')
    + '<button class="icon-btn" data-act="vnEditVayNo" data-id="'+v.id+'" title="Sửa khoản vay" aria-label="Sửa khoản vay '+esc(v.ten)+'">'+icon('pencil')+'</button>'
    + '<button class="icon-btn" data-act="vnDelVayNo" data-id="'+v.id+'" title="Xóa khoản vay" aria-label="Xóa khoản vay '+esc(v.ten)+'">'+icon('trash')+'</button></div>';
  if (mo) h += vayNoScheduleHtml(v);
  return h + '</div>';
}

function vnVayHtml(){
  var ds = state.data.vayNo.vayNoPhaiTra;
  var dang = ds.filter(loanIsActive), xong = ds.filter(function(v){ return !loanIsActive(v); });
  var h = '<div class="card k-debt"><h3 class="vn-h3">Vay - Nợ phải trả'+(ds.length ? ' <button class="btn sm" data-act="vnAddVayNo">+ Thêm khoản vay</button>' : '')+'</h3>';
  if (!ds.length){
    h += '<div class="empty-box">Chưa có khoản vay nào.<div><button class="btn" data-act="vnAddVayNo">+ Thêm khoản vay</button></div></div>';
  } else {
    dang.forEach(function(v){ h += vnVayCardHtml(v); });
    if (xong.length){
      var moXong = state.vnXong || xong.some(function(v){ return v.id === state.vnDetailId; });
      h += '<button type="button" class="vn-more vn-xong-b" data-act="vnXong" aria-expanded="'+moXong+'">Đã xong ('+xong.length+')'+icon('chev')+'</button>';
      if (moXong) xong.forEach(function(v){ h += vnVayCardHtml(v); });
    }
  }
  return h + '</div>';
}

/* ---- cho vay ---- */
function vnChoVayCardHtml(c){
  var conLai = conLaiPhaiThu(c), qh = soNgayQuaHan(c);
  var xong = choVayDaXong(c);
  var daBo = tongDaBo(c);
  var thuCuoi = xong ? choVayThuCuoi(c.id) : null;
  var chip = c.tatToan
    ? vnChip('', 'Đã đóng' + (num(c.tatToan.soTien) > 0 ? ' (xóa nợ '+fmt(Math.round(c.tatToan.soTien))+')' : ''))
    : (xong ? (daBo > 0 ? vnChip('', 'Đã đóng (xóa nợ '+fmt(Math.round(daBo))+')') : vnChip('ok', 'Đã thu đủ')) : (qh > 0 ? vnChip('red', 'Quá hạn '+qh+' ngày') : vnChip('amber', 'Đang chờ')));
  var pct = num(c.soTien) > 0 ? Math.min(100, Math.round(num(c.daThu) / num(c.soTien) * 100)) : 0;
  return '<div class="vn-c'+(xong ? ' xong' : '')+'" id="vn-cv-'+esc(c.id)+'">'
    + '<div class="vn-c-h"><b class="vn-c-t">'+esc(c.ten)+'</b>'+chip+'</div>'
    + (nguoiCuaKhoan(c) ? '<div class="vn-tags"><span class="vn-tag">'+icon('user')+' '+esc(nguoiCuaKhoan(c))+'</span></div>' : '')
    + '<div class="vn-3c"><div><div class="vn-lbl">Cho vay</div><b>'+vnSo(c.soTien)+'</b></div>'
    + '<div><div class="vn-lbl">Đã thu</div><b class="thu">'+vnSo(c.daThu)+'</b></div>'
    + '<div><div class="vn-lbl">Còn lại</div><b>'+vnSo(conLai)+'</b></div></div>'
    + '<div class="dt-track sm" style="margin:10px 0 0"><i style="width:'+pct+'%"></i></div>'
    + (daBo > 0 && !c.tatToan ? '<div class="vn-sub" style="margin-top:10px">Đã xóa nợ <b>'+fmt(Math.round(daBo))+'</b> (không đòi được)</div>' : '')
    + (c.ngayDuKienThu ? '<div class="vn-sub" style="margin-top:10px">Dự kiến thu <b>'+ngayVN(c.ngayDuKienThu)+'</b></div>' : '')
    + (xong && thuCuoi ? '<div class="vn-sub" style="margin-top:10px">'+((c.tatToan || daBo > 0) ? 'Thu lần cuối ngày ' : 'Thu đủ ngày ')+'<b>'+ngayVN(thuCuoi.ngay)+'</b></div>' : '')
    + '<div class="vn-act"><span class="sp"></span>'
    + (xong && thuCuoi ? '<button class="btn sm secondary" data-act="vnDoiNgayThu" data-id="'+c.id+'" title="Đổi ngày của lần thu cuối: giao dịch thu ở Sổ tay chuyển theo">Đổi ngày thu</button>' : '')
    + (c.tatToan
        ? '<button class="btn sm secondary" data-act="vnHuyTatToanChoVay" data-id="'+c.id+'" title="Hủy xóa nợ, mở lại phần đã xóa">Hủy xóa nợ</button>'
        : ((c.daBo || []).length ? '<button class="btn sm secondary" data-act="vnHoanBoChoVay" data-id="'+c.id+'" title="Hoàn lại lần xóa nợ gần nhất">Hoàn lại lần xóa nợ</button>' : '')
          + (conLai > 0 ? '<button class="btn sm secondary" data-act="vnXoaNoChoVay" data-id="'+c.id+'" title="Xóa nợ: bỏ phần không đòi được (cả khoản hoặc một phần). KHÔNG ghi giao dịch nào ở Sổ tay">Xóa nợ</button>'
              + '<button class="btn sm" data-act="vnTatToanChoVay" data-id="'+c.id+'" title="Ghi số tiền thực thu về, vào Sổ tay">Tất toán</button>' : ''))
    + '<button class="icon-btn" data-act="vnEditChoVay" data-id="'+c.id+'" title="Sửa khoản cho vay" aria-label="Sửa khoản cho vay '+esc(c.ten)+'">'+icon('pencil')+'</button>'
    + '<button class="icon-btn" data-act="vnDelChoVay" data-id="'+c.id+'" title="Xóa khoản cho vay" aria-label="Xóa khoản cho vay '+esc(c.ten)+'">'+icon('trash')+'</button></div></div>';
}

function vnChoVayHtml(){
  var ds = state.data.vayNo.choVay.filter(function(c){ return !c.chiaHd; });   // khoản sinh từ chia hóa đơn nằm ở thẻ riêng (chiaCardHtml)
  var h = '<div class="card k-asset"><h3 class="vn-h3">Cho vay'+(ds.length ? ' <button class="btn sm" data-act="vnAddChoVay">+ Thêm khoản cho vay</button>' : '')+'</h3>';
  var c0 = ds.filter(function(x){ return !choVayDaXong(x); })[0];
  h += ghiChuGon('Bấm "Tất toán" trên khoản để ghi số tiền thực thu (chọn ngày và ví): app tự ghi giao dịch thu vào Sổ tay. "Xóa nợ" chỉ dùng để bỏ phần không đòi được và không tạo giao dịch nào.'
    + (c0 ? gtViDu([{ ten: esc(c0.ten), ct: 'Còn phải thu = số cho vay − đã thu − đã xóa nợ.', pt: ptCong([c0.soTien, -num(c0.daThu), -tongDaBo(c0)], conLaiPhaiThu(c0)) }]) : ''), 'Ghi tiền thu về thế nào?');
  if (!ds.length) h += '<div class="empty-box">Chưa có khoản cho vay nào.<div><button class="btn" data-act="vnAddChoVay">+ Thêm khoản cho vay</button></div></div>';
  else {
    var dangCV = ds.filter(function(c){ return !choVayDaXong(c); }), xongCV = ds.filter(choVayDaXong);
    dangCV.forEach(function(c){ h += vnChoVayCardHtml(c); });
    if (!dangCV.length) h += '<div class="vn-sub" style="margin:10px 0">Không còn khoản nào đang chờ thu.</div>';
    if (xongCV.length){
      h += '<button type="button" class="vn-more vn-xong-b" data-act="vnXongCV" aria-expanded="'+!!state.vnXongCV+'">Đã xong ('+xongCV.length+')'+icon('chev')+'</button>';
      if (state.vnXongCV) xongCV.forEach(function(c){ h += vnChoVayCardHtml(c); });
    }
  }
  return h + '</div>';
}

/* ---- BẢNG THEO DÕI (thẻ dưới cùng của tab Vay-Nợ) ----
   Mỗi tháng: SỐ TIỀN TRẢ (các kỳ trả nợ) và SỐ TIỀN THU (các khoản cho vay), dạng "đã / dự kiến".
   Số nhỏ = tiền THẬT đã trả / đã thu (có thể ít hơn dự kiến), số to = dự kiến. "Done" = lần trả / thu đó đã hoàn thành
   (kỳ đã đóng, hoặc khoản cho vay đã thu đủ / xóa nợ) — kể cả khi tiền thật ít hơn dự kiến, ví dụ 2.900.000 / 3.000.000 · Done.
   Kỳ / khoản quá hạn chưa xong dồn vào tháng này. Đã xong từ tháng trước thì không hiện (tháng đã qua), trừ khi xong ở tháng này. */
function vnThangThuCuoi(loanId){
  var last = '';
  Object.keys(state.data.journal).forEach(function(d){
    ((state.data.journal[d].refs) || []).forEach(function(r){ if (r.loanId === loanId && r.loai === 'thuHoiChoVay' && d > last) last = d; });
  });
  return last ? monthKey(last) : '';
}
function vnBangTheoDoi(n){
  var cur = monthKey(todayStr()), rows = [], idx = {}, i;
  for (i = 0; i < n; i++){
    var mk = monthKeyAdd(cur, i), r = { mk: mk, tra: { need: 0, da: 0, items: [] }, thu: { need: 0, da: 0, items: [] } };
    rows.push(r); idx[mk] = r;
  }
  var them = function(ben, mk, it){
    var r = idx[mk];
    if (!r) return;
    r[ben].items.push(it); r[ben].need += it.need; r[ben].da += it.da;
  };
  (state.data.vayNo.vayNoPhaiTra || []).forEach(function(v){
    tinhLichTraNo(v).forEach(function(row, k){
      var recs = kyRecords(v, k), dong = kyDaDong(v, k), mk;
      if (v.tatToan && !recs.length) return;                     // đã tất toán: các kỳ chưa trả không còn nữa
      if (!dong) mk = row.mk < cur ? cur : row.mk;
      else if (row.mk >= cur) mk = row.mk;
      else {                                                      // kỳ cũ đóng muộn: hiện ở tháng của lần trả cuối nếu từ tháng này trở đi
        var cuoi = ''; recs.forEach(function(x){ if (x.ngay && x.ngay > cuoi) cuoi = x.ngay; });
        mk = cuoi && monthKey(cuoi) >= cur ? monthKey(cuoi) : '';
      }
      if (!mk) return;
      them('tra', mk, { ten: v.ten, nhan: 'kỳ ' + (k + 1), need: num(row.tongTra), da: soTienTraKy(v, k), done: dong, quaHan: !dong && row.mk < cur });
    });
    if (v.tatToan && v.tatToan.ngay){
      var tt = num(v.tatToan.soTien);
      them('tra', monthKey(v.tatToan.ngay), { ten: v.ten, nhan: 'tất toán', need: tt, da: tt, done: true, quaHan: false });
    }
  });
  (state.data.vayNo.choVay || []).forEach(function(c){
    var xong = choVayDaXong(c), coHan = !!c.ngayDuKienThu, due = monthKey(c.ngayDuKienThu || todayStr()), mk;
    // khoản không có ngày dự kiến (vd chia hóa đơn nhóm): "dự kiến" mặc định là tháng này; đã xong thì chỉ hiện ở tháng thu cuối
    // (nếu từ tháng này trở đi), không được tự nhảy sang tháng hiện tại mỗi tháng
    if (!xong) mk = due < cur ? cur : due;
    else if (coHan && due >= cur) mk = due;
    else { var t = vnThangThuCuoi(c.id); mk = t >= cur ? t : ''; }
    if (!mk) return;
    // dự kiến thu = số cho vay trừ phần đã xóa nợ (không đòi nữa); số thật = đã thu
    var need = Math.max(0, num(c.soTien) - tongDaBo(c) - (c.tatToan ? num(c.tatToan.soTien) : 0));
    them('thu', mk, { ten: c.ten, nhan: '', need: need, da: num(c.daThu), done: xong, quaHan: !xong && due < cur });
  });
  rows.forEach(function(r){
    ['tra', 'thu'].forEach(function(b){ r[b].done = r[b].items.length > 0 && r[b].items.every(function(x){ return x.done; }); });
  });
  return rows;
}
function vnTdSo(da, need){
  return '<span class="td-v"><small>'+vnSo(da)+'</small><i>/</i> <b>'+vnSo(need)+'</b></span>';
}
function vnTdO(b){
  if (!b.items.length) return '<span class="td-c rong">–</span>';
  return '<span class="td-c'+(b.done ? ' d' : '')+'">'+(b.done ? '<em class="td-done">Done</em>' : '')+vnTdSo(b.da, b.need)+'</span>';
}
function vnBangTheoDoiHtml(){
  var vn = state.data.vayNo;
  if (!(vn.vayNoPhaiTra || []).length && !(vn.choVay || []).length) return '';
  var horizon = state.vnHorizon || 12, rows = vnBangTheoDoi(horizon), cur = rows[0].mk;
  var nhan = function(mk){ return 'T' + parseInt(mk.slice(5, 7), 10) + '/' + mk.slice(2, 4); };
  var h = '<div class="card vn-dt"><h3>Bảng theo dõi</h3><div class="mp-hz">'
    + [6, 12, 24].map(function(x){ return '<button type="button" class="'+(x === horizon ? 'on' : '')+'" data-act="vnHorizon" data-h="'+x+'">'+x+' tháng</button>'; }).join('')
    + '</div><div class="td"><div class="td-h"><span>Tháng</span><span>Số tiền trả</span><span>Số tiền thu</span></div>';
  rows.forEach(function(r){
    var mo = state.vnTdMo === r.mk && (r.tra.items.length || r.thu.items.length);
    h += '<div class="td-r'+(r.mk === cur ? ' sel' : '')+(mo ? ' mo' : '')+'" data-act="vnTdMo" data-mk="'+r.mk+'" role="button" tabindex="0">'
      + '<span class="td-m">'+nhan(r.mk)+(r.mk === cur ? '<small>tháng này</small>' : '')+'</span>' + vnTdO(r.tra) + vnTdO(r.thu) + '</div>';
    if (mo){
      h += '<div class="td-ct">';
      [['tra', 'Trả nợ'], ['thu', 'Thu tiền']].forEach(function(bn){
        r[bn[0]].items.forEach(function(it){
          h += '<div class="td-it"><span>'+esc(it.ten)+(it.nhan ? ' · '+it.nhan : '')+(it.quaHan ? ' <u>quá hạn</u>' : '')+'<small>'+bn[1]+'</small></span>'
            + '<span class="td-c'+(it.done ? ' d' : '')+'">'+(it.done ? '<em class="td-done">Done</em>' : '')+vnTdSo(it.da, it.need)+'</span></div>';
        });
      });
      h += '</div>';
    }
  });
  return h + '</div><div class="vn-sub" style="margin-top:8px">Số nhỏ là tiền thật đã trả / đã thu, số to là dự kiến. "Done" là lần trả / thu đó đã hoàn thành (kể cả khi tiền thật ít hơn dự kiến). Chạm một tháng để xem từng khoản.</div></div>';
}

// thẻ báo lệch thu cho vay (choVayLechThu), chỉ hiện khi có
function vnLechThuHtml(){
  var ds = choVayLechThu();
  if (!ds.length) return '';
  var bo = 0, ghi = 0;
  ds.forEach(function(x){ bo += x.boTien; ghi += x.ghiThem; });
  return '<div class="card vn-sapc"><h3>Thu cho vay bị lệch</h3><div class="vn-sub">' + ds.length + ' khoản cho vay không khớp với Sổ tay'
    + (bo > 0 ? ': có dòng "Thu hồi cho vay" ghi trùng ' + fmt(Math.round(bo)) : '')
    + (ghi > 0 ? (bo > 0 ? ', và ' : ': ') + fmt(Math.round(ghi)) + ' đã vào Sổ tay mà khoản chưa tính là đã thu' : '')
    + '.</div><div class="nh-btn"><button type="button" class="btn sm" data-act="vnDonThu">Xem và dọn</button></div></div>';
}
function renderVayNo(){
  var root = document.getElementById('tabContent');
  var trai = vnLechThuHtml() + vnTongQuanHtml() + sapDenHanHtml(7) + nguoiCardHtml() + vnVayHtml();
  var phai = vnChoVayHtml() + chiaCardHtml() + vnBangTheoDoiHtml();
  root.innerHTML = '<div class="cot2"><div class="cot-trai">' + trai + '</div><div class="cot-phai">' + phai + '</div></div>';
  vnSheetVe();
}

/* ====================================================================
   BẢNG TRƯỢT TỪ ĐÁY (dùng lại khung .qa-sheet của Sổ tay)
   - vnSheetVe: form thêm/sửa khoản vay / cho vay. Nằm ngoài #tabContent, đã mở thì GIỮ NGUYÊN DOM
     để vẽ lại trang (đồng bộ, chuyển tab...) không làm mất ô đang gõ. Khóa = loại + id khoản.
   - vnDlMo: hộp thoại nhập số (ghi nhận trả kỳ, tất toán) -> Promise.
   ==================================================================== */
function vnKhopKhungNhin(){
  var vv = window.visualViewport;
  if (!vv) return;
  ['vnSheetRoot', 'vnDlRoot', 'dmSheetRoot', 'ccSheetRoot', 'timRoot', 'qcSheetRoot'].forEach(function(id){
    var r = document.getElementById(id);
    if (!r) return;
    r.style.top = vv.offsetTop + 'px';
    r.style.height = vv.height + 'px';
    r.style.bottom = 'auto';
  });
}
if (typeof window !== 'undefined' && window.visualViewport){
  window.visualViewport.addEventListener('resize', vnKhopKhungNhin);
  window.visualViewport.addEventListener('scroll', vnKhopKhungNhin);
}
function vnMoKhoaNen(){
  return !!(document.getElementById('qaSheetRoot') || document.getElementById('mpSheetRoot')
    || document.getElementById('vnSheetRoot') || document.getElementById('hanSheetRoot') || document.getElementById('vnDlRoot') || document.getElementById('dmSheetRoot') || document.getElementById('ccSheetRoot') || document.getElementById('timRoot') || document.getElementById('qcSheetRoot'));
}

function vnF(nhan, noiDung, ht, ghiChu){
  return '<div class="vn-f"'+(ht ? ' data-ht="'+ht+'"' : '')+'><div class="qa-lbl">'+nhan+'</div>'+noiDung
    + (ghiChu ? '<div class="vn-hint">'+ghiChu+'</div>' : '')+'</div>';
}
function vnViSelect(selId, nhan, cu){
  if ((state.data.wallets || []).length < 2) return '';
  return vnF(nhan, '<select id="'+selId+'">'+viOptionsHtml((cu && cu.walletId) || viMacDinhId())+'</select>');
}
function vnChipsHtml(inputId, nhanMap, chon){
  return '<input type="hidden" id="'+inputId+'" value="'+chon+'"><div class="qa-chips">'
    + Object.keys(nhanMap).map(function(k){
        return '<button type="button" class="qa-chip'+(k === chon ? ' on' : '')+'" data-act="vnChip" data-f="'+inputId+'" data-v="'+k+'">'+nhanMap[k]+'</button>'; }).join('')
    + '</div>';
}
function vnSheetKhung(tieuDe, noiDung, nutLuu, actLuu, actHuy){
  return '<div class="qa-scrim" data-act="'+actHuy+'"></div>'
    + '<div class="qa-sheet vn-sheet" role="dialog" aria-modal="true" aria-label="'+tieuDe+'"><div class="qa-grab"></div>'
    + '<div class="qa-head"><h3>'+tieuDe+'</h3><button type="button" class="qa-x" data-act="'+actHuy+'" aria-label="Đóng">'+icon('x')+'</button></div>'
    + '<div class="qa-body">'+noiDung+'</div>'
    + '<div class="qa-foot vn-foot"><button type="button" class="btn secondary" data-act="'+actHuy+'">Hủy</button>'
    + '<button type="button" class="btn" data-act="'+actLuu+'">'+nutLuu+'</button></div></div>';
}

function vayNoFormHtml(){
  var editing = state.vnFormId ? state.data.vayNo.vayNoPhaiTra.find(function(x){ return x.id===state.vnFormId; }) : null;
  var d = editing || { ten:'', loaiVay:'ngan_hang', hinhThuc:'khong_lai', soTienGoc:'', ngayVay: todayStr(), ngayTraHangThang:'', soThangVay:'', ngayDaoHan:'', laiSuatNam:'' };
  var h = '';
  if (editing) h += '<div class="vn-note">'+icon('alert')+' Muốn sửa lịch sử trả nợ thì mở lịch trả của khoản vay (bấm "Xem lịch trả") rồi dùng "Hủy ghi nhận" / "Ghi nhận đã trả" — sửa ở đó mới đồng bộ được với Sổ tay.</div>';
  h += vnF('Tên / mô tả', '<input type="text" id="vn_vn_ten" value="'+esc(d.ten||'')+'" placeholder="VD: Vay mua xe">')
    + vnF('Loại vay', vnChipsHtml('vn_vn_loai', LOAI_VAY_LABEL, d.loaiVay))
    + vnF('Hình thức trả', vnChipsHtml('vn_vn_hinh', HINH_THUC_LABEL, d.hinhThuc))
    + '<div class="vn-2">'
    + vnF('Số tiền vay (gốc)', '<input type="text" inputmode="numeric" autocomplete="off" class="money" id="vn_vn_soTien" value="'+veSo(d.soTienGoc)+'" placeholder="0">')
    + vnF('Ngày vay', '<input type="date" id="vn_vn_ngay" value="'+(d.ngayVay||todayStr())+'">')
    + vnF('Ngày trả hàng tháng', '<input type="number" id="vn_vn_ngayTra" value="'+(d.ngayTraHangThang||'')+'" placeholder="Theo ngày vay" min="1" max="31">')
    + vnF('Kỳ hạn (số tháng)', '<input type="number" id="vn_vn_soThang" value="'+(d.soThangVay||'')+'" placeholder="0" min="0">')
    + '</div>'
    + vnF('Ngày đáo hạn', '<input type="date" id="vn_vn_daoHan" value="'+(d.ngayDaoHan||'')+'">', 'tra_1_lan', 'Trả 1 lần: nhập ngày đáo hạn hoặc kỳ hạn (số tháng).')
    + vnF('Lãi suất %/năm', '<input type="number" id="vn_vn_laiSuat" value="'+(d.laiSuatNam||'')+'" placeholder="0" min="0" step="0.01">', 'co_lai goc_deu tra_1_lan lai_goc_cuoi')
    + vnF('Số tiền trả mỗi tháng', '<input type="text" inputmode="numeric" autocomplete="off" class="money" id="vn_vn_traThang" value="'+veSo(d.soTienTraThang)+'" placeholder="0">', 'tra_co_dinh')
    // không lãi, trả theo 2 mức (vd 3 kỳ đầu 1tr, các kỳ sau 3tr): nhập kỳ đầu, các kỳ sau app tự chia đều phần gốc còn lại
    + '<div data-ht="khong_lai"><div class="qa-lbl">Mấy tháng đầu trả ít hơn? <span class="mp-hint">(không có thì bỏ trống)</span></div><div class="vn-2">'
    + vnF('Số tháng', '<input type="number" id="vn_vn_kyDauSo" value="'+(d.kyDauSo||'')+'" placeholder="VD: 3" min="0">')
    + vnF('Số tiền mỗi tháng', '<input type="text" inputmode="numeric" autocomplete="off" class="money" id="vn_vn_kyDauTien" value="'+veSo(d.kyDauTien)+'" placeholder="VD: 1.000.000">')
    + '</div><div class="vn-hint">VD 3 tháng đầu mỗi tháng trả 1tr: Số tháng = 3, Số tiền mỗi tháng = 1.000.000. Các tháng sau app tự chia đều số nợ còn lại.</div></div>'
    + vnF('Cách chia gốc và lãi', vnChipsHtml('vn_vn_cachGoc', CACH_GOC_LABEL, d.cachGoc || 'deu'), 'tra_co_dinh',
        'SPayLater, trả góp điện máy: gốc chia đều, phí cố định mỗi tháng. FE Credit, vay tiêu dùng: lãi tính trên dư nợ còn lại nên đầu kỳ trả nhiều lãi. Chọn sai chỉ lệch số nợ gốc còn lại, không đổi số phải trả mỗi tháng.')
    + vnViSelect('vn_vn_wallet', 'Ví nhận tiền vay / trả nợ', editing)
    // 3 ô ít dùng gập vào "Thêm chi tiết" (mở sẵn khi sửa khoản đã có giá trị). Ô vẫn nằm trong DOM nên lưu đọc được bình thường.
    + '<details class="vn-chitiet"'+((editing && (nguoiCuaKhoan(d) || num(d.soTienTatToan) > 0)) ? ' open' : '')+'><summary>Thêm chi tiết <span class="mp-hint">(đối tượng, số tất toán dự kiến'+(editing ? '' : ', số kỳ đã trả')+')</span></summary>'
    + nguoiOHtml('vn_vn_nguoi', d)
    // số thực trả khi tất toán thường THẤP hơn tổng còn phải trả theo lịch (lãi các kỳ sau
    // không phải trả) -> nhập 1 lần ở đây, hộp thoại Tất toán + tab Mô phỏng lấy làm mặc định
    + vnF('Số tiền tất toán dự kiến <span class="mp-hint">(tùy chọn)</span>', '<input type="text" inputmode="numeric" autocomplete="off" class="money" id="vn_vn_tatToan" value="'+veSo(d.soTienTatToan)+'" placeholder="Bỏ trống = tự tính theo gốc còn lại">')
    // "Số kỳ đã trả" CHỈ có khi thêm mới (khoản vay cũ đã trả được mấy kỳ trước khi nhập vào app).
    // Khi SỬA thì không được có ô này: sửa số kỳ ở đây sẽ ghi đè lịch sử trả nợ thực tế
    // mà không sinh/xóa giao dịch tương ứng -> số dư lệch. Sửa lịch sử bằng "Hủy ghi nhận" ở lịch trả.
    + (editing ? '' : vnF('Số kỳ đã trả trước khi nhập vào đây', '<input type="number" id="vn_vn_daTraKy" value="" placeholder="0" min="0">'))
    + '</details>'
    + '<div class="vn-tom" id="vn_tom"></div>';
  return vnSheetKhung(editing ? 'Sửa khoản vay' : 'Thêm khoản vay', h, editing ? 'Lưu thay đổi' : 'Lưu khoản vay', 'vnSaveVayNo', 'vnCancelForm');
}

function choVayFormHtml(){
  var editing = state.vnFormId ? state.data.vayNo.choVay.find(function(x){ return x.id===state.vnFormId; }) : null;
  var d = editing || { ten:'', soTien:'', ngayChoVay: todayStr(), ngayDuKienThu:'' };
  var h = vnF('Tên / mô tả', '<input type="text" id="vn_cv_ten" value="'+esc(d.ten||'')+'" placeholder="VD: Cho Minh vay">')
    + nguoiOHtml('vn_cv_nguoi', d)
    + vnF('Số tiền cho vay', '<input type="text" inputmode="numeric" autocomplete="off" class="money" id="vn_cv_soTien" value="'+veSo(d.soTien)+'" placeholder="0">')
    + '<div class="vn-2">'
    + vnF('Ngày cho vay', '<input type="date" id="vn_cv_ngay" value="'+(d.ngayChoVay||todayStr())+'">')
    + vnF('Ngày dự kiến thu', '<input type="date" id="vn_cv_ngayThu" value="'+(d.ngayDuKienThu||'')+'">')
    + '</div>'
    + vnViSelect('vn_cv_wallet', 'Ví cho vay / nhận lại tiền', editing)
    + '<div class="vn-tom">Khi được trả lại, bấm "Tất toán" trên thẻ khoản này để ghi số tiền thu về.</div>';
  return vnSheetKhung(editing ? 'Sửa khoản cho vay' : 'Thêm khoản cho vay', h, 'Lưu khoản cho vay', 'vnSaveChoVay', 'vnCancelForm');
}

function vnSheetVe(){
  if (typeof document === 'undefined' || !document.body || !document.createElement) return;
  if (state.tab !== 'vayno' && state.vnFormKind){ state.vnFormKind = null; state.vnFormId = null; }
  var root = document.getElementById('vnSheetRoot');
  var khoa = state.vnFormKind ? state.vnFormKind + ':' + (state.vnFormId || '') : '';
  if (root && root.getAttribute('data-key') === khoa) return;
  if (root && root.parentNode) root.parentNode.removeChild(root);
  if (!khoa){
    if (!vnMoKhoaNen()) document.body.classList.remove('qa-mo');
    return;
  }
  root = document.createElement('div');
  root.id = 'vnSheetRoot';
  root.className = 'qa-back moi';
  root.setAttribute('data-key', khoa);
  root.innerHTML = state.vnFormKind === 'choVay' ? choVayFormHtml() : vayNoFormHtml();
  document.body.appendChild(root);
  document.body.classList.add('qa-mo');
  vnKhopKhungNhin();
  vnLocTruong();
  vnTomCapNhat();
  setTimeout(function(){ root.classList.remove('moi'); }, 400);
}

// ẩn/hiện các ô theo "Hình thức trả" (các ô ẩn vẫn giữ giá trị, handler lưu vẫn đọc được)
function vnLocTruong(){
  var root = document.getElementById('vnSheetRoot'), inp = document.getElementById('vn_vn_hinh');
  if (!root || !inp) return;
  [].forEach.call(root.querySelectorAll('[data-ht]'), function(el){
    el.hidden = (' ' + el.getAttribute('data-ht') + ' ').indexOf(' ' + inp.value + ' ') < 0;
  });
}
// khối xem trước ở cuối form vay: số trả mỗi tháng, tổng lãi, tháng trả xong
function vnDocFormVay(){
  var g = function(id){ var e = document.getElementById(id); return e ? e.value : ''; };
  var ngayVay = g('vn_vn_ngay') || todayStr(), nt = g('vn_vn_ngayTra');
  return { hinhThuc: g('vn_vn_hinh') || 'khong_lai', soTienGoc: numNonNeg(docSo(g('vn_vn_soTien'))), ngayVay: ngayVay,
    ngayTraHangThang: nt ? Math.min(31, Math.max(1, Math.round(numNonNeg(nt)))) : parseInt(ngayVay.slice(8,10),10),
    soThangVay: numNonNeg(g('vn_vn_soThang')), ngayDaoHan: g('vn_vn_daoHan'), laiSuatNam: numNonNeg(g('vn_vn_laiSuat')),
    soTienTraThang: numNonNeg(docSo(g('vn_vn_traThang'))), cachGoc: g('vn_vn_cachGoc') || 'deu',
    kyDauSo: Math.floor(numNonNeg(g('vn_vn_kyDauSo'))), kyDauTien: numNonNeg(docSo(g('vn_vn_kyDauTien'))) };
}
function vnTomCapNhat(){
  var tom = document.getElementById('vn_tom');
  if (!tom || !document.getElementById('vn_vn_hinh')) return;
  var o = vnDocFormVay();
  if (!(o.soTienGoc > 0)){ tom.textContent = 'Nhập số tiền vay để xem tính toán.'; return; }
  if (o.hinhThuc !== 'tra_1_lan' && !(o.soThangVay > 0)){ tom.textContent = 'Nhập kỳ hạn (số tháng) để xem tính toán.'; return; }
  var sch = tinhLichTraNo(o);
  if (!sch.length){ tom.textContent = ''; return; }
  var lai = 0;
  sch.forEach(function(r){ lai += num(r.lai); });
  if (o.hinhThuc === 'tra_1_lan'){
    tom.innerHTML = 'Trả 1 lần <b>'+fmt(Math.round(sch[0].tongTra))+'</b> vào '+ngayVN(sch[0].ngayTra)+(lai > 0.5 ? ' (gồm lãi <b>'+fmt(Math.round(lai))+'</b>)' : '')+'.';
    return;
  }
  if (o.hinhThuc === 'lai_goc_cuoi'){
    tom.innerHTML = (sch.length > 1 ? 'Mỗi tháng trả lãi ≈ <b>'+fmt(Math.round(sch[0].tongTra))+'</b>, ' : '') + 'kỳ cuối ('+vnMkDai(sch[sch.length-1].mk)+') trả thêm gốc: <b>'+fmt(Math.round(sch[sch.length-1].tongTra))+'</b>'
      + '<br>Tổng lãi ≈ <b>'+fmt(Math.round(lai))+'</b>';
    return;
  }
  var kd = kyDauKhac(o);
  if (kd){
    tom.innerHTML = kd.so+' tháng đầu trả <b>'+fmt(Math.round(kd.tien))+'</b>/tháng, '+(sch.length - kd.so)+' tháng sau trả ≈ <b>'+fmt(Math.round(kd.sau))+'</b>/tháng'
      + '<br>Trả xong '+vnMkDai(sch[sch.length-1].mk);
    return;
  }
  tom.innerHTML = (o.hinhThuc === 'goc_deu' ? 'Kỳ đầu trả ≈ <b>'+fmt(Math.round(sch[0].tongTra))+'</b>, giảm dần mỗi tháng' : 'Trả mỗi tháng ≈ <b>'+fmt(Math.round(sch[0].tongTra))+'</b>')
    + '<br>Tổng lãi ≈ <b>'+fmt(Math.round(lai))+'</b> · trả xong '+vnMkDai(sch[sch.length-1].mk)
    + (laiThucNam(o) != null ? '<br>Lãi suất thực ≈ <b>'+vnSoChuLai(laiThucNam(o))+'%/năm</b> (lãi ngầm mỗi tháng × 12)' : '');
}

function vnDlMo(cf){
  return new Promise(function(resolve){
    if (typeof document === 'undefined' || !document.body || !document.createElement || _modalDangMo){ resolve(null); return; }
    _modalDangMo = true;
    var back = document.createElement('div');
    back.id = 'vnDlRoot';
    back.className = 'qa-back moi';
    back.innerHTML = '<div class="qa-scrim" data-vn-x="1"></div>'
      + '<div class="qa-sheet vn-sheet" role="dialog" aria-modal="true" aria-label="'+esc(cf.tieuDe)+'"><div class="qa-grab"></div>'
      + '<div class="qa-head"><div><h3>'+esc(cf.tieuDe)+'</h3>'+(cf.phu ? '<div class="vn-sub">'+cf.phu+'</div>' : '')+'</div>'
      + '<button type="button" class="qa-x" data-vn-x="1" aria-label="Đóng">'+icon('x')+'</button></div>'
      + '<div class="qa-body">'+cf.body+'<div class="modal-err" id="vn_dl_err"></div></div>'
      + (cf.chiDong ? '' : '<div class="qa-foot vn-foot"><button type="button" class="btn secondary" data-vn-x="1">Hủy</button>'
      + '<button type="button" class="btn'+(cf.nguy ? ' danger' : '')+'" id="vn_dl_ok">'+esc(cf.nutOk || 'Xác nhận')+'</button></div>') + '</div>';
    document.body.appendChild(back);
    document.body.classList.add('qa-mo');
    vnKhopKhungNhin();
    setTimeout(function(){ back.classList.remove('moi'); }, 400);
    var xong = false;
    function dong(kq){
      if (xong) return;
      xong = true;
      document.removeEventListener('keydown', onKey, true);
      if (back.parentNode) back.parentNode.removeChild(back);
      _modalDangMo = false;
      if (!vnMoKhoaNen()) document.body.classList.remove('qa-mo');
      resolve(kq);
    }
    function onKey(ev){ if (ev.key === 'Escape'){ ev.preventDefault(); dong(null); } }
    function chot(){
      var r = cf.lay(back);
      if (r && r.loi){ var e = document.getElementById('vn_dl_err'); if (e) e.textContent = r.loi; return; }
      dong(r);
    }
    back.addEventListener('click', function(ev){
      var t = ev.target;
      if (t && t.closest && t.closest('[data-vn-x]')) dong(null);
      else if (t && t.closest && t.closest('#vn_dl_ok')) chot();
    });
    back.addEventListener('input', function(){ if (cf.khiNhap) cf.khiNhap(back); });
    back.addEventListener('change', function(){ if (cf.khiNhap) cf.khiNhap(back); });
    document.addEventListener('keydown', onKey, true);
    if (cf.khiNhap) cf.khiNhap(back);      // không tự focus ô nào: chạm ô nào mới nhập ô đó
  });
}
function vnDlTile(nhan, giaTri){
  return '<div class="vn-tile"><span>'+nhan+'</span><b>'+giaTri+'</b></div>';
}
function vnDlNgayVi(cu){
  return '<div class="vn-2">' + vnF('Ngày', '<input type="date" id="vn_dl_ngay" value="'+todayStr()+'">')
    + vnViSelect('vn_dl_vi', 'Ví', cu) + '</div>';
}
function vnDlViDoc(cu){
  var el = document.getElementById('vn_dl_vi');
  return (el && walletById(el.value)) ? el.value : ((cu && walletById(cu.walletId)) ? cu.walletId : viMacDinhId());
}

// khối "trả dư" của hộp thoại thu cho vay: ẩn sẵn, hiện khi số thực thu lớn hơn số còn phải thu; chọn danh mục thu cho phần dư
function vnDuDanhMucMacDinh(){
  var ds = qaCats('thu'), k = ds.filter(function(c){ return /khác/i.test(c.ten); })[0];
  return (k || ds[0] || {}).id || '';
}
function vnDuHtml(){
  var ds = qaCats('thu'), md = vnDuDanhMucMacDinh();
  return '<div id="vn_dl_du" hidden><div class="vn-hint" id="vn_dl_du_tx"></div>'
    + vnF('Danh mục thu cho phần dư', '<select id="vn_dl_du_cat">' + ds.map(function(c){
        return '<option value="' + esc(c.id) + '"' + (c.id === md ? ' selected' : '') + '>' + esc(c.ten) + '</option>'; }).join('') + '</select>') + '</div>';
}
function vnDuCapNhat(root, so, tong){
  var du = Math.round(so - tong), kn = root.querySelector('#vn_dl_du');
  if (kn) kn.hidden = !(du > 0);
  var tx = root.querySelector('#vn_dl_du_tx');
  if (tx) tx.textContent = 'Nhiều hơn số còn phải thu ' + fmt(Math.round(tong)) + '. Phần dư ' + fmt(Math.max(0, du)) + ' ghi thành 1 dòng thu riêng ở Sổ tay, cùng ngày và ví.';
}
// kiểm tra số thu so với số còn phải thu: trả { loi } hoặc { du: số dư (0 nếu không dư), duCat }
function vnDuDoc(root, so, tong){
  var du = Math.round(so - tong);
  if (!(du > 0)) return { du: 0 };
  var el = root.querySelector('#vn_dl_du_cat'), cat = el ? el.value : '';
  if (!cat) return { loi: 'Chưa có danh mục thu nào để ghi phần dư ' + fmt(du) + '. Thêm danh mục thu ở Cài đặt trước.' };
  return { du: du, duCat: cat };
}

/* ---- hoàn tác phần ở KHOẢN VAY của 1 ref (phần journal do nơi gọi tự xóa) ----
   Dùng khi xóa 1 ngày ở Sổ tay: tiền mất khỏi journal thì tiến độ trả nợ / đã thu
   của khoản vay cũng phải lùi lại, không thì 2 bên lệch nhau. */
function loanRevertRef(r){
  if (r.loai === 'traNo'){
    var l = (state.data.vayNo.vayNoPhaiTra||[]).find(function(x){ return x.id === r.loanId; });
    if (!l) return;
    // 1 kỳ giờ có thể có nhiều LẦN trả -> xóa đúng lần trả theo rid, chỉ fallback
    // về xóa cả kỳ với dữ liệu cũ (ref chưa có rid)
    if (r.rid) l.traNo = (l.traNo||[]).filter(function(x){ return x.rid !== r.rid; });
    else       l.traNo = (l.traNo||[]).filter(function(x){ return num(x.ky) !== num(r.ky); });
    if (!l.tatToan && soTienConLaiPhaiTra(l) > 0.01) l.trangThai = 'dang_vay';
  } else if (r.loai === 'tatToan'){
    var l2 = (state.data.vayNo.vayNoPhaiTra||[]).find(function(x){ return x.id === r.loanId; });
    if (!l2) return;
    delete l2.tatToan;
    l2.trangThai = soTienConLaiPhaiTra(l2) > 0.01 ? 'dang_vay' : 'da_tra_het';
  } else if (r.loai === 'thuHoiChoVay'){
    var c = (state.data.vayNo.choVay||[]).find(function(x){ return x.id === r.loanId; });
    if (!c) return;
    c.daThu = Math.max(0, num(c.daThu) - num(r.soTien));
    // đã tất toán (phần thiếu = xóa nợ) mà hoàn lại tiền thu thì phần xóa nợ không còn đúng số -> mở lại khoản,
    // còn phải thu tính lại = số cho vay − đã thu − các lần xóa nợ một phần
    c.tatToan = null;
    choVayCapNhatTrangThai(c);
  }
  // nhanTienVay / choVay là giao dịch GỐC sinh ra khoản vay -> không hoàn ở đây,
  // phải sửa/xóa chính khoản vay ở tab Vay - Nợ (xem chặn ở delDay của sotay.js)
}

/* ---- xóa khoản vay: báo rõ sẽ xóa những giao dịch nào, số dư đổi thế nào ---- */
function vnLoanRefs(loanId){
  var out = [];
  Object.keys(state.data.journal).forEach(function(date){
    (state.data.journal[date].refs || []).forEach(function(r){
      if (r.loanId === loanId) out.push({ date: date, loai: r.loai, soTien: num(r.soTien) });
    });
  });
  out.sort(function(a,b){ return a.date < b.date ? -1 : (a.date > b.date ? 1 : 0); });
  return out;
}
// trả về Promise<bool> -> nơi gọi phải await (bọc trong IIFE async, xem handleVayNoAction)
function vnConfirmDelete(loanId, nhan){
  var refs = vnLoanRefs(loanId);
  var msg = '';
  if (!refs.length){
    msg = 'Không có giao dịch nào ở Sổ tay gắn với khoản này.';
  } else {
    var delta = 0;
    msg = 'Sẽ XÓA LUÔN ' + refs.length + ' giao dịch mà khoản này đã sinh ra ở Sổ tay:\n';
    refs.forEach(function(r, i){
      var m = REF_MAP[r.loai];
      var laThu = !!(m && m.kind === 'thu');
      delta += laThu ? -r.soTien : r.soTien;
      if (i < 15) msg += '  • ' + r.date + ' · ' + (REF_LABEL[r.loai]||r.loai) + ' · ' + fmt(r.soTien) + (laThu ? ' (thu)' : ' (chi)') + '\n';
    });
    if (refs.length > 15) msg += '  … và ' + (refs.length - 15) + ' giao dịch nữa\n';
    var cur = balanceAt('9999-12-31');
    msg += '\nSố dư hiện tại: ' + fmt(Math.round(cur))
         + '\nSố dư sau khi xóa: ' + fmt(Math.round(cur + delta));
  }
  return xacNhan('Xóa ' + nhan + ' này?', msg, { nguyHiem:true, chuOk:'Xóa' });
}

/* ---- xử lý sự kiện của tab Vay-Nợ ---- */
// trả về true nếu đã xử lý (để app.js biết không cần thử module khác)
function handleVayNoAction(act, el){
  if (act === 'vnDonThu'){
    var dsLech = choVayLechThu();
    if (!dsLech.length){ renderVayNo(); return true; }
    var dong = [];
    dsLech.forEach(function(x){
      x.bo.forEach(function(b){ dong.push('• ' + x.c.ten + ': bỏ dòng "Thu hồi cho vay" ' + fmt(Math.round(num(b.ref.soTien))) + ' ngày ' + ngayVN(b.ngay) + ' (ghi trùng)'); });
      if (x.ghiThem) dong.push('• ' + x.c.ten + ': tính ' + fmt(Math.round(x.ghiThem)) + ' đã có ở Sổ tay là đã thu' + (conLaiPhaiThu(x.c) - x.ghiThem <= 0.01 ? ' (khoản đóng)' : ''));
    });
    (async function(){
      if (!await xacNhan('Dọn thu cho vay bị lệch?', dong.join('\n') + '\n\nSố dư ví giảm đúng bằng phần ghi trùng. Bấm Hoàn tác ở thông báo nếu muốn trả lại.', { chuOk: 'Dọn' })) return;
      var uDon = choVayDonThu(choVayLechThu());
      scheduleSave(); renderVayNo();
      toast('Đã dọn ' + uDon.khoan.length + ' khoản cho vay.', { giay: 7, hoanTac: function(){
        choVayDonThuHoanTac(uDon); scheduleSave(); renderVayNo(); toast('Đã hoàn tác dọn thu cho vay.');
      } });
    })();
    return true;
  }
  if (act === 'vnAddChoVay'){
    state.vnFormKind = 'choVay'; state.vnFormId = null; renderVayNo();
  } else if (act === 'vnAddVayNo'){
    state.vnFormKind = 'vayNoPhaiTra'; state.vnFormId = null; renderVayNo();
  } else if (act === 'vnCuonTo'){
    if (el.getAttribute('data-loai') === 'choVay' && chiaMoKhoan(el.getAttribute('data-id'))) renderVayNo();   // khoản chia hóa đơn: mở đúng người trước
    var dichVn = document.getElementById((el.getAttribute('data-loai') === 'choVay' ? 'vn-cv-' : 'vn-vn-') + el.getAttribute('data-id'));
    if (dichVn){
      if (dichVn.scrollIntoView) dichVn.scrollIntoView({ behavior:'smooth', block:'center' });
      dichVn.classList.remove('vn-flash');
      void dichVn.offsetWidth;                      // chạy lại hiệu ứng nếu bấm lần 2
      dichVn.classList.add('vn-flash');
      setTimeout(function(){ dichVn.classList.remove('vn-flash'); }, 2000);
    }
  } else if (act === 'vnChip'){
    var oChip = document.getElementById(el.getAttribute('data-f'));
    if (oChip) oChip.value = el.getAttribute('data-v');
    [].forEach.call(el.parentNode.querySelectorAll('.qa-chip'), function(b){ b.classList.toggle('on', b === el); });
    if (el.getAttribute('data-f') === 'vn_vn_hinh') vnLocTruong();
    vnTomCapNhat();
  } else if (act === 'vnTdMo'){
    var mkTd = el.getAttribute('data-mk');
    state.vnTdMo = state.vnTdMo === mkTd ? null : mkTd;
    renderVayNo();
  } else if (act === 'vnHorizon'){
    state.vnHorizon = parseInt(el.getAttribute('data-h'), 10) || 12;
    renderVayNo();
  } else if (act === 'vnXong'){
    state.vnXong = !state.vnXong;
    renderVayNo();
  } else if (act === 'vnXongCV'){
    state.vnXongCV = !state.vnXongCV;
    renderVayNo();
  } else if (act === 'vnLichAll'){
    var idLA = el.getAttribute('data-id');
    state.vnLichAll = state.vnLichAll || {};
    state.vnLichAll[idLA] = !state.vnLichAll[idLA];
    var yLA = window.scrollY;
    renderVayNo();
    window.scrollTo(0, yLA);
  } else if (act === 'vnCancelForm'){
    state.vnFormKind = null; state.vnFormId = null; renderVayNo();
  } else if (act === 'vnEditChoVay'){
    state.vnFormKind = 'choVay'; state.vnFormId = el.getAttribute('data-id'); renderVayNo();
  } else if (act === 'vnEditVayNo'){
    state.vnFormKind = 'vayNoPhaiTra'; state.vnFormId = el.getAttribute('data-id'); renderVayNo();
  } else if (act === 'vnSaveChoVay'){
    var tenCV = document.getElementById('vn_cv_ten').value.trim();
    if (!tenCV){ toast('Nhập tên khoản cho vay.', { loai:'warn' }); return true; }
    var cvCu = state.vnFormId ? state.data.vayNo.choVay.find(function(x){ return x.id===state.vnFormId; }) : null;
    var objCV = {
      walletId: vnViTuForm('vn_cv_wallet', cvCu),
      ten: tenCV,
      nguoi: nguoiDocO('vn_cv_nguoi'),
      soTien: numNonNeg(docSo(document.getElementById('vn_cv_soTien').value)),
      ngayChoVay: document.getElementById('vn_cv_ngay').value || todayStr(),
      ngayDuKienThu: document.getElementById('vn_cv_ngayThu').value || ''
    };
    // ngày dự kiến thu không được trước ngày cho vay
    if (objCV.ngayDuKienThu && objCV.ngayDuKienThu < objCV.ngayChoVay){
      toast('Ngày dự kiến thu ('+objCV.ngayDuKienThu+') không được trước ngày cho vay ('+objCV.ngayChoVay+').', { loai:'err' });
      return true;
    }
    var luuCV = function(){
      var cvId;
      if (state.vnFormId){
        var oldCV = state.data.vayNo.choVay.find(function(x){ return x.id===state.vnFormId; });
        Object.assign(oldCV, objCV);
        choVayCapNhatTrangThai(oldCV);   // đổi số cho vay thì đủ/thiếu thay đổi theo
        cvId = oldCV.id;
      } else {
        objCV.id = 'cv_' + slugify(tenCV) + '_' + Date.now().toString(36);
        objCV.daThu = 0;
        objCV.trangThai = 'dang_cho';
        state.data.vayNo.choVay.push(objCV);
        cvId = objCV.id;
      }
      // Cho vay = tiền RA khỏi ví -> phải ghi chi, đối xứng với "Nhận tiền vay".
      // upsert: sửa số/ngày thì giao dịch cũ bị xóa rồi ghi lại, không cộng dồn.
      if (objCV.soTien > 0){
        journalUpsertRef(objCV.ngayChoVay, cvId, 'choVay', objCV.soTien, 'Cho vay: ' + objCV.ten);
      } else {
        journalRemoveRefs(cvId, 'choVay', null);
      }
      state.vnFormKind = null; state.vnFormId = null;
      scheduleSave(); renderVayNo();
      toast('Đã lưu khoản cho vay "'+tenCV+'".');
    };
    var nhacSua = cvCu ? canhBaoSuaChoVay(cvCu, objCV.soTien) : '';
    if (nhacSua){
      (async function(){
        if (!await xacNhan('Sửa số cho vay của "' + cvCu.ten + '"?', nhacSua, { chuOk: 'Vẫn sửa' })) return;
        luuCV();
      })();
    } else luuCV();
  } else if (act === 'vnSaveVayNo'){
    var tenVN = document.getElementById('vn_vn_ten').value.trim();
    if (!tenVN){ toast('Nhập tên khoản vay.', { loai:'warn' }); return true; }
    var hinh = document.getElementById('vn_vn_hinh').value;
    var ngayVayVN = document.getElementById('vn_vn_ngay').value || todayStr();
    // "Ngày trả hàng tháng" là ô nhập tay riêng (chỉ số 1-31), tách biệt với ngày vay;
    // bỏ trống thì tạm lấy theo ngày-trong-tháng của ngày vay cho tiện
    var ngayTraInputVN = document.getElementById('vn_vn_ngayTra').value;
    var ngayTraHangThangVN = ngayTraInputVN
      ? Math.min(31, Math.max(1, Math.round(numNonNeg(ngayTraInputVN))))
      : parseInt(ngayVayVN.slice(8,10),10);
    var objVN = {
      ten: tenVN,
      nguoi: nguoiDocO('vn_vn_nguoi'),
      loaiVay: document.getElementById('vn_vn_loai').value,
      hinhThuc: hinh,
      soTienGoc: numNonNeg(docSo(document.getElementById('vn_vn_soTien').value)),
      ngayVay: ngayVayVN,
      ngayTraHangThang: ngayTraHangThangVN,
      soThangVay: numNonNeg(document.getElementById('vn_vn_soThang').value),
      ngayDaoHan: document.getElementById('vn_vn_daoHan').value || '',
      laiSuatNam: numNonNeg(document.getElementById('vn_vn_laiSuat').value),
      soTienTraThang: numNonNeg(docSo(document.getElementById('vn_vn_traThang').value)),
      walletId: vnViTuForm('vn_vn_wallet', state.vnFormId ? state.data.vayNo.vayNoPhaiTra.find(function(x){ return x.id===state.vnFormId; }) : null),
      soTienTatToan: numNonNeg(docSo(document.getElementById('vn_vn_tatToan').value))
    };
    var cgEl = document.getElementById('vn_vn_cachGoc');
    objVN.cachGoc = (hinh === 'tra_co_dinh' && cgEl && cgEl.value === 'giam') ? 'giam' : '';
    var kdSoEl = document.getElementById('vn_vn_kyDauSo'), kdTienEl = document.getElementById('vn_vn_kyDauTien');
    objVN.kyDauSo = (hinh === 'khong_lai' && kdSoEl) ? Math.floor(numNonNeg(kdSoEl.value)) : 0;
    objVN.kyDauTien = (hinh === 'khong_lai' && kdTienEl) ? numNonNeg(docSo(kdTienEl.value)) : 0;
    if (objVN.kyDauSo > 0 || objVN.kyDauTien > 0){
      if (!(objVN.kyDauSo > 0) || !(objVN.kyDauTien > 0)){ toast('Nhập đủ cả số tháng đầu và số tiền trả mỗi tháng đó, hoặc bỏ trống cả hai nếu tháng nào cũng trả như nhau.', { loai:'warn' }); return true; }
      if (objVN.kyDauSo >= objVN.soThangVay){ toast('Số tháng đầu phải ít hơn kỳ hạn (' + objVN.soThangVay + ' tháng).', { loai:'warn' }); return true; }
      if (objVN.kyDauSo * objVN.kyDauTien >= objVN.soTienGoc){
        toast(objVN.kyDauSo + ' tháng đầu × ' + fmt(objVN.kyDauTien) + ' = ' + fmt(objVN.kyDauSo * objVN.kyDauTien) + ', không còn nợ cho các tháng sau. Kiểm tra lại số tiền hoặc số kỳ.', { loai:'warn' }); return true;
      }
    }
    if (hinh === 'tra_1_lan' && !objVN.ngayDaoHan && !objVN.soThangVay){
      toast('Nhập ngày đáo hạn hoặc kỳ hạn (số tháng) cho khoản vay trả 1 lần.', { loai:'warn' }); return true;
    }
    if (hinh !== 'tra_1_lan' && !objVN.soThangVay){
      toast('Nhập kỳ hạn (số tháng) trả.', { loai:'warn' }); return true;
    }
    if (hinh === 'tra_co_dinh'){
      if (!objVN.soTienTraThang){ toast('Nhập số tiền trả mỗi tháng.', { loai:'warn' }); return true; }
      if (objVN.soTienTraThang * objVN.soThangVay < objVN.soTienGoc - 0.5){
        toast('Trả ' + fmt(objVN.soTienTraThang) + ' × ' + objVN.soThangVay + ' tháng = ' + fmt(objVN.soTienTraThang * objVN.soThangVay)
          + ', ít hơn số tiền vay ' + fmt(objVN.soTienGoc) + '. Kiểm tra lại số tiền hoặc số tháng.', { loai:'warn' }); return true;
      }
    }
    var vnTarget = state.vnFormId
      ? state.data.vayNo.vayNoPhaiTra.find(function(x){ return x.id===state.vnFormId; })
      : null;
    var schVN = tinhLichTraNo(objVN);

    /* Nhánh SỬA có thể phải hỏi (kỳ hạn rút ngắn làm mồ côi kỳ đã trả), hộp thoại
       mới trả Promise -> tách thành closure để gọi được sau khi Đạt trả lời.
       KHÔNG biến handleVayNoAction thành async: dispatcher đọc kết quả đồng bộ. */
    function vnKetThuc(){
      state.vnFormKind = null; state.vnFormId = null;
      scheduleSave(); renderVayNo();
      toast('Đã lưu khoản vay "'+tenVN+'".');
    }
    function vnApDungSua(){
      Object.assign(vnTarget, objVN);
      if (orphanVN.length){
        orphanVN.forEach(function(r){ journalRemoveRefs(vnTarget.id, 'traNo', r.ky); });
        vnTarget.traNo = (vnTarget.traNo||[]).filter(function(r){ return num(r.ky) < schVN.length; });
      }
      if (soTienConLaiPhaiTra(vnTarget) <= 0.01 && schVN.length) vnTarget.trangThai = 'da_tra_het';
      else if (!vnTarget.tatToan) vnTarget.trangThai = 'dang_vay';
      // sửa gốc/ngày vay -> cập nhật luôn giao dịch "Nhận tiền vay" đã sinh ra trước đó
      if (vnTarget.soTienGoc > 0){
        journalUpsertRef(vnTarget.ngayVay, vnTarget.id, 'nhanTienVay', vnTarget.soTienGoc, 'Nhận tiền vay: ' + vnTarget.ten);
      } else {
        journalRemoveRefs(vnTarget.id, 'nhanTienVay', null);
      }
      vnKetThuc();
    }
    var orphanVN = [];
    if (vnTarget){
      // kỳ hạn bị rút ngắn -> các kỳ đã ghi nhận vượt ngoài lịch mới là vô nghĩa,
      // phải hoàn lại giao dịch Sổ tay của chúng, không được để lại ref mồ côi.
      // Kiểm tra TRƯỚC Object.assign: bấm Hủy mà khoản vay đã bị ghi đè dở dang
      // thì dữ liệu sai âm thầm (lỗi của bản cũ).
      orphanVN = (vnTarget.traNo||[]).filter(function(r){ return num(r.ky) >= schVN.length; });
      if (orphanVN.length){
        (async function(){
          if (!await xacNhan('Kỳ hạn mới ngắn hơn số kỳ đã ghi nhận',
                'Lịch mới chỉ còn '+schVN.length+' kỳ, nhưng đang có '+orphanVN.length
                + ' kỳ đã ghi nhận trả nằm ngoài lịch mới.\n\n'
                + 'Tiếp tục sẽ HỦY ghi nhận các kỳ đó và hoàn lại giao dịch tương ứng ở Sổ tay.',
                { nguyHiem:true, chuOk:'Tiếp tục' })) return;
          vnApDungSua();
        })();
        return true;
      }
      vnApDungSua();
      return true;
    } else {
      objVN.id = 'vn_' + slugify(tenVN) + '_' + Date.now().toString(36);
      objVN.trangThai = 'dang_vay';
      // số kỳ đã trả TRƯỚC khi nhập vào app: dựng sẵn traNo[] theo đúng lịch,
      // gắn truocKhiDungApp để không sinh giao dịch Sổ tay (tiền đã đi từ trước)
      var daTraKyInput = Math.max(0, Math.floor(numNonNeg(document.getElementById('vn_vn_daTraKy').value)));
      daTraKyInput = Math.min(daTraKyInput, schVN.length);
      objVN.traNo = [];
      for (var iDK=0; iDK<daTraKyInput; iDK++){
        // dongKy + rid đặt ngay (normalizeData chỉ bù khi tải lại): thiếu thì tới lúc tải lại
        // các kỳ này hiện là "trả dở" và tiến độ báo 0 kỳ
        objVN.traNo.push({ rid: 'r' + iDK + '_' + iDK + '_' + objVN.ngayVay, ky: iDK, mk: schVN[iDK].mk, soTien: schVN[iDK].tongTra, ngay: objVN.ngayVay, dongKy: true, truocKhiDungApp: true });
      }
      if (daTraKyInput >= schVN.length && schVN.length) objVN.trangThai = 'da_tra_het';
      state.data.vayNo.vayNoPhaiTra.push(objVN);
      if (objVN.soTienGoc > 0){
        journalUpsertRef(objVN.ngayVay || todayStr(), objVN.id, 'nhanTienVay', objVN.soTienGoc, 'Nhận tiền vay: ' + objVN.ten);
      }
    }
    vnKetThuc();
  } else if (act === 'vnDelChoVay'){
    var idDC = el.getAttribute('data-id');
    (async function(){
      if (!await vnConfirmDelete(idDC, 'khoản cho vay')) return;
      journalRemoveLoanRefs(idDC);
      state.data.vayNo.choVay = state.data.vayNo.choVay.filter(function(x){ return x.id!==idDC; });
      scheduleSave(); renderVayNo();
      toast('Đã xóa khoản cho vay.');
    })();
  } else if (act === 'vnDelVayNo'){
    var idDV = el.getAttribute('data-id');
    (async function(){
      if (!await vnConfirmDelete(idDV, 'khoản vay')) return;
      journalRemoveLoanRefs(idDV);
      state.data.vayNo.vayNoPhaiTra = state.data.vayNo.vayNoPhaiTra.filter(function(x){ return x.id!==idDV; });
      scheduleSave(); renderVayNo();
      toast('Đã xóa khoản vay.');
    })();
  } else if (act === 'vnToggleDetail'){
    var idTD = el.getAttribute('data-id');
    state.vnDetailId = (state.vnDetailId === idTD) ? null : idTD;
    var yTD = window.scrollY;
    renderVayNo();
    window.scrollTo(0, yTD); // render lại innerHTML có thể làm trang nhảy; giữ nguyên vị trí đang xem
  } else if (act === 'vnTatToanChoVay'){
    // TẤT TOÁN cho vay = ghi số tiền THỰC THU: sinh giao dịch thu "Thu hồi cho vay" ở Sổ tay (có ref gắn khoản).
    // Thu thiếu thì chọn: thu một phần (khoản vẫn mở) hoặc tất toán (phần thiếu = xóa nợ, đóng khoản).
    var idTCV = el.getAttribute('data-id');
    var cvT = state.data.vayNo.choVay.find(function(x){ return x.id===idTCV; });
    if (!cvT) return true;
    var conT = conLaiPhaiThu(cvT);
    if (conT <= 0) return true;
    var soMd = num(el.getAttribute('data-so'));           // vào từ thông báo QR: điền sẵn số đã xin
    if (!(soMd > 0 && soMd <= conT)) soMd = conT;
    (async function(){
      var capNhat = function(root){
        var so = numNonNeg(docSo(root.querySelector('#vn_dl_so').value));
        var thieu = so > 0 && so < conT - 1;
        var kn = root.querySelector('#vn_dl_kieu');
        if (kn) kn.hidden = !thieu;
        var tx = root.querySelector('#vn_dl_thieu');
        if (tx) tx.textContent = 'Ít hơn số còn phải thu ' + fmt(Math.round(conT)) + '. Phần thiếu ' + fmt(Math.round(Math.max(0, conT - so))) + ' sẽ:';
        vnDuCapNhat(root, so, conT);
      };
      var kq = await vnDlMo({
        tieuDe: 'Tất toán · ' + cvT.ten,
        phu: cvT.ngayDuKienThu ? 'Dự kiến thu ' + ngayVN(cvT.ngayDuKienThu) : '',
        nutOk: 'Ghi thu tiền',
        body: vnDlTile('Còn phải thu', fmt(Math.round(conT)))
          + vnF('Số tiền thực thu', '<input type="text" inputmode="numeric" autocomplete="off" class="money" id="vn_dl_so" value="' + veSo(Math.round(soMd)) + '" placeholder="0">')
          + '<div id="vn_dl_kieu" hidden><div class="vn-hint" id="vn_dl_thieu"></div>'
          + '<label class="vn-opt"><input type="radio" name="vn_dl_k" value="no" checked><span><b>Thu một phần, sẽ thu tiếp</b><br><small>Khoản vẫn mở, phần thiếu vẫn là tiền phải thu.</small></span></label>'
          + '<label class="vn-opt"><input type="radio" name="vn_dl_k" value="xong"><span><b>Tất toán, phần thiếu xóa nợ</b><br><small>Khoản đóng; phần thiếu coi như không đòi được (không ghi giao dịch).</small></span></label></div>'
          + vnDuHtml()
          + vnDlNgayVi(cvT)
          + '<div class="vn-tom">Ghi một giao dịch thu "Thu hồi cho vay" vào Sổ tay đúng ngày và ví đã chọn.</div>',
        khiNhap: capNhat,
        lay: function(root){
          var so = numNonNeg(docSo(root.querySelector('#vn_dl_so').value));
          if (!(so > 0)) return { loi: 'Nhập số lớn hơn 0.' };
          var du = vnDuDoc(root, so, conT);
          if (du.loi) return du;
          var ngay = root.querySelector('#vn_dl_ngay').value;
          if (!ngay) return { loi: 'Chọn ngày thu.' };
          if (cvT.ngayChoVay && ngay < cvT.ngayChoVay) return { loi: 'Ngày thu không được trước ngày cho vay (' + ngayVN(cvT.ngayChoVay) + ').' };
          var xong = root.querySelector('input[name=vn_dl_k]:checked');
          return { so: Math.min(so, conT), du: du.du, duCat: du.duCat, ngay: ngay, viId: vnDlViDoc(cvT), tatToan: so < conT - 1 && !!xong && xong.value === 'xong' };
        }
      });
      if (!kq) return;
      if (kq.tatToan && !await xacNhan('Tất toán, bỏ phần thiếu ' + fmt(Math.round(conT - kq.so)) + '?',
            'Ghi thu ' + fmt(Math.round(kq.so)) + ' vào Sổ tay. Phần thiếu ' + fmt(Math.round(conT - kq.so)) + ' coi như KHÔNG ĐÒI ĐƯỢC: khoản đóng và chuyển vào mục "Đã xong", không ghi giao dịch nào cho phần thiếu.\n\n'
            + 'Nếu còn muốn thu tiếp thì bấm Hủy rồi chọn "Thu một phần". Đổi ý sau này vẫn được: "Hủy xóa nợ" trên thẻ khoản.',
            { nguyHiem: true, chuOk: 'Tất toán' })) return;
      if (kq.ngay > todayStr() && !await xacNhan('Ngày thu ở tương lai',
            'Giao dịch thu được ghi vào ngày ' + ngayVN(kq.ngay) + ', nên số dư hiện tại chưa tính khoản này cho tới ngày đó, trong khi khoản cho vay đã tính là đã thu.',
            { chuOk: 'Vẫn ghi', chuHuy: 'Quay lại' })) return;
      // dữ liệu có thể vừa nạp lại từ Drive lúc mở hộp thoại: ghi vào đúng khoản trong state.data hiện tại
      cvT = state.data.vayNo.choVay.find(function(x){ return x.id===idTCV; });
      if (!cvT){ toast('Dữ liệu vừa được đồng bộ lại, khoản này không còn.', { loai: 'warn' }); renderVayNo(); return; }
      var thieuT = choVayGhiThu(cvT, kq.so, kq.ngay, kq.viId, kq.tatToan);
      var duT = kq.du > 0 ? choVayGhiDu(kq.ngay, kq.du, kq.viId, kq.duCat, 'Trả dư: ' + cvT.ten) : null;
      qrXacNhanXong();
      scheduleSave(); renderVayNo();
      toast('Đã ghi thu ' + fmt(Math.round(kq.so)) + ' từ khoản "' + cvT.ten + '".' + (kq.tatToan && thieuT > 0.01 ? ' Phần thiếu ' + fmt(Math.round(thieuT)) + ' đã xóa nợ.' : '')
        + (duT ? ' Phần dư ' + fmt(kq.du) + ' ghi thu riêng ở Sổ tay.' : ''));
    })();
  } else if (act === 'vnDoiNgayThu'){
    // ĐỔI NGÀY THU của khoản cho vay đã xong: dời dòng "Thu hồi cho vay" (lần thu cuối) sang ngày khác ở Sổ tay.
    var idDN = el.getAttribute('data-id');
    var cvDN = state.data.vayNo.choVay.find(function(x){ return x.id===idDN; });
    var tDN = cvDN ? choVayThuCuoi(cvDN.id) : null;
    if (!cvDN || !tDN) return true;
    (async function(){
      var kq = await vnDlMo({
        tieuDe: 'Đổi ngày thu · ' + cvDN.ten,
        phu: 'Lần thu cuối ' + fmt(Math.round(num(tDN.ref.soTien))) + ' đang ghi ngày ' + ngayVN(tDN.ngay),
        nutOk: 'Lưu ngày',
        body: vnF('Ngày thu', '<input type="date" id="vn_dl_ngay" value="' + tDN.ngay + '">')
          + '<div class="vn-tom">Giao dịch "Thu hồi cho vay" ở Sổ tay chuyển sang ngày này; số tiền và ví giữ nguyên. Bảng theo dõi tự xếp lại đúng tháng.</div>',
        lay: function(root){
          var ngay = root.querySelector('#vn_dl_ngay').value;
          if (!ngay) return { loi: 'Chọn ngày thu.' };
          if (cvDN.ngayChoVay && ngay < cvDN.ngayChoVay) return { loi: 'Ngày thu không được trước ngày cho vay (' + ngayVN(cvDN.ngayChoVay) + ').' };
          return { ngay: ngay };
        }
      });
      if (!kq || kq.ngay === tDN.ngay) return;
      if (kq.ngay > todayStr() && !await xacNhan('Ngày thu ở tương lai',
            'Giao dịch thu được ghi vào ngày ' + ngayVN(kq.ngay) + ', nên số dư hiện tại chưa tính khoản này cho tới ngày đó.',
            { chuOk: 'Vẫn đổi', chuHuy: 'Quay lại' })) return;
      if (choVayDoiNgayThu(cvDN, kq.ngay)){
        scheduleSave(); renderVayNo();
        toast('Đã đổi ngày thu của "' + cvDN.ten + '" sang ' + ngayVN(kq.ngay) + '.');
      }
    })();
  } else if (act === 'vnXoaNoChoVay'){
    // XÓA NỢ cho vay = bỏ phần không đòi được. Xóa HẾT phần còn lại -> đóng khoản (tatToan);
    // xóa MỘT PHẦN -> ghi vào daBo, khoản vẫn mở để thu tiếp. KHÔNG sinh giao dịch nào ở Sổ tay:
    // tiền chi đã ghi đủ lúc cho vay, tiền thu chỉ ghi phần thực nhận -> số dư vốn đã đúng,
    // ghi thêm là đếm 2 lần.
    var idTTCV = el.getAttribute('data-id');
    var cvTT = state.data.vayNo.choVay.find(function(x){ return x.id===idTTCV; });
    if (!cvTT) return true;
    var boTT = conLaiPhaiThu(cvTT);
    if (boTT <= 0) return true;
    (async function(){
      var soBo = await hoiSo('Xóa nợ bao nhiêu của khoản "'+cvTT.ten+'"?',
        'Còn phải thu '+fmt(Math.round(boTT))+'. Nhập đúng số này để xóa nợ cả khoản (khoản đóng); nhập ít hơn thì chỉ xóa phần đó, khoản vẫn mở để thu tiếp. Không ghi giao dịch nào ở Sổ tay.',
        'Số tiền xóa nợ', Math.round(boTT));
      if (soBo == null) return;
      var loaiBo = loaiBoChoVay(cvTT, soBo);
      if (loaiBo === 'qua-so'){ toast('Số tiền xóa nợ không được lớn hơn phần còn phải thu ('+fmt(Math.round(boTT))+').'); return; }
      if (loaiBo === 'mot-phan'){
        choVayBoMotPhan(cvTT, soBo);
        scheduleSave(); renderVayNo();
        toast('Đã xóa nợ '+fmt(Math.round(soBo))+' của khoản "'+cvTT.ten+'", còn phải thu '+fmt(Math.round(conLaiPhaiThu(cvTT)))+'.');
        return;
      }
      if (!await xacNhan('Xóa nợ khoản cho vay "'+cvTT.ten+'"?',
            'Còn phải thu '+fmt(Math.round(boTT))+' sẽ coi như KHÔNG ĐÒI ĐƯỢC và bỏ qua.\n\n'
            + 'Không có giao dịch nào được ghi ở Sổ tay (số dư đã đúng từ trước).',
            { nguyHiem:true, chuOk:'Xóa nợ' })) return;
      cvTT.tatToan = { soTien: boTT, ngay: todayStr() };
      cvTT.trangThai = 'da_thu_du';
      scheduleSave(); renderVayNo();
      toast('Đã xóa nợ khoản cho vay "'+cvTT.ten+'".');
    })();
  } else if (act === 'vnHoanBoChoVay'){
    var idHB = el.getAttribute('data-id');
    var cvHB = state.data.vayNo.choVay.find(function(x){ return x.id===idHB; });
    if (!cvHB || cvHB.tatToan || !(cvHB.daBo || []).length) return true;
    (async function(){
      var cuoi = cvHB.daBo[cvHB.daBo.length - 1];
      if (!await xacNhan('Hoàn lại lần xóa nợ ' + fmt(Math.round(num(cuoi.soTien))) + '?',
            'Lần xóa nợ gần nhất' + (cuoi.ngay ? ' (' + ngayVN(cuoi.ngay) + ')' : '') + ' bị bỏ: số còn phải thu của "' + cvHB.ten + '" tăng thêm ' + fmt(Math.round(num(cuoi.soTien)))
            + (choVayDaXong(cvHB) ? ', và khoản đang ở mục "Đã xong" sẽ mở lại' : '') + '. Không ghi hay xóa giao dịch nào ở Sổ tay.',
            { chuOk: 'Hoàn lại' })) return;
      var lanBo = choVayHoanBo(cvHB);
      if (!lanBo) return;
      scheduleSave(); renderVayNo();
      toast('Đã hoàn lại '+fmt(Math.round(num(lanBo.soTien)))+' đã xóa nợ.');
    })();
  } else if (act === 'vnHuyTatToanChoVay'){
    var idHTT = el.getAttribute('data-id');
    var cvHTT = state.data.vayNo.choVay.find(function(x){ return x.id===idHTT; });
    if (!cvHTT || !cvHTT.tatToan) return true;
    (async function(){
      var conSau = Math.max(0, num(cvHTT.soTien) - num(cvHTT.daThu) - tongDaBo(cvHTT));
      if (!await xacNhan('Hủy xóa nợ khoản "' + cvHTT.ten + '"?',
            'Phần đã xóa nợ ' + fmt(Math.round(num(cvHTT.tatToan.soTien))) + ' không còn bị bỏ qua: khoản mở lại ở danh sách chính, còn phải thu ' + fmt(Math.round(conSau)) + '. Không ghi hay xóa giao dịch nào ở Sổ tay.',
            { chuOk: 'Hủy xóa nợ' })) return;
      choVayHuyXoaNo(cvHTT);
      scheduleSave(); renderVayNo();
      toast('Đã hủy xóa nợ, còn phải thu ' + fmt(Math.round(conLaiPhaiThu(cvHTT))) + '.');
    })();
  } else if (act === 'vnGhiNhanTra'){
    var idGTr = el.getAttribute('data-id');
    var vnItem = state.data.vayNo.vayNoPhaiTra.find(function(x){ return x.id===idGTr; });
    if (!vnItem) return true;
    var kyGTr = parseInt(el.getAttribute('data-ky'), 10);
    var mkGTr = el.getAttribute('data-mk');
    if (isNaN(kyGTr) || kyDaDong(vnItem, kyGTr)) return true;
    var schGTr = tinhLichTraNo(vnItem);
    if (!schGTr[kyGTr]) return true;
    var canKy = num(schGTr[kyGTr].tongTra);
    var daKy = soTienTraKy(vnItem, kyGTr);
    var conThieu = Math.max(0, canKy - daKy);
    (async function(){
      var thieuPhanTram = function(root){
        var so = numNonNeg(docSo(root.querySelector('#vn_dl_so').value));
        var thieu = so > 0 && so < conThieu - 1;
        var kn = root.querySelector('#vn_dl_kieu');
        if (kn) kn.hidden = !thieu;
        var tx = root.querySelector('#vn_dl_thieu');
        if (tx) tx.textContent = 'Ít hơn số phải trả ' + fmt(Math.round(conThieu)) + '. Kỳ này sẽ:';
        var xong = root.querySelector('input[name=vn_dl_k]:checked');
        var ok = root.querySelector('#vn_dl_ok');
        if (ok) ok.textContent = (thieu && xong && xong.value === 'no') ? 'Lưu, trả một phần' : 'Ghi nhận';
      };
      var kq = await vnDlMo({
        tieuDe: 'Ghi nhận đã trả · Kỳ ' + (kyGTr+1),
        phu: esc(vnItem.ten) + ' · hạn ' + ngayVN(schGTr[kyGTr].ngayTra),
        nutOk: 'Ghi nhận',
        body: vnDlTile(daKy > 0 ? 'Còn phải trả kỳ này' : 'Số tiền kỳ này', fmt(Math.round(conThieu)))
          + (daKy > 0 ? '<div class="vn-hint">Theo lịch ' + fmt(Math.round(canKy)) + ' · đã trả ' + fmt(Math.round(daKy)) + '</div>' : '')
          + vnF('Số tiền đã trả', '<input type="text" inputmode="numeric" autocomplete="off" class="money" id="vn_dl_so" value="' + veSo(Math.round(conThieu)) + '" placeholder="0">')
          + '<div id="vn_dl_kieu" hidden><div class="vn-hint" id="vn_dl_thieu"></div>'
          + '<label class="vn-opt"><input type="radio" name="vn_dl_k" value="no" checked><span><b>Trả một phần, sẽ trả tiếp</b><br><small>Kỳ vẫn mở, phần thiếu vẫn nằm trong dư nợ. Lần sau bấm "Trả tiếp".</small></span></label>'
          + '<label class="vn-opt"><input type="radio" name="vn_dl_k" value="xong"><span><b>Đóng kỳ</b><br><small>Kỳ ghi "xong kỳ (thiếu …)", chênh lệch bỏ qua, chuyển sang kỳ sau.</small></span></label></div>'
          + vnDlNgayVi(vnItem),
        khiNhap: thieuPhanTram,
        lay: function(root){
          var so = numNonNeg(docSo(root.querySelector('#vn_dl_so').value));
          if (!(so > 0)) return { loi: 'Nhập số lớn hơn 0.' };
          var ngay = root.querySelector('#vn_dl_ngay').value;
          if (!ngay) return { loi: 'Chọn ngày trả.' };
          var xong = root.querySelector('input[name=vn_dl_k]:checked');
          // trả đủ -> xong kỳ; trả thiếu mà không chọn "Đóng kỳ" -> kỳ còn nợ tiếp (hướng an toàn)
          return { so: so, ngay: ngay, viId: vnDlViDoc(vnItem),
                   dongKy: !(so < conThieu - 1) || (xong && xong.value === 'xong') };
        }
      });
      if (!kq) return;
      var ridG = 'r' + kyGTr + '_' + Date.now().toString(36);
      vnItem.traNo = vnItem.traNo || [];
      vnItem.traNo.push({ rid: ridG, ky: kyGTr, mk: mkGTr, soTien: kq.so, ngay: kq.ngay, dongKy: kq.dongKy });
      journalAddRef(kq.ngay, vnItem.id, 'traNo', kq.so, 'Trả nợ: '+vnItem.ten+' (kỳ '+(kyGTr+1)+')', { ky: kyGTr, rid: ridG, walletId: kq.viId });
      if (soTienConLaiPhaiTra(vnItem) <= 0.01) vnItem.trangThai = 'da_tra_het';
      scheduleSave(); renderVayNo();
      toast('Đã ghi nhận trả '+fmt(Math.round(kq.so))+' cho kỳ '+(kyGTr+1)+'.');
    })();
  } else if (act === 'vnDongKy' || act === 'vnMoLaiKy'){
    // chỉ bật/tắt cờ "xong kỳ", KHÔNG đụng vào tiền đã trả lẫn giao dịch Sổ tay
    var idDK = el.getAttribute('data-id');
    var vnDK = state.data.vayNo.vayNoPhaiTra.find(function(x){ return x.id===idDK; });
    if (!vnDK) return true;
    var kyDK = parseInt(el.getAttribute('data-ky'), 10);
    var recsDK = isNaN(kyDK) ? [] : kyRecords(vnDK, kyDK);
    if (!recsDK.length) return true;
    if (act === 'vnDongKy'){
      var thieuDK = conThieuKy(vnDK, kyDK);
      (async function(){
        if (!await xacNhan('Đóng kỳ '+(kyDK+1)+' dù còn thiếu '+fmt(Math.round(thieuDK))+'?',
              'Phần thiếu sẽ chuyển sang mục chênh lệch, không còn tính vào dư nợ.',
              { chuOk:'Đóng kỳ' })) return;
        recsDK[recsDK.length-1].dongKy = true;
        if (soTienConLaiPhaiTra(vnDK) <= 0.01) vnDK.trangThai = 'da_tra_het';
        scheduleSave(); renderVayNo();
        toast('Đã đóng kỳ '+(kyDK+1)+'.');
      })();
      return true;
    }
    recsDK.forEach(function(r){ r.dongKy = false; });
    if (!vnDK.tatToan && soTienConLaiPhaiTra(vnDK) > 0.01) vnDK.trangThai = 'dang_vay';
    scheduleSave(); renderVayNo();
    toast('Đã mở lại kỳ '+(kyDK+1)+'.');
  } else if (act === 'vnHuyGhiNhanTra'){
    var idHuy = el.getAttribute('data-id');
    var vnHuy = state.data.vayNo.vayNoPhaiTra.find(function(x){ return x.id===idHuy; });
    if (!vnHuy) return true;
    var kyHuy = parseInt(el.getAttribute('data-ky'), 10);
    if (isNaN(kyHuy) || !kyDaGhiNhan(vnHuy, kyHuy)) return true;
    var recsHuy = kyRecords(vnHuy, kyHuy);
    var daHuy = soTienTraKy(vnHuy, kyHuy);
    var truoc = recsHuy.every(function(r){ return r.truocKhiDungApp; });
    (async function(){
      if (!await xacNhan('Hủy ghi nhận trả kỳ '+(kyHuy+1)+'?',
            recsHuy.length+' lần trả, tổng '+fmt(Math.round(daHuy))+'.\n\n'
            + (truoc ? 'Kỳ này được khai là đã trả trước khi dùng app nên không có giao dịch Sổ tay để hoàn.'
                     : 'Các giao dịch "Trả nợ" tương ứng ở Sổ tay sẽ bị xóa, số dư hoàn lại.'),
            { nguyHiem:true, chuOk:'Hủy ghi nhận' })) return;
      journalRemoveRefs(vnHuy.id, 'traNo', kyHuy);
      vnHuy.traNo = (vnHuy.traNo||[]).filter(function(r){ return num(r.ky) !== kyHuy; });
      if (!vnHuy.tatToan && soTienConLaiPhaiTra(vnHuy) > 0.01) vnHuy.trangThai = 'dang_vay';
      scheduleSave(); renderVayNo();
      toast('Đã hủy ghi nhận trả kỳ '+(kyHuy+1)+'.');
    })();
  } else if (act === 'vnTatToan'){
    var idTT = el.getAttribute('data-id');
    var vnTT = state.data.vayNo.vayNoPhaiTra.find(function(x){ return x.id===idTT; });
    if (!vnTT) return true;
    var duNoTT = soTienConLaiPhaiTra(vnTT);
    var gocTT = gocConLai(vnTT);
    var duKienTT = num(vnTT.soTienTatToan);   // số đã nhập ở form khoản vay (0 = chưa nhập)
    (async function(){
      var kq = await vnDlMo({
        tieuDe: 'Tất toán khoản vay',
        phu: esc(vnTT.ten),
        nutOk: 'Tất toán',
        nguy: true,
        body: vnDlTile('Dư nợ còn lại theo lịch', fmt(Math.round(duNoTT)))
          + '<div class="vn-hint">Gốc còn lại ' + fmt(Math.round(gocTT)) + (duKienTT > 0 ? ' · số tất toán dự kiến ' + fmt(Math.round(duKienTT)) : '') + '</div>'
          + vnF('Số tiền thực trả', '<input type="text" inputmode="numeric" autocomplete="off" class="money" id="vn_dl_so" value="' + veSo(Math.round(duKienTT > 0 ? duKienTT : gocTT)) + '" placeholder="0">',
              '', 'Tất toán sớm thường chỉ trả gốc còn lại + lãi/phí tới ngày tất toán nên THẤP hơn tổng theo lịch. Nhập đúng số ngân hàng / bên cho vay báo.')
          + vnDlNgayVi(vnTT)
          + '<div class="vn-tom">Khoản vay chuyển sang "Đã tất toán", dư nợ về 0 và ghi một giao dịch trả nợ vào Sổ tay.</div>',
        lay: function(root){
          var so = numNonNeg(docSo(root.querySelector('#vn_dl_so').value));
          if (!(so > 0)) return { loi: 'Nhập số lớn hơn 0.' };
          var ngay = root.querySelector('#vn_dl_ngay').value;
          if (!ngay) return { loi: 'Chọn ngày tất toán.' };
          return { so: so, ngay: ngay, viId: vnDlViDoc(vnTT) };
        }
      });
      if (!kq) return;
      // ghi nhận tất toán vào DATA (không chỉ là đổi trạng thái): số tiền + ngày,
      // kèm giao dịch chi ở Sổ tay có ref để xóa khoản vay thì hoàn lại được
      vnTT.tatToan = { soTien: kq.so, ngay: kq.ngay };
      vnTT.trangThai = 'da_tra_het';
      journalAddRef(kq.ngay, vnTT.id, 'tatToan', kq.so, 'Tất toán: '+vnTT.ten, { walletId: kq.viId });
      scheduleSave(); renderVayNo();
      toast('Đã tất toán "'+vnTT.ten+'" với số tiền '+fmt(Math.round(kq.so))+'.');
    })();
  } else if (act === 'vnHuyTatToan'){
    var idHTTV = el.getAttribute('data-id');
    var vnHTTV = state.data.vayNo.vayNoPhaiTra.find(function(x){ return x.id===idHTTV; });
    if (!vnHTTV || !vnHTTV.tatToan) return true;
    (async function(){
      if (!await xacNhan('Hủy tất toán khoản "'+vnHTTV.ten+'"?',
            'Giao dịch "Tất toán" '+fmt(Math.round(vnHTTV.tatToan.soTien))+' ở Sổ tay sẽ bị xóa, dư nợ tính lại theo lịch.',
            { nguyHiem:true, chuOk:'Hủy tất toán' })) return;
      journalRemoveRefs(vnHTTV.id, 'tatToan', null);
      vnHTTV.tatToan = null;
      vnHTTV.trangThai = (soTienConLaiPhaiTra(vnHTTV) <= 0.01) ? 'da_tra_het' : 'dang_vay';
      scheduleSave(); renderVayNo();
      toast('Đã hủy tất toán "'+vnHTTV.ten+'".');
    })();
  } else {
    return false;
  }
  return true;
}

// form vay: gõ vào ô nào thì cập nhật khối xem trước (số trả mỗi tháng, tổng lãi, tháng trả xong)
function handleVayNoInput(el){
  if (!el || !el.id || el.id.indexOf('vn_vn_') !== 0) return false;
  vnTomCapNhat();
  return true;
}
function handleVayNoChange(el){
  if (el && el.id && el.id.indexOf('vn_vn_') === 0){ vnTomCapNhat(); return true; }
  return false;
}
