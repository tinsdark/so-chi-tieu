"use strict";
/* ====================================================================
   quychung.js — QUỸ CHUNG: giao diện. Logic thuần ở quychung-tinh.js, đọc / ghi file chung trên Drive ở quychung-drive.js.
   - Sổ chi tiêu: Công cụ → Quỹ chung (Đồng bộ · Dòng tiền · Báo cáo), Cài đặt → Danh mục → "Danh mục quỹ chung",
     Ghi nhanh / sửa dòng ở Sổ tay có ô "Ghi quỹ chung".
   - Sổ quỹ: 4 tab Quỹ chung · Dòng tiền · Báo cáo · Cài đặt (rút gọn). Tab Quỹ chung: ví quỹ, Chi / Thu / Nạp ví, lịch sử, đồng bộ.
   Trạng thái màn hình: state.qcUi = { tab, thang, form, ban, moi }.
   Cần state.js, quychung-tinh.js, vayno.js (vnF, vnSheetKhung), danhmuc.js (dmHead, dmSec, dmMoney), congcu.js (renderCongCu) load trước.
   ==================================================================== */

state.qcUi = { tab: 'dongbo', thang: '', form: null, ban: false, moi: '', lanDoc: 0 };
var QC_TAB = [['dongbo', 'Đồng bộ'], ['dongtien', 'Dòng tiền'], ['baocao', 'Báo cáo']];
var QC_MOI_KEY = 'chitieu_quy_moi_v1';            // mã file quỹ lấy từ link mời (?quy=...), chờ người dùng bấm tham gia

function qcThangXem(){ return state.qcUi.thang || monthKey(todayStr()); }
function qcGio(iso){
  if (!iso) return '';
  var d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ' ' + pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1) + '/' + d.getFullYear();
}
function qcTenNguoi(vai){
  var q = state.data.quyChung, t = q && q.ten[vai];
  return qcTenVai(vai) + (t ? ' (' + t + ')' : '');
}
function qcToi(){ return state.data.quyChung ? state.data.quyChung.vaiTro : 'chong'; }
function qcTienHtml(v, kind){ return '<b' + (kind ? ' class="' + kind + '"' : '') + '>' + fmt(Math.round(v)) + '</b>'; }
function qcMoiDoc(){ try{ return localStorage.getItem(QC_MOI_KEY) || ''; }catch(e){ return ''; } }
function qcMoiDat(v){ try{ if (v) localStorage.setItem(QC_MOI_KEY, v); else localStorage.removeItem(QC_MOI_KEY); }catch(e){} }
// link mời mở app: ?quy=<id file> -> nhớ lại, gỡ khỏi thanh địa chỉ
(function(){
  try{
    var m = /[?&]quy=([A-Za-z0-9_-]{10,})/.exec(location.search || '');
    if (m){ qcMoiDat(m[1]); history.replaceState(null, '', location.pathname); }
  }catch(e){}
})();
// "https://...?quy=abc" hoặc mã trần -> mã file
function qcMaTuLink(s){
  s = String(s || '').trim();
  var m = /[?&]quy=([A-Za-z0-9_-]{10,})/.exec(s) || /\/d\/([A-Za-z0-9_-]{10,})/.exec(s) || /^([A-Za-z0-9_-]{10,})$/.exec(s);
  return m ? m[1] : '';
}

/* ---- ô "Ghi quỹ chung" ở Ghi nhanh (Sổ tay, chế độ Sổ chi tiêu) ---- */
// tên danh mục quỹ đang chọn cho loại kind: đã chọn (còn trong danh sách) > danh mục quỹ ghép với danh mục cá nhân đang chọn > đầu tiên
function qaQuyChon(kind){
  var ds = qcDanhMucTen(state.data, kind), cu = state.qa.quy;
  if (cu && ds.some(function(t){ return qcTenKhop(t, cu); })) return ds.filter(function(t){ return qcTenKhop(t, cu); })[0];
  var cat = qaCatChon(kind), q = state.data.quyChung;
  var ghep = q ? (q.dm[kind] || []).filter(function(x){ return x.ghep && x.ghep === cat; })[0] : null;
  return ghep ? ghep.ten : (ds[0] || '');
}
function qaQuyHtml(kind){
  if (!qcCo() || qcLaSoQuy()) return '';
  var on = !!state.qa.quyOn, ds = qcDanhMucTen(state.data, kind), chon = on ? qaQuyChon(kind) : '';
  var h = '<label class="qc-tick"><input type="checkbox" data-act="qaQuyTick"' + (on ? ' checked' : '') + '><span><b>Ghi quỹ chung</b><small>Tiền vẫn trừ ví như thường. Sau khi đồng bộ, báo cáo tính (bạn + người kia) ÷ 2.</small></span></label>';
  if (!on) return h;
  if (!ds.length) return h + '<div class="empty" style="text-align:left">Chưa có danh mục quỹ ' + (kind === 'thu' ? 'thu' : 'chi') + '. Thêm ở Cài đặt → Danh mục → Danh mục quỹ chung.</div>';
  return h + '<div class="qa-chips qc-chips" role="group" aria-label="Danh mục quỹ">' + ds.map(function(t){
    var o = t === chon;
    return '<button type="button" class="qa-chip' + (o ? ' on' : '') + '" data-act="qaQuyCat" data-ten="' + esc(t) + '" aria-pressed="' + o + '">' + esc(t) + '</button>';
  }).join('') + '</div>';
}
// chọn danh mục quỹ: danh mục cá nhân nhảy theo danh mục đã ghép (vẫn đổi tay được)
function qaQuyCatChon(ten){
  var kind = state.qa.kind === 'thu' ? 'thu' : 'chi', q = state.data.quyChung;
  state.qa.quy = ten;
  var dm = q ? (q.dm[kind] || []).filter(function(x){ return qcTenKhop(x.ten, ten); })[0] : null;
  if (dm && dm.ghep){ state.qa.cat[kind] = dm.ghep; qaGhiNho(); }
}
// sau entryAddItem ở Ghi nhanh: trả '' nếu ổn, chuỗi lỗi nếu đang tick mà chưa có danh mục quỹ
function qaQuyKiem(kind){
  if (!state.qa.quyOn || !qcCo() || qcLaSoQuy()) return '';
  return qaQuyChon(kind) ? '' : 'Chưa có danh mục quỹ ' + (kind === 'thu' ? 'thu' : 'chi') + ' để ghi. Thêm ở Cài đặt → Danh mục quỹ chung, hoặc bỏ tick "Ghi quỹ chung".';
}
function qaQuyGan(it, kind){
  if (!it || !state.qa.quyOn || !qcCo() || qcLaSoQuy()) return '';
  it.quy = qaQuyChon(kind);
  state.qa.quyOn = false; state.qa.quy = '';
  return it.quy;
}
/* ---- sửa 1 dòng ở Sổ tay ---- */
function qcSuaDongHtml(it){
  if (!qcCo() || qcLaSoQuy()) return '';
  var opt = function(k){ return qcDanhMucTen(state.data, k).map(function(t){ var v = k + '|' + t, on = it && it.quy && it.kind === k && qcTenKhop(it.quy, t); return '<option value="' + esc(v) + '"' + (on ? ' selected' : '') + '>Quỹ · ' + (k === 'thu' ? 'Thu · ' : 'Chi · ') + esc(t) + '</option>'; }).join(''); };
  var lech = it && it.quy && !qcDanhMucTen(state.data, it.kind).some(function(t){ return qcTenKhop(t, it.quy); });
  return '<select id="st_it_quy" aria-label="Quỹ chung"><option value="">Tiền riêng (không ghi quỹ chung)</option>' + opt('chi') + opt('thu')
    + (lech ? '<option value="' + esc(it.kind + '|' + it.quy) + '" selected>Quỹ · ' + esc(it.quy) + ' (danh mục quỹ đã xóa)</option>' : '') + '</select>';
}
// đọc ô Quỹ chung khi lưu dòng: trả { ok, quy } (quy '' = tiền riêng)
function qcSuaDongDoc(kind){
  var el = document.getElementById('st_it_quy');
  if (!el) return { ok: true, giu: true };
  var v = el.value || '';
  if (!v) return { ok: true, quy: '' };
  var k = v.split('|')[0], t = v.slice(k.length + 1);
  if (k !== kind) return { ok: false, loi: 'Danh mục quỹ "' + t + '" là khoản ' + (k === 'thu' ? 'thu' : 'chi') + ', còn dòng này là khoản ' + (kind === 'thu' ? 'thu' : 'chi') + '.' };
  return { ok: true, quy: t };
}
function qcSuaDongGan(it, r){
  if (!it || !r || r.giu) return;
  if (r.quy) it.quy = r.quy; else delete it.quy;
}
// chữ nhỏ ở dòng Sổ tay: " · Quỹ: Ăn uống (chờ đồng bộ)"
function qcDongNhan(date, it){
  if (!it.quy || !qcLaDongQuy(state.data, it)) return '';
  var tt = qcTrangThaiDong(state.data, date, it);
  return ' · <span class="qc-nhan' + (tt === 'xong' ? ' xong' : '') + '">Quỹ: ' + esc(it.quy) + (tt === 'chua' ? ' · chờ đồng bộ' : (tt === 'sua' ? ' · đã sửa, chờ đồng bộ lại' : (tt === 'xong' ? ' · đã chia đôi' : ' · chưa vào quỹ'))) + '</span>';
}

/* ---- màn Công cụ / tab Quỹ chung ---- */
function qcTomTat(){
  var q = state.data.quyChung;
  if (!q) return { chu: 'Chi tiêu chung với người thương, đồng bộ rồi chia đôi' };
  if (q.cho && q.cho.tt === 'cho' && q.cho.tu !== q.vaiTro) return { chu: qcTenVai(q.cho.tu) + ' gửi đợt mới, chờ bạn chấp nhận', canh: true };
  var n = qcThayDoi(state.data).n;
  return { chu: (n ? n + ' thay đổi chưa đồng bộ' : 'Đã đồng bộ hết') + (q.lanDongBo ? ' · lần cuối ' + qcGio(new Date(q.lanDongBo).toISOString()) : ''), canh: false };
}
function qcTrangHtml(){
  var q = state.data.quyChung;
  // Sổ quỹ: ghi được trước khi tham gia quỹ (tham gia rồi gửi một lượt)
  if (qcLaSoQuy()) return qcSoQuyDauHtml() + (q && q.fileId ? qcDongBoHtml() : qcBatDauHtml()) + qcLichSuToiHtml();
  if (!q || !q.fileId) return qcBatDauHtml();
  var tab = QC_TAB.some(function(t){ return t[0] === state.qcUi.tab; }) ? state.qcUi.tab : 'dongbo';
  var h = '<div class="dt-mode dm-seg qc-seg" role="tablist" aria-label="Phần Quỹ chung">' + QC_TAB.map(function(t){
        var on = tab === t[0];
        return '<button type="button" role="tab" data-act="qcTab" data-v="' + t[0] + '" class="' + (on ? 'on' : '') + '" aria-selected="' + on + '">' + t[1] + '</button>';
      }).join('') + '</div>';
  if (tab === 'dongtien') return h + qcDongTienHtml();
  if (tab === 'baocao') return h + qcBaoCaoHtml();
  return h + qcDongBoHtml();
}
// chưa có quỹ: tạo (Chồng) hoặc tham gia bằng link mời (Vợ)
function qcBatDauHtml(){
  var moi = qcMoiDoc(), may = !accessToken;
  var h = '<div class="card dm-card cc-card qc-card">' + dmHead('Quỹ chung')
    + '<div class="dm-sub">Hai người, hai tài khoản Google, mỗi người tự ghi khoản chi / thu cho việc chung. Bấm <b>Gửi đồng bộ</b>, người kia <b>chấp nhận cả đợt</b> thì cả hai mới thấy số của nhau. '
    + 'Không ai chuyển bù cho ai: tiền trong ví vẫn là tiền thật, còn báo cáo tính (Chồng + Vợ) ÷ 2.</div>';
  if (may) h += '<div class="vn-note">' + icon('alert') + ' Quỹ chung đồng bộ qua Google Drive. Bấm dòng trạng thái ở đầu trang để kết nối Drive trước.</div>';
  if (!qcLaSoQuy()) h += dmSec('Bạn tạo quỹ, mời người kia') + '<div class="dm-sub">Người tạo là <b>Chồng</b>. Tạo xong nhập Gmail của người kia để gửi lời mời.</div>'
    + '<div class="dm-btns"><button class="btn sm" data-act="qcTao"' + (may || state.qcUi.ban ? ' disabled' : '') + '>Tạo quỹ chung</button></div>';
  h += dmSec('Người kia đã mời bạn') + '<div class="dm-sub">Mở link mời (hoặc dán vào đây). Người tham gia là <b>Vợ</b>.</div>'
    + '<div class="qc-row"><input type="text" id="qc_moi" placeholder="Dán link mời" value="' + esc(moi) + '" autocomplete="off">'
    + '<button class="btn sm" data-act="qcThamGia"' + (may || state.qcUi.ban ? ' disabled' : '') + '>Tham gia</button></div>';
  return h + '</div>';
}
// Sổ quỹ: thẻ ví quỹ + 3 nút ghi. Sổ chi tiêu: dòng trạng thái ngắn
function qcSoQuyDauHtml(){
  if (!qcLaSoQuy()) return '';
  var hom = todayStr(), du = balanceAt(hom);
  var h = '<div class="card dm-card qc-card qc-vi"><div class="qc-vi-l">Ví quỹ của bạn</div><div class="qc-vi-so' + (du < 0 ? ' am' : '') + '">' + fmt(Math.round(du)) + '</div>'
    + (du < 0 ? '<div class="qc-canh">' + icon('alert') + ' Ví quỹ đang âm. Nạp thêm vào ví khi tiện.</div>' : '')
    + '<div class="qc-nut3"><button type="button" class="btn qc-chi" data-act="qcGhiMo" data-v="chi">' + icon('arrow-up') + ' Chi</button>'
    + '<button type="button" class="btn qc-thu" data-act="qcGhiMo" data-v="thu">' + icon('arrow-down') + ' Thu</button>'
    + '<button type="button" class="btn secondary" data-act="qcGhiMo" data-v="nap">' + icon('plus') + ' Nạp ví</button></div>'
    + '<div class="dm-sub" style="margin-top:8px">Nạp ví là tiền riêng của bạn bỏ vào ví quỹ: không gửi cho người kia, không chia đôi.</div></div>';
  return h;
}
function qcDongBoHtml(){
  var d = state.data, q = d.quyChung, toi = q.vaiTro, kia = qcBenKia(toi), td = qcThayDoi(d), ban = state.qcUi.ban || !accessToken;
  var h = '<div class="card dm-card cc-card qc-card">' + dmHead('Đồng bộ', '<button class="btn secondary sm" data-act="qcLamMoi"' + (ban ? ' disabled' : '') + '>' + icon('refresh') + ' Làm mới</button>')
    + '<div class="dm-sub">Bạn là <b>' + qcTenNguoi(toi) + '</b> · người kia: <b>' + qcTenNguoi(kia) + '</b>'
    + '<br>Đồng bộ gần nhất: <b>' + (q.chot.luc ? qcGio(q.chot.luc) : 'chưa có') + '</b>' + (q.chot.dot ? ' · đợt ' + q.chot.dot : '') + '</div>';
  if (!accessToken) h += '<div class="vn-note">' + icon('alert') + ' Chưa kết nối Google Drive nên chưa gửi / nhận được. Bấm dòng trạng thái ở đầu trang để kết nối.</div>';
  // người kia chưa vào quỹ: mời
  if (toi === 'chong' && !q.ten.vo && !q.chot.dot && !(q.cho && q.cho.tu === 'vo')){
    h += dmSec('Mời người kia') + '<div class="dm-sub">Nhập Gmail của người kia: Drive chia sẻ file quỹ cho họ, rồi gửi họ link bên dưới. Họ mở link bằng app này (chọn Sổ quỹ hoặc Sổ chi tiêu đều được).</div>'
      + '<div class="qc-row"><input type="email" id="qc_email" placeholder="gmail của người kia" autocomplete="off"><button class="btn sm" data-act="qcMoi"' + (ban ? ' disabled' : '') + '>Chia sẻ</button></div>'
      + '<div class="qc-row"><input type="text" readonly id="qc_link" value="' + esc(qcLinkMoi()) + '"><button class="btn secondary sm" data-act="qcChepLink">Chép link</button></div>';
  }
  // đợt người kia gửi
  var c = q.cho;
  if (c && c.tu === kia && c.tt === 'cho'){
    var ts = qcTomTatBo({ chong: c.tu === 'chong' ? c.upsert : {}, vo: c.tu === 'vo' ? c.upsert : {} });
    h += '<div class="qc-dot moi"><div class="qc-dot-h">' + icon('alert') + ' <b>' + qcTenVai(kia) + ' gửi đợt mới</b><small>' + qcGio(c.luc) + '</small></div>'
      + '<div class="qc-dot-tt">' + Object.keys(c.upsert).length + ' khoản mới / đã sửa · ' + c.xoa.length + ' khoản xóa · chi ' + qcTienHtml(ts.chi, 'chi') + ' · thu ' + qcTienHtml(ts.thu, 'thu')
      + (Object.keys(c.hanMuc).length ? '<br>Hạn mức: ' + Object.keys(c.hanMuc).map(function(t){ return esc(t) + ' ' + qcHmChu(q.chot.hanMuc[t]) + ' → ' + qcHmChu(c.hanMuc[t]); }).join(', ') : '') + '</div>'
      + qcDsKhoanHtml(c.upsert, c.xoa, q.chot.khoan[kia], 8)
      + (td.n ? '<div class="dm-sub">Chấp nhận thì ' + td.n + ' thay đổi chưa đồng bộ của bạn đi kèm luôn trong đợt này.</div>' : '')
      + '<div class="dm-btns"><button class="btn sm" data-act="qcChapNhan" data-id="' + esc(c.id) + '"' + (ban ? ' disabled' : '') + '>Chấp nhận cả đợt</button>'
      + '<button class="btn secondary sm nguy" data-act="qcTuChoi"' + (ban ? ' disabled' : '') + '>Từ chối</button></div></div>';
  } else if (c && c.tu === toi){
    h += '<div class="qc-dot' + (c.tt === 'tuchoi' ? ' tuchoi' : '') + '"><div class="qc-dot-h">' + icon(c.tt === 'tuchoi' ? 'x' : 'clock') + ' <b>'
      + (c.tt === 'tuchoi' ? qcTenVai(kia) + ' đã từ chối đợt bạn gửi' : 'Đã gửi, chờ ' + qcTenVai(kia) + ' chấp nhận') + '</b><small>' + qcGio(c.luc) + '</small></div>'
      + '<div class="qc-dot-tt">' + (Object.keys(c.upsert).length + c.xoa.length) + ' khoản' + (Object.keys(c.hanMuc).length ? ' · ' + Object.keys(c.hanMuc).length + ' hạn mức' : '') + '</div>'
      + '<div class="dm-btns"><button class="btn secondary sm" data-act="qcHuyGui"' + (ban ? ' disabled' : '') + '>' + (c.tt === 'tuchoi' ? 'Bỏ đợt này' : 'Rút lại') + '</button></div></div>';
  }
  // thay đổi của mình
  var benKiaGui = c && c.tu === kia && c.tt === 'cho', daGui = c && c.tu === toi && c.tt === 'cho';
  h += dmSec('Thay đổi của bạn chưa đồng bộ (' + td.n + ')');
  if (!td.n) h += '<div class="empty" style="text-align:left">Không có gì mới. ' + (qcLaSoQuy() ? 'Ghi khoản bằng nút Chi / Thu ở trên.' : 'Ghi ở Sổ tay, tick "Ghi quỹ chung".') + '</div>';
  else {
    h += qcDsKhoanHtml(td.upsert, td.xoa, q.chot.khoan[toi], 12);
    Object.keys(td.hanMuc).forEach(function(t){ h += '<div class="cc-r"><span>Hạn mức ' + esc(t) + '</span><b>' + qcHmChu(q.chot.hanMuc[t]) + ' → ' + qcHmChu(td.hanMuc[t]) + '</b></div>'; });
    h += '<div class="dm-btns"><button class="btn sm" data-act="qcGui"' + (ban || benKiaGui ? ' disabled' : '') + '>' + (daGui ? 'Gửi lại (thay đợt đang chờ)' : 'Gửi đồng bộ') + '</button></div>';
    if (benKiaGui) h += '<div class="dm-sub">Đang có đợt của ' + qcTenVai(kia) + ' chờ bạn: chấp nhận đợt đó là gửi luôn phần của bạn.</div>';
  }
  var cg = qcChuaGhep(d);
  if (cg.length) h += '<div class="vn-note">' + icon('alert') + ' ' + cg.length + ' danh mục quỹ của ' + qcTenVai(kia) + ' chưa ghép vào danh mục của bạn nên chưa vào báo cáo cá nhân: '
    + cg.map(function(x){ return '<b>' + esc(x.ten) + '</b>'; }).join(', ') + '. <a href="#" data-act="qcDiDanhMuc">Ghép ở Cài đặt</a></div>';
  if (q.chot.lichSu.length){
    h += ghiChuGon(q.chot.lichSu.slice().reverse().map(function(x){
      return '<div class="cc-r"><span>Đợt ' + x.dot + ' · ' + qcGio(x.luc) + (x.tu ? ' · ' + qcTenVai(x.tu) + ' gửi' : '') + '</span><b>' + x.n + ' khoản</b></div>';
    }).join(''), 'Lịch sử đồng bộ (' + q.chot.lichSu.length + ' đợt)');
  }
  return h + ghiChuGon('Chỉ số của các đợt đã chấp nhận mới vào báo cáo. Sửa hay xóa một khoản đã đồng bộ thì khoản đó về "chờ đồng bộ lại" và đi trong đợt sau. '
    + 'Đồng bộ chỉ gửi các khoản thu / chi của quỹ và hạn mức, không gửi số dư ví hay khoản riêng của bạn. Hai người cùng sửa một hạn mức trong cùng đợt thì lấy số của người bấm chấp nhận.', 'Đồng bộ hoạt động thế nào?') + '</div>';
}
function qcHmChu(v){ return v > 0 ? fmt(v) : 'chưa đặt'; }
function qcLinkMoi(){
  var q = state.data.quyChung;
  try{ return location.origin + location.pathname + '?quy=' + q.fileId; }catch(e){ return '?quy=' + q.fileId; }
}
// danh sách khoản trong một đợt: mới / sửa (so với bản đã chốt cu) / xóa
function qcDsKhoanHtml(upsert, xoa, cu, toiDa){
  var ks = Object.keys(upsert).sort(function(a, b){ return upsert[a].n < upsert[b].n ? 1 : -1; }), h = '', n = 0;
  ks.forEach(function(k){
    if (n++ >= toiDa) return;
    var p = upsert[k];
    h += '<div class="cc-r"><span>' + ngayVN(p.n).slice(0, 5) + ' · ' + esc(p.c) + (p.g ? ' · ' + esc(p.g) : '') + (cu && cu[k] ? ' <em class="qc-sua">sửa</em>' : '') + '</span><b class="' + p.k + '">' + (p.k === 'thu' ? '+' : '−') + fmt(p.t) + '</b></div>';
  });
  xoa.forEach(function(k){
    if (n++ >= toiDa) return;
    var p = cu && cu[k];
    h += '<div class="cc-r"><span>' + (p ? ngayVN(p.n).slice(0, 5) + ' · ' + esc(p.c) : 'Khoản cũ') + ' <em class="qc-sua">xóa</em></span><b class="muted">' + (p ? fmt(p.t) : '') + '</b></div>';
  });
  if (n > toiDa) h += '<div class="dm-sub">… và ' + (n - toiDa) + ' khoản nữa</div>';
  return h;
}
// Sổ quỹ: các khoản mình ghi (mới nhất trước), chạm để sửa
function qcLichSuToiHtml(){
  var d = state.data, ds = [];
  Object.keys(d.journal).forEach(function(date){ entryItems(d.journal[date]).forEach(function(it){ ds.push({ date: date, it: it }); }); });
  ds.sort(function(a, b){ return a.date < b.date ? 1 : (a.date > b.date ? -1 : 0); });
  var h = '<div class="card dm-card cc-card qc-card">' + dmHead('Lịch sử của bạn');
  if (!ds.length) return h + '<div class="empty">Chưa ghi khoản nào.</div></div>';
  var hien = ds.slice(0, state.qcUi.xemHet ? ds.length : 40);
  hien.forEach(function(x){
    var it = x.it, nap = it.catId === QC_NAP, tt = nap ? '' : qcTrangThaiDong(d, x.date, it);
    h += '<button type="button" class="qc-ls" data-act="qcGhiSua" data-date="' + x.date + '" data-iid="' + esc(it.iid) + '">'
      + '<span><b>' + esc(it.ghiChu || catTen(it.kind, it.catId)) + '</b><small>' + ngayVN(x.date) + ' · ' + esc(catTen(it.kind, it.catId))
      + (nap ? ' · tiền riêng' : (tt === 'xong' ? ' · đã đồng bộ' : (tt === 'sua' ? ' · đã sửa, chờ đồng bộ lại' : (tt === 'chua' ? ' · chờ đồng bộ' : ' · tiền riêng')))) + '</small></span>'
      + '<b class="' + it.kind + '">' + (it.kind === 'thu' ? '+' : '−') + fmt(Math.round(num(it.soTien))) + '</b></button>';
  });
  if (ds.length > hien.length) h += '<div class="dm-btns"><button class="btn secondary sm" data-act="qcXemHet">Xem hết ' + ds.length + ' khoản</button></div>';
  return h + '</div>';
}

/* ---- Báo cáo: Chung / Vợ / Chồng ---- */
function qcThangNavHtml(mk){
  return '<div class="qc-thang"><button type="button" data-act="qcThang" data-v="-1" aria-label="Tháng trước">‹</button><b>' + monthLabel(mk) + '</b>'
    + '<button type="button" data-act="qcThang" data-v="1" aria-label="Tháng sau">›</button></div>';
}
function qcBaoCaoHtml(){
  var d = state.data, mk = qcThangXem(), b = qcBaoCao(d, mk), q = d.quyChung;
  var h = '<div class="card dm-card cc-card qc-card">' + dmHead('Báo cáo quỹ', qcThangNavHtml(mk))
    + '<div class="dm-sub">Chỉ tính các khoản đã đồng bộ (đồng bộ gần nhất ' + (q.chot.luc ? qcGio(q.chot.luc) : 'chưa có') + ').</div>';
  if (!b.ds.length) return h + '<div class="empty">Tháng này chưa có khoản nào đã đồng bộ.</div></div>';
  var kpi = function(nhan, v, lop, phu){ return '<div><small>' + nhan + '</small><b' + (lop ? ' class="' + lop + '"' : '') + '>' + v + '</b>' + (phu ? '<em class="muted">' + phu + '</em>' : '') + '</div>'; };
  h += dmSec('Chung') + '<div class="bd-kpi">' + kpi('Tổng chi', fmt(b.chi), 'chi', b.ds.length + ' khoản') + kpi('Tổng thu', fmt(b.thu), 'thu', 'hoàn tiền, bán lại…')
    + kpi('Chi ròng', fmt(Math.round(b.rong)), '', 'chi − thu') + kpi('Mỗi người', fmt(Math.round(b.moiNguoi)), '', 'chi ròng ÷ 2') + '</div>';
  ['vo', 'chong'].forEach(function(v){
    var o = b.vai[v], lech = o.rong - b.moiNguoi;
    h += dmSec(qcTenVai(v)) + '<div class="cc-r"><span>Đã chi</span>' + qcTienHtml(o.chi, 'chi') + '</div><div class="cc-r"><span>Đã thu</span>' + qcTienHtml(o.thu, 'thu') + '</div>'
      + '<div class="cc-r"><span>Đã trả ròng</span><b>' + fmt(Math.round(o.rong)) + '</b></div>'
      + '<div class="cc-r"><span>So với phần mình (' + fmt(Math.round(b.moiNguoi)) + ')</span><b class="muted">' + (Math.abs(lech) < 1 ? 'vừa đúng' : (lech > 0 ? 'trả nhiều hơn ' : 'trả ít hơn ') + fmt(Math.round(Math.abs(lech)))) + '</b></div>';
  });
  h += dmSec('Theo danh mục') + '<div class="qc-tbl" role="table"><div class="qc-tr qc-th" role="row"><span>Danh mục</span><span>' + qcTenVai('chong') + '</span><span>' + qcTenVai('vo') + '</span><span>Chung</span></div>';
  ['chi', 'thu'].forEach(function(k){
    Object.keys(b.theoCat[k]).sort(function(x, y){ return b.theoCat[k][y].tong - b.theoCat[k][x].tong; }).forEach(function(t){
      var o = b.theoCat[k][t];
      h += '<div class="qc-tr" role="row"><span>' + (k === 'thu' ? 'Thu · ' : '') + esc(t) + '<small>mỗi người ' + soGt(o.tong / 2) + '</small></span><span>' + soGt(o.chong) + '</span><span>' + soGt(o.vo) + '</span><span class="' + k + '">' + soGt(o.tong) + '</span></div>';
    });
  });
  h += '</div>';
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

/* ---- Dòng tiền ---- */
function qcDongTienHtml(){
  var d = state.data, mk = qcThangXem(), h = '';
  if (qcLaSoQuy()) h += qcViDongTienHtml(mk);
  h += '<div class="card dm-card cc-card qc-card">' + dmHead('Dòng tiền quỹ chung', qcLaSoQuy() ? '' : qcThangNavHtml(mk))
    + '<div class="dm-sub">Khoản đã đồng bộ của cả hai, theo ngày phát sinh. Lũy kế = thu − chi cộng dồn trong tháng.</div>';
  var ngay = qcDongTienNgay(d, mk);
  if (!ngay.length) h += '<div class="empty">Tháng này chưa có khoản nào đã đồng bộ.</div>';
  else {
    h += '<div class="qc-tbl"><div class="qc-tr qc-th"><span>Ngày</span><span>Chi</span><span>Thu</span><span>Lũy kế</span></div>';
    ngay.forEach(function(r){ h += '<div class="qc-tr"><span>' + ngayVN(r.ngay).slice(0, 5) + '</span><span class="chi">' + (r.chi ? soGt(r.chi) : '') + '</span><span class="thu">' + (r.thu ? soGt(r.thu) : '') + '</span><span>' + soGt(r.luyKe) + '</span></div>'; });
    h += '</div>';
  }
  var th = qcDongTienThang(d, mk, 6);
  h += dmSec('6 tháng gần nhất') + '<div class="qc-tbl"><div class="qc-tr qc-th"><span>Tháng</span><span>Chi</span><span>Thu</span><span>Mỗi người</span></div>';
  th.forEach(function(r){ h += '<div class="qc-tr"><span>' + r.mk.slice(5) + '/' + r.mk.slice(2, 4) + ((r.chong || r.vo) ? '<small>Chồng ' + soGt(r.chong) + ' · Vợ ' + soGt(r.vo) + '</small>' : '') + '</span><span class="chi">' + soGt(r.chi) + '</span><span class="thu">' + soGt(r.thu) + '</span><span>' + soGt(r.moiNguoi) + '</span></div>'; });
  return h + '</div></div>';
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

/* ---- Cài đặt: Danh mục quỹ chung (Sổ chi tiêu) / Hạn mức quỹ (Sổ quỹ) ---- */
function qcHmHienTai(ten){
  var q = state.data.quyChung;
  if (!q) return 0;
  var k = Object.keys(q.hmNhap).filter(function(t){ return qcTenKhop(t, ten); })[0];
  if (k != null) return q.hmNhap[k];
  var c = Object.keys(q.chot.hanMuc).filter(function(t){ return qcTenKhop(t, ten); })[0];
  return c != null ? q.chot.hanMuc[c] : 0;
}
function qcHmCho(ten){
  var q = state.data.quyChung;
  return !!q && Object.keys(q.hmNhap).some(function(t){ return qcTenKhop(t, ten) && q.hmNhap[t] !== (q.chot.hanMuc[t] || 0); });
}
function qcDanhMucCardHtml(){
  var d = state.data, q = d.quyChung;
  if (!q) return '';
  var soQuy = qcLaSoQuy(), h = '<div class="card dm-card qc-card">' + dmHead(soQuy ? 'Hạn mức quỹ chung' : 'Danh mục quỹ chung')
    + '<div class="dm-sub">' + (soQuy ? 'Hạn mức tính trên tổng chi của cả hai người. Sửa xong đi theo đợt đồng bộ sau; người kia chấp nhận thì cả hai dùng cùng mức.'
      : 'Đặt tên trùng với danh mục của người kia (VD "Ăn uống"), rồi ghép với danh mục của bạn: khoản của người kia vào báo cáo của bạn ở danh mục đó (một nửa). Hạn mức tính trên tổng hai người, đi theo đợt đồng bộ.') + '</div>';
  var kinds = soQuy ? ['chi'] : ['chi', 'thu'];
  kinds.forEach(function(kind){
    h += dmSec(kind === 'chi' ? 'Khoản chi' : 'Khoản thu');
    var ds = soQuy ? qcDanhMucTen(d, 'chi').map(function(t){ return { ten: t }; }) : q.dm[kind];
    // hạn mức người kia đặt cho danh mục quỹ mình chưa có: vẫn hiện để xem / sửa (không ghép được vì không phải danh mục của mình)
    var them = kind === 'chi' ? Object.keys(q.chot.hanMuc).concat(Object.keys(q.hmNhap)).filter(function(t, i, a){
      return a.indexOf(t) === i && !ds.some(function(x){ return qcTenKhop(x.ten, t); });
    }) : [];
    if (!ds.length) h += '<div class="empty" style="text-align:left">' + (soQuy ? 'Chưa có danh mục chi. Thêm ở thẻ bên cạnh.' : 'Chưa có.') + '</div>';
    ds.forEach(function(x, i){
      h += '<div class="qc-dm' + (soQuy ? ' qc-1' : '') + '"><span class="qc-dm-ten">' + esc(x.ten) + (kind === 'chi' && qcHmCho(x.ten) ? ' <em class="qc-sua">chờ đồng bộ</em>' : '') + '</span>';
      if (!soQuy) h += '<select data-act="qcGhepDoi" data-kind="' + kind + '" data-i="' + i + '" aria-label="Ghép với danh mục của bạn"><option value="">— chưa ghép —</option>'
        + qaCats(kind).map(function(c){ return '<option value="' + esc(c.id) + '"' + (c.id === x.ghep ? ' selected' : '') + '>' + esc(c.ten) + '</option>'; }).join('') + '</select>';
      if (kind === 'chi') h += '<input type="text" inputmode="numeric" autocomplete="off" class="money qc-hm-in" data-act="qcHmDoi" data-ten="' + esc(x.ten) + '" value="' + veSo(qcHmHienTai(x.ten) || '') + '" placeholder="Hạn mức" aria-label="Hạn mức tháng ' + esc(x.ten) + '">';
      if (!soQuy) h += '<button type="button" class="btn secondary sm nguy" data-act="qcDmXoa" data-kind="' + kind + '" data-i="' + i + '" aria-label="Xóa ' + esc(x.ten) + '">' + icon('trash') + '</button>';
      h += '</div>';
    });
    them.forEach(function(t){
      h += '<div class="qc-dm qc-1"><span class="qc-dm-ten">' + esc(t) + ' <em class="qc-sua">' + (soQuy ? 'chưa có danh mục này' : 'chưa thêm') + '</em>' + (qcHmCho(t) ? ' <em class="qc-sua">chờ đồng bộ</em>' : '') + '</span>'
        + '<input type="text" inputmode="numeric" autocomplete="off" class="money qc-hm-in" data-act="qcHmDoi" data-ten="' + esc(t) + '" value="' + veSo(qcHmHienTai(t) || '') + '" placeholder="Hạn mức" aria-label="Hạn mức tháng ' + esc(t) + '"></div>';
    });
  });
  if (!soQuy){
    h += dmSec('Thêm danh mục quỹ') + '<div class="qc-row"><select id="qc_dm_kind" aria-label="Loại"><option value="chi">Chi</option><option value="thu">Thu</option></select>'
      + '<input type="text" id="qc_dm_ten" placeholder="Tên, VD: Ăn uống" autocomplete="off"><button class="btn sm" data-act="qcDmThem">Thêm</button></div>';
    var cg = qcChuaGhep(d);
    if (cg.length) h += '<div class="vn-note">' + icon('alert') + ' Người kia đang dùng danh mục chưa có ở đây: ' + cg.map(function(x){ return '<a href="#" data-act="qcDmThemTen" data-kind="' + x.kind + '" data-ten="' + esc(x.ten) + '">+ ' + esc(x.ten) + '</a>'; }).join(' · ') + '</div>';
  }
  return h + '</div>';
}

// Sổ quỹ: danh mục của mình, gọn (không có danh mục Vay - Nợ, không có hạn mức cá nhân: hạn mức là của quỹ, thẻ bên dưới)
function qcDmCaNhanHtml(kind){
  var ds = qaCats(kind);
  var h = '<div class="card dm-card ' + (kind === 'thu' ? 'k-asset' : 'k-debt') + '">' + dmHead(kind === 'chi' ? 'Danh mục khoản chi' : 'Danh mục khoản thu', '<button class="btn secondary sm" data-act="dmThemCat" data-kind="' + kind + '">+ Thêm</button>')
    + '<div class="dm-sub">' + (kind === 'chi' ? 'Đặt tên giống danh mục của người kia (VD "Ăn uống", "Đi chợ") để báo cáo gộp đúng.' : 'Khoản thu chung: hoàn tiền, bán lại đồ chung… Nạp ví không nằm ở đây.') + '</div>';
  if (!ds.length) h += '<div class="empty">Chưa có danh mục nào.</div>';
  ds.forEach(function(c){
    h += '<div class="dm-row" role="button" tabindex="0" data-act="dmSuaCat" data-kind="' + kind + '" data-id="' + esc(c.id) + '" aria-label="Sửa danh mục ' + esc(c.ten) + '">'
      + '<span class="cat-dot" style="background:' + catMau(kind, c.id) + '"></span><span class="dm-main"><b class="dm-n">' + esc(c.ten) + '</b></span>' + dmGo() + '</div>';
  });
  return h + '</div>';
}
/* ---- Ứng dụng: kiểu sổ ---- */
function qcCheDoCardHtml(){
  var soQuy = qcLaSoQuy();
  return '<div class="card dm-card">' + dmHead('Kiểu sổ')
    + '<div class="dm-sub">Đang dùng <b>' + (soQuy ? 'Sổ quỹ' : 'Sổ chi tiêu') + '</b>. ' + (soQuy ? 'Sổ chi tiêu có đủ Sổ tay, Vay - Nợ, Công cụ, Kế hoạch; Quỹ chung nằm ở Công cụ.' : 'Sổ quỹ chỉ có Quỹ chung, Dòng tiền, Báo cáo cho người chỉ cần ghi khoản tiêu chung.')
    + ' Đổi qua lại không mất dữ liệu.</div><div class="dm-btns"><button class="btn secondary sm" data-act="qcDoiCheDo" data-v="' + (soQuy ? 'full' : 'quy') + '">Chuyển sang ' + (soQuy ? 'Sổ chi tiêu' : 'Sổ quỹ') + '</button></div></div>';
}
// màn chọn lúc mới dùng (sổ trống, chưa chọn kiểu)
function qcChonCheDoHtml(){
  return '<div class="dm-page"><div class="card dm-card qc-card qc-chon"><h2>Bạn dùng sổ này để làm gì?</h2>'
    + '<button type="button" class="qc-chon-o" data-act="qcChonCheDo" data-v="full"><b>' + icon('book') + ' Sổ chi tiêu</b><span>Ghi mọi khoản thu chi, ví, vay nợ, kế hoạch, báo cáo. Có Quỹ chung ở Công cụ.</span></button>'
    + '<button type="button" class="qc-chon-o" data-act="qcChonCheDo" data-v="quy"><b>' + icon('user') + ' Sổ quỹ</b><span>Chỉ ghi khoản tiêu chung với người kia: ví quỹ, lịch sử, dòng tiền, báo cáo.</span></button>'
    + '<div class="dm-sub">Đổi lại được bất cứ lúc nào ở Cài đặt → Ứng dụng, không mất dữ liệu.</div></div></div>';
}
function qcDatCheDo(v){
  var d = state.data;
  d.settings.cheDo = v === 'quy' ? 'quy' : 'full';
  if (d.settings.cheDo === 'quy' && d.wallets.length === 1 && !Object.keys(d.journal).length && /^(Tiền mặt|Ví chính|Ví|Tài khoản chính)$/i.test(d.wallets[0].ten || '')) d.wallets[0].ten = 'Ví quỹ';
  qcDamBaoDanhMuc(d);
  if (d.settings.cheDo === 'quy'){ state.tab = 'quychung'; state.ccTrang = ''; }
  else if (state.tab === 'quychung') state.tab = 'sotay';
  qcApDungTab();
  scheduleSave();
}
// thanh tab theo kiểu sổ. Gọi đầu renderAll
var QC_TAB_SOQUY = { quychung: 1, dongtien: 1, baocao: 1, danhmuc: 1 };
function qcApDungTab(){
  if (!state.data || typeof document === 'undefined' || !document.querySelectorAll) return;
  var soQuy = qcLaSoQuy(), chuaChon = !state.data.settings.cheDo;
  document.querySelectorAll('.tab').forEach(function(b){
    var t = b.getAttribute('data-tab'), hien = chuaChon ? false : (soQuy ? !!QC_TAB_SOQUY[t] : t !== 'quychung');
    b.hidden = !hien;
  });
  if (soQuy && !QC_TAB_SOQUY[state.tab]) state.tab = 'quychung';
  if (!soQuy && state.tab === 'quychung') state.tab = 'sotay';
  document.querySelectorAll('.tab').forEach(function(b){ var on = b.getAttribute('data-tab') === state.tab; b.classList.toggle('active', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
}
// renderAll gọi trước khi vẽ tab: true = đã tự vẽ (màn chọn kiểu sổ, hoặc tab của Sổ quỹ)
function qcRenderTab(){
  var root = document.getElementById('tabContent');
  if (!root || !state.data) return false;
  if (!state.data.settings.cheDo){ root.innerHTML = qcChonCheDoHtml(); return true; }
  if (!qcLaSoQuy()) return false;
  if (state.tab === 'quychung') root.innerHTML = '<div class="dm-page qc-page"><div class="dm-grid">' + qcTrangHtml() + '</div></div>';
  else if (state.tab === 'dongtien') root.innerHTML = '<div class="dm-page qc-page"><div class="dm-grid">' + (qcDaGhep() ? qcDongTienHtml() : qcViDongTienHtml(qcThangXem())) + '</div></div>';
  else if (state.tab === 'baocao') root.innerHTML = '<div class="dm-page qc-page"><div class="dm-grid">' + (qcDaGhep() ? qcBaoCaoHtml() : '<div class="card dm-card"><div class="empty">Chưa tham gia quỹ chung. Vào tab Quỹ chung để tham gia.</div></div>') + '</div></div>';
  else return false;
  qcTuLamMoi();
  return true;
}
// mở trang quỹ: đọc file chung nếu lâu chưa đọc (không làm phiền: lỗi thì im lặng)
// gọi khi mở trang quỹ và theo nhịp đồng bộ nền (pollRefresh: 35 giây / lúc quay lại app); đọc file quỹ tối đa 1 lần / phút
function qcTuLamMoi(){
  if (!qcDaGhep() || !accessToken || state.qcUi.ban || document.hidden || typeof qcDriveLamMoi !== 'function') return;
  if (Date.now() - (state.qcUi.lanDoc || 0) < 60000) return;
  state.qcUi.lanDoc = Date.now();
  qcDriveLamMoi(true);
}

// banner đầu trang: người kia gửi đợt mới / từ chối đợt mình gửi. Ẩn khi đang xem đúng trang Đồng bộ.
function qcDangXemDongBo(){
  if (qcLaSoQuy()) return state.tab === 'quychung';
  return state.tab === 'congcu' && state.ccTrang === 'quychung' && state.qcUi.tab === 'dongbo';
}
function qcBannerHtml(){
  var q = state.data && state.data.quyChung, c = q && q.cho;
  if (!qcDaGhep() || !c || qcDangXemDongBo()) return '';
  var nut = '<button class="btn sm" data-act="qcMoDongBo">Xem</button>';
  if (c.tt === 'cho' && c.tu !== q.vaiTro){
    var n = Object.keys(c.upsert).length + c.xoa.length, chi = 0, thu = 0;
    Object.keys(c.upsert).forEach(function(k){ var p = c.upsert[k]; if (p.k === 'chi') chi += p.t; else thu += p.t; });
    var phu = (n ? n + ' khoản · chi ' + fmt(chi) + (thu ? ' · thu ' + fmt(thu) : '') : 'Đổi hạn mức') + ' · ' + qcGio(c.luc);
    return bannerHtml('user', qcTenVai(c.tu) + ' gửi đợt đồng bộ mới', phu, nut, 'banner-moi');
  }
  if (c.tt === 'tuchoi' && c.tu === q.vaiTro) return bannerHtml('alert', qcTenVai(qcBenKia(q.vaiTro)) + ' đã từ chối đợt bạn gửi', 'Sửa lại rồi gửi đợt mới, hoặc bỏ đợt này.', nut);
  return '';
}
function qcMoDongBo(){
  if (qcLaSoQuy()){ chuyenTab('quychung'); }
  else { state.ccTrang = 'quychung'; state.qcUi.tab = 'dongbo'; chuyenTab('congcu'); }
  window.scrollTo(0, 0);
}

/* ---- bảng ghi khoản của Sổ quỹ: state.qcUi.form = { loai: 'chi'|'thu'|'nap', date?, iid? } ---- */
function qcGhiSheetHtml(){
  var f = state.qcUi.form, d = state.data;
  var it = f.iid ? entryFindItem(d.journal[f.date] || {}, f.iid) : null;
  var loai = f.loai, kind = loai === 'chi' ? 'chi' : 'thu';
  var cats = loai === 'nap' ? [] : qaCats(kind), chon = f.cat || (it ? it.catId : (cats[0] ? cats[0].id : ''));
  var h = vnF('Số tiền', dmMoney('qc_g_tien', it ? Math.round(num(it.soTien)) : '', '0 ₫'));
  if (loai !== 'nap'){
    h += vnF('Danh mục', cats.length ? '<input type="hidden" id="qc_g_cat" value="' + esc(chon) + '"><div class="qa-chips">' + cats.map(function(c){
      return '<button type="button" class="qa-chip' + (c.id === chon ? ' on' : '') + '" data-act="qcGhiCat" data-v="' + esc(c.id) + '">' + catDot(kind, c.id) + esc(c.ten) + '</button>'; }).join('') + '</div>'
      : '<div class="empty" style="text-align:left">Chưa có danh mục ' + kind + '. Thêm ở Cài đặt → Danh mục.</div>');
    h += dmToggle('qc_g_quy', 'Khoản chung', 'Bỏ tick nếu là tiền riêng của bạn: không gửi cho người kia.', it ? !!it.quy : true);
  }
  h += vnF('Ghi chú', '<input type="text" id="qc_g_note" value="' + esc(it ? it.ghiChu : '') + '" placeholder="VD: Đi chợ cuối tuần">')
    + vnF('Ngày', '<input type="date" id="qc_g_ngay" value="' + esc(f.date || todayStr()) + '">');
  if (it) h += '<div class="dm-btns"><button type="button" class="btn secondary sm nguy" data-act="qcGhiXoa">' + icon('trash') + ' Xóa khoản này</button></div>';
  var ten = { chi: 'Khoản chi', thu: 'Khoản thu', nap: 'Nạp ví quỹ' }[loai];
  return vnSheetKhung((it ? 'Sửa · ' : '') + ten, h, it ? 'Lưu' : 'Ghi', 'qcGhiLuu', 'qcGhiDong');
}
function qcSheetVe(){
  if (typeof document === 'undefined' || !document.body || !document.createElement) return;
  if (state.qcUi.form && !(qcLaSoQuy() && state.tab === 'quychung')) state.qcUi.form = null;
  var f = state.qcUi.form, root = document.getElementById('qcSheetRoot'), khoa = f ? f.loai + ':' + (f.iid || '') + ':' + (f.cat || '') : '';
  if (root && root.getAttribute('data-key') === khoa) return;
  if (root && root.parentNode) root.parentNode.removeChild(root);
  if (!khoa){ if (!vnMoKhoaNen()) document.body.classList.remove('qa-mo'); return; }
  root = document.createElement('div');
  root.id = 'qcSheetRoot'; root.className = 'qa-back'; root.setAttribute('data-key', khoa);
  root.innerHTML = qcGhiSheetHtml();
  document.body.appendChild(root);
  document.body.classList.add('qa-mo');
  vnKhopKhungNhin();
}
function qcGhiLuu(){
  var f = state.qcUi.form, d = state.data;
  if (!f) return;
  var g = function(id){ return (document.getElementById(id) || {}).value || ''; };
  var tien = numNonNeg(docSo(g('qc_g_tien'))), ngay = g('qc_g_ngay') || todayStr(), note = g('qc_g_note').trim();
  var kind = f.loai === 'chi' ? 'chi' : 'thu', cat = f.loai === 'nap' ? QC_NAP : g('qc_g_cat');
  var laQuy = f.loai !== 'nap' && !!(document.getElementById('qc_g_quy') || {}).checked;
  if (tien <= 0){ toast('Nhập số tiền.', { loai: 'warn' }); return; }
  if (!cat || !(d.categories[kind] || []).some(function(c){ return c.id === cat; })){ toast('Chọn danh mục.', { loai: 'warn' }); return; }
  var it;
  if (f.iid){
    var cu = entryFindItem(d.journal[f.date] || {}, f.iid);
    if (!cu){ toast('Không tìm thấy khoản này.', { loai: 'err' }); return; }
    if (ngay !== f.date){
      // đổi ngày: xóa ở ngày cũ, ghi lại ở ngày mới (giữ mã khoản để đồng bộ coi là "sửa", không phải xóa + thêm)
      var iid = cu.iid;
      entryDeleteItem(f.date, iid);
      it = entryAddItem(ngay, kind, cat, tien, note, d.wallets[0].id);
      if (it) it.iid = iid;
    } else { entryUpdateItem(f.date, f.iid, tien, note, kind, cat); it = entryFindItem(d.journal[f.date], f.iid); }
  } else it = entryAddItem(ngay, kind, cat, tien, note, d.wallets[0].id);
  if (!it){ toast('Không ghi được khoản này.', { loai: 'err' }); return; }
  if (laQuy) it.quy = catTen(kind, cat); else delete it.quy;
  itemDatGio(it, ngay, Date.now());
  state.qcUi.form = null;
  scheduleSave(); renderAll();
  var du = balanceAt('9999-12-31');
  toast((f.iid ? 'Đã sửa ' : 'Đã ghi ') + (f.loai === 'nap' ? 'nạp ví ' : catTen(kind, cat) + ' ') + fmt(Math.round(tien)) + '.' + (du < 0 ? ' Ví quỹ đang âm ' + fmt(Math.round(-du)) + '.' : ''), du < 0 ? { loai: 'warn', giay: 7 } : undefined);
}

/* ---- sự kiện ---- */
function handleQuyChungAction(act, el){
  if (act.indexOf('qc') !== 0 && act.indexOf('qaQuy') !== 0) return false;
  el = el || {};
  var attr = function(k){ return (el.getAttribute && el.getAttribute(k)) || ''; };
  var q = state.data && state.data.quyChung;
  var ve = function(){ if (state.tab === 'congcu') renderCongCu(); else if (state.tab === 'danhmuc') renderDanhMuc(); else renderAll(); };
  if (act === 'qaQuyTick'){ state.qa.quyOn = !!el.checked; qaVeLai(); }
  else if (act === 'qcMoDongBo') qcMoDongBo();
  else if (act === 'qaQuyCat'){ qaQuyCatChon(attr('data-ten')); qaVeLai(); }
  else if (act === 'qcTab'){ state.qcUi.tab = attr('data-v'); ve(); }
  else if (act === 'qcThang'){ state.qcUi.thang = monthKeyAdd(qcThangXem(), num(attr('data-v'))); ve(); }
  else if (act === 'qcXemHet'){ state.qcUi.xemHet = true; ve(); }
  else if (act === 'qcChonCheDo' || act === 'qcDoiCheDo'){
    qcDatCheDo(attr('data-v'));
    renderAll();
    if (act === 'qcDoiCheDo') toast('Đã chuyển sang ' + (qcLaSoQuy() ? 'Sổ quỹ' : 'Sổ chi tiêu') + '.');
  }
  else if (act === 'qcDiDanhMuc'){ state.dmTab = 'danhmuc'; chuyenTab('danhmuc'); }
  else if (act === 'qcChepLink'){
    var l = qcLinkMoi();
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(l).then(function(){ toast('Đã chép link mời.'); }, function(){ toast('Không chép được, giữ ô link để chép tay.', { loai: 'warn' }); });
    else toast('Giữ ô link để chép tay.', { loai: 'warn' });
  }
  else if (act === 'qcTao') qcDriveTao();
  else if (act === 'qcThamGia'){
    var ma = qcMaTuLink((document.getElementById('qc_moi') || {}).value);
    if (!ma){ toast('Link mời không đúng. Link có dạng ...?quy=mã-file.', { loai: 'warn' }); return true; }
    qcDriveThamGia(ma);
  }
  else if (act === 'qcMoi'){
    var em = ((document.getElementById('qc_email') || {}).value || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)){ toast('Nhập đúng địa chỉ Gmail.', { loai: 'warn' }); return true; }
    qcDriveMoi(em);
  }
  else if (act === 'qcLamMoi'){ state.qcUi.lanDoc = Date.now(); qcDriveLamMoi(false); }
  else if (act === 'qcGui') qcDriveThaoTac('gui');
  else if (act === 'qcChapNhan') qcDriveThaoTac('chapnhan', attr('data-id'));
  else if (act === 'qcTuChoi'){
    xacNhan('Từ chối cả đợt?', 'Không khoản nào trong đợt này vào báo cáo. Người kia sửa lại rồi gửi đợt mới.', { nguyHiem: true, chuOk: 'Từ chối' }).then(function(ok){ if (ok) qcDriveThaoTac('tuchoi'); });
  }
  else if (act === 'qcHuyGui') qcDriveThaoTac('huy');
  else if (act === 'qcDmThem' || act === 'qcDmThemTen'){
    if (!q) return true;
    var kind = act === 'qcDmThem' ? ((document.getElementById('qc_dm_kind') || {}).value === 'thu' ? 'thu' : 'chi') : (attr('data-kind') === 'thu' ? 'thu' : 'chi');
    var ten = qcTenSach(act === 'qcDmThem' ? (document.getElementById('qc_dm_ten') || {}).value : attr('data-ten'));
    if (!ten){ toast('Nhập tên danh mục quỹ.', { loai: 'warn' }); return true; }
    if (q.dm[kind].some(function(x){ return qcTenKhop(x.ten, ten); })){ toast('Đã có "' + ten + '".', { loai: 'warn' }); return true; }
    var trung = qaCats(kind).filter(function(c){ return qcTenKhop(c.ten, ten); })[0];
    q.dm[kind].push({ ten: ten, ghep: trung ? trung.id : '' });
    scheduleSave(); ve();
    toast('Đã thêm danh mục quỹ "' + ten + '"' + (trung ? ', ghép với "' + trung.ten + '"' : '. Chọn danh mục của bạn để ghép') + '.');
  }
  else if (act === 'qcDmXoa'){
    if (!q) return true;
    var k2 = attr('data-kind') === 'thu' ? 'thu' : 'chi', i2 = num(attr('data-i')), x2 = q.dm[k2][i2];
    if (!x2) return true;
    var dung = Object.keys(qcKhoanCuaToi(state.data)).length && Object.keys(state.data.journal).some(function(dt){ return entryItems(state.data.journal[dt]).some(function(it){ return it.quy && qcTenKhop(it.quy, x2.ten); }); });
    xacNhan('Xóa danh mục quỹ "' + x2.ten + '"?', (dung ? 'Các khoản đã ghi với danh mục này vẫn giữ tên đó và vẫn là khoản chung. ' : '') + 'Khoản của người kia mang tên này sẽ không vào báo cáo của bạn cho tới khi ghép lại.', { nguyHiem: true, chuOk: 'Xóa' }).then(function(ok){
      if (!ok) return;
      q.dm[k2].splice(i2, 1); scheduleSave(); ve();
    });
  }
  else if (act === 'qcGhiMo'){ state.qcUi.form = { loai: attr('data-v') === 'thu' ? 'thu' : (attr('data-v') === 'nap' ? 'nap' : 'chi') }; qcSheetVe(); }
  else if (act === 'qcGhiSua'){
    var dt = attr('data-date'), it = entryFindItem(state.data.journal[dt] || {}, attr('data-iid'));
    if (!it) return true;
    state.qcUi.form = { loai: it.catId === QC_NAP ? 'nap' : it.kind, date: dt, iid: it.iid }; qcSheetVe();
  }
  else if (act === 'qcGhiCat'){
    var f = state.qcUi.form; if (!f) return true;
    // giữ phần đã gõ khi vẽ lại bảng
    var giu = {}; ['qc_g_tien', 'qc_g_note', 'qc_g_ngay'].forEach(function(id){ giu[id] = (document.getElementById(id) || {}).value; });
    var quyTick = (document.getElementById('qc_g_quy') || {}).checked;
    f.cat = attr('data-v'); qcSheetVe();
    Object.keys(giu).forEach(function(id){ var o = document.getElementById(id); if (o && giu[id] != null) o.value = giu[id]; });
    var oq = document.getElementById('qc_g_quy'); if (oq && quyTick != null) oq.checked = quyTick;
  }
  else if (act === 'qcGhiDong'){ state.qcUi.form = null; qcSheetVe(); }
  else if (act === 'qcGhiLuu') qcGhiLuu();
  else if (act === 'qcGhiXoa'){
    var f2 = state.qcUi.form; if (!f2 || !f2.iid) return true;
    xacNhan('Xóa khoản này?', 'Khoản đã đồng bộ thì lần đồng bộ sau người kia cũng bỏ khoản này.', { nguyHiem: true, chuOk: 'Xóa' }).then(function(ok){
      if (!ok) return;
      entryDeleteItem(f2.date, f2.iid); state.qcUi.form = null; scheduleSave(); renderAll(); toast('Đã xóa.');
    });
  }
  else return false;
  return true;
}
function handleQuyChungChange(el){
  var act = el && el.getAttribute && el.getAttribute('data-act');
  var q = state.data && state.data.quyChung;
  if (!q) return false;
  if (act === 'qcGhepDoi'){
    var x = q.dm[el.getAttribute('data-kind') === 'thu' ? 'thu' : 'chi'][num(el.getAttribute('data-i'))];
    if (!x) return true;
    x.ghep = el.value || ''; scheduleSave(); renderDanhMuc();
    return true;
  }
  if (act === 'qcHmDoi'){
    var ten = el.getAttribute('data-ten'), v = Math.round(numNonNeg(docSo(el.value)));
    var cu = Object.keys(q.chot.hanMuc).filter(function(t){ return qcTenKhop(t, ten); })[0];
    var khoa = cu != null ? cu : ten;
    Object.keys(q.hmNhap).forEach(function(t){ if (qcTenKhop(t, ten)) delete q.hmNhap[t]; });
    if (v !== (q.chot.hanMuc[khoa] || 0)) q.hmNhap[khoa] = v;
    scheduleSave(); renderDanhMuc();
    toast(v !== (q.chot.hanMuc[khoa] || 0) ? 'Hạn mức "' + ten + '": ' + qcHmChu(v) + '. Đi theo đợt đồng bộ sau.' : 'Hạn mức "' + ten + '" giữ như đã đồng bộ.');
    return true;
  }
  return false;
}
