"use strict";
/* ====================================================================
   sotay.js — tab "Sổ tay": nhập/sửa/xóa giao dịch theo ngày, tìm kiếm/lọc,
   xuất Excel, và các biểu đồ chi tiêu trong tháng.
   Cần state.js, drive-sync.js, vayno-tinh.js (conLaiPhaiThu, loanIsActive, tienDoTraNo) load trước.
   ==================================================================== */


/* Hai danh mục này CHỈ được sinh ra từ tab Vay - Nợ (tạo khoản vay / khoản cho vay)
   rồi tự hạch toán sang Sổ tay. Nhập tay ở đây sẽ tạo tiền mồ côi không gắn với
   khoản nào, sửa/xóa khoản vay không hoàn lại được -> khóa ô.
   Ngoại lệ: ngày đang sửa đã có số nhập tay (dữ liệu cũ) thì vẫn mở để xóa đi được. */
var VN_ONLY_THU = { nhanTienVay: 1, thuHoiChoVay: 1, dauTuThu: 1 };
var VN_ONLY_CHI = { choVay: 1, dauTuVon: 1 };

/* ====================================================================
   GHI NHANH — thẻ ở đầu Sổ tay: số tiền, danh mục, ghi chú, 1 nút Lưu.
   Đi qua entryAddItem (cùng đường lưu với dòng chi tiết / nhập file) nên tổng thu/chi,
   số dư và ví luôn khớp. Các danh mục của Vay-Nợ (Trả nợ, Thu hồi cho vay, Nhận tiền
   vay, Cho vay) KHÔNG có ở đây vì cần gắn khoản vay: ghi ở tab Vay - Nợ.
   ==================================================================== */
var QA_KEY = 'chitieu_qa_v1';
(function(){
  try{
    var o = JSON.parse(localStorage.getItem(QA_KEY) || 'null');
    if (o){ state.qa.kind = (o.kind === 'thu') ? 'thu' : 'chi'; state.qa.cat = (o.cat && typeof o.cat === 'object') ? o.cat : {}; }
  }catch(e){}
})();
function qaGhiNho(){
  try{ localStorage.setItem(QA_KEY, JSON.stringify({ kind: state.qa.kind, cat: state.qa.cat })); }catch(e){}
}
function qaCats(kind){
  var he = CAT_HE_THONG[kind] || {};
  return (state.data.categories[kind] || []).filter(function(c){ return !he[c.id]; });
}
// tối đa n danh mục dùng nhiều nhất trong 90 ngày gần nhất (đếm số dòng chi tiết); thiếu thì bù theo thứ tự danh mục
function qaTopCats(kind, n){
  var p = todayStr().split('-'), t = new Date(+p[0], +p[1] - 1, +p[2] - 90);
  var tu = t.getFullYear() + '-' + pad2(t.getMonth() + 1) + '-' + pad2(t.getDate());
  var dem = {};
  Object.keys(state.data.journal).forEach(function(d){
    if (d < tu) return;
    entryItems(state.data.journal[d]).forEach(function(it){
      if (it.kind === kind) dem[it.catId] = (dem[it.catId] || 0) + 1;
    });
  });
  var cats = qaCats(kind);
  var theoDem = cats.filter(function(c){ return dem[c.id]; })
    .sort(function(a, b){ return dem[b.id] - dem[a.id]; });
  var con = cats.filter(function(c){ return !dem[c.id]; });
  return theoDem.concat(con).slice(0, n);
}
// gợi ý ghi chú cho ô Ghi chú của Ghi nhanh: các ghi chú hay dùng nhất của danh mục này trong 180 ngày gần nhất
function qaGoiYGhiChu(kind, catId, n){
  var p = todayStr().split('-'), t = new Date(+p[0], +p[1] - 1, +p[2] - 180);
  var tu = t.getFullYear() + '-' + pad2(t.getMonth() + 1) + '-' + pad2(t.getDate());
  var dem = {};
  Object.keys(state.data.journal).forEach(function(d){
    if (d < tu) return;
    entryItems(state.data.journal[d]).forEach(function(it){
      var g = (it.ghiChu || '').trim();
      if (it.kind !== kind || it.catId !== catId || !g || g === '(chưa chi tiết)') return;
      dem[g] = (dem[g] || 0) + 1;
    });
  });
  return Object.keys(dem).sort(function(a, b){ return dem[b] - dem[a] || (a < b ? -1 : 1); }).slice(0, n || 8);
}
// số tiền hay ghi nhất của một danh mục trong 180 ngày gần nhất, cho hàng chip dưới ô số tiền của Ghi nhanh.
// Chỉ nhận số đã xuất hiện từ 2 lần trở lên (một lần chưa phải thói quen); nhiều lần bằng nhau thì số nhỏ trước. Tối đa n (mặc định 3).
function qaGoiYTien(kind, catId, n){
  var p = todayStr().split('-'), t = new Date(+p[0], +p[1] - 1, +p[2] - 180);
  var tu = t.getFullYear() + '-' + pad2(t.getMonth() + 1) + '-' + pad2(t.getDate());
  var dem = {};
  Object.keys(state.data.journal).forEach(function(d){
    if (d < tu) return;
    entryItems(state.data.journal[d]).forEach(function(it){
      var v = Math.round(num(it.soTien));
      if (it.kind !== kind || it.catId !== catId || v <= 0 || it.ghiChu === '(chưa chi tiết)') return;
      dem[v] = (dem[v] || 0) + 1;
    });
  });
  return Object.keys(dem).filter(function(k){ return dem[k] >= 2; }).map(Number)
    .sort(function(a, b){ return dem[b] - dem[a] || a - b; }).slice(0, n || 3);
}
// danh mục đang chọn của 1 loại: lần chọn gần nhất (nếu còn tồn tại và dùng được), không thì cái dùng nhiều nhất
function qaCatChon(kind){
  var ok = qaCats(kind).some(function(c){ return c.id === state.qa.cat[kind]; });
  if (ok) return state.qa.cat[kind];
  var top = qaTopCats(kind, 1);
  return top.length ? top[0].id : '';
}
function qaNgayLui(n){
  var p = todayStr().split('-'), t = new Date(+p[0], +p[1] - 1, +p[2] - n);
  return t.getFullYear() + '-' + pad2(t.getMonth() + 1) + '-' + pad2(t.getDate());
}
// nút "Ghi khoản chi" đổi thành "Nhập số tiền để ghi" khi chưa có số: gọi lại mỗi lần gõ vào ô số tiền
function qaNutCapNhat(){
  ntdGoiYCapNhat();
  var b = document.querySelector('#ghiNhanh .qa-save');
  if (!b) return;
  var co = numNonNeg(docSo(state.qa.amt)) > 0, kind = (state.qa.kind === 'thu') ? 'thu' : 'chi';
  b.textContent = co ? 'Ghi khoản ' + kind + (state.qa.khoa ? ' (chờ duyệt)' : '') : 'Nhập số tiền để ghi';
  b.classList.toggle('chua', !co);
}
/* Thanh "Ghi nhanh" nổi trên thanh tab: bấm = mở bảng ghi khoản (ghiNhanhHtml). Thanh nằm trong trang Sổ tay
   nên rời tab là mất; bảng ghi thì nằm ngoài #tabContent (xem qaSheetVe) để không bị animation của thẻ làm lệch. */
function qaBarHtml(){
  var vi = ((state.data.wallets || []).length > 1)
    ? '<span class="qa-bar-vi">'+esc(viTen(walletById(state.qa.wallet) ? state.qa.wallet : viDienSan()))+'</span>' : '';
  return '<div class="qa-bar-wrap"><button type="button" class="qa-bar" data-act="qaMo" aria-haspopup="dialog">'
    + '<span class="qa-bar-plus">'+icon('plus')+'</span>'
    + '<span class="qa-bar-txt"><b>Ghi nhanh</b><small>Khoản chi hoặc khoản thu</small></span>'+vi+'</button>'
    + '<button type="button" class="qa-qr" data-act="qrMo" aria-label="Tạo QR nhận tiền" title="Tạo QR nhận tiền">'+icon('qr')+'</button></div>';
}
function qaTienChipHtml(kind, catId){
  var ds = qaGoiYTien(kind, catId, 3);
  if (!ds.length) return '';
  var cur = Math.round(numNonNeg(docSo(state.qa.amt))), ten = esc(catTen(kind, catId));
  return '<div class="qa-chips qa-tien" role="group" aria-label="Số tiền hay ghi cho '+ten+'"><span class="qa-tien-lbl">Hay ghi cho '+ten+':</span>'
    + ds.map(function(v){ return '<button type="button" class="qa-chip'+(cur === v ? ' on' : '')+'" data-act="qaTien" data-v="'+v+'" aria-pressed="'+(cur === v)+'">'+veSo(v)+'</button>'; }).join('')
    + '</div>';
}
// Bảng ghi khoản (bottom sheet). Cùng id (qa_amount, qa_note, qa_date, qa_wallet) và cùng đường lưu qaSave như thẻ cũ.
function ghiNhanhHtml(){
  var kind = (state.qa.kind === 'thu') ? 'thu' : 'chi';
  var cats = qaCats(kind), top = qaTopCats(kind, 5), sel = qaCatChon(kind);
  var topIds = top.map(function(c){ return c.id; });
  var rest = cats.filter(function(c){ return topIds.indexOf(c.id) < 0; });
  var homNay = todayStr(), ngay = state.qa.date || homNay;
  var coTien = numNonNeg(docSo(state.qa.amt)) > 0;
  var ws = state.data.wallets || [], viChon = walletById(state.qa.wallet) ? state.qa.wallet : viDienSan();
  var khoa = !!state.qa.khoa;      // mở từ màn khóa PIN: không hiện số dư ví, "≈ ngày tự do", gợi ý ghi chú / nhãn (đều lộ sổ)
  var h = '<div class="qa-sheet" id="ghiNhanh" role="dialog" aria-modal="true" aria-label="Ghi khoản mới">'
    + '<div class="qa-grab" aria-hidden="true"></div>'
    + '<div class="qa-head"><h3>Ghi khoản mới</h3><button type="button" class="qa-x" data-act="qaDong" aria-label="Đóng">'+icon('x')+'</button></div>'
    + '<div class="qa-body">'
    + (khoa ? '<div class="qa-khoa-note">Đang khóa: khoản ghi vào hàng chờ, chỉ vào sổ khi bạn nhập mã PIN và duyệt.</div>' : '')
    + '<div class="qa-seg" role="group" aria-label="Loại giao dịch">'
    +   '<button type="button" class="chi'+(kind === 'chi' ? ' on' : '')+'" data-act="qaKind" data-kind="chi" aria-pressed="'+(kind === 'chi')+'">'+icon('arrow-up')+' Khoản chi</button>'
    +   '<button type="button" class="thu'+(kind === 'thu' ? ' on' : '')+'" data-act="qaKind" data-kind="thu" aria-pressed="'+(kind === 'thu')+'">'+icon('arrow-down')+' Khoản thu</button>'
    + '</div>'
    + '<input type="text" inputmode="numeric" autocomplete="off" class="money qa-amt" id="qa_amount" placeholder="0 ₫" aria-label="Số tiền (gõ được 45k, 1,5tr, 45.000+30.000)" value="'+esc(state.qa.amt)+'">'
    + (khoa ? '' : '<div class="qa-ntd" id="qa_ntd">' + ntdGoiY(kind, numNonNeg(docSo(state.qa.amt))) + '</div>')
    // số hay ghi của danh mục đang chọn (lấy từ lịch sử nên không hiện ở chế độ khóa); chạm = điền vào ô số tiền để còn sửa
    + ((!khoa && sel) ? qaTienChipHtml(kind, sel) : '')
    // phím nhanh: điện thoại bàn phím số không có + / 000
    + '<div class="qa-keys" aria-label="Phím nhanh cho ô số tiền">'
    +   '<button type="button" data-chen="000" data-for="qa_amount">000</button>'
    +   '<button type="button" data-chen="+" data-for="qa_amount" aria-label="Cộng">+</button>'
    +   '<button type="button" data-chen="-" data-for="qa_amount" aria-label="Trừ">−</button>'
    +   '<button type="button" data-act="qaXoa">Xoá</button>'
    + '</div>'
    // ghi chú ngay dưới số tiền: gõ xong số là tới ghi chú, không phải cuộn xuống khi bàn phím đang che màn hình
    + '<input type="text" id="qa_note" class="qa-note" placeholder="Ghi chú, ví dụ: Ăn trưa với Nhật" aria-label="Ghi chú" list="qa_note_goiy" autocomplete="off" value="'+esc(state.qa.note)+'">'
    + '<datalist id="qa_note_goiy">' + (sel && !khoa ? qaGoiYGhiChu(kind, sel).map(function(g){ return '<option value="'+esc(g)+'">'; }).join('') : '') + '</datalist>'
    // nhãn (tùy chọn): giữ nguyên sau mỗi lần ghi để ghi liền cả chuyến đi; xóa chữ là hết gắn
    + '<input type="text" id="qa_nhan" class="qa-note qa-nhan" placeholder="Nhãn (tùy chọn), ví dụ: Du lịch Đà Lạt" aria-label="Nhãn" list="qa_nhan_goiy" autocomplete="off" value="'+esc(state.qa.nhan || '')+'">'
    + '<datalist id="qa_nhan_goiy">' + (khoa ? [] : nhanThongKe().slice(0, 30)).map(function(r){ return '<option value="'+esc(r.ten)+'">'; }).join('') + '</datalist>';
  h += '<div class="qa-lbl">Danh mục</div>';
  if (!cats.length){
    h += '<div class="empty">Chưa có danh mục '+(kind === 'thu' ? 'thu' : 'chi')+' — thêm ở tab "Cài đặt".</div>';
  } else {
    h += '<div class="qa-chips qa-cats" role="group" aria-label="Danh mục">'
      + top.map(function(c){
          return '<button type="button" class="qa-chip'+(c.id === sel ? ' on' : '')+'" data-act="qaCat" data-cat="'+esc(c.id)+'" aria-pressed="'+(c.id === sel)+'">'+catDot(kind, c.id)+esc(c.ten)+'</button>';
        }).join('')
      + (rest.length
          ? '<select class="qa-more'+(topIds.indexOf(sel) < 0 ? ' on' : '')+'" data-act="qaCatSel" aria-label="Danh mục khác"><option value="">Khác…</option>'
            + rest.map(function(c){ return '<option value="'+esc(c.id)+'"'+(c.id === sel ? ' selected' : '')+'>'+esc(c.ten)+'</option>'; }).join('')
            + '</select>'
          : '')
      + '</div>';
  }
  if (!khoa) h += qaQuyHtml(kind);          // "Ghi quỹ chung" (quychung.js): chỉ hiện khi đã có quỹ, chế độ Sổ chi tiêu
  if (ws.length > 1 && !khoa){
    // ô ẩn qa_wallet: qaSave đọc ví từ đây (cùng cách cũ); các thẻ ví bên dưới chỉ đổi state.qa.wallet rồi vẽ lại
    h += '<div class="qa-lbl">'+(kind === 'thu' ? 'Nhận vào ví' : 'Trả từ ví')+'</div>'
      + '<input type="hidden" id="qa_wallet" value="'+esc(viChon)+'">'
      + '<div class="qa-vis" role="group" aria-label="Ví">' + ws.map(function(w, i){
          var on = (w.id === viChon);
          return '<button type="button" class="qa-vi vc'+(i % 4)+(on ? ' on' : '')+'" data-act="qaViChon" data-id="'+esc(w.id)+'" aria-pressed="'+on+'">'
            + '<i class="qa-vi-bar"></i><span><b>'+esc(w.ten)+'</b><small>'+fmt(Math.round(soDuTheoVi(w.id, homNay)))+'</small></span></button>';
        }).join('') + '</div>';
  }
  var d1 = qaNgayLui(1), d2 = qaNgayLui(2);
  var chipNgay = function(d, nhan){
    return '<button type="button" class="qa-chip'+(ngay === d ? ' on' : '')+'" data-act="qaNgay" data-d="'+d+'" aria-pressed="'+(ngay === d)+'">'+nhan+'</button>';
  };
  var tuyChon = (ngay !== homNay && ngay !== d1 && ngay !== d2);
  h += '<div class="qa-lbl">Ngày</div><div class="qa-chips">'
    + chipNgay(homNay, 'Hôm nay') + chipNgay(d1, 'Hôm qua') + chipNgay(d2, d2.slice(8,10)+'/'+d2.slice(5,7))
    + '<label class="qa-chip qa-chon'+(tuyChon ? ' on' : '')+'">'+icon('calendar')+' '+(tuyChon ? ngay.slice(8,10)+'/'+ngay.slice(5,7) : 'Chọn ngày')
    +   '<input type="date" id="qa_date" class="qa-date-in" aria-label="Chọn ngày" data-act="qaDate" value="'+esc(ngay)+'"></label>'
    + '</div>';
  h += '</div>'          // đóng .qa-body
    + '<div class="qa-foot"><button type="button" class="btn qa-save '+kind+(coTien ? '' : ' chua')+'" data-act="qaSave"'+(cats.length ? '' : ' disabled')+'>'
    + (coTien ? 'Ghi khoản '+kind+(khoa ? ' (chờ duyệt)' : '') : 'Nhập số tiền để ghi')+'</button></div>'
    + '</div>';
  return h;
}
// Dựng / gỡ lớp phủ chứa bảng ghi khoản (nằm trong body, ngoài #tabContent). Đã mở sẵn thì GIỮ NGUYÊN DOM:
// vẽ lại cả trang (poll Drive...) không được làm mất ô đang gõ; thay đổi từng phần đi qua qaVeLai().
function qaSheetVe(){
  if (typeof document === 'undefined' || !document.body || !document.createElement) return;
  if (state.qa.open && state.tab !== 'sotay' && !state.qa.khoa) state.qa.open = false;      // rời tab Sổ tay = đóng (trừ khi mở từ màn khóa)
  var root = document.getElementById('qaSheetRoot');
  if (!state.qa.open || !state.data){
    document.body.classList.remove('qa-mo');
    if (!root) return;
    var giam = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (giam || root.classList.contains('dong')){ if (root.parentNode) root.parentNode.removeChild(root); return; }
    root.classList.add('dong');           // trượt xuống rồi gỡ (qaMoSheet gỡ ngay nếu mở lại giữa chừng)
    setTimeout(function(){ if (root.parentNode && root.classList.contains('dong')) root.parentNode.removeChild(root); }, 200);
    return;
  }
  if (root) return;
  root = document.createElement('div');
  root.id = 'qaSheetRoot';
  root.className = 'qa-back moi' + (state.qa.khoa ? ' qa-khoa' : '');      // qa-khoa: nằm TRÊN màn khóa PIN
  root.innerHTML = '<div class="qa-scrim" data-act="qaDong"></div>' + ghiNhanhHtml();
  document.body.appendChild(root);
  document.body.classList.add('qa-mo');
  qaKhopKhungNhin();
  if (typeof giuTieuDiem === 'function') giuTieuDiem(root, root.querySelector('.qa-sheet'));
  setTimeout(function(){ root.classList.remove('moi'); }, 400);
}
// iPhone: bàn phím chỉ thu nhỏ "khung nhìn thấy" (visualViewport), không thu nhỏ khung layout -> bảng neo đáy bị bàn phím đè,
// ô số tiền trôi lên khỏi màn hình. Ép lớp phủ đúng bằng vùng nhìn thấy để bảng nằm TRÊN bàn phím.
function qaKhopKhungNhin(){
  var root = document.getElementById('qaSheetRoot'), vv = window.visualViewport;
  if (!root || !vv) return;
  root.style.top = vv.offsetTop + 'px';
  root.style.height = vv.height + 'px';
  root.style.bottom = 'auto';
  var b = root.querySelector('.qa-body'); if (b && !b._daCuon){ b.scrollTop = 0; b._daCuon = true; }
}
if (typeof window !== 'undefined' && window.visualViewport){
  window.visualViewport.addEventListener('resize', qaKhopKhungNhin);
  window.visualViewport.addEventListener('scroll', qaKhopKhungNhin);
}
function qaMoSheet(){
  state.qa.open = true;
  var cu = document.getElementById('qaSheetRoot');
  if (cu && cu.parentNode) cu.parentNode.removeChild(cu);
  qaSheetVe();      // không tự focus ô số tiền: mở bảng ở trạng thái bình thường (không bật bàn phím), chạm ô nào mới nhập ô đó
}
function qaDongSheet(){
  state.qa.open = false;
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  qaSheetVe();
  state.qa.khoa = false;
}
/* ---- Ghi nhanh trên màn khóa: lưu vào hàng chờ, rồi duyệt sau khi mở khóa (hàng chờ và công tắc: lock.js) ---- */
function ghiKhoaLuu(){
  var g = function(id){ return (document.getElementById(id) || {}).value || ''; };
  var kind = (state.qa.kind === 'thu') ? 'thu' : 'chi';
  var tien = numNonNeg(docSo(g('qa_amount'))), cat = qaCatChon(kind);
  if (tien <= 0){
    toast('Nhập số tiền.', { loai:'warn' });
    var o = document.getElementById('qa_amount'); if (o && o.focus) o.focus();
    return;
  }
  if (!cat){ toast('Chưa có danh mục ' + (kind === 'thu' ? 'thu' : 'chi') + ' để ghi. Nhập PIN rồi thêm ở tab "Cài đặt".', { loai:'warn' }); return; }
  var it = ghiKhoaChoThem({ ngay: g('qa_date') || todayStr(), kind: kind, catId: cat, tien: tien, ghiChu: g('qa_note').trim(), nhan: nhanParse(g('qa_nhan')) });
  if (!it){ toast('Hàng chờ đầy. Nhập PIN để duyệt trước.', { loai:'warn' }); return; }
  state.qa.cat[kind] = cat; qaGhiNho();
  state.qa.amt = ''; state.qa.note = ''; state.qa.date = '';
  qaDongSheet();
  toast('Đã ghi chờ duyệt: ' + (kind === 'thu' ? 'thu ' : 'chi ') + catTen(kind, cat) + ' ' + fmt(Math.round(tien)) + '. Chưa vào sổ.',
    { giay: 8, hoanTac: function(){
      if (!ghiKhoaChoDoc().some(function(x){ return x.id === it.id; })){ toast('Khoản này đã được duyệt hoặc bỏ rồi, không hoàn tác ở đây được.', { loai:'warn' }); return; }
      ghiKhoaChoXoa(it.id); toast('Đã bỏ khoản vừa ghi.');
    } });
}
// "Hôm nay 07:42" / "15/10 07:42" từ mốc ms
function ghiKhoaGio(luc){
  var d = new Date(luc), hom = (pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1));
  var nay = new Date(), la = (d.getFullYear() === nay.getFullYear() && d.getMonth() === nay.getMonth() && d.getDate() === nay.getDate());
  return (la ? 'Hôm nay' : hom) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}
// khoản chờ có lớn bất thường so với lịch sử không: dùng đúng luật của cảnh báo khi ghi (chiBatThuong). Chỉ nhắc, không bỏ tick.
function ghiKhoaCanhBao(x){
  if (x.kind !== 'chi') return '';
  var r = chiBatThuong(x.catId, x.tien, null, todayStr());
  return r ? 'lớn gấp ' + Math.round(x.tien / r.m) + ' lần mức thường thấy' : '';
}
// ví của một khoản chờ duyệt: ví người dùng đã chọn ở bước duyệt, chưa chọn (hoặc ví đã bị xóa) thì ví điền sẵn như Ghi nhanh thường
function ghiKhoaViChon(d, x){
  var v = (d.vi || {})[x.id];
  return walletById(v) ? v : viDienSan();
}
function ghiKhoaDuyetHtml(){
  var d = state.khoaDuyet, ds = d.ds, nChon = ds.filter(function(x){ return !d.bo[x.id]; }).length, coVi = (state.data.wallets || []).length > 1;
  var h = '<div class="qa-scrim" data-act="khoaDuyetDong"></div><div class="qa-sheet" id="khoaDuyet" role="dialog" aria-modal="true" aria-label="Duyệt khoản ghi lúc khóa">'
    + '<div class="qa-grab" aria-hidden="true"></div>'
    + '<div class="qa-head"><h3>Duyệt khoản ghi lúc khóa</h3><button type="button" class="qa-x" data-act="khoaDuyetDong" aria-label="Đóng">'+icon('x')+'</button></div>'
    + '<div class="qa-body"><div style="margin:0 0 8px;font-size:13px">Có <b>'+ds.length+'</b> khoản ghi khi app đang khóa, <b>chưa vào sổ</b>. Tick khoản nào đúng là của bạn'+(coVi ? ' và chọn nguồn tiền' : '')+'.</div>'
    // nhiều ví: lúc khóa không chọn được ví (không lộ tên ví / số dư), nên chọn ở bước này. Ô trên cùng đặt một lượt cho tất cả
    + (coVi && ds.length > 1 ? '<div class="gn-vi gn-vi-chung"><span>Đặt nguồn tiền cho tất cả</span><select data-act="khoaDuyetViChung" aria-label="Đặt nguồn tiền cho tất cả khoản"><option value="">Chọn ví…</option>'+viOptionsHtml('')+'</select></div>' : '');
  ds.forEach(function(x){
    var ten = catTen(x.kind, x.catId), cb = ghiKhoaCanhBao(x);
    var khac = (x.ngay !== todayStr()) ? ' · cho ngày ' + ngayVN(x.ngay).slice(0, 5) : '';
    h += '<label class="gn-row"><input type="checkbox" data-act="khoaDuyetTick" data-id="'+esc(x.id)+'" aria-label="Ghi khoản này"'+(d.bo[x.id] ? '' : ' checked')+'>'
      + '<span class="gn-main"><b>'+esc(ten)+'</b>'+(x.ghiChu ? ' · '+esc(x.ghiChu) : '')+'<small>'+esc(ghiKhoaGio(x.luc))+khac
      + (cb ? ' · <span style="color:var(--amber)">'+esc(cb)+'</span>' : '')+'</small></span>'
      + '<span class="gn-tien '+(x.kind === 'thu' ? 'thu' : 'chi')+'">'+(x.kind === 'thu' ? '+' : '−')+fmt(Math.round(x.tien))+'</span></label>'
      + (coVi ? '<div class="gn-vi"><span>'+(x.kind === 'thu' ? 'Nhận vào ví' : 'Trả từ ví')+'</span><select data-act="khoaDuyetVi" data-id="'+esc(x.id)+'" aria-label="Nguồn tiền của khoản này">'+viOptionsHtml(ghiKhoaViChon(d, x))+'</select></div>' : '');
  });
  h += '<div style="margin-top:10px;font-size:12px;color:var(--muted)">Khoản không tick sẽ bị xóa khỏi hàng chờ, không vào sổ. Bấm nút đóng nếu muốn để đó duyệt sau.</div></div>'
    + '<div class="qa-foot" style="display:flex;gap:8px"><button type="button" class="btn secondary" style="flex:0 0 auto" data-act="khoaDuyetBoHet">Bỏ hết</button>'
    + '<button type="button" class="btn qa-save chi'+(nChon ? '' : ' chua')+'" style="flex:1" data-act="khoaDuyetGhi"'+(nChon ? '' : ' disabled')+'>'+(nChon ? 'Ghi '+nChon+' khoản vào sổ' : 'Chưa tick khoản nào')+'</button></div></div>';
  return h;
}
function ghiKhoaDuyetVe(){
  var root = document.getElementById('khoaDuyetRoot');
  if (!state.khoaDuyet){
    if (root && root.parentNode) root.parentNode.removeChild(root);
    if (!document.getElementById('qaSheetRoot')) document.body.classList.remove('qa-mo');
    return;
  }
  var cuon = 0;
  if (root){ var b = root.querySelector('.qa-body'); cuon = b ? b.scrollTop : 0; }
  else {
    root = document.createElement('div');
    root.id = 'khoaDuyetRoot'; root.className = 'qa-back moi';
    document.body.appendChild(root);
    document.body.classList.add('qa-mo');
    setTimeout(function(){ root.classList.remove('moi'); }, 400);
  }
  root.innerHTML = ghiKhoaDuyetHtml();
  var b2 = root.querySelector('.qa-body'); if (b2) b2.scrollTop = cuon;
}
function ghiKhoaDuyetMo(){
  var ds = ghiKhoaChoDoc();
  if (!ds.length || !state.data) return;
  state.khoaDuyet = { ds: ds, bo: {}, vi: {} };        // tick sẵn tất cả; vi = ví chọn riêng từng khoản
  ghiKhoaDuyetVe();
}
function ghiKhoaDuyetDong(){ state.khoaDuyet = null; ghiKhoaDuyetVe(); renderSyncStatus(); }
// ghi các khoản đã tick vào sổ (cùng đường entryAddItem như Ghi nhanh thường), rồi XÓA cả hàng chờ (khoản không tick bị bỏ)
function ghiKhoaDuyetGhi(){
  var d = state.khoaDuyet;
  if (!d || !state.data) return;
  var da = [], boQua = 0;
  d.ds.forEach(function(x){
    if (d.bo[x.id]) return;
    if (!(state.data.categories[x.kind] || []).some(function(c){ return c.id === x.catId; })){ boQua++; return; }      // danh mục đã bị xóa từ lúc ghi
    var it = entryAddItem(x.ngay, x.kind, x.catId, x.tien, x.ghiChu, ghiKhoaViChon(d, x));
    if (!it){ boQua++; return; }
    itemDatNhan(it, x.nhan);
    itemDatGio(it, x.ngay, x.luc);      // giờ lúc ghi trên màn khóa, không phải giờ lúc duyệt
    var ghi = x.ghiChu ? x.ghiChu + ' ' + fmt(Math.round(x.tien)) : '';
    if (ghi){
      var e = state.data.journal[x.ngay];
      e.ghiChu = e.ghiChu ? e.ghiChu + '; ' + ghi : ghi;
      it.gc = ghi;       // xóa dòng này thì mẩu ghi chú ngày cũng đi theo
    }
    da.push({ date: x.ngay, iid: it.iid, note: ghi });
  });
  ghiKhoaChoGhi([]);
  var r = { da: da, moi: [], ma: [] };
  ghiKhoaDuyetDong();
  if (da.length) scheduleSave();
  renderAll();
  toast('Đã ghi ' + da.length + ' khoản vào sổ' + (boQua ? ' (' + boQua + ' khoản bỏ vì danh mục đã bị xóa)' : '') + '.', da.length
    ? { giay: 10, hoanTac: function(){ nhapHoanTac(r); scheduleSave(); renderAll(); } } : { loai: 'warn' });
}
/* ====================================================================
   TỔNG QUAN — thẻ đầu Sổ tay: số dư to, thu/chi tháng, đã chi bao nhiêu so với chỉ tiêu,
   và "việc cần làm" (định kỳ đến hạn, vay/nợ đến hạn, danh mục vượt hạn mức) bấm là nhảy tới.
   Chỉ ĐỌC dữ liệu, không ghi gì. Số liệu giống các thẻ bên dưới (hanMucThangRows, dinhKyDenHan,
   danhSachSapDenHan) nên không có con số thứ hai nào để lệch.
   ==================================================================== */
// số tiền không đuôi ₫: 3 số hàng chục triệu nằm chung 1 hàng trên điện thoại thì tràn nếu còn ₫
var soGon = function(v){ return fmt(Math.round(v)).replace(' ₫', ''); };
function tongQuanHtml(mk, tongThuTat, tongChiTat, duDau, duCuoi, beforeLock, duHetThang){
  var laThangNay = (mk === monthKey(todayStr()));
  // THU CHI THẬT: thu nhập / chi tiêu thường xuyên, tách VAY NỢ ra dòng riêng (bdThang ở bieudo.js). tongThuTat / tongChiTat là
  // tổng gồm cả vay nợ (số dư ví tính từ đây) nên chỉ dùng khi không có số thật.
  var ct = bdThang(mk), tongThu = ct.tongThuThat, tongChi = ct.tongChiThat;
  var so = function(v){ return beforeLock ? '—' : fmt(Math.round(v)); };
  var rows = hanMucThangRows(mk).filter(function(r){ return !r.coDinh; });      // khoản cố định không vào thanh hạn mức / chip vượt
  var tongDa = 0, tongCap = 0;
  rows.forEach(function(r){ tongDa += r.da; tongCap += r.cap; });
  var chenh = tongThu - tongChi;
  var h = '<div class="card hero">'
    + '<div class="hero-top"><div class="hero-lbl">'+(laThangNay ? 'Số dư hiện tại' : 'Số dư cuối tháng')+'</div>'+thangNavHtml(mk)+'</div>'
    + '<div class="hero-val">'+so(duCuoi)+'</div>'
    + '<div class="hero-sub">Đầu tháng '+so(duDau)+(laThangNay ? ' · còn '+(daysInMonth(mk) - parseInt(todayStr().slice(8, 10), 10))+' ngày' : '')+'</div>'
    + ((laThangNay && !beforeLock && duHetThang != null && Math.abs(duHetThang - duCuoi) > 0.5) ? '<div class="hero-sub">Sau các khoản đã ghi trước cho những ngày tới: <b>'+so(duHetThang)+'</b></div>' : '')
    // số dư từng ví ngay dưới số dư tổng: mở app là thấy, không phải cuộn
    + (htAn('sotay', 'vi') ? '' : viTheHtml(mk, beforeLock))
    // thu nhập / chi tiêu / dư thật chung 1 hàng
    + '<div class="hero-nums">'
    +   '<div><div class="l"><i class="dot thu"></i>Thu nhập</div><div class="v">'+soGon(tongThu)+'</div></div>'
    +   '<div><div class="l"><i class="dot chi"></i>Chi tiêu</div><div class="v">'+soGon(tongChi)+'</div></div>'
    +   '<div><div class="l">'+(chenh < 0 ? 'Chi vượt thu' : 'Để dành được')+'</div><div class="v '+(chenh < 0 ? 'am' : 'duong')+'">'+(chenh > 0 ? '+' : (chenh < 0 ? '−' : ''))+soGon(Math.abs(chenh))+'</div></div>'
    + '</div>'
    + bdVayNoDongHtml(ct.vayNo).replace('class="bd-vn"', 'class="bd-vn hero-vn"')
    + bdDauTuDongHtml(ct.dauTu).replace('class="bd-vn"', 'class="bd-vn hero-vn"');
  if (laThangNay && !beforeLock && !htAn('sotay', 'tieu')) h += tieuMoiNgayHtml(todayStr());
  if (rows.length && !htAn('sotay', 'hanmuc')){
    var pct = tongCap > 0 ? tongDa / tongCap : 0;
    var muc = hanMucMuc(pct);
    h += '<div class="hero-bud"><div class="hero-bud-top"><span>Chi hằng ngày theo hạn mức</span><span>'
      + (tongDa > tongCap ? 'vượt ' + fmt(Math.round(tongDa - tongCap)) : 'còn ' + fmt(Math.round(tongCap - tongDa))) + '</span></div>'
      + '<div class="hero-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+Math.min(100, Math.round(pct * 100))+'" aria-label="Đã chi so với hạn mức tháng">'
      + '<i class="'+muc+'" style="width:'+Math.min(100, Math.round(pct * 100))+'%"></i></div>'
      + '<div class="hero-bud-sub">'+fmt(Math.round(tongDa))+' / '+fmt(Math.round(tongCap))+' · '+Math.round(pct * 100)+'%</div></div>';
  }
  if (!htAn('sotay', 'sosanh')) h += tongQuanSoSanhHtml(mk, tongChi, beforeLock);
  if (!beforeLock) h += tongQuanGiaiThichHtml(mk, ct, duDau, duCuoi, tongDa, tongCap, laThangNay, duHetThang);
  // lời nhắc (định kỳ, thu/chi theo ngày, vay/nợ, thẻ, ví thiếu tiền, vượt hạn mức, tổng kết tháng) nằm ở CHUÔNG ở header (chuong.js)
  return h + '</div>';
}

/* Cách tính các số ở thẻ đầu Sổ tay, mỗi dòng có PHÉP TÍNH BẰNG SỐ THẬT của tháng đang xem (giaiThichSo ở state.js).
   ct = bdThang(mk). Số dư: đầu tháng + dư thật + vay nợ ròng (+ điều chỉnh số dư nếu có) = số dư cuối, khớp số dư ví. */
function tongQuanGiaiThichHtml(mk, ct, duDau, duCuoi, tongDa, tongCap, laThangNay, duHetThang){
  var vn = ct.vayNo, vao = vn.vay + vn.thuHoi, ra = vn.traNo + vn.choVay, rongNo = vao - ra;
  var dcThu = num(ct.theoCatThu.dieuChinh), dcChi = num(ct.theoCat.dieuChinh), dc = dcThu - dcChi;
  var dt = ct.dauTu, dtRong = dt.thu - dt.von, coDt = dt.von + dt.thu > 0.5;
  var duThat = ct.tongThuThat - ct.tongChiThat, ds = [];
  ds.push({ ten: 'Để dành được', ct: 'Thu nhập − Chi tiêu của tháng, chưa tính vay nợ. Âm nghĩa là chi vượt thu (hiện là "Chi vượt thu").', pt: ptCong([ct.tongThuThat, -ct.tongChiThat], duThat) });
  ds.push({ ten: 'Thu nhập', ct: 'Tổng thu − nhận vay − thu hồi cho vay − điều chỉnh số dư' + (dt.thu > 0.5 ? ' − thu về từ đầu tư' : '') + '.',
    pt: ptCong([ct.tongThu, -vao, -dcThu, -dt.thu], ct.tongThuThat) });
  ds.push({ ten: 'Chi tiêu', ct: 'Tổng chi − trả nợ (gồm tất toán) − cho vay − điều chỉnh số dư' + (dt.von > 0.5 ? ' − bỏ vốn đầu tư' : '') + '.',
    pt: ptCong([ct.tongChi, -ra, -dcChi, -dt.von], ct.tongChiThat) });
  if (vao + ra > 0.5) ds.push({ ten: 'Vay nợ (tính riêng)', ct: 'Vào (nhận vay + thu hồi cho vay) − ra (trả nợ + cho vay).',
    pt: 'vào ' + ptTong2(vn.vay, vn.thuHoi) + ' · ra ' + ptTong2(vn.traNo, vn.choVay) + ' · ' + ptCong([vao, -ra], rongNo) });
  if (coDt) ds.push({ ten: 'Đầu tư (tính riêng)', ct: 'Thu về − bỏ vốn trong tháng. Bỏ vốn là tiền ra thật (số dư giảm) nhưng không phải chi tiêu.',
    pt: 'bỏ vốn ' + soGt(dt.von) + ' · thu về ' + soGt(dt.thu) + ' · ' + ptCong([dt.thu, -dt.von], dtRong) });
  var truoc = (laThangNay && duHetThang != null) ? duHetThang - duCuoi : 0;      // thu − chi của các khoản đã ghi trước cho ngày sau hôm nay
  ds.push({ ten: laThangNay ? 'Số dư hiện tại' : 'Số dư cuối tháng', ct: 'Số dư đầu tháng + Để dành được + Vay nợ ròng' + (coDt ? ' + Đầu tư ròng' : '') + (Math.abs(dc) > 0.5 ? ' + điều chỉnh số dư' : '')
      + (Math.abs(truoc) > 0.5 ? ' − khoản đã ghi trước cho các ngày sau hôm nay (chưa tới ngày nên chưa tính)' : '') + '.',
    pt: ptCong([duDau, duThat, rongNo, dtRong, dc, -truoc], duCuoi) });
  if (tongCap > 0) ds.push({ ten: 'Chi hằng ngày theo hạn mức', ct: 'Chi của các danh mục tiêu hằng ngày có hạn mức ÷ tổng hạn mức của chúng (khoản cố định không tính).',
    pt: soGt(tongDa) + ' ÷ ' + soGt(tongCap) + ' = ' + Math.round(tongDa / tongCap * 100) + '%, ' + (tongDa > tongCap ? 'vượt ' + soGt(tongDa - tongCap) : 'còn ' + ptCong([tongCap, -tongDa], tongCap - tongDa)) });
  var t = laThangNay ? tieuMoiNgay(todayStr()) : null;
  if (t){
    ds.push({ ten: 'Hôm nay còn tiêu được', ct: '(Hạn mức − đã chi trước hôm nay) ÷ số ngày còn lại (tính cả hôm nay), rồi trừ phần đã tiêu hôm nay.',
      pt: t.het ? 'đã chi hằng ngày ' + soGt(t.daTruoc + t.daHomNay) + ' ≥ hạn mức ' + soGt(t.cap) + ' → hết hạn mức'
        : '(' + soGt(t.cap) + ' − ' + soGt(t.daTruoc) + ') ÷ ' + t.soNgay + ' = ' + soGt(t.muc) + '/ngày; ' + soGt(t.muc) + ' − ' + soGt(t.daHomNay) + ' = ' + soGt(t.honNayCon) });
    if (t.coDinhCon > 0) ds.push({ ten: 'Khoản cố định còn phải ra', ct: 'Hạn mức chưa chi của khoản cố định, định kỳ chưa ghi, kỳ trả nợ chưa đóng. Không trừ vào mức tiêu mỗi ngày.',
      pt: t.coDinh.map(function(x){ return x.ten + ' ' + soGt(x.con); }).join(' + ') + ' = ' + soGt(t.coDinhCon) });
  }
  return giaiThichSo(ds, 'Cách tính các số này');
}

// 1 dòng đọc nhanh dưới số dư: chi tháng này so với tháng trước (đang chạy dở thì CÙNG KỲ: ngày 1 -> hôm nay).
// Dùng lại bdThangSoSanh (bieudo.js) nên con số giống tab Báo cáo. Thiếu dữ liệu tháng trước thì không hiện gì.
function tongQuanSoSanhHtml(mk, tongChi, beforeLock){
  if (beforeLock || typeof bdThangSoSanh !== 'function') return '';
  var prev = bdThangSoSanh(mk);
  if (!prev.coDl || !(prev.tongChiThat > 0)) return '';
  var pct = bdPhanTram(tongChi, prev.tongChiThat);
  var hu, ic, lop;
  if (Math.abs(pct) < 3){ hu = 'Chi gần bằng'; ic = ''; lop = ''; }
  else if (pct > 0){ hu = 'Chi nhiều hơn ' + pct + '% so với'; ic = icon('arrow-up'); lop = ' len'; }
  else { hu = 'Chi ít hơn ' + (-pct) + '% so với'; ic = icon('arrow-down'); lop = ' xuong'; }
  return '<div class="hero-tin'+lop+'">'+ic+'<span>'+hu+' '+(/^\d/.test(prev.nhan) ? 'cùng kỳ ' : '')+esc(prev.nhan)+'</span></div>';
}

/* ====================================================================
   THẺ VÍ — dải thẻ màu cuộn ngang ngay dưới thẻ tổng quan (chỉ hiện khi có từ 2 ví).
   Số dư tính tới hết tháng đang xem, cùng mốc với "Số dư cuối tháng". Bấm thẻ = chọn ví đang ghi
   cho thẻ Ghi nhanh (cùng ô chọn ví ở đó), nhãn "Đang ghi" cho biết khoản mới sẽ vào ví nào.
   ==================================================================== */
function viTheHtml(mk, beforeLock){
  var ws = state.data.wallets || [];
  if (ws.length < 2 || beforeLock) return '';
  var cuoi = (mk === monthKey(todayStr()) ? todayStr() : mk + '-31'), macDinh = viMacDinhId();       // tháng đang chạy: số dư ví tới HÔM NAY
  var dangGhi = walletById(state.qa.wallet) ? state.qa.wallet : viDienSan();
  return '<div class="vi-sec"><div class="vi-sec-head"><h3>Số dư theo ví</h3>'
    + '<button type="button" class="vi-chuyen" data-act="viChuyenMo">'+icon('transfer')+' Chuyển ví</button></div>'
    + '<div class="vi-scroll">' + ws.map(function(w, i){
        var b = soDuTheoVi(w.id, cuoi), on = (w.id === dangGhi), laThe = viLaThe(w);
        return '<button type="button" class="vi-the vc'+(i % 4)+(on ? ' on' : '')+'" data-act="viCardChon" data-id="'+esc(w.id)+'" aria-pressed="'+on+'">'
          + '<span class="vi-the-top"><span class="vi-the-ten">'+esc(w.ten)+'</span>'+(on ? '<span class="vi-the-tag">Đang ghi</span>' : '')+'</span>'
          + '<span class="vi-the-sub">'+(laThe ? (b > 0 ? 'Thẻ · dư có' : 'Thẻ · dư nợ') : (w.id === macDinh ? 'Mặc định' : 'Số dư'))+'</span>'
          + '<span class="vi-the-so'+(b < 0 ? ' am' : '')+'">'+fmt(Math.round(laThe ? Math.abs(b) : b))+'</span></button>';
      }).join('') + '</div></div>';
}

// hoàn tác 1 lần ghi nhanh. Gọi từ cả nút trong thẻ lẫn nút ở toast: cờ daHoan chặn hoàn tác 2 lần
// (lần 2 sẽ gỡ nhầm một đoạn ghi chú trùng nội dung của khoản khác).
function qaHoanTacLanGhi(ban){
  if (!ban || ban.daHoan) return;
  ban.daHoan = true;
  if (state.qa.last === ban.moc) state.qa.last = null;
  dinhKyHoanTac(ban);          // gỡ ghi chú + xóa dòng (xóa luôn ngày nếu rỗng)
  scheduleSave();
  renderSoTay();
}
function qaVeLai(){
  var box = document.getElementById('ghiNhanh');
  if (box) box.outerHTML = ghiNhanhHtml();
}
document.addEventListener('input', function(ev){
  var el = ev.target;
  if (!el || !el.id) return;
  if (el.id === 'qa_amount'){ state.qa.amt = el.value; qaNutCapNhat(); }
  else if (el.id === 'qa_note'){ state.qa.note = el.value; }
  else if (el.id === 'qa_nhan'){ state.qa.nhan = el.value; }
});

// thanh chọn tháng dùng chung cho Sổ tay và Báo cáo (cùng state.soTayMonth)
function thangNavHtml(mk){
  var monthOpts = soTayMonthList().map(function(m){
    return '<option value="'+m+'"'+(m===mk?' selected':'')+'>'+monthLabel(m)+'</option>';
  }).join('');
  return '<div class="month-nav">'
    + '<button data-act="prevMonth" aria-label="Tháng trước">‹</button>'
    + '<select data-act="jumpMonth">'+monthOpts+'</select>'
    + '<button data-act="nextMonth" aria-label="Tháng sau">›</button>'
    + '</div>';
}
// vẽ lại tab đang mở (thẻ mục tiêu / thanh tháng có ở cả Sổ tay và Báo cáo)
function veLaiTabSoTay(){ if (state.tab === 'baocao') renderBaoCao(); else renderSoTay(); }
// danh sách các tháng có giao dịch + tháng đang xem + tháng hiện tại, mới nhất trước
function soTayMonthList(){
  var set = {};
  sortedJournalDates().forEach(function(d){ set[monthKey(d)] = true; });
  set[state.soTayMonth] = true;
  set[monthKey(todayStr())] = true;
  return Object.keys(set).sort().reverse();
}

// xuất toàn bộ Sổ tay ra file Excel (dùng để backup thủ công)
function exportExcel(){
  if (typeof XLSX === 'undefined'){ toast('Chưa tải được thư viện Excel (cần mạng lần đầu). Thử lại khi có mạng.', { loai:'err' }); return; }
  var thuCats = state.data.categories.thu;
  var chiCats = state.data.categories.chi;
  var dates = sortedJournalDates();
  var header = ['Ngày'];
  thuCats.forEach(function(c){ header.push('Thu: '+c.ten); });
  chiCats.forEach(function(c){ header.push('Chi: '+c.ten); });
  header.push('Tổng thu','Tổng chi','Số dư cuối ngày','Ghi chú');
  var rows = [header];
  dates.forEach(function(d){
    var e = state.data.journal[d];
    var row = [d];
    thuCats.forEach(function(c){ row.push(num((e.thu||{})[c.id]) || ''); });
    chiCats.forEach(function(c){ row.push(num((e.chi||{})[c.id]) || ''); });
    row.push(thuTotal(e), chiTotal(e), balanceAt(d), e.ghiChu||'');
    rows.push(row);
  });
  var ws = XLSX.utils.aoa_to_sheet(rows);
  var wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'So tay');
  XLSX.writeFile(wb, 'so-tien_' + todayStr() + '.xlsx');
}

/* ---- Sổ tay ---- */
function renderSoTay(){
  var root = document.getElementById('tabContent');
  if (!state.soTayMonth) state.soTayMonth = monthKey(todayStr());
  var mk = state.soTayMonth;
  var dates = sortedJournalDates();
  var monthDates = dates.filter(function(d){ return monthKey(d) === mk; }).sort();

  var tongThu = 0, tongChi = 0;
  monthDates.forEach(function(d){
    var e = state.data.journal[d];
    tongThu += thuTotal(e);
    tongChi += chiTotal(e);
  });
  // tháng hoàn toàn trước mốc khóa sổ (ngayBatDau) thì không còn tính vào số dư nữa -> hiện "—"
  var startMk = (state.data.settings.ngayBatDau || '').slice(0,7);
  var beforeLock = startMk && mk < startMk;
  var duDauThang = beforeLock ? null : balanceBeforeMonth(mk);
  // số dư cuối là số dư TỚI HÔM NAY với tháng đang chạy (cùng số với Dòng tiền → Theo ngày); khoản đã ghi trước cho ngày sau hôm nay
  // chưa tiêu nên không trừ vào đây. duHetThang = số tới hết tháng (gồm các khoản ghi trước), chỉ để giải thích phần chênh.
  var duHetThang = beforeLock ? null : (duDauThang + tongThu - tongChi);
  var duCuoiThang = beforeLock ? null : (mk === monthKey(todayStr()) ? balanceAt(todayStr()) : duHetThang);

  var thuCats = state.data.categories.thu;
  var cats = state.data.categories.chi;
  var editEntry = state.editingDate ? (state.data.journal[state.editingDate] || blankEntry()) : blankEntry();
  var editDate = state.editingDate || todayStr();
  // phần tiền trong ngày đang sửa mà do khoản vay/cho vay sinh ra: KHÓA, không cho sửa tay
  // (sửa ở đây thì số ở Sổ tay và tiến độ khoản vay lệch nhau ngay)
  var hasRefs = state.editingDate && (editEntry.refs||[]).length > 0;     // kể cả dòng chia đôi Quỹ chung: data-lock cộng lại đúng phần đó khi lưu

  var html = '';
  // màn rộng (>=1024px, CSS .cot2): cột trái = tổng quan + ghi nhanh + việc cần làm, cột phải = form + danh sách
  html += '<div class="cot2"><div class="cot-trai">';
  html += tongQuanHtml(mk, tongThu, tongChi, duDauThang, duCuoiThang, beforeLock, duHetThang);
  html += huongDanHtml();      // dưới thẻ số dư: số dư là thứ đầu tiên người dùng thấy
  if (beforeLock){
    html += '<div class="empty" style="margin-top:-6px">Tháng này trước mốc chốt số dư ('+state.data.settings.ngayBatDau+') nên không còn tính vào số dư — dữ liệu vẫn xem được bên dưới.</div>';
  }

  // Sổ tay chỉ giữ việc hằng ngày: tổng quan -> ghi nhanh -> việc cần làm -> danh sách giao dịch.
  // Hạn mức, mục tiêu, biểu đồ nằm ở tab Báo cáo (renderBaoCao, bieudo.js).
  html += viSoDuCardHtml(mk);
  html += dinhKyDenHanHtml();

  // Entry form — mặc định ẨN (thẻ "Ghi nhanh" lo việc thường ngày); mở khi đang sửa 1 ngày hoặc bấm "Nhập đầy đủ" ở Ghi nhanh
  // id=formGiaoDich: mốc để cuộn tới khi sửa ngày
  var formMo = !!(state.editingDate || state.fullFormOpen);
  var htmlTruocForm = html;
  html = '';
  html += '<div class="card" id="formGiaoDich"><div class="form-head"><h3>'+(state.editingDate? 'Sửa ngày '+editDate : 'Nhập đầy đủ')+'</h3>'
    + (state.editingDate ? '' : '<button class="btn secondary sm" data-act="formToggle" aria-expanded="true">Thu gọn ▴</button>') + '</div>';
  html += '<div class="form-row">';
  // đang sửa thì KHÓA ngày: đổi ngày ở đây từng ghi đè ngày đích và để nguyên ngày gốc (tiền nhân đôi/mất)
  html += '<div><label>Ngày'+(state.editingDate ? ' <span style="color:var(--muted);font-weight:400">(không đổi được khi sửa)</span>' : '')+'</label><input type="date" id="f_date" value="'+editDate+'"'+(state.editingDate ? ' disabled' : '')+'></div>';
  // chọn ví chỉ cho thêm MỚI: sửa 1 ngày cũ không biết dòng nào của ví nào, nên ví từng dòng
  // chỉnh ở bảng chi tiết. Khoản vay/cho vay luôn đi theo ví của chính khoản đó.
  if ((state.data.wallets || []).length > 1 && !state.editingDate){
    html += '<div><label>Ví / nguồn tiền</label><select id="f_wallet">'
      + viOptionsHtml(viDienSan()) + '</select></div>';
  }
  html += '</div>';
  // THU và CHI là 2 khối riêng (màu + viền + tiêu đề), nhưng vẫn CÙNG 1 form / 1 nút Lưu:
  // saveEntry là đường lưu duy nhất, tách thành 2 form là dựng đường lưu thứ hai.
  html += '<div class="form-sec thu"><div class="form-sec-head">'+icon('arrow-down')+' Khoản thu</div>';
  html += '<div class="form-row">';
  if (!thuCats.length){
    html += '<div class="empty">Chưa có danh mục thu — thêm ở tab "Cài đặt".</div>';
  }
  thuCats.forEach(function(c){
    var lockThu = hasRefs ? entryRefSum(editEntry, 'thu', c.id) : 0;
    var vt = num((editEntry.thu||{})[c.id]) - lockThu;
    if (vt <= 0) vt = '';
    var roThu = !!VN_ONLY_THU[c.id] && !vt;
    html += '<div><label>'+esc(c.ten)
      + (lockThu > 0 ? ' <span style="color:var(--muted);font-weight:400">(+'+fmt(Math.round(lockThu))+' khóa từ '+(c.id === 'dauTuThu' ? 'Đầu tư' : 'Vay-Nợ')+')</span>' : '')
      + '</label><input type="text" inputmode="numeric" autocomplete="off" class="money f_thu" data-cat="'+c.id+'" data-lock="'+lockThu+'" value="'+veSo(vt)+'" placeholder="0"'
      + (roThu ? ' readonly tabindex="-1" style="background:var(--bg);color:var(--muted)" title="Danh mục này chỉ ghi được từ '+(c.id === 'dauTuThu' ? 'Công cụ → Đầu tư' : 'tab Vay - Nợ')+'"' : '')
      + '>';
    if (VN_ONLY_THU[c.id]){
      html += '<div class="empty" style="padding:2px 0 0;font-size:11px;text-align:left">'
        + (c.id === 'dauTuThu' ? (roThu ? 'Ghi ở Công cụ → Đầu tư (Thu về) — tự hạch toán sang đây.' : 'Số này nhập tay, không gắn khoản đầu tư nào. Nên xóa và ghi ở Công cụ → Đầu tư.')
          : (roThu ? 'Ghi ở tab Vay - Nợ — tự hạch toán sang đây.'
                 : 'Số này nhập tay, không gắn khoản vay nào. Nên xóa và tạo khoản ở tab Vay - Nợ.'))
        + '</div>';
    }
    html += '</div>';
  });
  html += '</div></div>';     // đóng form-row + khối THU
  html += '<div class="form-sec chi"><div class="form-sec-head">'+icon('arrow-up')+' Khoản chi</div>';
  html += '<div class="form-row">';
  if (!cats.length){
    html += '<div class="empty">Chưa có danh mục chi — thêm ở tab "Cài đặt".</div>';
  }
  cats.forEach(function(c){
    var lockChi = hasRefs ? entryRefSum(editEntry, 'chi', c.id) : 0;
    var v = num((editEntry.chi||{})[c.id]) - lockChi;
    if (v <= 0) v = '';
    var roChi = !!VN_ONLY_CHI[c.id] && !v;
    html += '<div><label>'+esc(c.ten)
      + (lockChi > 0 ? ' <span style="color:var(--muted);font-weight:400">(+'+fmt(Math.round(lockChi))+' khóa từ '+(c.id === 'dauTuVon' ? 'Đầu tư' : 'Vay-Nợ')+')</span>' : '')
      + '</label><input type="text" inputmode="numeric" autocomplete="off" class="money f_chi" data-cat="'+c.id+'" data-lock="'+lockChi+'" value="'+veSo(v)+'" placeholder="0"'
      + (roChi ? ' readonly tabindex="-1" style="background:var(--bg);color:var(--muted)" title="Danh mục này chỉ ghi được từ '+(c.id === 'dauTuVon' ? 'Công cụ → Đầu tư' : 'tab Vay - Nợ')+'"' : '')
      + '>';
    if (VN_ONLY_CHI[c.id]){
      html += '<div class="empty" style="padding:2px 0 0;font-size:11px;text-align:left">'
        + (c.id === 'dauTuVon' ? (roChi ? 'Ghi ở Công cụ → Đầu tư (Bỏ vốn) — tự hạch toán sang đây.' : 'Số này nhập tay, không gắn khoản đầu tư nào. Nên xóa và ghi ở Công cụ → Đầu tư.')
          : (roChi ? 'Ghi ở tab Vay - Nợ (thêm khoản cho vay) — tự hạch toán sang đây.'
                 : 'Số này nhập tay, không gắn khoản cho vay nào. Nên xóa và tạo khoản ở tab Vay - Nợ.'))
        + '</div>';
    }
    if (c.id === 'traNo' && !state.editingDate){
      // chỉ hiện khoản vay còn kỳ CHƯA ĐÓNG — khoản đã đóng hết kỳ mà vẫn cho chọn
      // thì sinh ra bản ghi trả nợ khống (P0-3)
      var activeVN = (state.data.vayNo.vayNoPhaiTra||[]).filter(function(l){
        return loanIsActive(l) && !l.tatToan && tienDoTraNo(l).kyTiepIdx >= 0;
      });
      if (activeVN.length){
        html += '<select id="sotay_selVayNo" data-act="soTayChonVayNo" style="margin-top:4px;width:100%;font-size:12px">'
          + '<option value="">— chọn khoản vay (tùy chọn) —</option>'
          + activeVN.map(function(l){
              var td = tienDoTraNo(l);
              var thieu = conThieuKy(l, td.kyTiepIdx, td.sch);
              return '<option value="'+l.id+'">'+esc(l.ten)+' ('+td.daTraKy+'/'+td.tongKy+' kỳ, kỳ '+(td.kyTiepIdx+1)+' còn '+fmt(Math.round(thieu))+')</option>';
            }).join('')
          + '</select>';
      }
    }
    html += '</div>';
  });
  html += '</div></div>';     // đóng form-row + khối CHI
  if (hasRefs){
    html += '<div class="empty" style="padding:0 0 4px">Ngày này có giao dịch do khoản vay/cho vay sinh ra (phần "khóa"). Ô nhập chỉ chứa phần nhập tay; phần khóa muốn sửa thì vào tab Vay - Nợ.</div>';
  }
  html += '<label>Nội dung</label><input type="text" id="f_ghichu" value="'+(editEntry.ghiChu||'').replace(/"/g,'&quot;')+'" placeholder="Ghi chú...">';
  html += '<div style="margin-top:12px;display:flex;gap:8px">';
  html += '<button class="btn" data-act="saveEntry">'+(state.editingDate?'Cập nhật':'Lưu')+'</button>';
  if (state.editingDate) html += '<button class="btn secondary" data-act="cancelEdit">Hủy</button>';
  html += '</div></div>';
  var formHtml = html;
  html = htmlTruocForm;
  html += '</div><div class="cot-phai">';
  if (formMo) html += formHtml;

  // Table + tìm kiếm/lọc
  var hasRange = !!(state.soTayFrom && state.soTayTo);
  var baseDates = hasRange ? dates.filter(function(d){ return d >= state.soTayFrom && d <= state.soTayTo; }) : monthDates;
  var kw = (state.soTaySearch||'').trim().toLowerCase();
  // tìm cả trong nội dung từng dòng chi tiết, không chỉ ghi chú chung của ngày
  var displayDates = kw ? baseDates.filter(function(d){
    var ed = state.data.journal[d];
    if ((ed.ghiChu||'').toLowerCase().indexOf(kw) !== -1) return true;
    return entryItems(ed).some(function(it){ return (it.ghiChu||'').toLowerCase().indexOf(kw) !== -1 || nhanChuoi(it).toLowerCase().indexOf(kw) !== -1; });
  }) : baseDates;
  // lọc theo danh mục: giữ ngày có phát sinh ở danh mục đó (tiền nằm ở bucket thu/chi của ngày)
  var catSel = (state.soTayCat || '').split(':');
  if (catSel.length === 2 && catSel[1]){
    displayDates = displayDates.filter(function(d){
      return num((state.data.journal[d][catSel[0]] || {})[catSel[1]]) > 0;
    });
  }
  // ngày chỉ có dòng chia đôi Quỹ chung (khoản của người kia, mình không tiêu gì): không có gì để xem ở Sổ tay (tiền thật)
  displayDates = displayDates.filter(function(d){ return !qcNgayChiCoBu(state.data.journal[d]); });
  var filterActive = !!(state.soTaySearch || state.soTayFrom || state.soTayTo || state.soTayCat);

  html += nhapCardHtml();
  html += ngayListHtml(displayDates, hasRange, filterActive, catSel, mk);

  // Biểu đồ: js/bieudo.js (SVG tự vẽ, 3 tab)

  html += '</div></div>';
  html += '<div class="qa-spacer"></div>' + qaBarHtml();       // đệm để thanh nổi không che khoản cuối cùng
  root.innerHTML = html;
  state.soTayVuaGhi = null;
}

/* ====================================================================
   CHI TIẾT THEO NGÀY — mỗi ngày là 1 nhóm: tiêu đề (Hôm nay / Thứ Ba, tổng thu & chi) + thẻ các khoản.
   Mỗi khoản = 1 dòng items[] (nhập tay) hoặc 1 ref (do khoản vay sinh ra, CHỈ ĐỌC: sửa ở đây sẽ làm
   số Sổ tay lệch tiến độ khoản vay, nên bấm vào là nhảy sang tab Vay - Nợ).
   Bấm 1 khoản = mở Sửa / Xóa; bấm tiêu đề ngày = mở số dư cuối ngày + Xóa cả ngày.
   Sửa/xóa 1 dòng tự cộng/trừ lại entry.thu/chi tương ứng (entryUpdateItem / entryDeleteItem),
   nên tổng của ngày luôn khớp — không có bước tính lại riêng nào.
   Vuốt (js/motion.js) tìm nhóm ngày qua class .dl-day + data-date.
   ==================================================================== */
var SO_NGAY_HIEN = 10;     // số ngày hiện mỗi lần ở "Chi tiết theo ngày" (bấm "Xem thêm" để hiện thêm từng đợt)
var THU_TRONG_TUAN = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
// "Hôm nay" / "Hôm qua" / "Thứ Ba" cho tiêu đề nhóm ngày
function ngayTenNgan(d){
  var p = d.split('-'), t = new Date(+p[0], +p[1] - 1, +p[2]);
  var hq = new Date(); hq.setDate(hq.getDate() - 1);
  if (d === todayStr()) return 'Hôm nay';
  if (d === hq.getFullYear() + '-' + pad2(hq.getMonth() + 1) + '-' + pad2(hq.getDate())) return 'Hôm qua';
  return THU_TRONG_TUAN[t.getDay()];
}
// "Thứ Năm, 8 tháng 10" (thêm năm khi xem khoảng ngày hoặc khác năm hiện tại)
function ngayTenDai(d, kemNam){
  var p = d.split('-'), t = new Date(+p[0], +p[1] - 1, +p[2]);
  return THU_TRONG_TUAN[t.getDay()] + ', ' + (+p[2]) + ' tháng ' + (+p[1]) + ((kemNam || p[0] !== todayStr().slice(0, 4)) ? ' năm ' + p[0] : '');
}
function dlSoTien(kind, v){ return (kind === 'thu' ? '+' : '−') + fmt(Math.round(num(v))); }
// ô sửa 1 khoản (cùng id với bản cũ nên stSaveItem không đổi)
function dlSuaHtml(date, it){
  var kind = it ? it.kind : 'chi', catId = it ? it.catId : '';
  var opt = function(k){
    return (state.data.categories[k] || []).map(function(c){
      return '<option value="'+k+'|'+c.id+'"'+((kind===k && catId===c.id)?' selected':'')+'>'
           + (k==='thu'?'Thu · ':'Chi · ') + esc(c.ten) + '</option>';
    }).join('');
  };
  return '<div class="dl-edit">'
    + '<select id="st_it_cat" aria-label="Danh mục"><option value="">— chọn danh mục —</option>' + opt('thu') + opt('chi') + '</select>'
    + ((state.data.wallets || []).length > 1
        ? '<select id="st_it_wallet" aria-label="Ví / nguồn tiền">' + viOptionsHtml(it ? viCuaItem(it) : viDienSan()) + '</select>' : '')
    + '<input type="text" inputmode="numeric" autocomplete="off" class="money" id="st_it_tien" placeholder="0" aria-label="Số tiền" value="'+(it ? veSo(num(it.soTien)) : '')+'">'
    + '<input type="text" id="st_it_note" placeholder="Nội dung..." aria-label="Nội dung" value="'+(it ? esc(it.ghiChu) : '')+'">'
    + '<input type="text" id="st_it_nhan" placeholder="Nhãn (tùy chọn)" aria-label="Nhãn" list="st_it_nhan_goiy" autocomplete="off" value="'+(it ? esc(nhanChuoi(it)) : '')+'">'
    + '<datalist id="st_it_nhan_goiy">' + nhanThongKe().slice(0, 30).map(function(r){ return '<option value="'+esc(r.ten)+'">'; }).join('') + '</datalist>'
    + qcSuaDongHtml(it)
    + '<div class="dl-edit-btn"><button type="button" class="btn sm" data-act="stSaveItem" data-date="'+date+'" data-iid="'+(it ? it.iid : '')+'">'+icon('check')+' Lưu</button>'
    + '<button type="button" class="btn secondary sm" data-act="stCancelItem">Hủy</button></div></div>';
}
// dòng phụ của một khoản: giờ ghi (nếu có) đứng đầu, rồi danh mục / ví / nhãn
function dlGioVaChu(it, chu, ngay){
  var gio = itemGioHien(it, ngay);
  return gio ? (chu ? gio + ' · ' + chu : gio) : chu;
}
function dlDongHtml(date, it){
  if (state.soTayEditIid === it.iid) return '<div class="dl-row dang-sua">' + dlSuaHtml(date, it) + '</div>';
  var e = state.data.journal[date] || {};
  var mo = (state.soTayOpenIid === it.iid), ten = catTen(it.kind, it.catId);
  var vi = ((state.data.wallets || []).length > 1) ? ' · ' + esc(viTen(viCuaItem(it))) : '';
  // dữ liệu cũ (chưa có dòng chi tiết): mọi khoản của ngày mang nguyên ghi chú chung của cả ngày -> lặp lại ở từng dòng thì rối,
  // lấy tên danh mục làm tiêu đề (chữ ghi chú vẫn ở ô Sửa)
  var ghiChung = !!(it.ghiChu && e.ghiChu === it.ghiChu && entryItems(e).length > 1);
  var tieuDe = (it.ghiChu && !ghiChung) ? it.ghiChu : ten;
  return '<div class="dl-row'+(mo ? ' mo' : '')+(it.iid === state.soTayVuaGhi ? ' anim-moi' : '')+'">'
    + '<div class="dl-main" role="button" tabindex="0" aria-expanded="'+mo+'" data-act="stItem" data-iid="'+it.iid+'">'
    +   '<span class="dl-dot" style="--c:'+catMau(it.kind, it.catId)+'" aria-hidden="true"></span>'
    +   '<span class="dl-txt"><span class="dl-t1">'+esc(tieuDe)+'</span><span class="dl-t2">'+dlGioVaChu(it, ((tieuDe === ten ? vi.replace(/^ · /, '') : esc(ten)+vi) + itemNhan(it).map(function(t){ return ' · #'+esc(t); }).join('') + qcDongNhan(date, it)).replace(/^ · /, ''), date)+'</span></span>'
    +   '<span class="dl-amt '+it.kind+'">'+dlSoTien(it.kind, it.soTien)+'</span>'
    + '</div>'
    + (mo ? '<div class="dl-act"><button type="button" class="btn secondary sm" data-act="stEditItem" data-date="'+date+'" data-iid="'+it.iid+'">'+icon('pencil')+' Sửa</button>'
          + '<button type="button" class="btn secondary sm nguy" data-act="stDelItem" data-date="'+date+'" data-iid="'+it.iid+'">'+icon('trash')+' Xóa</button></div>' : '')
    + '</div>';
}
// ghi chú của khoản do Vay - Nợ sinh ra thường bắt đầu bằng đúng nhãn ("Tất toán: Vay xe"): bỏ phần trùng để không hiện "Tất toán — Tất toán: Vay xe"
function dlGhiChuRef(r){
  var nhan = REF_LABEL[r.loai] || '', n = String(r.note || '');
  return nhan && n.indexOf(nhan + ':') === 0 ? n.slice(nhan.length + 1).replace(/^\s+/, '') || n : n;
}
function dlRefHtml(r){
  var m = REF_MAP[r.loai];
  if (!m) return '';
  var ten = catTen(m.kind, m.cat);
  var vi = ((state.data.wallets || []).length > 1) ? ' · ' + esc(viTen(viCuaRef(r))) : '';
  var dt = r.loai === 'dauTuVon' || r.loai === 'dauTuThu';
  return '<div class="dl-row ref"><div class="dl-main" role="button" tabindex="0" data-act="'+(dt ? 'goDauTu' : 'goVayNo')+'" title="'+(dt ? 'Sửa ở Công cụ → Đầu tư' : 'Sửa ở tab Vay - Nợ')+'">'
    + '<span class="dl-dot" style="--c:'+catMau(m.kind, m.cat)+'" aria-hidden="true"></span>'
    + '<span class="dl-txt"><span class="dl-t1">'+esc(REF_LABEL[r.loai] || r.loai)+(r.ky != null ? ' · kỳ '+(num(r.ky)+1) : '')+(r.note ? ' — '+esc(dlGhiChuRef(r)) : '')+'</span>'
    +   '<span class="dl-t2">'+esc(ten)+vi+' · '+icon('lock')+(dt ? ' Đầu tư' : ' Vay-Nợ')+'</span></span>'
    + '<span class="dl-amt '+m.kind+'">'+dlSoTien(m.kind, r.soTien)+'</span>'
    + '</div></div>';
}
function dlNgayHtml(d, kemNam){
  var e = state.data.journal[d];
  // dòng chia đôi Quỹ chung không phải tiền ra vào ví (cộng lại bằng 0 trong ngày): không hiện ở Sổ tay
  var items = entryItems(e), refs = refsThat(e);
  var thu = thuTotal(e), chi = chiTotal(e), mo = (state.soTayDetailDate === d);
  var h = '<section class="dl-day'+(mo ? ' mo' : '')+'" data-date="'+d+'">'
    + '<div class="dl-head" role="button" tabindex="0" aria-expanded="'+mo+'" data-act="stToggleDetail" data-date="'+d+'" title="Số dư cuối ngày, xóa cả ngày">'
    +   '<span class="dl-d"><b>'+ngayTenNgan(d)+'</b><small>'+ngayTenDai(d, kemNam)+' · '+(items.length + refs.length)+' khoản</small></span>'
    +   '<span class="dl-t">'+(thu ? '<span class="thu">+'+fmt(Math.round(thu))+'</span>' : '')+(chi ? '<span class="chi">−'+fmt(Math.round(chi))+'</span>' : '')+'</span>'
    + '</div>';
  if (mo){
    h += '<div class="dl-dayact"><span>Số dư cuối ngày <b>'+fmt(balanceAt(d))+'</b></span>'
      + '<button type="button" class="btn secondary sm nguy" data-act="delDay" data-date="'+d+'">'+icon('trash')+' Xóa cả ngày</button></div>';
  }
  h += '<div class="dl-card">';
  if (!items.length && !refs.length) h += '<div class="empty" style="text-align:left">Ngày này chưa có khoản nào.</div>';
  // khoản ghi sau nằm trên (items[] xếp theo thứ tự ghi); khoản do Vay-Nợ sinh ra (refs) không có giờ ghi nên xếp dưới cùng
  items.slice().reverse().forEach(function(it){ h += dlDongHtml(d, it); });
  refs.forEach(function(r){ h += dlRefHtml(r); });
  return h + '</div></section>';
}
/* TỔNG KẾT QUẢ TÌM / LỌC: cộng đúng các DÒNG (dòng nhập tay và khoản do Vay - Nợ sinh ra) khớp từ khóa và / hoặc danh mục, không phải cả ngày
   có dòng khớp. Cùng cách khớp với bộ lọc ở renderSoTay: từ khóa tìm trong ghi chú của dòng và nhãn (khoản Vay - Nợ: trong ghi chú của nó).
   Trả { n: số dòng, ngay: số ngày có dòng khớp, chi, thu }. */
function locTongKet(dates, kw, catSel){
  var r = { n: 0, ngay: 0, chi: 0, thu: 0 }, cat = (catSel && catSel.length === 2 && catSel[1]) ? catSel : null;
  dates.forEach(function(d){
    var e = state.data.journal[d], co = false;
    var them = function(kind, catId, soTien){
      if (cat && !(kind === cat[0] && catId === cat[1])) return;
      r.n++; co = true;
      if (kind === 'thu') r.thu += num(soTien); else r.chi += num(soTien);
    };
    entryItems(e).forEach(function(it){
      if (kw && (it.ghiChu || '').toLowerCase().indexOf(kw) === -1 && nhanChuoi(it).toLowerCase().indexOf(kw) === -1) return;
      them(it.kind, it.catId, it.soTien);
    });
    (e.refs || []).forEach(function(rf){
      var m = refMap(rf);
      if (!m || rf.loai === 'quyBu' || (kw && String(rf.note || '').toLowerCase().indexOf(kw) === -1)) return;
      them(m.kind, m.cat, rf.soTien);
    });
    if (co) r.ngay++;
  });
  return r;
}
function locTongKetHtml(displayDates, hasRange, mk){
  var kw = (state.soTaySearch || '').trim().toLowerCase(), catSel = (state.soTayCat || '').split(':');
  var coCat = catSel.length === 2 && !!catSel[1];
  if (!(kw || coCat) || !displayDates.length) return '';
  var r = locTongKet(displayDates, kw, catSel);
  if (!r.n) return '';
  var nhan = (kw ? '"' + esc(state.soTaySearch.trim()) + '"' : '') + (kw && coCat ? ' · ' : '') + (coCat ? esc(catTenTheoId(catSel[0], catSel[1])) : '');
  var laThu = r.thu > 0 && r.chi === 0, chinh = laThu ? r.thu : r.chi, lop = laThu ? 'thu' : 'chi';
  var h = '<div class="loc-tong"><div class="loc-tong-1"><b>' + nhan + '</b>: <b>' + r.n + ' khoản</b> trong ' + r.ngay + ' ngày · '
    + (laThu ? 'thu' : 'chi') + ' <b class="' + lop + '">' + fmt(Math.round(chinh)) + '</b>'
    + (r.thu > 0 && r.chi > 0 ? ' · thu <b class="thu">' + fmt(Math.round(r.thu)) + '</b>' : '')
    + ' · TB ' + fmt(Math.round(chinh / r.n)) + '/khoản</div>';
  var truoc = null;
  if (!hasRange){
    var pm = monthKeyAdd(mk, -1);
    truoc = locTongKet(Object.keys(state.data.journal).filter(function(d){ return monthKey(d) === pm; }), kw, catSel);
    var tr = laThu ? truoc.thu : truoc.chi;
    if (truoc.n) {
      var pct = bdPhanTram(chinh, tr);
      h += '<div class="loc-tong-2">Tháng ' + parseInt(pm.slice(5), 10) + ': ' + truoc.n + ' khoản · ' + fmt(Math.round(tr))
        + (pct != null && Math.abs(pct) >= 1 ? ' (' + (pct > 0 ? '+' : '−') + Math.abs(pct) + '%)' : '') + '</div>';
    }
  }
  h += giaiThichSo([{ ten: 'Tổng', ct: 'Cộng các DÒNG khớp ' + (kw ? 'từ khóa' : '') + (kw && coCat ? ' và ' : '') + (coCat ? 'danh mục' : '') + ' trong các ngày đang hiện (không phải cả ngày có dòng khớp). TB = tổng ÷ số khoản.',
    pt: soGt(chinh) + ' ÷ ' + r.n + ' khoản = ' + soGt(chinh / r.n) + '/khoản' + (truoc && truoc.n ? ' · tháng trước ' + soGt(laThu ? truoc.thu : truoc.chi) + ' (' + truoc.n + ' khoản)' : '') }], 'Cách tính');
  return h + '</div>';
}
// tiêu đề "Chi tiết theo ngày" + 3 nút (tìm & lọc, xuất Excel, nhập từ file) + bộ lọc + danh sách nhóm ngày
function ngayListHtml(displayDates, hasRange, filterActive, catSel, mk){
  var h = '<div class="dl"><div class="dl-bar"><h3>Chi tiết theo ngày</h3><div class="dl-tools">'
    + '<button type="button" class="icon-btn'+((state.soTayLocMo || filterActive) ? ' on' : '')+'" data-act="stLocMo" title="Tìm kiếm và lọc" aria-label="Tìm kiếm và lọc" aria-expanded="'+!!(state.soTayLocMo || filterActive)+'">'+icon('search')+'</button>'
    + '<button type="button" class="icon-btn" data-act="exportExcel" title="Xuất Excel" aria-label="Xuất Excel">'+icon('upload')+'<span class="ib-t">Xuất</span></button>'
    + '<button type="button" class="icon-btn" data-act="impMo" title="Nhập từ file" aria-label="Nhập từ file">'+icon('download')+'<span class="ib-t">Nhập</span></button>'
    + '</div></div>';
  if (state.soTayLocMo || filterActive){
    h += '<div class="search-row">'
      + '<div class="fld"><label>Tìm nội dung</label><input type="text" data-act="soTaySearchInput" value="'+(state.soTaySearch||'').replace(/"/g,'&quot;')+'" placeholder="Từ khóa trong ghi chú..."></div>'
      + '<div class="fld"><label>Danh mục</label><select data-act="soTayCatInput">'+soTayCatOptions(state.soTayCat)+'</select></div>'
      + '<div class="fld"><label>Từ ngày</label><input type="date" data-act="soTayFromInput" value="'+(state.soTayFrom||'')+'"></div>'
      + '<div class="fld"><label>Đến ngày</label><input type="date" data-act="soTayToInput" value="'+(state.soTayTo||'')+'"></div>'
      + (filterActive ? '<div class="fld" style="flex:0"><label>&nbsp;</label><button class="btn secondary sm" data-act="soTayClearFilter">Xóa lọc</button></div>' : '')
      + '</div>';
  }
  if (hasRange){
    h += '<div class="empty" style="padding:0 0 8px">Đang lọc theo khoảng ngày ('+state.soTayFrom+' '+icon('arrow-right','ic-mui')+' '+state.soTayTo+'), danh sách dưới không theo tháng đang chọn ở trên nữa.</div>';
  }
  h += locTongKetHtml(displayDates, hasRange, mk);
  if (!displayDates.length){
    h += filterActive
      ? '<div class="empty-box">Không có giao dịch khớp với bộ lọc.'
        + '<div><button class="btn secondary sm" data-act="soTayClearFilter">Xóa lọc</button></div></div>'
      : '<div class="empty-box">Chưa có giao dịch trong '+monthLabel(mk)+'. Bấm "Ghi nhanh" bên dưới để ghi khoản đầu tiên.</div>';
  } else {
    // mặc định chỉ hiện SO_NGAY_HIEN ngày gần nhất của tháng cho trang đỡ dài; đang tìm / lọc thì hiện hết
    var ds = displayDates.slice().sort().reverse();
    var hien = filterActive ? ds : ds.slice(0, state.soTayGioiHan[mk] || SO_NGAY_HIEN);
    hien.forEach(function(d){ h += dlNgayHtml(d, hasRange); });
    if (hien.length < ds.length){
      h += '<div class="dl-them"><button type="button" class="btn secondary" data-act="stThem" data-mk="'+mk+'">Xem thêm '+Math.min(SO_NGAY_HIEN, ds.length - hien.length)+' ngày</button>'
        + '<small>Đang hiện '+hien.length+'/'+ds.length+' ngày</small></div>';
    }
  }
  return h + '</div>';
}

/* ====================================================================
   MỤC TIÊU TIẾT KIỆM — card tiến độ. Logic ở state.js (mucTieuTienDo); khai báo ở tab Cài đặt.
   ==================================================================== */
function mucTieuCardHtml(){
  var gs = state.data.mucTieu || [];
  if (!gs.length) return '';
  var hom = todayStr(), tongDa = 0;
  var hanTxt = function(g){ return g.hanChot ? g.hanChot.slice(5)+'/'+g.hanChot.slice(0, 4) : ''; };
  var h = '';
  gs.forEach(function(g){
    var t = mucTieuTienDo(g, hom);
    tongDa += t.da;
    var mau = t.xong ? 'done' : (t.quaHan ? 'over' : 'mt'), tr, note;
    if (t.xong){ tr = '<span class="mt-st ok">Hoàn thành</span>'; note = 'Đã đủ mục tiêu' + (g.hanChot ? ', kịp trước ' + hanTxt(g) : '') + '.'; }
    else if (t.quaHan){ tr = '<span class="mt-st over">Quá hạn</span>'; note = 'Đã quá hạn ' + hanTxt(g) + ', còn thiếu ' + fmt(Math.round(t.conThieu)) + '.'; }
    else {
      tr = g.hanChot ? '<span class="mt-st">Hạn ' + hanTxt(g) + '</span>' : '';
      note = t.canMoiThang != null
        ? 'Gom thêm khoảng ' + fmt(Math.round(t.canMoiThang)) + ' mỗi tháng là kịp hạn ' + hanTxt(g) + '.'
        : 'Còn thiếu ' + fmt(Math.round(t.conThieu)) + '.';
    }
    h += '<div class="mt-c"><div class="mt-r">' + bcVong(t.pct, mau, Math.round(t.pct * 100) + '%', '')
      + '<div class="mt-b"><div class="mt-h"><b class="mt-ten">'+esc(g.ten)+'</b>'
      + (t.theoVi ? '<span class="vi-chip">'+esc(viTen(g.walletId))+'</span>' : '') + tr + '</div>'
      + '<div class="mt-big">'+fmt(Math.round(t.da))+'</div><div class="mt-dich">/ '+fmt(Math.round(t.dich))+'</div></div></div>'
      + '<div class="mt-f"><span class="mt-note'+(t.quaHan ? ' over' : (t.xong ? ' ok' : ''))+'">'+note+'</span>'
      + ((t.theoVi || t.xong) ? '' : '<button type="button" class="btn secondary sm" data-act="mtGom" data-id="'+esc(g.id)+'">+ Gom thêm</button>') + '</div></div>';
  });
  var gt = gs.map(function(g){
    var t = mucTieuTienDo(g, hom);
    var pt = 'đã gom ' + soGt(t.da) + ' (' + (t.theoVi ? 'số dư ví ' + esc(viTen(g.walletId)) : 'gom tay') + ') · còn thiếu ' + ptCong([t.dich, -t.da], t.conThieu);
    if (t.canMoiThang != null) pt += ' · ' + soGt(t.conThieu) + ' ÷ ' + t.soThangCon + ' tháng = ' + soGt(t.canMoiThang) + ' mỗi tháng';
    return { ten: esc(g.ten), ct: t.canMoiThang != null ? 'Còn thiếu ÷ số tháng còn lại tới hạn (tính cả tháng này).' : '', pt: pt };
  });
  return '<div class="card bc-card" id="cardMucTieu"><h3 class="bc-h"><span>Mục tiêu tiết kiệm</span><span class="bc-h-s">'+fmt(Math.round(tongDa))+' đã gom</span></h3>'
    + '<div class="mt-list">' + h + '</div>' + giaiThichSo(gt, 'Cách tính các số này') + '</div>';
}

/* ====================================================================
   KHOẢN ĐỊNH KỲ ĐẾN HẠN — card nhắc ở đầu Sổ tay. Mẫu khai báo ở tab Cài đặt;
   logic nằm ở state.js (dinhKyDenHan / dinhKyGhi). Bấm "Ghi vào Sổ tay" mới có tiền.
   Khoản CHƯA tới hạn chỉ hiện khi bấm vào nó ở chuông (state.dkSom = 'id|mk'): nút "Ghi hôm nay" ghi sớm vào hôm nay
   (đã trả / nhận trước hạn). Bình thường thẻ chỉ có khoản đã tới hạn, không làm Sổ tay dài thêm.
   ==================================================================== */
function dinhKyDenHanHtml(){
  var homNay = todayStr();
  var ds = dinhKyDenHan(homNay, state.dkSom ? NHAC_HAN_NGAY : 0).filter(function(x){
    return x.han <= homNay || state.dkSom === x.dk.id + '|' + x.mk;
  });
  if (!ds.length) return '';
  var denHan = ds.filter(function(x){ return x.han <= homNay; }).length;
  var h = '<div class="card dk-card k-act" id="cardDinhKy"><h3 style="display:flex;align-items:center;gap:8px">'
    + (denHan ? 'Khoản định kỳ đến hạn <span class="hm-badge over">'+denHan+'</span>' : 'Khoản định kỳ sắp tới') + '</h3>';
  ds.forEach(function(x){
    var k = x.dk, daGhi = x.daGhi > 0, som = x.han > homNay;
    // tháng này đã ghi TAY vào danh mục: hỏi "ghi thêm hay chốt", ô tiền điền sẵn phần còn thiếu (không thì để trống)
    var dienSan = daGhi ? Math.max(0, x.tien - x.daGhi) : x.tien;
    h += '<div class="dk-row">'
      + '<div class="dk-main"><div class="dk-ten">'+esc(k.ten)
        + ((state.data.wallets || []).length > 1 ? ' <span class="vi-chip">'+esc(viTen(viCuaItem(k)))+'</span>' : '') + '</div>'
        + '<div class="dk-sub">'+(k.kind === 'thu' ? 'Thu' : 'Chi')+' · '+esc(catTen(k.kind, k.catId))+' · hạn '+ngayVN(x.han).slice(0, 5)+(som ? ' · chưa tới hạn' : '')+'</div>'
        + (daGhi ? '<div class="dk-sub">Tháng này đã ghi '+fmt(Math.round(x.daGhi))+(x.ngayGhi ? ' (ngày '+ngayVN(x.ngayGhi).slice(0, 5)+')' : '')+' · mẫu '+fmt(Math.round(x.tien))+'. Ghi thêm hay chốt?</div>' : '')
        + '</div>'
      + '<input type="text" inputmode="numeric" autocomplete="off" class="money dk-in '+k.kind+'" id="dk_tien_'+esc(k.id)+'" value="'+(dienSan > 0 ? fmt(Math.round(dienSan)).replace(/[^\d.]/g, '') : '')+'" aria-label="'+(daGhi ? 'Số tiền ghi thêm cho kỳ này' : 'Số tiền thật của kỳ này (đang điền sẵn số mẫu)')+'">'
      + '<div class="dk-btn"><button class="btn sm" data-act="dkGhi" data-id="'+esc(k.id)+'" data-mk="'+x.mk+'"'+(daGhi ? ' data-daghi="1"' : '')
        + (som ? ' title="Đã '+(k.kind === 'thu' ? 'nhận' : 'trả')+' trước hạn: ghi vào hôm nay"' : '')+'>'+(daGhi ? 'Ghi thêm' : (som ? 'Ghi hôm nay' : 'Ghi vào Sổ tay'))+'</button>'
      + '<button class="btn secondary sm" data-act="dkBo" data-id="'+esc(k.id)+'" data-mk="'+x.mk+'"'+(daGhi ? ' data-chot="1"' : '')+' title="'+(daGhi ? 'Số đã ghi là đủ, không ghi thêm gì (không ghi giao dịch)' : 'Không ghi khoản này trong tháng này')+'">'+(daGhi ? 'Đủ rồi, chốt' : 'Bỏ qua')+'</button></div>'
      + '</div>';
  });
  return h + '</div>';
}

/* ====================================================================
   SỐ DƯ THEO VÍ + chuyển tiền giữa ví (chỉ hiện khi có từ 2 ví trở lên).
   Số dư tính tới hết tháng đang xem, cùng mốc với ô "Số dư cuối tháng".
   Logic dữ liệu nằm ở state.js (soDuTheoVi, chuyenViThem, chuyenViXoa).
   ==================================================================== */
function viSoDuCardHtml(mk){
  var ws = state.data.wallets || [];
  if (ws.length < 2) return '';
  var ds = (state.data.chuyenVi || []).filter(function(t){ return monthKey(t.ngay) === mk; })
    .sort(function(a, b){ return a.ngay < b.ngay ? 1 : (a.ngay > b.ngay ? -1 : 0); });
  // số dư từng ví đã nằm ở thẻ tổng quan; thẻ này chỉ hiện khi đang chuyển tiền hoặc tháng có lần chuyển
  if (!state.viFormOpen && !ds.length) return '';
  // nút "Chuyển ví" đã có ở dải "Số dư theo ví" (viTheHtml) nên thẻ này không lặp lại: chỉ là form chuyển + dòng TỔNG tháng, bấm mới bung lịch sử
  var h = '<div class="card k-wal">';
  if (state.viFormOpen){
    h += '<h3>Chuyển tiền giữa ví</h3>';
    var tuMd = walletById(viDienSan()) ? viDienSan() : ws[0].id;
    var denMd = (ws.find(function(w){ return w.id !== tuMd; }) || ws[1]).id;
    var gy = state.viChuyenGoiY;                // gợi ý từ cảnh báo "ví thiếu tiền" (theongay.js): ví nhận + số cần chuyển
    if (gy && walletById(gy.den)){
      denMd = gy.den;
      if (tuMd === denMd) tuMd = (ws.find(function(w){ return w.id !== denMd && !viLaThe(w); }) || ws.find(function(w){ return w.id !== denMd; })).id;
    }
    h += '<div class="vi-form"><div class="form-row">'
      + '<div><label>Từ ví</label><select id="vi_tu">'+viOptionsHtml(tuMd)+'</select></div>'
      + '<div><label>Sang ví</label><select id="vi_den">'+viOptionsHtml(denMd)+'</select></div>'
      + '<div><label>Số tiền</label><input type="text" inputmode="numeric" autocomplete="off" class="money" id="vi_tien" placeholder="0" value="'+(gy && gy.tien > 0 ? veSo(gy.tien) : '')+'"></div>'
      + '<div><label>Ngày</label><input type="date" id="vi_ngay" value="'+todayStr()+'"></div>'
      + '<div><label>Ghi chú</label><input type="text" id="vi_ghichu" placeholder="Rút tiền, nạp ví..."></div>'
      + '</div><div style="display:flex;gap:8px;margin-bottom:6px">'
      + '<button class="btn sm" data-act="viChuyenLuu">Chuyển</button>'
      + '<button class="btn secondary sm" data-act="viChuyenHuy">Hủy</button></div>'
      + '<div class="empty" style="padding:0;text-align:left">Chuyển tiền không phải thu hay chi: không vào tổng thu/chi, biểu đồ hay dự kiến, và không đổi tổng số dư.</div></div>';
  }
  if (ds.length){
    var tong = 0, mo = !!state.viDsMo;
    ds.forEach(function(t){ tong += num(t.soTien); });
    h += '<button type="button" class="vi-tong" data-act="viDsMo" aria-expanded="'+mo+'">'
      + '<span>Chuyển giữa ví tháng này · '+ds.length+' lần</span>'
      + '<span class="vi-tong-r"><b>'+fmt(Math.round(tong))+'</b>'+icon('chev', 'vi-tong-i')+'</span></button>';
  }
  if (ds.length && state.viDsMo){
    // danh sách (không phải bảng): bảng 4 cột tràn ngang màn hình điện thoại, cột Ghi chú bị cắt
    h += '<div class="vi-ds">';
    ds.forEach(function(t){
      h += '<div class="vi-ct">'
        + '<div class="vi-ct-main"><div><b>'+t.ngay.slice(8,10)+'/'+t.ngay.slice(5,7)+'</b> · '+esc(viTen(t.tuVi))+' '+icon('arrow-right','ic-mui')+' '+esc(viTen(t.denVi))+'</div>'
        + (t.ghiChu ? '<div class="vi-ct-note">'+esc(t.ghiChu)+'</div>' : '') + '</div>'
        + '<div class="vi-ct-tien">'+fmt(Math.round(num(t.soTien)))+'</div>'
        + '<button class="icon-btn" data-act="viChuyenXoa" data-id="'+esc(t.id)+'" title="Xóa lần chuyển này" aria-label="Xóa lần chuyển tiền ngày '+t.ngay+'">'+icon('trash')+'</button></div>';
    });
    h += '</div>';
  }
  return h + '</div>';
}

/* ====================================================================
   HẠN MỨC THÁNG — progress bar thực tế / chỉ tiêu cho từng danh mục chi có
   đặt "chỉ tiêu/tháng" ở tab Cài đặt. Thuần hiển thị: chỉ ĐỌC categories +
   journal, không ghi gì. Danh mục khongDuTru (Cho vay...) bị loại vì không
   phải chi tiêu thật. Sắp theo % giảm dần để cái sắp/đã vượt nằm trên cùng.
   r.coDinh = khoản cố định (catChiLaCoDinh): KHÔNG tính vào % đã dùng / nhịp / cảnh báo vượt, chỉ hiện riêng.
   ==================================================================== */
function hanMucThangRows(mk){
  var rows = [];
  (state.data.categories.chi || []).forEach(function(c){
    var cap = num(c.chiTieu);
    if (cap <= 0 || c.khongDuTru) return;
    var da = actualCatInMonth('chi', c.id, mk);
    rows.push({ id: c.id, ten: c.ten, da: da, cap: cap, pct: da / cap, coDinh: catChiLaCoDinh(c) });
  });
  rows.sort(function(a, b){ return b.pct - a.pct; });
  return rows;
}
// mức: 'ok' < 80% · 'warn' 80–100% · 'over' > 100%
function hanMucMuc(pct){ return pct > 1 ? 'over' : (pct >= 0.8 ? 'warn' : 'ok'); }

/* ====================================================================
   MỨC TIÊU MỖI NGÀY — "hôm nay còn tiêu được bao nhiêu", ở thẻ tổng quan Sổ tay (chỉ THÁNG HIỆN TẠI).
   Chỉ tính phần TIÊU HẰNG NGÀY: hạn mức các danh mục chi mà người dùng CHƯA khai là khoản cố định.
   Khoản cố định (tiền nhà, trả nợ, điện nước...) ra theo ngày và số tiền biết trước nên KHÔNG đưa vào mức này, nếu không
   chúng ăn hết hạn mức và con số mỗi ngày thành vô nghĩa; chúng được tính riêng ở dòng "còn phải ra" (coDinhCon).
   Danh mục là CỐ ĐỊNH khi người dùng bật công tắc "Khoản cố định" ở tab Cài đặt (c.khoanCoDinh; dữ liệu cũ: bật sẵn
   cho danh mục có "Ngày chi hằng tháng", xem normalizeData). Danh mục hệ thống (Cho vay, Trả nợ...) và "Không tính dự kiến" không vào.
   Công thức: mức/ngày = (tổng hạn mức tiêu hằng ngày − đã chi TRƯỚC hôm nay) ÷ số ngày còn lại tính cả hôm nay.
   Dùng số đầu ngày nên cả ngày không đổi; tiêu bao nhiêu hôm nay chỉ làm "còn tiêu được" giảm. Danh mục không đặt hạn mức
   không có trong con số (giống thanh "Chi hằng ngày theo hạn mức"). Chỉ ĐỌC dữ liệu. null = không có gì để tính.
   ==================================================================== */
// KHÔNG đoán từ "Cố định theo Hạn mức" hay định kỳ: hai cờ đó có việc riêng (dự báo / nhắc), Ăn bật chúng vẫn là chi hằng ngày
function catChiCoDinh(c){ return !!(c && c.khoanCoDinh); }
// Quy tắc DÙNG CHUNG cho mọi số "chi hằng ngày" (Sổ tay, Báo cáo, Dòng tiền): chi CỐ ĐỊNH = danh mục hệ thống
// (Trả nợ, Cho vay, Điều chỉnh số dư) hoặc danh mục bật "Khoản cố định". Mọi danh mục chi còn lại là chi HẰNG NGÀY.
function catChiLaCoDinh(c){ return !!(c && (CAT_HE_THONG.chi[c.id] || catChiCoDinh(c))); }
// theo id; danh mục đã xóa nhưng còn số liệu thì coi là chi hằng ngày
function catChiHangNgay(id){
  if (CAT_HE_THONG.chi[id]) return false;
  var c = (state.data.categories.chi || []).filter(function(x){ return x.id === id; })[0];
  return !c || !catChiCoDinh(c);
}
// khoản cố định CÒN PHẢI RA trong tháng mk: { tong, ds: [{ten, con}] } (lớn nhất trước)
// mỗi danh mục cố định: phần hạn mức chưa chi, hoặc khoản định kỳ chưa ghi nếu lớn hơn (cùng một khoản, không cộng cả hai);
// cộng kỳ trả nợ đã biết trước mà chưa ghi. Danh mục "Không tính dự kiến" không tính.
function chiCoDinhConLai(mk){
  var ds = [];
  (state.data.categories.chi || []).forEach(function(c){
    if (c.khongDuTru || CAT_HE_THONG.chi[c.id] || !catChiCoDinh(c)) return;
    var con = Math.max(Math.max(0, num(c.chiTieu) - actualCatInMonth('chi', c.id, mk)), dinhKyChuaGhiThang(mk, 'chi', c.id));
    if (con > 0) ds.push({ ten: c.ten, con: con });
  });
  var traNo = bietTruocChuaGhi('chi', 'traNo', mk);
  if (traNo > 0) ds.push({ ten: (catTen('chi', 'traNo').charAt(0) === '(' ? 'Trả nợ' : catTen('chi', 'traNo')), con: traNo });
  var tong = 0; ds.forEach(function(x){ tong += x.con; });
  ds.sort(function(a, b){ return b.con - a.con; });
  return { tong: tong, ds: ds };
}
// các danh mục TIÊU HẰNG NGÀY có hạn mức: { bien: {id: true}, cap: tổng hạn mức/tháng } (dùng chung với theongay.js)
function hanMucHangNgay(){
  var bien = {}, cap = 0;
  (state.data.categories.chi || []).forEach(function(c){
    var hm = num(c.chiTieu);
    if (c.khongDuTru || catChiLaCoDinh(c)) return;
    if (hm > 0){ bien[c.id] = true; cap += hm; }
  });
  return { bien: bien, cap: cap };
}
function tieuMoiNgay(homNay){
  homNay = homNay || todayStr();
  var mk = monthKey(homNay), hn = hanMucHangNgay(), bien = hn.bien, cap = hn.cap;
  if (cap <= 0) return null;
  var daTruoc = 0, daHomNay = 0;
  Object.keys(state.data.journal).forEach(function(d){
    if (monthKey(d) !== mk || d > homNay) return;      // khoản ghi trước cho ngày sau hôm nay chưa tiêu
    var chi = state.data.journal[d].chi || {};
    Object.keys(bien).forEach(function(id){ if (d === homNay) daHomNay += num(chi[id]); else daTruoc += num(chi[id]); });
  });
  var soNgay = daysInMonth(mk) - parseInt(homNay.slice(8, 10), 10) + 1;
  var con = cap - daTruoc, muc = Math.max(0, con) / soNgay, cd = chiCoDinhConLai(mk);
  return { cap: cap, daTruoc: daTruoc, daHomNay: daHomNay, soNgay: soNgay, muc: muc,
           honNayCon: muc - daHomNay, het: daTruoc + daHomNay >= cap, vuot: Math.max(0, daTruoc + daHomNay - cap),
           coDinhCon: cd.tong, coDinh: cd.ds };
}
// tiền THẬT đang có ở các ví dùng hằng ngày tới homNay (không tính thẻ tín dụng và ví để dành); null nếu không có ví nào như vậy
function tieuViHangNgay(homNay){
  var co = false, tong = 0;
  (state.data.wallets || []).forEach(function(w){
    if (viLaThe(w) || w.deDanh) return;
    co = true; tong += soDuTheoVi(w.id, homNay);
  });
  return co ? tong : null;
}
function tieuMoiNgayHtml(homNay){
  var t = tieuMoiNgay(homNay);
  if (!t) return '';
  var vuotNgay = !t.het && t.honNayCon < 0;
  var nhan = t.het ? 'Hạn mức tiêu hằng ngày đã hết' : (vuotNgay ? 'Hôm nay đã vượt mức' : 'Hôm nay còn tiêu được');
  var so = t.het ? (t.vuot > 0 ? 'vượt ' + fmt(Math.round(t.vuot)) : fmt(0)) : fmt(Math.round(Math.abs(t.honNayCon)));
  var phu = (t.het ? '' : 'Mức '+fmt(Math.round(t.muc))+'/ngày · ') + 'còn '+t.soNgay+' ngày'
    + (t.coDinhCon > 0 ? ' · cố định còn phải ra <b>'+fmt(Math.round(t.coDinhCon))+'</b>' : '');
  // mức này tính từ hạn mức chứ không nhìn ví: ví chỉ còn ít hơn mức được phép tiêu thì nói thẳng
  var vi = tieuViHangNgay(homNay), canh = '';
  if (vi != null && !t.het && t.honNayCon > Math.max(0, vi))
    canh = '<div class="hero-bud-sub"><span class="am">' + (vi < 0 ? 'Ví dùng hằng ngày đang âm <b>' + fmt(Math.round(-vi)) + '</b>' : 'Ví dùng hằng ngày chỉ còn <b>' + fmt(Math.round(vi)) + '</b>') + ', ít hơn mức này.</span></div>';
  return '<div class="hero-bud hero-day"><div class="hero-bud-top"><span>'+nhan+'</span>'
    + '<button type="button" class="hero-link" data-act="goTheoNgay">Xem theo ngày '+icon('chev', 'r')+'</button></div>'
    + '<div class="hero-day-so'+((vuotNgay || (t.het && t.vuot > 0)) ? ' vuot' : '')+'">'+so+'</div><div class="hero-bud-sub">'+phu+'</div>' + canh + '</div>';
}
/* ---- Thẻ "Bắt đầu" cho tài khoản mới (đầu Sổ tay): 3 bước, tự ẩn khi xong hoặc khi bấm Bỏ qua ----
   Bước 1: số dư đầu kỳ (đã đặt, hoặc đã có giao dịch thì coi như xong). Bước 2: ghi khoản đầu tiên. Bước 3: đặt hạn mức cho một danh mục chi.
   "Bỏ qua" chỉ nhớ trên máy này (localStorage), không đổi dữ liệu. Sổ đã có giao dịch và hạn mức thì thẻ không bao giờ hiện. */
var HD_KEY = 'chitieu_huongdan_v1';
function huongDanDaBo(){ try{ return localStorage.getItem(HD_KEY) === '1'; }catch(e){ return false; } }
function huongDanBo(){ try{ localStorage.setItem(HD_KEY, '1'); }catch(e){} }
function huongDanBuoc(){
  var d = state.data, coGd = Object.keys(d.journal || {}).some(function(k){ return entryItems(d.journal[k]).length || refsThat(d.journal[k]).length; });
  var duDau = (d.wallets || []).some(function(w){ return num(w.soDuDauKy) !== 0; });
  var coHm = (d.categories.chi || []).some(function(c){ return num(c.chiTieu) > 0; });
  return [ { id: 'tien', xong: duDau || coGd, ten: 'Đặt số dư các ví', phu: 'Số tiền thật trong ví, tài khoản lúc bắt đầu dùng sổ.', nut: 'Đặt số dư' },
           { id: 'ghi', xong: coGd, ten: 'Ghi khoản đầu tiên', phu: 'Một khoản chi hoặc thu hôm nay. Mất khoảng 10 giây.', nut: 'Ghi ngay' },
           { id: 'hanmuc', xong: coHm, ten: 'Đặt hạn mức cho một danh mục chi', phu: 'Để app tính "hôm nay còn tiêu được bao nhiêu".', nut: 'Đặt hạn mức' } ];
}
function huongDanHtml(){
  if (!state.data || huongDanDaBo()) return '';
  var bs = huongDanBuoc(), xong = bs.filter(function(b){ return b.xong; }).length;
  if (xong === bs.length) return '';
  var tiep = bs.filter(function(b){ return !b.xong; })[0];
  // Gọn: một dòng "việc tiếp theo" + nút làm ngay; đủ 3 bước nằm trong "Xem cả 3 bước" (details, đóng sẵn)
  return '<div class="card hd-card" id="cardHuongDan"><div class="hd-gon"><span class="hd-t"><b>Bắt đầu với Sổ Tiền · '+xong+'/'+bs.length+'</b><small>Tiếp theo: '+tiep.ten+'</small></span>'
    + '<button type="button" class="btn sm" data-act="huongDan" data-v="'+tiep.id+'">'+tiep.nut+'</button></div>'
    + '<details class="hd-ds"><summary>Xem cả '+bs.length+' bước</summary>'
    + bs.map(function(b){
        var la = b === tiep;
        return '<div class="hd-b'+(b.xong ? ' xong' : '')+'"><span class="hd-ic" aria-hidden="true">'+(b.xong ? icon('check') : '')+'</span>'
          + '<span class="hd-t"><b>'+b.ten+'</b>'+(b.xong ? '' : '<small>'+b.phu+'</small>')+'</span>'
          + (b.xong ? '' : '<button type="button" class="btn sm'+(la ? '' : ' secondary')+'" data-act="huongDan" data-v="'+b.id+'">'+b.nut+'</button>')+'</div>';
      }).join('')
    + '<button type="button" class="hd-bo" data-act="huongDan" data-v="bo">Bỏ qua, tôi tự làm</button></details></div>';
}
function hanMucThangHtml(mk){
  var tat = hanMucThangRows(mk);
  if (!tat.length) return '';
  // khoản cố định (tiền nhà, trả nợ...) tách ra nhóm riêng: trả đủ là bình thường, không phải "cần chú ý"
  var rows = tat.filter(function(r){ return !r.coDinh; }), coDinh = tat.filter(function(r){ return r.coDinh; });
  var nhip = bcNhip(mk), cur = bdThang(mk), cap = 0, da = 0;
  rows.forEach(function(r){ cap += r.cap; da += r.da; });
  var nVuot = rows.filter(function(r){ return r.pct > 1; }).length;
  // từ 80% hạn mức trở lên (hoặc vượt) = cần chú ý; còn lại = ổn (rows đã xếp % giảm dần)
  var chuY = rows.filter(function(r){ return r.pct >= 0.8; }), on = rows.filter(function(r){ return r.pct < 0.8; });
  var pctAll = cap > 0 ? da / cap : 0;
  var h = '<div class="card bc-card" id="cardHanMuc"><h3 class="bc-h"><span>Hạn mức '+monthLabel(mk).toLowerCase()+'</span>'
    + (nVuot ? '<span class="hm-badge over">'+nVuot+' danh mục vượt</span>' : '') + '</h3>';
  // tóm tắt (chỉ chi hằng ngày): vòng % đã dùng + thanh chia theo danh mục (tỉ trọng trong chi hằng ngày)
  if (rows.length){
    var theoHN = {};
    Object.keys(cur.theoCat).forEach(function(k){ if (catChiHangNgay(k)) theoHN[k] = cur.theoCat[k]; });
    var chia = bdXepCat('chi', theoHN, null, 0), tong = 0;
    chia.forEach(function(c){ tong += c.v; });
    // % đã dùng đã có ở thẻ đầu (thanh có vạch "Hôm nay"), nên ở đây chỉ còn thanh chia theo danh mục
    h += '<div class="hm-sum"><div class="hm-sum-r">';
    if (tong > 0){
      h += '<div class="hm-sum-t">Chi hằng ngày theo danh mục</div><div class="hm-stack" aria-hidden="true">'
        + chia.map(function(c){ return '<i style="flex:'+c.v+';background:'+c.mau+'"></i>'; }).join('') + '</div><div class="hm-stack-l">'
        + chia.slice(0, 3).map(function(c){ return '<span><i style="background:'+c.mau+'"></i>'+esc(c.ten)+' '+Math.round(c.v / tong * 100)+'%</span>'; }).join('') + '</div>';
    } else {
      h += '<div class="hm-sum-t">Chưa có khoản chi hằng ngày nào trong tháng này</div>';
    }
    h += '</div></div>';
  }
  if (chuY.length){
    h += '<div class="hm-sec"><b>Cần chú ý · '+chuY.length+'</b>'
      + (nhip.dangChay ? '<span class="hm-leg"><i class="tk"></i> nhịp hôm nay <i class="en"></i> hạn mức</span>' : '') + '</div><div class="hm-cg' + (chuY.length === 1 ? ' mot' : '') + '">';
    chuY.forEach(function(r){
      var muc = hanMucMuc(r.pct), rong = Math.min(100, Math.round(r.pct * 100));
      h += '<div class="hm-c '+muc+'">'
        + '<div class="hm-c-t">'+catDot('chi', r.id)+'<span>'+esc(r.ten)+'</span></div>'
        + '<div class="hm-c-p">'+Math.round(r.pct * 100)+'%</div>'
        + '<div class="hm-c-chip">'+(r.pct > 1 ? 'Vượt '+fmt(Math.round(r.da - r.cap)) : 'Còn '+fmt(Math.round(r.cap - r.da)))+'</div>'
        + '<div class="hm-c-bar'+(r.pct > 1 ? ' of' : '')+'" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+rong+'" aria-label="'+esc(r.ten)+'">'
        + '<div class="hm-fill" style="width:'+rong+'%;background:'+catMau('chi', r.id)+'"></div>'
        + (nhip.dangChay ? '<i class="tick" style="left:'+(Math.round(nhip.tyLe * 1000) / 10)+'%"></i>' : '') + '</div>'
        + '<div class="hm-c-so"><span>'+fmt(Math.round(r.da))+'</span> <span>/ '+fmt(Math.round(r.cap))+'</span></div></div>';
    });
    h += '</div>';
  }
  if (on.length){
    var hien = state.hmMoHet ? on : on.slice(0, 3);
    h += '<div class="hm-sec"><b>Ổn · '+on.length+'</b></div><div class="hm-og">';
    hien.forEach(function(r){
      h += '<div class="hm-o"><span class="nm">'+catDot('chi', r.id)+'<span>'+esc(r.ten)+'</span></span>'
        + '<span class="cl">còn '+fmt(Math.round(r.cap - r.da)).replace(/\s*₫$/, '')+'</span>'
        + '<span class="mb"><i style="width:'+Math.max(r.da > 0 ? 6 : 0, Math.round(r.pct * 100))+'%;background:'+catMau('chi', r.id)+'"></i></span>'
        + '<b>'+Math.round(r.pct * 100)+'%</b></div>';
    });
    h += '</div>';
    if (on.length > 3) h += '<button type="button" class="hm-more" data-act="hmXem">'+(state.hmMoHet ? 'Thu gọn' : 'Xem thêm '+(on.length - 3))+'</button>';
  }
  if (coDinh.length){
    h += '<div class="hm-sec"><b>Cố định · '+coDinh.length+'</b></div><div class="hm-og">';
    coDinh.forEach(function(r){
      var tt = r.da > r.cap ? 'nhiều hơn '+fmt(Math.round(r.da - r.cap)) : (r.da >= r.cap ? 'đã chi đủ' : (r.da > 0 ? 'còn '+fmt(Math.round(r.cap - r.da)) : 'chưa chi'));
      h += '<div class="hm-o cd"><span class="nm">'+catDot('chi', r.id)+'<span>'+esc(r.ten)+'</span></span>'
        + '<span class="cl">'+tt.replace(/\s*₫$/, '')+'</span>'
        + '<span class="mb"><i style="width:'+Math.min(100, Math.round(r.pct * 100))+'%;background:'+catMau('chi', r.id)+'"></i></span>'
        + '<b>'+Math.round(r.pct * 100)+'%</b></div>';
    });
    h += '</div><div class="bc-pace-n">Khoản cố định (trả nợ và danh mục bật "Chi cố định" ở tab Cài đặt) không tính vào % đã dùng và cảnh báo ở trên.</div>';
  }
  return h + '</div>';
}

// <option> cho bộ lọc danh mục: nhóm Thu / Chi, giá trị dạng 'thu:<id>' | 'chi:<id>'
function soTayCatOptions(sel){
  function nhom(kind, nhan){
    var o = (state.data.categories[kind] || []).map(function(c){
      var v = kind + ':' + c.id;
      return '<option value="'+esc(v)+'"'+(v === sel ? ' selected' : '')+'>'+esc(c.ten)+'</option>';
    }).join('');
    return o ? '<optgroup label="'+nhan+'">'+o+'</optgroup>' : '';
  }
  return '<option value="">Tất cả</option>' + nhom('thu', 'Thu') + nhom('chi', 'Chi');
}
function catTenTheoId(kind, id){
  var c = (state.data.categories[kind] || []).find(function(x){ return x.id === id; });
  return c ? c.ten : id;
}

// số dư cuối ngày trong tháng mk. Tháng đang diễn ra chỉ vẽ tới hôm nay (sau đó
// là đường phẳng vô nghĩa); tháng trước mốc khóa sổ thì không có số dư để vẽ.
function balanceSeries(mk){
  var startLock = (state.data.settings.ngayBatDau || '').slice(0, 7);
  if (startLock && mk < startLock) return { labels: [], vals: [] };
  var hom = todayStr();
  var soNgay = daysInMonth(mk);
  var labels = [], vals = [];
  for (var i = 1; i <= soNgay; i++){
    var d = mk + '-' + pad2(i);
    if (d > hom && mk === monthKey(hom)) break;
    labels.push(pad2(i));
    vals.push(balanceAt(d));
  }
  return { labels: labels, vals: vals };
}
/* ---- Sổ tay: handlers ---- */
// Cảnh báo trước khi ghi (ví sắp âm, khoản chi bất thường, vượt lời hứa) nằm ở canhbao.js (canhBaoGhi / canhBaoKhoan).
/* ---- Cảnh báo khoản chi bất thường (bắt gõ thừa số 0) ----
   So số tiền sắp ghi với các khoản chi cùng danh mục trong 6 tháng qua. Chỉ cảnh báo khi đủ dữ liệu (>= 5 khoản) VÀ
   số mới lớn hơn 3 lần trung vị VÀ lớn hơn mọi khoản đã ghi (khoản lớn lâu lâu mới có, như đồ điện tử, không bị coi là gõ nhầm)
   VÀ từ 50.000 trở lên. Danh mục hệ thống không xét. Không chặn ghi: người dùng bấm "Vẫn ghi" là xong.
   boIid = dòng đang sửa, không tính vào lịch sử. Trả { m, max, n } hoặc null. */
function chiBatThuong(catId, tien, boIid, homNay){
  if (!catId || CAT_HE_THONG.chi[catId] || tien < 50000) return null;
  homNay = homNay || todayStr();
  var tu = monthKeyAdd(monthKey(homNay), -6) + '-' + homNay.slice(8, 10), ds = [];
  Object.keys(state.data.journal).forEach(function(date){
    if (date < tu || date > homNay) return;
    entryItems(state.data.journal[date]).forEach(function(it){
      if (it.kind === 'chi' && it.catId === catId && it.iid !== boIid && num(it.soTien) > 0) ds.push(num(it.soTien));
    });
  });
  if (ds.length < 5) return null;
  ds.sort(function(a, b){ return a - b; });
  var h = Math.floor(ds.length / 2), m = ds.length % 2 ? ds[h] : (ds[h - 1] + ds[h]) / 2;
  if (m <= 0 || tien <= m * 3 || tien <= ds[ds.length - 1]) return null;
  return { m: m, max: ds[ds.length - 1], n: ds.length };
}
function handleSoTayAction(act, el){
  el = el || {};      // phím N / Enter ở ô tiền gọi handleAction(..., null): không có phần tử bấm
  if (handleBieuDoAction(act, el)) return true;
  if (act === 'qaSave' && state.qa.khoa){ ghiKhoaLuu(); return true; }      // từ màn khóa: vào hàng chờ, không cảnh báo (cảnh báo nói ra số dư)
  if (!el._daBaoAm && (act === 'qaSave' || act === 'viChuyenLuu' || act === 'stSaveItem' || act === 'saveEntry')){
    var canhBao = canhBaoGhi(act, el);
    if (canhBao){
      xacNhan('Kiểm tra trước khi ghi', canhBao + '\n\nVẫn ghi khoản này?', { chuOk: 'Vẫn ghi', chuHuy: 'Quay lại' })
        .then(function(ok){ if (ok){ el._daBaoAm = true; try{ handleSoTayAction(act, el); }finally{ el._daBaoAm = false; } } });
      return true;
    }
  }
  if (act === 'prevMonth' || act === 'nextMonth'){
    var p = state.soTayMonth.split('-'); var y=parseInt(p[0],10), m=parseInt(p[1],10);
    m += (act==='nextMonth'?1:-1);
    if (m<1){m=12;y--;} if (m>12){m=1;y++;}
    state.soTayMonth = y+'-'+pad2(m);
    veLaiTabSoTay();
  } else if (act === 'saveEntry'){
    var date = state.editingDate || document.getElementById('f_date').value || todayStr();
    var ghiChu = document.getElementById('f_ghichu').value;
    var wasEditing = !!state.editingDate;
    var viSel = (document.getElementById('f_wallet') || {}).value || viMacDinhId();
    if (!wasEditing && walletById(viSel)) state.viChon = viSel;
    var selVN = document.getElementById('sotay_selVayNo');
    var vnIdSel = (!wasEditing && selVN) ? selVN.value : '';
    // data-lock = phần tiền do khoản vay sinh ra, ô nhập chỉ chứa phần nhập tay -> cộng lại
    var thu = {};
    document.querySelectorAll('.f_thu').forEach(function(inp){
      var v = numNonNeg(docSo(inp.value)) + num(inp.getAttribute('data-lock'));
      if (v) thu[inp.getAttribute('data-cat')] = v;
    });
    var chi = {};
    document.querySelectorAll('.f_chi').forEach(function(inp){
      var v = numNonNeg(docSo(inp.value)) + num(inp.getAttribute('data-lock'));
      if (v) chi[inp.getAttribute('data-cat')] = v;
    });
    // Mỗi lần Lưu = 1 khoản -> gắn tổng số tiền của lần đó vào cuối nội dung
    // ("Ăn trưa" -> "Ăn trưa 40.000 ₫") để cột Nội dung của bảng ngày đọc ra luôn có số.
    // CHỈ gắn vào ghi chú của NGÀY (ghiChuLuu). Dòng items[] bên dưới vẫn dùng
    // `ghiChu` gốc: chúng đã có ô tiền riêng, gắn nữa là hiện số 2 lần ở bảng chi tiết.
    // Sửa ngày cũ thì giữ nguyên nội dung, không bóc/ghép lại số (bóc đuôi số dễ cắt
    // nhầm nội dung vốn kết thúc bằng con số).
    var ghiChuLuu = ghiChu;
    if (!state.editingDate && ghiChu){
      var tongLan = 0;
      Object.keys(thu).forEach(function(cid){ tongLan += thu[cid]; });
      Object.keys(chi).forEach(function(cid){ tongLan += chi[cid]; });
      if (tongLan > 0) ghiChuLuu = ghiChu + ' ' + fmt(Math.round(tongLan));
    }
    if (state.editingDate){
      var oldE = state.data.journal[date] || blankEntry();
      // danh mục không còn trong form (đã bị xóa từ trước) mà ngày này vẫn có tiền: GIỮ NGUYÊN,
      // nếu không repairEntryItems sẽ xóa phần tiền đó khỏi các dòng chi tiết
      var coONhap = { thu: {}, chi: {} };
      document.querySelectorAll('.f_thu').forEach(function(inp){ coONhap.thu[inp.getAttribute('data-cat')] = 1; });
      document.querySelectorAll('.f_chi').forEach(function(inp){ coONhap.chi[inp.getAttribute('data-cat')] = 1; });
      ['thu', 'chi'].forEach(function(kd){
        var dst = (kd === 'thu') ? thu : chi;
        Object.keys(oldE[kd] || {}).forEach(function(cid){
          if (!coONhap[kd][cid] && num(oldE[kd][cid]) > 0) dst[cid] = num(oldE[kd][cid]);
        });
      });
      // GIỮ refs + items: ghi đè cả entry là làm mồ côi liên kết với khoản vay -> số dư/tiến độ lệch
      var editedE = { thu: thu, chi: chi, ghiChu: ghiChu, refs: oldE.refs || [], items: entryItems(oldE) };
      state.data.journal[date] = editedE;
      // form chỉ sửa được TỔNG theo danh mục, không biết dòng nào thay đổi
      // -> để repair co/giãn các dòng chi tiết cho khớp tổng mới, rồi tính lại thu/chi từ items + refs
      repairEntryItems(editedE);
      entryTinhLai(editedE);
    } else if (state.data.journal[date]){
      // thêm vào ngày đã có: CHỈ thêm ghi chú; tiền vào thu/chi khi ketThuc() tạo dòng items / gắn refs
      var existing = state.data.journal[date];
      existing.refs = existing.refs || [];
      existing.items = Array.isArray(existing.items) ? existing.items : [];
      if (ghiChuLuu) existing.ghiChu = existing.ghiChu ? (existing.ghiChu + '; ' + ghiChuLuu) : ghiChuLuu;
    } else {
      state.data.journal[date] = { thu: {}, chi: {}, ghiChu: ghiChuLuu, refs: [], items: [] };
    }
    // danh mục được gắn vào khoản vay/cho vay bên dưới (journalTagRef): số tiền đó
    // chuyển sang tầng refs nên KHÔNG được sinh dòng items, nếu không sẽ đếm 2 lần.
    var daTag = {};

    /* Phần ghi nhận trả nợ có thể phải HỎI (trả thiếu so với lịch), mà hộp thoại
       mới trả về Promise -> tách đuôi hàm ra 2 closure để gọi được ở cả hai nhánh:
       hỏi xong mới chạy, hoặc chạy ngay khi không cần hỏi.
       KHÔNG biến handleSoTayAction thành async: dispatcher đọc giá trị trả về
       đồng bộ, async luôn trả Promise (truthy) nên chặn hết handler phía sau. */
    function ghiTraNo(vnA, tdA, kyA, dongKyA){
      var ridAp = 'r' + kyA + '_' + Date.now().toString(36);
      vnA.traNo = vnA.traNo || [];
      vnA.traNo.push({ rid: ridAp, ky: kyA, mk: tdA.sch[kyA].mk, soTien: chi['traNo'], ngay: date, dongKy: dongKyA });
      journalTagRef(date, vnA.id, 'traNo', chi['traNo'], { ky: kyA, rid: ridAp });
      daTag['chi|traNo'] = 1;
      if (soTienConLaiPhaiTra(vnA) <= 0.01) vnA.trangThai = 'da_tra_het';
    }
    function ketThuc(){
      // sinh dòng chi tiết cho phần nhập tay. Làm SAU phần gắn ref để biết
      // danh mục nào đã thuộc tầng refs mà bỏ qua (daTag).
      if (!wasEditing){
        var eNew = state.data.journal[date];
        eNew.items = Array.isArray(eNew.items) ? eNew.items : [];
        ['thu','chi'].forEach(function(kind){
          var src = (kind === 'thu') ? thu : chi;
          Object.keys(src).forEach(function(cid){
            if (daTag[kind+'|'+cid]) return;
            var itNew = { iid: newIid(), kind: kind, catId: cid, soTien: src[cid], ghiChu: ghiChu, walletId: viSel };
            // mẩu ghi chú ngày của lần lưu này (có thể dùng chung cho nhiều dòng) — để xóa dòng thì gỡ chữ theo
            if (ghiChuLuu) itNew.gc = ghiChuLuu;
            eNew.items.push(itNew);
          });
        });
        entryTinhLai(eNew);      // tiền = các dòng vừa tạo + refs đã gắn (không còn cộng thẳng vào thu/chi)
      }
      state.editingDate = null;
      state.soTayEditIid = null;
      scheduleSave();
      renderSoTay();
      toast('Đã lưu giao dịch ngày ' + date.slice(8,10)+'/'+date.slice(5,7)+'/'+date.slice(0,4) + '.');
    }

    // CHỈ ghi nhận trả nợ khi thực sự có nhập tiền vào danh mục "Trả nợ", và ghi đúng
    // SỐ ĐÃ NHẬP vào kỳ tiếp theo (trước đây chọn khoản vay mà không nhập tiền vẫn
    // cộng tiến độ 1 kỳ -> trả nợ khống)
    if (vnIdSel && chi['traNo']){
      var vnApply = state.data.vayNo.vayNoPhaiTra.find(function(x){ return x.id===vnIdSel; });
      if (vnApply){
        var tdApply = tienDoTraNo(vnApply);
        if (tdApply.kyTiepIdx >= 0){
          var kyAp = tdApply.kyTiepIdx;
          var thieuAp = conThieuKy(vnApply, kyAp, tdApply.sch);
          // trả ít hơn lịch -> hỏi ngay: xong kỳ (bỏ qua phần thiếu) hay còn nợ tiếp
          if (chi['traNo'] < thieuAp - 1){
            (function(vnA, tdA, kyA){
              (async function(){
                var ch = await chonMot('Trả thiếu so với lịch kỳ ' + (kyA+1),
                  'Khoản "'+vnA.ten+'": trả '+fmt(Math.round(chi['traNo']))+', còn thiếu '
                  + fmt(Math.round(thieuAp - chi['traNo']))+' so với lịch.',
                  [ { ma:'xong', chu:'Kỳ này đã trả xong' },
                    { ma:'no',   chu:'Kỳ này còn nợ tiếp' } ]);
                // Hủy / Esc = chọn hướng an toàn: kỳ còn nợ tiếp, tiền không bốc hơi khỏi dư nợ
                ghiTraNo(vnA, tdA, kyA, ch === 'xong');
                ketThuc();
              })();
            })(vnApply, tdApply, kyAp);
            return true;   // đuôi hàm chạy trong IIFE ở trên, sau khi Đạt trả lời
          }
          ghiTraNo(vnApply, tdApply, kyAp, true);
        }
      }
    } else if (vnIdSel && !chi['traNo']){
      toast('Đã chọn khoản vay nhưng chưa nhập số tiền ở danh mục "Trả nợ" — không ghi nhận kỳ trả nào.', { loai:'warn' });
    }
    // chiều ngược lại: có nhập tiền mà không chọn khoản -> tiền vẫn vào Sổ tay nhưng khoản vay
    // không đổi gì (vẫn còn nợ / còn phải thu), nên nhắc để người dùng biết
    if (!wasEditing && selVN && !vnIdSel && chi['traNo']){
      toast('Đã ghi "Trả nợ" nhưng chưa chọn khoản vay — tiến độ trả nợ của khoản vay không đổi.', { loai:'warn' });
    }
    ketThuc();
  } else if (act === 'khoaDuyetMo'){
    ghiKhoaDuyetMo();
  } else if (act === 'khoaDuyetDong'){
    ghiKhoaDuyetDong();
  } else if (act === 'khoaDuyetTick'){
    var idDt = el.getAttribute('data-id');
    if (state.khoaDuyet && idDt){ if (state.khoaDuyet.bo[idDt]) delete state.khoaDuyet.bo[idDt]; else state.khoaDuyet.bo[idDt] = true; ghiKhoaDuyetVe(); }
  } else if (act === 'khoaDuyetBoHet'){
    ghiKhoaChoGhi([]); ghiKhoaDuyetDong(); renderSyncStatus(); toast('Đã bỏ hết khoản ghi lúc khóa.');
  } else if (act === 'khoaDuyetGhi'){
    ghiKhoaDuyetGhi();
  } else if (act === 'qaMo'){
    qaMoSheet();
  } else if (act === 'qrMo'){
    qrMoDialog();
  } else if (act === 'qaDong'){
    qaDongSheet();
  } else if (act === 'qaViChon'){
    // thẻ ví trong bảng ghi: nhớ ví chọn (các lần vẽ lại không được đặt lại về mặc định), vẽ lại cả trang để nhãn "Đang ghi" theo
    if (walletById(el.getAttribute('data-id'))) state.qa.wallet = el.getAttribute('data-id');
    qaVeLai();
    renderSoTay();
  } else if (act === 'qaNgay'){
    var dQ = el.getAttribute('data-d');
    state.qa.date = (dQ && dQ !== todayStr()) ? dQ : '';
    qaVeLai();
  } else if (act === 'qaXoa'){
    state.qa.amt = '';
    var oXoa = document.getElementById('qa_amount');
    if (oXoa){ oXoa.value = ''; if (oXoa.focus) oXoa.focus(); }
    qaNutCapNhat();
  } else if (act === 'qaKind'){
    state.qa.kind = (el.getAttribute('data-kind') === 'thu') ? 'thu' : 'chi';
    qaGhiNho();
    qaVeLai();
  } else if (act === 'qaTien'){
    var vTien = num(el.getAttribute('data-v'));
    if (vTien > 0){ state.qa.amt = veSo(vTien); qaVeLai(); qaNutCapNhat(); }       // điền vào ô, chưa ghi: còn sửa được
  } else if (act === 'qaCat'){
    state.qa.cat[state.qa.kind === 'thu' ? 'thu' : 'chi'] = el.getAttribute('data-cat');
    qaGhiNho();
    qaVeLai();
  } else if (act === 'qaSave'){
    var kQ = (state.qa.kind === 'thu') ? 'thu' : 'chi';
    var tienQ = numNonNeg(docSo((document.getElementById('qa_amount') || {}).value));
    var noteQ = ((document.getElementById('qa_note') || {}).value || '').trim();
    var ngayQ = (document.getElementById('qa_date') || {}).value || todayStr();
    var viQ = (document.getElementById('qa_wallet') || {}).value || '';
    var catQ = qaCatChon(kQ);
    if (tienQ <= 0){
      toast('Nhập số tiền.', { loai:'warn' });
      var oTien = document.getElementById('qa_amount'); if (oTien && oTien.focus) oTien.focus();
      return true;
    }
    if (!catQ){ toast('Chưa có danh mục '+(kQ === 'thu' ? 'thu' : 'chi')+' để ghi — thêm ở tab "Cài đặt".', { loai:'warn' }); return true; }
    var loiQuy = qaQuyKiem(kQ);
    if (loiQuy){ toast(loiQuy, { loai:'warn' }); return true; }
    var itQ = entryAddItem(ngayQ, kQ, catQ, tienQ, noteQ, viQ || state.viChon);
    if (!itQ){ toast('Không ghi được khoản này.', { loai:'err' }); return true; }
    var quyQ = qaQuyGan(itQ, kQ);
    itemDatNhan(itQ, nhanParse((document.getElementById('qa_nhan') || {}).value));
    state.soTayVuaGhi = itQ.iid;       // khoản này hiện dần ở lần vẽ ngay sau đây (xem cuối renderSoTay)
    // ghi chú của NGÀY: giống saveEntry — có nội dung thì gắn thêm số tiền để cột Nội dung đọc ra luôn có số
    var ghiQ = noteQ ? noteQ + ' ' + fmt(Math.round(tienQ)) : '';
    if (ghiQ){
      var eQ = state.data.journal[ngayQ];
      eQ.ghiChu = eQ.ghiChu ? eQ.ghiChu + '; ' + ghiQ : ghiQ;
      itQ.gc = ghiQ;       // xóa dòng này thì mẩu ghi chú ngày cũng đi theo
    }
    state.qa.cat[kQ] = catQ; qaGhiNho();
    qrXacNhanXong();
    state.qa.amt = ''; state.qa.note = ''; state.qa.date = (ngayQ !== todayStr()) ? ngayQ : '';
    // có ví mặc định đã tích chọn: lần nhập sau quay về ví đó; chưa có thì nhớ ví vừa chọn như trước
    if (viQ && walletById(viQ)){ state.viChon = viQ; state.qa.wallet = viMacDinhDaChon() ? '' : viQ; }
    var banGhi = { date: ngayQ, iid: itQ.iid, note: ghiQ, daHoan: false };
    var startQ = state.data.settings.ngayBatDau || '';
    var truocMoc = !!(startQ && ngayQ < startQ);
    var tinQ = 'Đã ghi ' + (kQ === 'thu' ? 'thu' : 'chi') + ' ' + catTen(kQ, catQ) + ' ' + fmt(Math.round(tienQ))
      + ' (' + ngayQ.slice(8,10) + '/' + ngayQ.slice(5,7) + ')' + (quyQ ? ' · quỹ chung "' + quyQ + '"' : '')
      + (truocMoc ? ' — trước mốc chốt số dư ' + ngayVN(startQ) + ', không tính vào số dư.' : '.');
    state.qa.last = { text: tinQ, ban: banGhi };       // giữ bản ghi cuối để hoàn tác (nút ở toast) chỉ chạy 1 lần
    banGhi.moc = state.qa.last;
    // hạ bàn phím: bàn phím che toast ở đáy màn hình, và ô số tiền sắp được xóa trắng để nhập khoản sau
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    state.qa.open = false; qaSheetVe();                        // ghi xong: đóng bảng, xác nhận + Hoàn tác nằm ở toast
    scheduleSave();
    renderSoTay();
    toast(tinQ, { loai: truocMoc ? 'warn' : undefined, giay: 8, hoanTac: function(){ qaHoanTacLanGhi(banGhi); } });
  } else if (act === 'goBaoCao'){
    var toBC = el.getAttribute('data-to') || '';
    chuyenTab('baocao');
    // đổi tab có chuyển cảnh thì tab mới vẽ sau 1 nhịp -> đợi rồi mới cuộn tới thẻ
    setTimeout(function(){
      var dichBC = document.getElementById(toBC);
      if (dichBC && dichBC.scrollIntoView) dichBC.scrollIntoView({ behavior:'smooth', block:'start' });
    }, 320);
  } else if (act === 'bcMo'){
    bcDatMo(!state.bcMo);
  } else if (act === 'tqCuon'){
    var dich = document.getElementById(el.getAttribute('data-to') || '');
    if (dich && dich.closest && dich.closest('#bcExtra.dong')) bcDatMo(true);     // thẻ đang nằm trong phần gập của Báo cáo: mở ra trước
    if (dich && dich.scrollIntoView) dich.scrollIntoView({ behavior:'smooth', block:'start' });
  } else if (act === 'formToggle'){
    state.fullFormOpen = !state.fullFormOpen;
    renderSoTay();
    if (state.fullFormOpen){ var bF = document.getElementById('formGiaoDich'); if (bF && bF.scrollIntoView) bF.scrollIntoView({ behavior:'smooth', block:'start' }); }
  } else if (act === 'cancelEdit'){
    state.editingDate = null;
    renderSoTay();
  } else if (act === 'editDay'){
    state.editingDate = el.getAttribute('data-date');
    renderSoTay();
    var bE = document.getElementById('formGiaoDich');
    if (bE && bE.scrollIntoView) bE.scrollIntoView({ behavior:'smooth', block:'start' }); else window.scrollTo({top:0, behavior:'smooth'});
  } else if (act === 'delDay'){
    var d = el.getAttribute('data-date');
    var eDel = state.data.journal[d];
    if (!eDel) return true;
    var refsDel = refsThat(eDel);       // dòng chia đôi Quỹ chung không phải giao dịch: tự sinh lại sau khi lưu
    // giao dịch GỐC của khoản vay (nhận tiền vay / cho vay) không được xóa từ đây:
    // xóa thì khoản vay vẫn còn mà tiền thì bốc hơi -> số dư sai
    var goc = refsDel.filter(function(r){ return r.loai === 'nhanTienVay' || r.loai === 'choVay'; });
    if (goc.length){
      toast('Ngày này chứa giao dịch gốc của khoản vay/cho vay ('
        + goc.map(function(r){ return REF_LABEL[r.loai]; }).join(', ')
        + '). Muốn bỏ thì xóa/sửa chính khoản đó ở tab "Vay - Nợ", không xóa từ Sổ tay.', { loai:'err' });
      return true;
    }
    var msgDel = '';
    if (refsDel.length){
      var chiDauTu = refsDel.every(function(r){ return r.loai === 'dauTuVon' || r.loai === 'dauTuThu'; });
      msgDel = (chiDauTu ? 'Ngày này có '+refsDel.length+' giao dịch đầu tư, xóa sẽ bỏ luôn các lần bỏ vốn / thu về đó (lãi / lỗ ở Công cụ → Đầu tư tính lại):\n'
                         : 'Ngày này có '+refsDel.length+' giao dịch gắn với khoản vay hoặc đầu tư, xóa sẽ hoàn tác luôn ở tab Vay - Nợ / Công cụ → Đầu tư:\n')
        + refsDel.map(function(r){
            var cvR = r.loai === 'thuHoiChoVay' && (state.data.vayNo.choVay||[]).find(function(x){ return x.id === r.loanId; });
            return '  • ' + (REF_LABEL[r.loai]||r.loai) + ' · ' + fmt(r.soTien)
                 + (r.ky != null ? ' (kỳ '+(num(r.ky)+1)+' → về chưa trả)' : '')
                 + (cvR ? ' → khoản "'+cvR.ten+'" lùi số đã thu' + (cvR.tatToan ? '; khoản đã tất toán nên sẽ MỞ LẠI và phần xóa nợ cũ bị bỏ, còn phải thu tính lại' : '') : '');
          }).join('\n');
    }
    var nhanD = d.slice(8,10)+'/'+d.slice(5,7)+'/'+d.slice(0,4);
    var xoaNgay = function(){
      refsDel.forEach(function(r){ loanRevertRef(r); });
      delete state.data.journal[d];
      if (state.soTayDetailDate === d){ state.soTayDetailDate = null; state.soTayEditIid = null; }
      scheduleSave();
      renderSoTay();
    };
    /* KHÔNG có ref -> xóa ngay, cho Hoàn tác trong toast: chỉ phải trả lại
       đúng 1 object journal[d] nên hoàn tác chắc chắn khôi phục đủ.
       CÓ ref -> vẫn hỏi xác nhận như cũ: loanRevertRef() còn sửa khoản vay ở
       tab Vay - Nợ (kỳ trả về "chưa trả"…), hoàn tác phải vá nhiều nơi, nếu
       người dùng bấm việc khác trước khi Hoàn tác thì dữ liệu lệch. */
    if (!refsDel.length){
      var banSaoNgay = eDel;
      xoaNgay();
      toast('Đã xóa giao dịch ngày '+nhanD+'.', { giay:6, hoanTac:function(){
        state.data.journal[d] = banSaoNgay;
        scheduleSave();
        renderSoTay();
        toast('Đã hoàn tác ngày '+nhanD+'.');
      } });
      return true;
    }
    (async function(){
      if (!await xacNhan('Xóa toàn bộ giao dịch ngày '+nhanD+'?',
            msgDel, { nguyHiem:true, chuOk:'Xóa' })) return;
      xoaNgay();
      toast('Đã xóa giao dịch ngày '+nhanD+'.');
    })();
  } else if (act === 'stToggleDetail'){
    var dT = el.getAttribute('data-date');
    state.soTayDetailDate = (state.soTayDetailDate === dT) ? null : dT;
    state.soTayEditIid = null;
    renderSoTay();
  } else if (act === 'stItem'){
    var iidO = el.getAttribute('data-iid');
    state.soTayOpenIid = (state.soTayOpenIid === iidO) ? null : iidO;
    state.soTayEditIid = null;
    renderSoTay();
  } else if (act === 'stThem'){
    var mkT = el.getAttribute('data-mk');
    state.soTayGioiHan[mkT] = (state.soTayGioiHan[mkT] || SO_NGAY_HIEN) + SO_NGAY_HIEN;
    renderSoTay();
  } else if (act === 'stLocMo'){
    state.soTayLocMo = !state.soTayLocMo;
    renderSoTay();
  } else if (act === 'viCardChon'){
    state.qa.wallet = el.getAttribute('data-id');
    renderSoTay();
  } else if (act === 'stEditItem'){
    state.soTayDetailDate = el.getAttribute('data-date');
    state.soTayEditIid = el.getAttribute('data-iid');
    renderSoTay();
  } else if (act === 'mtGom'){
    var mtG = (state.data.mucTieu || []).find(function(g){ return g.id === el.getAttribute('data-id'); });
    if (!mtG) return true;
    (async function(){
      var them = await hoiSo('Gom thêm cho "'+mtG.ten+'"', 'Số tiền vừa để dành thêm cho mục tiêu này. Chỉ cộng vào số đã gom, không ghi thu/chi ở Sổ tay.', 'Số tiền gom thêm');
      if (them == null) return;
      mtG.daGom = num(mtG.daGom) + them;
      scheduleSave();
      veLaiTabSoTay();
      toast('Đã gom thêm '+fmt(Math.round(them))+' cho "'+mtG.ten+'".', { hoanTac: function(){
        mtG.daGom = num(mtG.daGom) - them;
        scheduleSave(); veLaiTabSoTay();
      } });
    })();
  } else if (act === 'dkGhi' || act === 'dkBo'){
    var dkS = (state.data.dinhKy || []).find(function(k){ return k.id === el.getAttribute('data-id'); });
    var dkMk = el.getAttribute('data-mk') || monthKey(todayStr());
    if (!dkS) return true;
    if (act === 'dkBo'){
      dkS.bo = dkS.bo || [];
      if (dkS.bo.indexOf(dkMk) < 0) dkS.bo.push(dkMk);
      state.dkSom = null;
      scheduleSave();
      renderSoTay();
      toast((el.getAttribute('data-chot') ? 'Đã chốt "' : 'Đã bỏ qua "')+dkS.ten+'" tháng này.', { hoanTac: function(){
        dkS.bo = dkS.bo.filter(function(m){ return m !== dkMk; });
        scheduleSave(); renderSoTay();
      } });
      return true;
    }
    // số tiền mẫu chỉ là gợi ý: ghi theo số trong ô (người dùng sửa được), không đổi mẫu
    var dkTien = numNonNeg(docSo((document.getElementById('dk_tien_' + dkS.id) || {}).value));
    // đã ghi tay rồi mà ô trống: KHÔNG lấy số mẫu thay (sẽ ghi gấp đôi), bắt nhập số cần ghi thêm
    if (!(dkTien > 0) && el.getAttribute('data-daghi')){ toast('Nhập số tiền cần ghi thêm, hoặc bấm "Đủ rồi, chốt".', { loai:'warn' }); return true; }
    if (!(dkTien > 0)) dkTien = dinhKySoTien(dkS, dkMk);
    if (dkTien <= 0){ toast('Nhập số tiền lớn hơn 0.', { loai:'warn' }); return true; }
    // ví sắp âm / vượt lời hứa thì hỏi như Ghi nhanh (người dùng tự gõ số tiền nên giữ luật "bất thường" tắt như cũ: số mẫu to là bình thường)
    if (chayNeuDongY(canhBaoKhoan({ kind: dkS.kind, catId: dkS.catId, tien: dkTien, ngay: dinhKyNgayGhi(dkS, dkMk, todayStr()), ghiChu: dkS.ghiChu || dkS.ten, viId: viCuaItem(dkS), batThuong: false }), act, el, handleSoTayAction)) return true;
    var kq = dinhKyGhi(dkS, dkMk, todayStr(), dkTien);
    if (!kq){ toast('Không ghi được khoản này (kiểm tra danh mục / số tiền).', { loai:'err' }); return true; }
    state.dkSom = null;
    scheduleSave();
    renderSoTay();
    toast('Đã ghi "'+dkS.ten+'" vào ngày '+kq.date.slice(8,10)+'/'+kq.date.slice(5,7)+'.', { hoanTac: function(){
      dinhKyHoanTac(kq);
      scheduleSave(); renderSoTay();
    } });
  } else if (act === 'viChuyenMo'){
    state.viFormOpen = !state.viFormOpen; state.viChuyenGoiY = null;
    renderSoTay();
  } else if (act === 'viDsMo'){
    state.viDsMo = !state.viDsMo;
    renderSoTay();
  } else if (act === 'viChuyenHuy'){
    state.viFormOpen = false; state.viChuyenGoiY = null;
    renderSoTay();
  } else if (act === 'viChuyenLuu'){
    var ctTu = (document.getElementById('vi_tu') || {}).value;
    var ctDen = (document.getElementById('vi_den') || {}).value;
    var ctTien = numNonNeg(docSo((document.getElementById('vi_tien') || {}).value));
    var ctNgay = (document.getElementById('vi_ngay') || {}).value || todayStr();
    var ctGhi = ((document.getElementById('vi_ghichu') || {}).value || '').trim();
    if (ctTu === ctDen){ toast('Ví đi và ví đến phải khác nhau.', { loai:'warn' }); return true; }
    if (ctTien <= 0){ toast('Số tiền chuyển phải lớn hơn 0.', { loai:'warn' }); return true; }
    if (!chuyenViThem(ctNgay, ctTu, ctDen, ctTien, ctGhi)){ toast('Không tạo được lần chuyển này.', { loai:'err' }); return true; }
    state.viFormOpen = false; state.viChuyenGoiY = null;
    scheduleSave();
    renderSoTay();
    toast('Đã chuyển '+fmt(Math.round(ctTien))+' từ "'+viTen(ctTu)+'" sang "'+viTen(ctDen)+'".');
  } else if (act === 'viChuyenXoa'){
    var ctGo = chuyenViXoa(el.getAttribute('data-id'));
    if (!ctGo) return true;
    scheduleSave();
    renderSoTay();
    toast('Đã xóa lần chuyển tiền.', { hoanTac: function(){
      state.data.chuyenVi.push(ctGo);
      scheduleSave();
      renderSoTay();
    } });
  } else if (act === 'stCancelItem'){
    state.soTayEditIid = null;
    renderSoTay();
  } else if (act === 'stSaveItem'){
    var dS = el.getAttribute('data-date');
    var iidS = el.getAttribute('data-iid');
    var kc = (document.getElementById('st_it_cat') || {}).value || '';
    var tienS = numNonNeg(docSo((document.getElementById('st_it_tien') || {}).value));
    var noteS = (document.getElementById('st_it_note') || {}).value || '';
    var viS = (document.getElementById('st_it_wallet') || {}).value || '';
    if (!kc){ toast('Chưa chọn danh mục.', { loai:'warn' }); return true; }
    var kindS = kc.split('|')[0], catS = kc.split('|')[1];
    if (tienS <= 0){ toast('Số tiền phải lớn hơn 0.', { loai:'warn' }); return true; }
    // hai danh mục này chỉ được sinh từ tab Vay - Nợ, nhập tay ở đây tạo tiền mồ côi
    if ((kindS === 'thu' && VN_ONLY_THU[catS]) || (kindS === 'chi' && VN_ONLY_CHI[catS])){
      toast('Danh mục "'+catTen(kindS, catS)+'" chỉ ghi được từ '+(catS === 'dauTuVon' || catS === 'dauTuThu' ? 'Công cụ → Đầu tư' : 'tab Vay - Nợ')+'.', { loai:'err' });
      return true;
    }
    var nhanS = nhanParse((document.getElementById('st_it_nhan') || {}).value);
    var quyS = qcSuaDongDoc(kindS);         // ô Quỹ chung (quychung.js)
    if (!quyS.ok){ toast(quyS.loi, { loai:'warn' }); return true; }
    if (iidS){
      if (!entryUpdateItem(dS, iidS, tienS, noteS, kindS, catS, viS)){ toast('Không tìm thấy dòng cần sửa.', { loai:'err' }); return true; }
      itemDatNhan(entryFindItem(state.data.journal[dS], iidS), nhanS);
      qcSuaDongGan(entryFindItem(state.data.journal[dS], iidS), quyS);
    } else {
      var itS = entryAddItem(dS, kindS, catS, tienS, noteS, viS);
      if (!itS){ toast('Không thêm được dòng này.', { loai:'err' }); return true; }
      itemDatNhan(itS, nhanS);
      qcSuaDongGan(itS, quyS);
    }
    state.soTayEditIid = null; state.soTayOpenIid = null;
    scheduleSave();
    renderSoTay();
    toast(iidS ? 'Đã sửa dòng chi tiết.' : 'Đã thêm dòng chi tiết.');
  } else if (act === 'stDelItem'){
    var dD = el.getAttribute('data-date');
    var iidD = el.getAttribute('data-iid');
    var eD = state.data.journal[dD];
    var itD = eD ? entryFindItem(eD, iidD) : null;
    if (!itD) return true;
    /* Xóa NGAY + Hoàn tác trong toast (giống xóa cả ngày không có ref): 1 dòng nhập tay không dính khoản vay,
       hoàn tác = trả lại nguyên object ngày trước khi xóa. Chỉ hoàn tác khi ngày đó KHÔNG bị sửa gì thêm
       sau lần xóa (so với bản ngay sau khi xóa) — sửa rồi mà trả bản cũ là mất phần sửa. */
    var truocXoa = JSON.parse(JSON.stringify(eD));
    var nhanItD = '"'+(itD.ghiChu||catTen(itD.kind, itD.catId))+'" · '+fmt(Math.round(num(itD.soTien)));
    entryDeleteItem(dD, iidD);
    var sauXoa = JSON.stringify(state.data.journal[dD] || null);
    if (!state.data.journal[dD]) state.soTayDetailDate = null;
    state.soTayEditIid = null; state.soTayOpenIid = null;
    scheduleSave();
    renderSoTay();
    toast('Đã xóa dòng '+nhanItD+'.', { giay:6, hoanTac:function(){
      if (JSON.stringify(state.data.journal[dD] || null) !== sauXoa){
        toast('Ngày này đã được sửa thêm sau khi xóa nên không hoàn tác được.', { loai:'warn' });
        return;
      }
      state.data.journal[dD] = truocXoa;
      invalidateBalanceCache();
      scheduleSave();
      renderSoTay();
      toast('Đã hoàn tác.');
    } });
  } else if (act === 'goViThieu'){
    state.tnVi = el.getAttribute('data-id') || ''; state.dtTheoNgay = true; state.dtMoPhong = false;
    chuyenTab('dongtien');
  } else if (act === 'goTongKet'){
    state.soTayMonth = el.getAttribute('data-mk') || state.soTayMonth;
    chuyenTab('baocao');
    setTimeout(function(){
      var dichTK = document.getElementById('cardTongKet');
      if (dichTK && dichTK.scrollIntoView) dichTK.scrollIntoView({ behavior:'smooth', block:'start' });
    }, 320);
  } else if (act === 'goDanhMuc'){
    chuyenTab('danhmuc');
  } else if (act === 'huongDan'){
    var hdV = (el.getAttribute && el.getAttribute('data-v')) || '';
    if (hdV === 'ghi') qaMoSheet();
    else if (hdV === 'bo'){ huongDanBo(); renderSoTay(); }
    else { state.dmTab = hdV === 'hanmuc' ? 'danhmuc' : 'tien'; chuyenTab('danhmuc'); if (window.scrollTo) window.scrollTo({ top: 0 }); }
  } else if (act === 'goTheoNgay'){
    state.dtTheoNgay = true; state.dtMoPhong = false;
    chuyenTab('dongtien');
    if (window.scrollTo) window.scrollTo({ top: 0 });
  } else if (act === 'goDauTu'){
    state.ccTrang = 'dautu'; state.dtTab = (el.getAttribute && el.getAttribute('data-v') === 'pt') ? 'pt' : (state.dtTab || 'ds'); chuyenTab('congcu');
    if (window.scrollTo) window.scrollTo({ top: 0 });
  } else if (act === 'goVayNo'){
    state.tab = 'vayno';
    document.querySelectorAll('.tab').forEach(function(t){
      var on = t.getAttribute('data-tab') === 'vayno'; t.classList.toggle('active', on); if (on) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
    });
    renderAll();
    window.scrollTo({top:0, behavior:'smooth'});
  } else if (act === 'fabAdd'){
    /* mở bảng ghi khoản (cùng thanh "Ghi nhanh"): phím N, nút "+ Ghi khoản đầu tiên". Bảng ghi qua entryAddItem,
       danh mục Vay-Nợ không có ở đây (cần gắn khoản vay: ghi ở tab Vay - Nợ). */
    if (state.tab !== 'sotay'){
      state.tab = 'sotay';
      document.querySelectorAll('.tab').forEach(function(t){
        var on = t.getAttribute('data-tab') === 'sotay'; t.classList.toggle('active', on); if (on) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
      });
      renderAll();
    }
    qaMoSheet();
  } else if (act === 'exportExcel'){
    exportExcel();
  } else if (act === 'soTayClearFilter'){
    state.soTaySearch = ''; state.soTayFrom = ''; state.soTayTo = ''; state.soTayCat = '';
    renderSoTay();
  } else {
    return false;
  }
  return true;
}

function handleSoTayChange(el){
  if (el.matches('[data-act=jumpMonth]')){
    state.soTayMonth = el.value;
    veLaiTabSoTay();
    return true;
  } else if (el.matches('[data-act=qaCatSel]')){
    if (el.value){ state.qa.cat[state.qa.kind === 'thu' ? 'thu' : 'chi'] = el.value; qaGhiNho(); }
    qaVeLai();
    return true;
  } else if (el.matches('[data-act=khoaDuyetVi]')){
    if (state.khoaDuyet && walletById(el.value)){ state.khoaDuyet.vi = state.khoaDuyet.vi || {}; state.khoaDuyet.vi[el.getAttribute('data-id')] = el.value; ghiKhoaDuyetVe(); }
    return true;
  } else if (el.matches('[data-act=khoaDuyetViChung]')){
    if (state.khoaDuyet && walletById(el.value)){
      state.khoaDuyet.vi = state.khoaDuyet.vi || {};
      state.khoaDuyet.ds.forEach(function(x){ state.khoaDuyet.vi[x.id] = el.value; });
      ghiKhoaDuyetVe();
    }
    return true;
  } else if (el.matches('[data-act=qaDate]')){
    state.qa.date = (el.value && el.value !== todayStr()) ? el.value : '';
    qaVeLai();
    return true;
  } else if (el.matches('[data-act=soTayChonVayNo]')){
    var vnId = el.value;
    var inpChi = document.querySelector('.f_chi[data-cat=traNo]');
    if (vnId && inpChi){
      var vnSel = state.data.vayNo.vayNoPhaiTra.find(function(x){ return x.id===vnId; });
      if (vnSel){
        var tdSel = tienDoTraNo(vnSel);
        if (tdSel.kyTiepTheo) inpChi.value = veSo(tdSel.kyTiepTheo.tongTra);   // ô .money
      }
    }
    return true;
  } else if (el.matches('[data-act=soTaySearchInput]')){
    state.soTaySearch = el.value;
    renderSoTay();
    return true;
  } else if (el.matches('[data-act=soTayCatInput]')){
    state.soTayCat = el.value;
    renderSoTay();
    return true;
  } else if (el.matches('[data-act=soTayFromInput]')){
    state.soTayFrom = el.value;
    renderSoTay();
    return true;
  } else if (el.matches('[data-act=soTayToInput]')){
    state.soTayTo = el.value;
    renderSoTay();
    return true;
  }
  return false;
}
