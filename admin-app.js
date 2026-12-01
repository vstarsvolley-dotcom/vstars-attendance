/* Vstars 出欠 — 管理アプリ: ルーティングと共通部品
 * ルート: #/admin (ダッシュボード) #/admin/practices #/admin/members
 *        #/admin/uniforms #/admin/requests #/admin/withdrawals #/admin/reports
 * 未ログインなら管理者ログイン画面を出す。管理者も同じ URL/アプリを使う。
 */
'use strict';

(function () {
  function viewEl() { return document.getElementById('view'); }
  function Api() { return window.VstarsApi; }
  function UI() { return window.VstarsUI; }

  function adminTabs(active) {
    var nav = document.createElement('nav');
    nav.className = 'admin-tabs';
    nav.setAttribute('aria-label', '管理メニュー');
    var tabs = [
      ['#/admin', 'dashboard', 'ダッシュボード'],
      ['#/admin/practices', 'practices', '練習管理'],
      ['#/admin/members', 'members', 'メンバー管理'],
      ['#/admin/uniforms', 'uniforms', 'ユニフォーム管理'],
      ['#/admin/requests', 'requests', '登録申請'],
      ['#/admin/withdrawals', 'withdrawals', '退会候補'],
      ['#/admin/attendance', 'attendance', '出席率'],
      ['#/admin/reports', 'reports', '集計・出力'],
      ['#/admin/logs', 'logs', 'ログ']
    ];
    // 会計は owner だけ (SQL 44)。role が owner と確認できた場合のみ出す。
    if (window.VstarsAdminApp && window.VstarsAdminApp._myRole === 'owner') {
      tabs.push(['#/admin/accounting', 'accounting', '会計']);
    }
    tabs.forEach(function (t) {
      var a = document.createElement('a');
      a.href = t[0];
      a.textContent = t[2];
      if (t[1] === active) { a.setAttribute('aria-current', 'page'); }
      // 今いるタブの再タップで再取得する (同じ hash では遷移しないため)。
      a.addEventListener('click', function (e) {
        if (t[0] === (window.location.hash || '')) {
          e.preventDefault();
          renderAdmin(window.location.hash);
        }
      });
      nav.appendChild(a);
    });
    return nav;
  }

  function adminHeader(view, active, title) {
    view.innerHTML = '';
    view.appendChild(adminTabs(active));
    var h = document.createElement('h1');
    h.className = 'view-title';
    h.textContent = title;
    view.appendChild(h);
    return view;
  }

  async function requireAdmin() {
    var api = Api();
    if (!api || !api.isConfigured()) { return false; }
    try {
      var session = await api.getAdminSession();
      return !!session;
    } catch (e) {
      return false;
    }
  }

  async function renderAdmin(path) {
    var view = viewEl();
    if (!view) { return; }
    var ok = await requireAdmin();
    if (!ok) {
      window.VstarsAdminAuth.renderAdminLogin();
      return;
    }
    // 招待・再設定リンク経由ならパスワード設定画面を出す。
    var setPw = false;
    try { setPw = window.sessionStorage.getItem('vstars_set_password') === '1'; } catch (e) {}
    if (setPw && window.VstarsAdminAuth.renderSetPassword) {
      window.VstarsAdminAuth.renderSetPassword(view);
      return;
    }
    // 会計タブの出し分け用に自分の role を取る (SQL 44)。
    // 取得失敗時は null のまま = 会計タブを出さない (fail-closed)。
    if (window.VstarsAdminApp._myRole === undefined) {
      try {
        window.VstarsAdminApp._myRole = await Api().adminGetMyRole();
      } catch (e) {
        window.VstarsAdminApp._myRole = null;
      }
    }
    var parts = (path || '#/admin').replace(/^#/, '').split('/').filter(function (s) { return s !== ''; });
    var sub = parts[1] || '';
    switch (sub) {
      case 'set-password':
        // 招待・再設定リンクでセッションができた後の、パスワード設定専用画面。
        if (window.VstarsAdminAuth.renderSetPassword) {
          window.VstarsAdminAuth.renderSetPassword(view);
        } else {
          window.VstarsAdminAuth.renderAdminLogin();
        }
        break;
      case '':
        window.VstarsAdminDashboard.renderDashboard();
        break;
      case 'practices':
        window.VstarsAdminPractices.renderAdminPractices();
        break;
      case 'members':
        window.VstarsAdminMembers.renderAdminMembers();
        break;
      case 'uniforms':
        if (window.VstarsAdminUniforms && window.VstarsAdminUniforms.renderAdminUniforms) {
          window.VstarsAdminUniforms.renderAdminUniforms();
        } else {
          window.location.hash = '#/admin';
        }
        break;
      case 'requests':
        window.VstarsAdminMembers.renderRegistrationRequests();
        break;
      case 'withdrawals':
        window.VstarsAdminMembers.renderWithdrawals();
        break;
      case 'attendance':
        if (window.VstarsAdminAttendance && window.VstarsAdminAttendance.renderAdminAttendance) {
          window.VstarsAdminAttendance.renderAdminAttendance();
        } else {
          window.location.hash = '#/admin';
        }
        break;
      case 'reports':
        window.VstarsAdminReports.renderAdminReports();
        break;
      case 'logs':
        if (window.VstarsAdminLogs && window.VstarsAdminLogs.renderAdminLogs) {
          window.VstarsAdminLogs.renderAdminLogs();
        } else {
          window.location.hash = '#/admin';
        }
        break;
      case 'accounting':
        // owner 以外が URL を直接開いても画面側で弾く (admin-accounting.js
        // でも role を再確認する二重ガード)。
        if (window.VstarsAdminApp._myRole === 'owner'
            && window.VstarsAdminAccounting) {
          window.VstarsAdminAccounting.renderAdminAccounting();
        } else {
          window.location.hash = '#/admin';
        }
        break;
      default:
        window.location.hash = '#/admin';
        break;
    }
  }

  async function signOut() {
    try { await Api().signOutAdmin(); } catch (e) {}
    window.location.hash = '#/login';
  }

  window.VstarsAdminApp = {
    _myRole: undefined,
    renderAdmin: renderAdmin,
    adminTabs: adminTabs,
    adminHeader: adminHeader,
    requireAdmin: requireAdmin,
    signOut: signOut,
    startAdminApp: function () { renderAdmin(window.location.hash || '#/admin'); }
  };
})();
