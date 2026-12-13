/* SINTALA Super Admin dashboard
   Connected to the backend (backend/public/auth.php).
   The server checks the Super Admin role on every request;
   guard.js only decides whether this page may open. */
(() => {
  'use strict';

  const API = '../backend/public/auth.php';
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  const content = $('#content');
  const modal = $('#modalBackdrop');
  const modalBody = $('#modalBody');
  const toastEl = $('#toast');

  let activeView = 'overview';
  let toastTimer;
  let csrfToken = null;

  // Records loaded from the database. null means "not loaded yet".
  let accounts = null;
  let students = null;
  let loadError = '';
  let loading = false;

  const ROLE_LABELS = { super_admin: 'Super Admin', admin: 'Admin', teacher: 'Faculty', student: 'Student' };
  const ROLE_ORDER = ['super_admin', 'admin', 'teacher', 'student'];
  const STUDENT_NUMBER_PATTERN = /^\d{4}-\d{5}-[A-Z]{2}-\d$/;
  const GENDERS = ['Male', 'Female', 'Prefer not to say', 'Other'];
  const YEAR_LEVELS = ['1st Year', '2nd Year', '3rd Year', '4th Year', '5th Year'];

  const modules = ['Academic evaluation', 'Curriculum progress', 'Academic records', 'Assigned classes', 'Class record / grades', 'Student monitoring', 'Advising and support plans', 'Advising appointments', 'Notifications', 'Profile and settings'];
  const perms = [
    ['Create Student', 'Yes', 'Yes', 'No', 'No'], ['Create Faculty', 'Yes', 'No', 'No', 'No'], ['Create Admin', 'Yes', 'No', 'No', 'No'],
    ['Promote Faculty', 'Yes', 'No', 'No', 'No'], ['Demote Admin', 'Yes', 'No', 'No', 'No'], ['Assign Student Number/Birthday', 'Yes', 'No', 'No', 'No'],
    ['Manage grades', 'Yes', 'Yes', 'Yes*', 'No'], ['Manage appointments', 'Yes', 'Yes', 'Yes*', 'No'], ['Request appointments', 'No', 'No', 'No', 'Yes'],
    ['Access all subjects/modules', 'Yes', 'Yes', 'Assigned subjects', 'Own records']
  ];

  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const roleLabel = role => ROLE_LABELS[role] || role || '—';
  // Admins promoted from Faculty keep Faculty access.
  const accountRoleLabel = a => (a.role === 'admin' && a.is_faculty) ? 'Admin + Faculty' : roleLabel(a.role);
  const studentName = s => [s.first_name, s.middle_name, s.last_name].filter(Boolean).join(' ') || '(no name)';
  const studentForUser = userId => (students || []).find(s => s.user_id === userId) || null;
  const needsDetails = s => !s.student_number || !s.date_of_birth;

  function toast(message) {
    toastEl.textContent = message;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 3200);
  }

  function todayString() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  /* ---------- Server requests ---------- */

  function goToLogin() {
    try {
      sessionStorage.removeItem('sintalaRole');
      sessionStorage.removeItem('sintalaUser');
    } catch (_) {}
    window.location.replace('login.html');
  }

  async function readJson(response) {
    try {
      return await response.json();
    } catch (_) {
      throw new Error('The server sent an unexpected response. Check the Apache error log.');
    }
  }

  async function getCsrfToken(refresh = false) {
    if (csrfToken && !refresh) return csrfToken;
    const response = await fetch(`${API}?action=csrf`, { credentials: 'same-origin', cache: 'no-store' });
    const result = await readJson(response);
    if (!response.ok || !result.success || !result.data?.csrf_token) {
      throw new Error('Unable to start a secure request. Refresh the page and try again.');
    }
    csrfToken = result.data.csrf_token;
    return csrfToken;
  }

  // Sends one action to auth.php and returns its data, or throws the server's message.
  async function api(action, payload = {}, retried = false) {
    const token = await getCsrfToken(retried);
    const response = await fetch(API, {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token },
      body: JSON.stringify({ ...payload, action })
    });
    const result = await readJson(response);

    if (response.status === 401) {
      goToLogin();
      throw new Error('Your session has ended. Please sign in again.');
    }
    // A stale security token: get a fresh one and try once more.
    if (response.status === 403 && !retried && /csrf/i.test(result.message || '')) {
      return api(action, payload, true);
    }
    if (!response.ok || !result.success) {
      throw new Error(result.message || 'The request could not be completed.');
    }
    return result.data;
  }

  async function loadData() {
    loading = true;
    loadError = '';
    try {
      const [accountRows, studentRows] = await Promise.all([api('get-accounts'), api('get-students')]);
      accounts = Array.isArray(accountRows) ? accountRows : [];
      students = Array.isArray(studentRows) ? studentRows : [];
    } catch (error) {
      loadError = error.message;
    } finally {
      loading = false;
    }
    render();
  }

  async function loadSignedInName() {
    try {
      const response = await fetch(`${API}?action=me`, { credentials: 'same-origin', cache: 'no-store' });
      const result = await readJson(response);
      if (response.ok && result.success && result.data?.full_name) {
        const nameEl = $('.sa-user b');
        if (nameEl) nameEl.textContent = result.data.full_name;
      }
    } catch (_) {}
  }

  /* ---------- Small building blocks ---------- */

  function head(title, sub, action = '') {
    return `<div class="section-heading"><div><span class="eyebrow">SINTALA · SYSTEM ADMINISTRATION</span><h1>${title}</h1><p>${sub}</p></div>${action}</div>`;
  }

  function stat(label, value, note, symbol) {
    return `<article class="stat-block"><div class="sa-stat"><span class="sa-stat-icon">${symbol}</span><div><strong>${value}</strong><small>${label}</small></div></div><small>${note}</small></article>`;
  }

  function count(role) {
    return accounts ? accounts.filter(a => a.role === role).length : '—';
  }

  function loadNotice() {
    if (!loadError) return '';
    return `<div class="sa-note" role="alert" style="margin-bottom:16px"><b>Could not load records from the database.</b> ${esc(loadError)} <button class="text-button" data-action="reload">Try again</button></div>`;
  }

  function messageRow(text, columns) {
    return `<tr><td colspan="${columns}" class="sa-empty">${esc(text)}</td></tr>`;
  }

  function statusPill(account) {
    if (account.status === 'active') return '<span class="pill success">Active</span>';
    if (account.role === 'admin') return '<span class="pill warning">Awaiting approval</span>';
    return `<span class="pill neutral">${account.status === 'inactive' ? 'Inactive' : esc(account.status || 'Unknown')}</span>`;
  }

  function accountActions(account) {
    const id = esc(account.id);
    if (account.role === 'teacher' && account.status === 'active') return `<button data-action="promote" data-id="${id}">Promote to Admin</button>`;
    if (account.role === 'admin' && account.status === 'active') return `<button data-action="demote" data-id="${id}">Demote to Faculty</button>`;
    if (account.role === 'admin') return `<button data-action="authorize" data-id="${id}">Approve</button>`;
    if (account.role === 'student') {
      const student = studentForUser(account.id);
      return student ? `<button data-action="edit-student" data-id="${esc(student.id)}">Student details</button>` : '';
    }
    return '<span class="table-sub">—</span>';
  }

  function sortedAccounts(list) {
    return [...list].sort((a, b) =>
      ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) ||
      String(a.full_name || '').localeCompare(String(b.full_name || ''))
    );
  }

  function accountTable(rows) {
    let body;
    if (accounts === null) body = messageRow(loading ? 'Loading accounts…' : 'Accounts could not be loaded.', 5);
    else if (!rows.length) body = messageRow('No accounts found.', 5);
    else {
      body = rows.map(a => `<tr>
        <td><b>${esc(a.full_name)}</b><span class="table-sub">${esc(a.email)}</span></td>
        <td><span class="sa-role">${esc(accountRoleLabel(a))}</span></td>
        <td>${esc(a.department || '—')}</td>
        <td>${statusPill(a)}</td>
        <td><div class="sa-actions">${accountActions(a)}</div></td>
      </tr>`).join('');
    }
    return `<div class="table-wrap"><table class="data-table"><thead><tr><th>Account</th><th>Role</th><th>Department</th><th>Status</th><th>Actions</th></tr></thead><tbody>${body}</tbody></table></div>`;
  }

  function filteredAccounts() {
    const query = ($('#accountSearch')?.value || '').trim().toLowerCase();
    const role = $('#roleFilter')?.value || 'all';
    return sortedAccounts(accounts || []).filter(a =>
      (role === 'all' || a.role === role) &&
      [a.full_name, a.email, a.department, accountRoleLabel(a)].some(v => String(v || '').toLowerCase().includes(query))
    );
  }

  function filterAccounts() {
    const table = $('#accountTable');
    if (table) table.innerHTML = accountTable(filteredAccounts());
  }

  function studentTable() {
    let body;
    if (students === null) body = messageRow(loading ? 'Loading students…' : 'Students could not be loaded.', 6);
    else if (!students.length) body = messageRow('No student records yet.', 6);
    else {
      body = [...students]
        .sort((a, b) => Number(needsDetails(b)) - Number(needsDetails(a)) || studentName(a).localeCompare(studentName(b)))
        .map(s => `<tr>
          <td><b>${esc(studentName(s))}</b><span class="table-sub">${esc(s.email || 'No linked account')}</span></td>
          <td>${s.student_number ? esc(s.student_number) : '<span class="pill warning">Not assigned</span>'}</td>
          <td>${s.date_of_birth ? esc(s.date_of_birth) : '<span class="pill warning">Not assigned</span>'}</td>
          <td>${esc(s.program || '—')}</td>
          <td>${esc(s.year_level || '—')}</td>
          <td><button class="text-button" data-action="edit-student" data-id="${esc(s.id)}">Edit details</button></td>
        </tr>`).join('');
    }
    return `<div class="table-wrap"><table class="data-table"><thead><tr><th>Student</th><th>Student number</th><th>Birthday</th><th>Program</th><th>Year level</th><th></th></tr></thead><tbody>${body}</tbody></table></div>`;
  }

  /* ---------- Pages ---------- */

  function overviewPage() {
    const recent = accounts
      ? [...accounts].sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || ''))).slice(0, 4)
      : [];
    const pendingAdmins = accounts ? accounts.filter(a => a.role === 'admin' && a.status !== 'active').length : 0;
    const studentsMissing = students ? students.filter(needsDetails).length : 0;
    const reminders = [
      pendingAdmins ? `${pendingAdmins} Admin account(s) are awaiting your approval.` : '',
      studentsMissing ? `${studentsMissing} student(s) still need a Student Number and Birthday before they can sign in.` : ''
    ].filter(Boolean);

    return `${head('Super Admin dashboard', 'Manage system accounts, role access, academic records, and administrative activities.')}
      ${loadNotice()}
      <section class="sa-hero"><div class="sa-hero-copy"><span class="overline">SYSTEM CONTROL CENTER</span><h1>Good day, Super Admin.</h1><p>Oversee the SINTALA platform from one workspace. Create and manage accounts, assign academic identifiers, and monitor access across the system.</p></div><button class="btn btn-primary" data-action="create-student">＋ Create student account</button></section>
      ${reminders.length ? `<div class="sa-note" style="margin-bottom:16px">${reminders.map(esc).join('<br>')} <button class="text-button" data-view="accounts">Open account management →</button></div>` : ''}
      <div class="stats-grid sa-stats">${stat('Total accounts', accounts ? accounts.length : '—', 'Across all system roles', '♙')}${stat('Administrators', count('admin'), 'Administrative accounts', '⚙')}${stat('Faculty members', count('teacher'), 'Teaching accounts', '♧')}${stat('Student accounts', count('student'), 'Learner accounts', '▣')}</div>
      <div class="sa-section-grid"><section class="panel"><div class="panel-heading"><div><span class="eyebrow">ADMINISTRATIVE TOOLS</span><h2>Quick actions</h2><small>Common tasks available to the Super Admin.</small></div></div><div class="sa-quick-grid"><button class="sa-quick" data-action="create-student"><span class="sa-stat-icon">＋</span><span><b>Create student</b><small>Register a new student account</small></span></button><button class="sa-quick" data-action="create-faculty"><span class="sa-stat-icon">♙</span><span><b>Create faculty</b><small>Add a faculty account</small></span></button><button class="sa-quick" data-action="create-admin"><span class="sa-stat-icon">⚙</span><span><b>Create admin</b><small>Grant administrative access</small></span></button><button class="sa-quick" data-view="accounts"><span class="sa-stat-icon">⇧</span><span><b>Manage account roles</b><small>Promote faculty or demote admin</small></span></button><button class="sa-quick" data-action="assign-student"><span class="sa-stat-icon">#</span><span><b>Assign student details</b><small>Set student number and birthday</small></span></button><button class="sa-quick" data-view="academic"><span class="sa-stat-icon">▤</span><span><b>Academic access</b><small>View subjects and modules</small></span></button></div></section>
      <section class="panel"><div class="panel-heading"><div><span class="eyebrow">SYSTEM ACCESS</span><h2>Role overview</h2></div></div>${ROLE_ORDER.map(r => `<div class="activity-line"><span class="avatar">${r === 'super_admin' ? 'SA' : roleLabel(r)[0]}</span><div><strong>${roleLabel(r)}</strong><p>${count(r)} account(s) · ${r === 'super_admin' ? 'Full system control' : r === 'admin' ? 'Administrative operations' : r === 'teacher' ? 'Assigned academic tasks' : 'Personal academic records'}</p></div></div>`).join('')}<div class="sa-note" style="margin-top:16px">Faculty grade and appointment permissions are limited to assigned classes and advising responsibilities.</div></section></div>
      <section class="panel"><div class="panel-heading"><div><span class="eyebrow">RECENT ACCOUNTS</span><h2>Newest accounts</h2></div><button class="text-button" data-view="accounts">View all accounts →</button></div>${accountTable(recent)}</section>`;
  }

  function accountPage() {
    return `${head('Account management', 'Create user accounts and manage role assignments.', `<div class="sa-inline-actions"><button class="btn btn-small btn-quiet" data-action="create-faculty">＋ Faculty</button><button class="btn btn-small btn-quiet" data-action="create-admin">＋ Admin</button><button class="btn btn-small btn-primary" data-action="create-student">＋ Create student</button></div>`)}
      ${loadNotice()}
      <section class="panel"><div class="panel-heading"><div><h2>All system accounts</h2><small>Accounts stored in the SINTALA database.</small></div><span class="pill info">${accounts ? accounts.length : '—'} accounts</span></div><div class="sa-table-tools"><input id="accountSearch" type="search" placeholder="Search name, email, or department..."><select id="roleFilter"><option value="all">All roles</option>${ROLE_ORDER.map(r => `<option value="${r}">${roleLabel(r)}</option>`).join('')}</select></div><div id="accountTable">${accountTable(sortedAccounts(accounts || []))}</div></section>
      <section class="panel" id="studentSection"><div class="panel-heading"><div><h2>Student identification</h2><small>Students need a Student Number and Birthday before they can sign in.</small></div><span class="pill info">${students ? students.length : '—'} students</span></div>${studentTable()}</section>`;
  }

  function permissionPage() {
    return `${head('Roles & permissions', 'Review the system actions available to each account role.')}<section class="panel"><div class="panel-heading"><div><h2>Backend action permissions</h2><small>Access matrix based on the approved role definitions.</small></div><span class="pill success">Super Admin access</span></div><div class="table-wrap"><table class="data-table sa-permission-table"><thead><tr><th>Backend action</th><th>Super Admin</th><th>Admin</th><th>Faculty</th><th>Student</th></tr></thead><tbody>${perms.map(row => `<tr><td><b>${row[0]}</b></td>${row.slice(1).map(v => `<td>${v === 'Yes' ? '<span class="sa-check">✓</span>' : v === 'No' ? '<span class="sa-no">—</span>' : `<span class="pill info">${v}</span>`}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="fine-print">* Faculty access is limited to assigned subjects, classes, or advising appointments. Student access is limited to their own academic records and appointment requests.</p></section><section class="panel"><div class="panel-heading"><div><h2>Role management</h2><small>Only the Super Admin can create Admin accounts, promote Faculty, or demote Admin accounts.</small></div></div><div class="sa-note">Role changes affect the permissions available at the next authenticated session. Confirm the user's identity and responsibilities before changing a role.</div><div class="sa-inline-actions" style="margin-top:14px"><button class="btn btn-small btn-quiet" data-view="accounts">Manage accounts</button><button class="btn btn-small btn-primary" data-action="create-admin">Create Admin account</button></div></section>`;
  }

  function academicPage() {
    return `${head('Academic access', 'Super Admin can access all subjects and modules across SINTALA.')}<section class="panel"><div class="panel-heading"><div><h2>System modules</h2><small>Full access granted to the Super Admin role.</small></div><span class="pill success">All modules accessible</span></div><div class="sa-access-list">${modules.map((m, i) => `<article class="sa-access-item"><b>${esc(m)}</b><small>${i === 3 || i === 4 ? 'Includes faculty class assignments and grade records.' : i === 7 ? 'Includes appointment scheduling and management.' : 'System-wide academic workspace module.'}</small><span>✓ Full access</span></article>`).join('')}</div></section><section class="panel"><div class="panel-heading"><div><h2>Grade management</h2><small>Super Admin can oversee grade records and administrative grade operations.</small></div><button class="btn btn-small btn-primary" data-action="grade-info">Manage grades</button></div><p class="fine-print">Grade editing should be performed with an audit trail and the appropriate academic authorization. This screen is not yet connected to the grade database.</p></section>`;
  }

  function appointmentsPage() {
    return `${head('Appointment management', 'Oversee advising appointment access and system-wide appointment operations.')}<div class="stats-grid">${stat('Appointment permissions', '3 roles', 'Super Admin, Admin, and Faculty*', '▣')}${stat('Student requests', 'Enabled', 'Students can request appointments', '＋')}</div><section class="panel"><div class="panel-heading"><div><h2>Appointment access rules</h2><small>Permissions shown in the role access matrix.</small></div></div><div class="table-wrap"><table class="data-table"><thead><tr><th>Role</th><th>Permission</th><th>Scope</th></tr></thead><tbody><tr><td>Super Admin</td><td><span class="pill success">Manage</span></td><td>All appointments</td></tr><tr><td>Admin</td><td><span class="pill success">Manage</span></td><td>System-wide administration</td></tr><tr><td>Faculty</td><td><span class="pill info">Manage*</span></td><td>Assigned advising appointments</td></tr><tr><td>Student</td><td><span class="pill neutral">Request</span></td><td>Own appointment requests</td></tr></tbody></table></div><div class="sa-note" style="margin-top:14px">* Faculty can manage appointments within their assigned advising responsibilities. The Super Admin can access and oversee all appointment records.</div></section>`;
  }

  function render() {
    $$('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.view === activeView));
    const pages = { overview: overviewPage, accounts: accountPage, permissions: permissionPage, academic: academicPage, appointments: appointmentsPage };
    content.innerHTML = (pages[activeView] || overviewPage)();
  }

  /* ---------- Modal forms ---------- */

  function openModal(title, html) {
    $('#modalTitle').textContent = title;
    modalBody.innerHTML = html;
    modal.hidden = false;
    const first = $('input:not([disabled]), select', modalBody);
    if (first) first.focus();
  }

  function closeModal() {
    modal.hidden = true;
    modalBody.innerHTML = '';
  }

  function options(list, current, placeholder) {
    const values = current && !list.includes(current) ? [...list, current] : list;
    return `<option value="">${esc(placeholder)}</option>` +
      values.map(v => `<option value="${esc(v)}" ${v === current ? 'selected' : ''}>${esc(v)}</option>`).join('');
  }

  function formActions(submitLabel) {
    return `<p class="msg error-text" id="formMessage" role="alert"></p><div class="sa-modal-actions"><button type="button" class="btn btn-small btn-ghost" data-action="close-modal">Cancel</button><button class="btn btn-small btn-primary" type="submit">${submitLabel}</button></div>`;
  }

  function openAccountForm(role) {
    if (role === 'student') {
      openStudentCreateForm();
      return;
    }
    openModal(`Create ${roleLabel(role)} account`, `<form id="accountForm" data-role="${esc(role)}">
      <div class="sa-form-grid">
        <label class="full">Full name<input name="full_name" required maxlength="255" placeholder="First name and last name"></label>
        <label class="full">PUP email<input name="email" type="email" required maxlength="255" placeholder="name@pup.edu.ph"></label>
        <label>Temporary password<input name="password" type="password" required minlength="8" maxlength="72" autocomplete="new-password"></label>
        <label>Department<input name="department" required maxlength="150" placeholder="e.g. College of Engineering"></label>
      </div>
      ${role === 'admin' ? '<div class="sa-note">New Admin accounts start as inactive. Approve the account in the account list before the person can sign in. Admins created here can only use the Admin dashboard; to give a Faculty member Admin access as well, use <b>Promote to Admin</b> instead.</div>' : ''}
      ${formActions('Create account')}
    </form>`);
  }

  function openStudentCreateForm() {
    const programs = [...new Set((students || []).map(x => x.program).filter(Boolean))].sort();
    const year = new Date().getFullYear();
    openModal('Create Student account', `<form id="studentCreateForm">
      <div class="sa-note" style="margin-bottom:12px">The Student Number is generated automatically when you click <b>Create account</b>: the next free Main campus number for ${year}, in the format ${year}-NNNNN-MN-0.</div>
      <div class="sa-form-grid">
        <label>First name<input name="first_name" required maxlength="100"></label>
        <label>Last name<input name="last_name" required maxlength="100"></label>
        <label class="full">Middle name (optional)<input name="middle_name" maxlength="100"></label>
        <label class="full">PUP student email<input name="email" type="email" required maxlength="255" placeholder="name@iskolarngbayan.pup.edu.ph"></label>
        <label>Temporary password<input name="password" type="password" required minlength="8" maxlength="72" autocomplete="new-password"></label>
        <label>Birthday<input type="date" name="birthday" max="${todayString()}" required></label>
        <label>Gender<select name="gender" required>${options(GENDERS, '', 'Select gender')}</select></label>
        <label>Year level<select name="year_level" required>${options(YEAR_LEVELS, '', 'Select year level')}</select></label>
        <label>Program<input name="program" list="programList" required maxlength="255" placeholder="e.g. Bachelor of Science in Computer Engineering"><datalist id="programList">${programs.map(p => `<option value="${esc(p)}">`).join('')}</datalist></label>
        <label>Phone number<input name="phone" type="tel" required maxlength="30" placeholder="e.g. 0917 123 4567"></label>
        <label>Guardian phone<input name="guardian_phone" type="tel" required maxlength="30"></label>
        <label class="full">Guardian name<input name="guardian_name" required maxlength="255"></label>
        <label class="full">Address<input name="address" required maxlength="1000"></label>
      </div>
      ${formActions('Create account')}
    </form>`);
  }

  function showStudentCreated(result, payload) {
    openModal('Student account created', `<div class="sa-note" style="margin-bottom:14px">Give these sign-in details to the student. They sign in on the <b>Student</b> tab with their Student Number, birthday and the temporary password you set.</div>
      <div class="sa-form-grid">
        <label class="full">Student<input value="${esc(result.full_name || '')}" disabled></label>
        <label>Student number<input id="createdStudentNumber" value="${esc(result.student_number || '')}" readonly style="font-weight:800;font-size:16px"></label>
        <label>Birthday<input value="${esc(payload.birthday)}" disabled></label>
        <label class="full">Email<input value="${esc(result.email || '')}" disabled></label>
      </div>
      <div class="sa-modal-actions"><button type="button" class="btn btn-small btn-primary" data-action="close-modal">Done</button></div>`);
    const numberInput = $('#createdStudentNumber');
    if (numberInput) numberInput.select();
  }

  function openStudentForm(studentId, note = '') {
    const s = (students || []).find(x => x.id === studentId);
    if (!s) {
      toast('Student record not found. Refresh the page and try again.');
      return;
    }
    const programs = [...new Set((students || []).map(x => x.program).filter(Boolean))].sort();
    openModal('Student details', `<form id="studentForm" data-id="${esc(s.id)}">
      ${note ? `<div class="sa-note" style="margin-bottom:12px">${esc(note)}</div>` : ''}
      <div class="sa-form-grid">
        <label class="full">Student<input value="${esc(studentName(s))}${s.email ? ' · ' + esc(s.email) : ''}" disabled></label>
        <label>Student number<input name="student_number" value="${esc(s.student_number || '')}" required maxlength="100" placeholder="2026-12345-MN-0" autocomplete="off"></label>
        <label>Birthday<input type="date" name="birthday" value="${esc(s.date_of_birth || '')}" max="${todayString()}" required></label>
        <label>Gender<select name="gender">${options(GENDERS, s.gender, 'Select gender')}</select></label>
        <label>Year level<select name="year_level">${options(YEAR_LEVELS, s.year_level, 'Select year level')}</select></label>
        <label class="full">Program<input name="program" list="programList" value="${esc(s.program || '')}" maxlength="255" placeholder="e.g. Bachelor of Science in Computer Engineering"><datalist id="programList">${programs.map(p => `<option value="${esc(p)}">`).join('')}</datalist></label>
        <label>Phone<input name="phone" value="${esc(s.phone || '')}" maxlength="255"></label>
        <label>Guardian phone<input name="guardian_phone" value="${esc(s.guardian_phone || '')}" maxlength="255"></label>
        <label class="full">Guardian name<input name="guardian_name" value="${esc(s.guardian_name || '')}" maxlength="255"></label>
        <label class="full">Address<input name="address" value="${esc(s.address || '')}" maxlength="1000"></label>
      </div>
      ${formActions('Save student details')}
    </form>`);
  }

  async function saveAccountForm(form) {
    const data = new FormData(form);
    const role = form.dataset.role;
    const payload = {
      full_name: String(data.get('full_name') || '').trim(),
      email: String(data.get('email') || '').trim().toLowerCase(),
      password: String(data.get('password') || ''),
      role,
      department: String(data.get('department') || '').trim()
    };
    if (!payload.email.toLowerCase().endsWith('@pup.edu.ph')) {
      throw new Error('Invalid email. Faculty and Admin accounts must use a PUP Webmail address ending in @pup.edu.ph. Student emails (@iskolarngbayan.pup.edu.ph) and personal emails are not allowed.');
    }
    if (payload.full_name.split(/\s+/).filter(Boolean).length < 2) throw new Error('Enter at least a first name and a last name.');
    if (payload.password.length < 8) throw new Error('The temporary password must have at least 8 characters.');
    if (role !== 'student' && !payload.department) throw new Error('Department is required.');

    await api('create-user', payload);
    closeModal();
    activeView = 'accounts';

    toast(role === 'admin'
      ? 'Admin account created. Approve it in the account list before they can sign in.'
      : 'Faculty account created.');
    await loadData();
  }

  async function saveStudentCreateForm(form) {
    const data = new FormData(form);
    const value = name => String(data.get(name) || '').trim();
    const payload = {
      first_name: value('first_name'),
      middle_name: value('middle_name'),
      last_name: value('last_name'),
      email: value('email').toLowerCase(),
      password: String(data.get('password') || ''),
      birthday: value('birthday'),
      gender: value('gender'),
      year_level: value('year_level'),
      program: value('program'),
      phone: value('phone'),
      address: value('address'),
      guardian_name: value('guardian_name'),
      guardian_phone: value('guardian_phone')
    };

    if (!payload.email.endsWith('@iskolarngbayan.pup.edu.ph')) {
      throw new Error('Invalid email. Student accounts must use a PUP student email ending in @iskolarngbayan.pup.edu.ph.');
    }
    if (payload.password.length < 8) throw new Error('The temporary password must have at least 8 characters.');
    if (payload.birthday > todayString()) throw new Error('Birthday cannot be in the future.');

    const result = await api('create-student', payload);
    activeView = 'accounts';
    await loadData();
    showStudentCreated(result || {}, payload);
  }

  async function saveStudentForm(form) {
    const data = new FormData(form);
    const studentNumber = String(data.get('student_number') || '').trim().toUpperCase();
    const birthday = String(data.get('birthday') || '');
    if (!STUDENT_NUMBER_PATTERN.test(studentNumber)) throw new Error('Student Number must look like 2026-12345-MN-0.');
    if (!birthday) throw new Error('Birthday is required.');
    if (birthday > todayString()) throw new Error('Birthday cannot be in the future.');

    // All fields are sent, because the server replaces every optional field.
    const payload = { student_id: form.dataset.id, student_number: studentNumber, birthday };
    ['gender', 'year_level', 'program', 'phone', 'guardian_name', 'guardian_phone', 'address']
      .forEach(field => { payload[field] = String(data.get(field) || '').trim(); });

    await api('assign-student-info', payload);
    closeModal();
    toast('Student details saved.');
    await loadData();
  }

  /* ---------- Role changes ---------- */

  async function changeRole(kind, id, button) {
    const account = (accounts || []).find(a => a.id === id);
    if (!account) return;
    const steps = {
      promote: {
        action: 'promote-faculty',
        question: `Promote ${account.full_name} to Admin?\n\nThey keep their Faculty access (classes, class records, advising and appointments) and also get the Admin dashboard.`,
        done: `${account.full_name} is now Admin + Faculty.`
      },
      demote: {
        action: 'demote-admin',
        question: account.is_faculty
          ? `Demote ${account.full_name} to Faculty?\n\nThey lose the Admin dashboard and keep their Faculty access.`
          : `Demote ${account.full_name} to Faculty?\n\nThis account was created as Admin only. After demotion it becomes a Faculty account and loses the Admin dashboard.`,
        done: `${account.full_name} is now Faculty.`
      },
      authorize: {
        action: 'authorize-admin',
        question: `Approve ${account.full_name}'s Admin account?\n\nThey will be able to sign in to the Admin dashboard.`,
        done: `${account.full_name}'s Admin account is approved.`
      }
    };
    const step = steps[kind];
    if (!step || !window.confirm(step.question)) return;

    if (button) button.disabled = true;
    try {
      await api(step.action, { user_id: id });
      toast(step.done);
      await loadData();
    } catch (error) {
      toast(error.message);
      if (button) button.disabled = false;
    }
  }

  /* ---------- Events ---------- */

  function handleAction(action, id, button) {
    if (action === 'create-student') openAccountForm('student');
    else if (action === 'create-faculty') openAccountForm('teacher');
    else if (action === 'create-admin') openAccountForm('admin');
    else if (action === 'edit-student') openStudentForm(id);
    else if (action === 'assign-student') {
      activeView = 'accounts';
      render();
      $('#studentSection')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      toast('Choose a student and click Edit details.');
    }
    else if (action === 'promote' || action === 'demote' || action === 'authorize') changeRole(action, id, button);
    else if (action === 'close-modal') closeModal();
    else if (action === 'reload') loadData();
    else if (action === 'grade-info') {
      openModal('Grade management', `<p>Super Admin has permission to manage grade records across the system.</p><div class="sa-note">This screen is not yet connected to the grade database.</div><div class="sa-modal-actions"><button class="btn btn-small btn-primary" data-action="close-modal">Close</button></div>`);
    }
  }

  document.addEventListener('click', event => {
    const nav = event.target.closest('[data-view]');
    if (nav) {
      activeView = nav.dataset.view;
      render();
      return;
    }
    const button = event.target.closest('[data-action]');
    if (button) handleAction(button.dataset.action, button.dataset.id, button);
  });

  document.addEventListener('submit', async event => {
    const form = event.target;
    if (!['accountForm', 'studentForm', 'studentCreateForm'].includes(form.id)) return;
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]');
    const message = $('#formMessage', form);
    if (button?.disabled) return;
    if (button) button.disabled = true;
    if (message) message.textContent = '';
    try {
      if (form.id === 'accountForm') await saveAccountForm(form);
      else if (form.id === 'studentCreateForm') await saveStudentCreateForm(form);
      else await saveStudentForm(form);
    } catch (error) {
      if (message && form.isConnected) message.textContent = error.message;
      else toast(error.message);
    } finally {
      if (button) button.disabled = false;
    }
  });

  document.addEventListener('input', e => { if (e.target.id === 'accountSearch') filterAccounts(); });
  document.addEventListener('change', e => { if (e.target.id === 'roleFilter') filterAccounts(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !modal.hidden) closeModal(); });

  $('#globalSearch').addEventListener('input', e => {
    if (activeView !== 'accounts') {
      activeView = 'accounts';
      render();
    }
    const search = $('#accountSearch');
    if (search) {
      search.value = e.target.value;
      filterAccounts();
    }
  });

  $('#closeModal').addEventListener('click', closeModal);
  modal.addEventListener('click', e => { if (e.target === modal) closeModal(); });
  $('#signOut').addEventListener('click', async () => {
    if (!confirm('Sign out of the Super Admin workspace?')) return;
    if (!(await window.sintalaSignOut())) toast('Unable to sign out. Please try again.');
  });
  $('#todayDate').textContent = new Date().toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });

  render();
  loadSignedInName();
  loadData();
})();