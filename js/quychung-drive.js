"use strict";
/* ====================================================================
   quychung-drive.js — QUỸ CHUNG: file chung trên Google Drive giữa hai tài khoản (không có server).
   - Chồng tạo file "sotien-quychung-<mã>.json" bằng app (quyền drive.file), rồi chia sẻ quyền SỬA cho Gmail của Vợ.
   - Vợ mở link mời (?quy=<id file>). Với quyền drive.file, app chỉ đọc được file người khác chia sẻ sau khi người dùng
     CHỌN file đó trong Google Picker (Google bắt buộc). Nên lần đầu tham gia: thử đọc thẳng, không được thì mở Picker.
   - Mỗi thao tác (làm mới, gửi, chấp nhận, từ chối, rút lại) = đọc file -> hàm thuần ở quychung-tinh.js -> ghi lại.
     Trước khi ghi kiểm tra modifiedTime: người kia vừa ghi chen vào thì đọc lại và làm lại một lần, không ghi đè.
   CẤU HÌNH GOOGLE CLOUD (cùng project với CLIENT_ID ở drive-sync.js) cho Picker:
     bật "Google Picker API", tạo API key (giới hạn theo trang web của app) và dán vào QC_PICKER_KEY. QC_APP_ID = số project
     (phần số đầu CLIENT_ID). App OAuth đang ở chế độ Testing thì phải thêm Gmail của người kia vào Test users.
   Cần drive-sync.js (driveFetch, driveTaoFile, accessToken, API_BASE, UPLOAD_BASE), quychung-tinh.js, quychung.js load trước.
   ==================================================================== */

var QC_PICKER_KEY = 'AIzaSyD2uU_xWzKiE5PAP4Mb8AuHism_fUUzwhQ';                                   // API key cho Google Picker (xem ghi chú đầu file)
var QC_APP_ID = String(CLIENT_ID).split('-')[0];          // số project Google Cloud
var QC_FILE_PREFIX = 'sotien-quychung-';

function qcLoiChu(e){
  var m = String((e && e.message) || e || '');
  if (/token-expired/.test(m)) return 'Hết phiên Google. Bấm dòng trạng thái ở đầu trang để kết nối lại.';
  if (/:404|:403/.test(m)) return 'Không mở được file quỹ chung (chưa được chia sẻ hoặc chưa chọn file).';
  if (/picker-key/.test(m)) return 'App chưa được cấu hình Google Picker (cần API key), nên chưa tham gia quỹ bằng link được.';
  if (/picker-huy/.test(m)) return 'Bạn chưa chọn file quỹ chung.';
  if (/xung-dot/.test(m)) return 'Người kia vừa đồng bộ cùng lúc. Bấm Làm mới rồi thử lại.';
  if (/het-gio/.test(m)) return 'Google Drive không trả lời sau ' + Math.round(QC_HET_GIO / 1000) + ' giây. Kiểm tra mạng, chạm dòng trạng thái ở đầu trang để kết nối lại Google rồi thử lại.';
  return 'Đồng bộ quỹ chung lỗi (' + m.slice(0, 60) + '). Thử lại sau.';
}
async function qcDriveMeta(fileId){
  var res = await driveFetch(API_BASE + '/files/' + fileId + '?fields=id,modifiedTime');
  if (!res.ok) throw new Error('meta:' + res.status);
  return res.json();
}
// { f, mod }
async function qcDriveDoc(fileId){
  var meta = await qcDriveMeta(fileId);                     // lấy mốc TRƯỚC nội dung (giống driveLoad): đổi giữa chừng thì cùng lắm báo xung đột thừa
  var res = await driveFetch(API_BASE + '/files/' + fileId + '?alt=media');
  if (!res.ok) throw new Error('doc:' + res.status);
  var txt = await res.text(), o = null;
  try{ o = JSON.parse(txt); }catch(e){ o = null; }
  if (!o || o.v !== 1) throw new Error('file-hong');
  return { f: qcChuanHoaFile(o), mod: meta.modifiedTime };
}
async function qcDriveGhi(fileId, f, modCu){
  var meta = await qcDriveMeta(fileId);
  if (modCu && meta.modifiedTime !== modCu) throw new Error('xung-dot');
  var res = await driveFetch(UPLOAD_BASE + '/files/' + fileId + '?uploadType=media', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(f) });
  if (!res.ok) throw new Error('ghi:' + res.status);
}
// đọc -> sua(f) -> ghi; xung đột thì làm lại 1 lần. sua trả chuỗi lỗi ('' = ổn) hoặc null = không cần ghi
async function qcDriveSua(fileId, sua){
  for (var lan = 0; lan < 2; lan++){
    var r = await qcDriveDoc(fileId);
    var loi = sua(r.f);
    if (loi) return { loi: loi, f: r.f };
    if (loi === null) return { f: r.f };
    try{ await qcDriveGhi(fileId, r.f, r.mod); return { f: r.f }; }
    catch(e){ if (!/xung-dot/.test(String(e.message)) || lan) throw e; }
  }
}
function qcVe(){ if (state.data && typeof renderAll === 'function') renderAll(); }
function qcBan(b){ state.qcUi.ban = b; qcVe(); }
function qcTenMinh(){ var tk = (typeof docTaiKhoan === 'function') ? docTaiKhoan() : null; return (tk && tk.ten) || ''; }
function qcGhiNhan(f){
  if (!state.data || !state.data.quyChung) return;     // dữ liệu vừa được thay (tải lại từ Drive) trong lúc đang đọc file quỹ
  qcNhanFile(state.data, f, Date.now());
  scheduleSave();
}

/* ---- tạo quỹ (Chồng) ---- */
async function qcDriveTao(){
  if (!accessToken){ toast('Kết nối Google Drive trước.', { loai: 'warn' }); return; }
  if (state.data.quyChung && state.data.quyChung.fileId) return;
  qcBan(true);
  try{
    var f = qcFileMoi('chong', qcTenMinh());
    var tao = await driveTaoFile(QC_FILE_PREFIX + f.id.slice(4) + '.json', JSON.stringify(f));
    var cu = state.data.quyChung || {};
    state.data.quyChung = { id: f.id, fileId: tao.id, vaiTro: 'chong', ten: { chong: f.thanhVien.chong.ten, vo: '' }, dm: cu.dm || { chi: [], thu: [] }, hmNhap: {}, chot: f.chot, cho: null, lanDongBo: Date.now() };
    qcChuanHoa(state.data);
    scheduleSave();
    state.qcUi.tab = 'dongbo';
    toast('Đã tạo quỹ chung. Nhập Gmail của người kia để mời.');
  }catch(e){ toast(qcLoiChu(e), { loai: 'err' }); }
  qcBan(false);
}
/* ---- mời: chia sẻ quyền sửa file cho Gmail người kia (Drive gửi email kèm link file; link mời của app chép ở thẻ Đồng bộ) ---- */
async function qcDriveMoi(email){
  var q = state.data.quyChung;
  if (!q || !accessToken) return;
  qcBan(true);
  try{
    var res = await driveFetch(API_BASE + '/files/' + q.fileId + '/permissions?sendNotificationEmail=true&emailMessage=' + encodeURIComponent('Mở link mời trong app Sổ Tiền để tham gia quỹ chung: ' + qcLinkMoi()), {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role: 'writer', type: 'user', emailAddress: email })
    });
    if (!res.ok) throw new Error('chia-se:' + res.status);
    toast('Đã chia sẻ cho ' + email + '. Gửi họ link mời (nút Chép link).', { giay: 8 });
  }catch(e){ toast(qcLoiChu(e), { loai: 'err' }); }
  qcBan(false);
}
/* ---- tham gia (Vợ) ---- */
async function qcDriveThamGia(fileId){
  if (!accessToken){ toast('Kết nối Google Drive trước.', { loai: 'warn' }); return; }
  qcBan(true);
  try{
    var r;
    try{ r = await qcDriveDoc(fileId); }
    catch(e1){
      if (!/:40[34]/.test(String(e1.message))) throw e1;
      await qcPickerChon(fileId);                       // cấp quyền drive.file cho file người khác chia sẻ
      r = await qcDriveDoc(fileId);
    }
    var f = r.f;
    if (f.thanhVien.vo.ten && !(await xacNhan('Quỹ đã có người tham gia', 'Quỹ này đã có ' + f.thanhVien.vo.ten + ' ở vai Vợ. Vào tiếp thì bạn dùng chung vai đó.', { chuOk: 'Vẫn vào' }))){ qcBan(false); return; }
    var ten = qcTenMinh();
    var kq = await qcDriveSua(fileId, function(ff){ ff.thanhVien.vo.ten = ten || ff.thanhVien.vo.ten || 'Vợ'; return ''; });
    var cu = state.data.quyChung || {};
    state.data.quyChung = { id: kq.f.id, fileId: fileId, vaiTro: 'vo', ten: { chong: kq.f.thanhVien.chong.ten, vo: kq.f.thanhVien.vo.ten }, dm: cu.dm || { chi: [], thu: [] }, hmNhap: {}, chot: qcChotRong(), cho: null, lanDongBo: Date.now() };
    qcChuanHoa(state.data);
    // bản chốt nhận qua qcGhiNhan (qcNhanFile) để danh mục quỹ trong bản chốt được thêm vào máy này
    qcGhiNhan(kq.f);
    qcMoiDat('');
    var n = qcThayDoi(state.data).n;
    toast('Đã vào quỹ chung.' + (n ? ' Có ' + n + ' khoản chưa đồng bộ: bấm Gửi đồng bộ.' : ''), { giay: 8 });
  }catch(e){ toast(qcLoiChu(e), { loai: 'err' }); }
  qcBan(false);
}
// Google Picker chỉ hiện đúng file quỹ, người dùng bấm Chọn = Google cấp quyền cho app với file đó
function qcPickerNap(){
  return new Promise(function(ok, loi){
    if (window.google && google.picker) return ok();
    var s = document.createElement('script');
    s.src = 'https://apis.google.com/js/api.js';
    s.onload = function(){ gapi.load('picker', { callback: ok, onerror: function(){ loi(new Error('picker-nap')); } }); };
    s.onerror = function(){ loi(new Error('picker-nap')); };
    document.head.appendChild(s);
  });
}
async function qcPickerChon(fileId){
  if (!QC_PICKER_KEY) throw new Error('picker-key');
  await qcPickerNap();
  return new Promise(function(ok, loi){
    var view = new google.picker.DocsView(google.picker.ViewId.DOCS).setFileIds(fileId).setMode(google.picker.DocsViewMode.LIST);
    var p = new google.picker.PickerBuilder().addView(view).setOAuthToken(accessToken).setDeveloperKey(QC_PICKER_KEY).setAppId(QC_APP_ID)
      .setTitle('Chọn file quỹ chung để app được mở').setCallback(function(d){
        if (d.action === google.picker.Action.PICKED) ok();
        else if (d.action === google.picker.Action.CANCEL) loi(new Error('picker-huy'));
      }).build();
    p.setVisible(true);
  });
}
/* ---- làm mới / gửi / chấp nhận / từ chối / rút lại ---- */
async function qcDriveLamMoi(imLang){
  var q = state.data && state.data.quyChung;
  if (!q || !q.fileId || !accessToken) return;
  if (!imLang) qcBan(true);
  try{
    var r = await qcDriveDoc(q.fileId);
    var coMoi = JSON.stringify(r.f.chot) !== JSON.stringify(q.chot) || JSON.stringify(r.f.cho) !== JSON.stringify(q.cho);
    if (coMoi || !imLang) qcGhiNhan(r.f);
    if (!imLang) toast(r.f.cho && r.f.cho.tu !== q.vaiTro && r.f.cho.tt === 'cho' ? qcTenVai(r.f.cho.tu) + ' gửi đợt mới, xem và chấp nhận.' : 'Đã làm mới quỹ chung.');
    else if (coMoi){
      // chạy nền: đang gõ / mở bảng thì chỉ vẽ lại banner, không vẽ lại cả trang
      if (isTypingNow() || isFormOpen()) renderSyncStatus();
      else qcVe();
    }
  }catch(e){ if (!imLang) toast(qcLoiChu(e), { loai: 'err' }); }
  if (!imLang) qcBan(false);
}
var QC_LOI_DOT = {
  'ben-kia-dang-gui': 'Người kia vừa gửi đợt mới: xem và chấp nhận đợt đó trước (phần của bạn đi kèm luôn).',
  'khong-co-gi': 'Không có thay đổi nào để gửi.',
  'khong-co-dot': 'Đợt này không còn nữa (người kia đã rút lại). Bấm Làm mới.',
  'dot-cua-minh': 'Đây là đợt của chính bạn.',
  'da-doi': 'Người kia vừa gửi lại đợt khác. Xem lại rồi chấp nhận.'
};
// gửi / chấp nhận / từ chối / rút lại: Drive (hoặc xin lại token Google) treo thì báo lỗi, không để nút mờ mãi không ai biết
var QC_HET_GIO = 25000;
function qcHetGio(p){
  return Promise.race([p, new Promise(function(_, reject){ setTimeout(function(){ reject(new Error('het-gio')); }, QC_HET_GIO); })]);
}
async function qcDriveThaoTac(loai, idDaXem){
  var q = state.data.quyChung;
  if (!q || !q.fileId){ return; }
  if (!accessToken){ toast('Kết nối Google Drive trước.', { loai: 'warn' }); return; }
  qcBan(true);
  try{
    var luc = new Date().toISOString(), vai = q.vaiTro, td = qcThayDoi(state.data);
    var kq = await qcHetGio(qcDriveSua(q.fileId, function(f){
      if (loai === 'gui') return qcGui(f, vai, td, luc);
      if (loai === 'chapnhan') return qcChapNhan(f, vai, td, luc, idDaXem);
      if (loai === 'tuchoi') return qcTuChoi(f, vai);
      return qcHuyGui(f, vai);
    }));
    qcGhiNhan(kq.f);
    if (kq.loi) toast(QC_LOI_DOT[kq.loi] || kq.loi, { loai: 'warn', giay: 7 });
    else toast({ gui: 'Đã gửi. Chờ người kia chấp nhận.', chapnhan: 'Đã chấp nhận đợt ' + state.data.quyChung.chot.dot + '. Báo cáo đã tính chia đôi.', tuchoi: 'Đã từ chối đợt này.', huy: 'Đã rút lại đợt gửi.' }[loai]);
  }catch(e){ toast(qcLoiChu(e), { loai: 'err' }); }
  qcBan(false);
}
