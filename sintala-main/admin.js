/* SINTALA Admin dashboard.
   Every number and record shown comes from the SINTALA database.
   Pages that are not connected yet say so instead of showing sample data. */
(() => {
  'use strict';

  const AUTH_API = '../backend/public/auth.php';
  const CURRICULUM_API = '../backend/public/curriculum.php';
  const $ = s => document.querySelector(s);
  const nav = $('#adminNav');
  const out = $('#adminContent');
  const toast = $('#toast');
  const state = {
    page: 'Dashboard', query: '', subjectQuery: '', subjectTab: 'catalog', program: '',
    // System-wide grades (view only)
    gradeTab: 'class', gradeTerm: '', gradeFaculty: '', gradeProgram: '', gradeQuery: '', gradeClassId: null, gradeStudentId: null,
    // System-wide appointments (view only)
    apptStatus: '', apptFaculty: '', apptFrom: '', apptTo: '', apptQuery: ''
  };

  // ---------- Real data (null = not loaded yet) ----------
  const data = {
    me: null,
    students: null,
    faculty: null,
    subjects: null,
    programs: null,
    notifications: null
  };
  // The program curriculum currently shown: { program, entries, prerequisites }
  let curriculum = null;
  let curriculumError = '';
  let curriculumLoading = false;
  const errors = {};
  const loading = {};
  let csrfToken = null;

  const GENDERS = ['Male', 'Female', 'Prefer not to say', 'Other'];
  const YEAR_LEVELS = ['1st Year', '2nd Year', '3rd Year', '4th Year', '5th Year'];
  const STUDENT_DOMAIN = '@iskolarngbayan.pup.edu.ph';
  const YEAR_LABELS = { 1: '1st Year', 2: '2nd Year', 3: '3rd Year', 4: '4th Year' };
  const SEMESTER_LABELS = { 1: '1st Semester', 2: '2nd Semester', 3: 'Summer' };

  const groups = [
    ['WORKSPACE', ['Dashboard', 'Student Monitoring']],
    ['ADMINISTRATION', ['Create Student Account', 'All Subjects and Modules', 'System-wide Grade Management', 'System-wide Appointment Management']],
    ['ACCOUNT', ['Notifications', 'Profile']]
  ];
  const navIcons = {
    'Dashboard': '▦', 'Student Monitoring': '♙', 'Create Student Account': '＋',
    'All Subjects and Modules': '▥', 'System-wide Grade Management': '▤',
    'System-wide Appointment Management': '▣', 'Notifications': '♧', 'Profile': '◉'
  };

  // Admins who are also Faculty can switch to the Faculty workspace.
  // The two workspaces are separate: this page shows Admin pages only.
  const hasFaculty = () => !!data.me?.is_faculty;

  function openFacultyWorkspace() {
    try { sessionStorage.setItem('sintalaWorkspace', 'faculty'); } catch (_) {}
    window.location.href = 'index.html';
  }

  function showFacultySwitch() {
    const bottom = document.querySelector('.sidebar-bottom');
    if (!bottom || !hasFaculty() || document.getElementById('facultyWorkspaceLink')) return;
    const link = document.createElement('button');
    link.type = 'button';
    link.id = 'facultyWorkspaceLink';
    link.className = 'logout';
    link.innerHTML = '<span class="nav-icon">⇄</span><span>Switch to Faculty workspace</span>';
    link.addEventListener('click', openFacultyWorkspace);
    bottom.prepend(link);
  }

  // Pages that are not connected yet, and the step that connects them.
  const comingSoon = {};

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const studentName = s => [s.first_name, s.middle_name, s.last_name].filter(Boolean).join(' ') || '(no name)';
  const initialsOf = name => {
    const words = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return '?';
    return (words[0][0] + (words.length > 1 ? words[words.length - 1][0] : '')).toUpperCase();
  };
  const fmtDateTime = value => value
    ? new Date(value).toLocaleString('en-PH', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
    : '—';

  function say(s) {
    toast.textContent = s;
    toast.classList.add('show');
    clearTimeout(say.t);
    say.t = setTimeout(() => toast.classList.remove('show'), 3000);
  }

  function todayString() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  // ---------- Server requests ----------

  async function readJson(response) {
    try {
      return await response.json();
    } catch (_) {
      throw new Error('The server sent an unexpected response. Check the Apache error log.');
    }
  }

  function sessionEnded() {
    try { sessionStorage.removeItem('sintalaRole'); sessionStorage.removeItem('sintalaUser'); } catch (_) {}
    window.location.replace('login.html');
    throw new Error('Your session has ended. Please sign in again.');
  }

  async function getCsrfToken(refresh = false) {
    if (csrfToken && !refresh) return csrfToken;
    const response = await fetch(`${AUTH_API}?action=csrf`, { credentials: 'same-origin', cache: 'no-store' });
    const result = await readJson(response);
    if (!response.ok || !result.success || !result.data?.csrf_token) {
      throw new Error('Unable to start a secure request. Refresh the page and try again.');
    }
    csrfToken = result.data.csrf_token;
    return csrfToken;
  }

  // POST an action to auth.php or curriculum.php.
  async function post(url, action, payload = {}, retried = false) {
    const token = await getCsrfToken(retried);
    const response = await fetch(url, {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token },
      body: JSON.stringify({ ...payload, action })
    });
    const result = await readJson(response);
    if (response.status === 401) sessionEnded();
    if (response.status === 403 && !retried && /csrf/i.test(result.message || '')) {
      return post(url, action, payload, true);
    }
    if (!response.ok || !result.success) {
      throw new Error(result.message || 'The request could not be completed.');
    }
    return result.data;
  }

  // GET an action (used for read-only actions that the backend serves over GET).
  async function get(url, action) {
    const response = await fetch(`${url}?action=${encodeURIComponent(action)}`, { credentials: 'same-origin', cache: 'no-store' });
    const result = await readJson(response);
    if (response.status === 401) sessionEnded();
    if (!response.ok || !result.success) {
      throw new Error(result.message || 'The request could not be completed.');
    }
    return result.data;
  }

  const loaders = {
    me: () => get(AUTH_API, 'me'),
    students: () => post(AUTH_API, 'get-students'),
    faculty: () => post(AUTH_API, 'get-faculty'),
    subjects: () => get(CURRICULUM_API, 'get-subjects'),
    programs: () => post(CURRICULUM_API, 'get-curriculum-programs'),
    notifications: () => post(CURRICULUM_API, 'get-notifications')
  };

  async function load(...keys) {
    keys.forEach(k => { loading[k] = true; errors[k] = ''; });
    render();
    await Promise.all(keys.map(async key => {
      try {
        const value = await loaders[key]();
        data[key] = key === 'me' ? value : (Array.isArray(value) ? value : []);
      } catch (error) {
        errors[key] = error.message;
      } finally {
        loading[key] = false;
      }
    }));
    if (keys.includes('me')) updateAvatar();
    render();
  }

  function updateAvatar() {
    const avatar = $('.topbar-tools .avatar');
    if (avatar && data.me) {
      avatar.textContent = initialsOf(data.me.full_name);
      avatar.title = data.me.full_name || '';
    }
    // The Faculty workspace switch is only for Admins who are also Faculty.
    showFacultySwitch();
  }

  // ---------- Building blocks ----------

  function renderNav() {
    const unread = (data.notifications || []).filter(n => !n.is_read).length;
    nav.innerHTML = groups.map(([g, items]) =>
      `<div class="nav-group-label">${g}</div>` +
      items.map(x => `<button class="nav-item ${state.page === x ? 'active' : ''}" data-page="${x}"><span class="nav-icon">${navIcons[x]}</span><span>${x}${x === 'Notifications' && unread ? ` (${unread})` : ''}</span></button>`).join('')
    ).join('');
  }

  function head(k, t, d, action = '') {
    return `<div class="admin-head"><div><span class="eyebrow">${k}</span><h1>${t}</h1><p>${d}</p></div><div class="admin-actions">${action}</div></div>`;
  }

  function stat(l, v, d, i) {
    return `<article class="admin-stat"><div class="admin-stat-top">${l}<span class="admin-stat-icon">${i}</span></div><strong>${v}</strong><small>${d}</small></article>`;
  }

  function person(n, id) {
    return `<div class="admin-person"><span class="admin-initials">${esc(initialsOf(n))}</span><span><b>${esc(n)}</b><small>${esc(id)}</small></span></div>`;
  }

  function table(h, rows) {
    return `<div class="admin-table-wrap"><table class="admin-table"><thead><tr>${h.map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  function quick(icon, title, desc, page) {
    return `<button data-page="${page}"><span class="admin-stat-icon">${icon}</span><span><strong>${title}</strong><small>${desc}</small></span></button>`;
  }

  // Value for a stat tile: the number, "…" while loading, "—" if it failed.
  function statValue(key, compute) {
    if (data[key] !== null) return compute(data[key]);
    return loading[key] ? '…' : '—';
  }

  function messageRow(text, cols, retryKey) {
    return `<tr><td colspan="${cols}">${esc(text)}${retryKey ? ` <button class="admin-link" data-reload="${retryKey}">Try again</button>` : ''}</td></tr>`;
  }

  function studentStatus(s) {
    if (!s.student_number || !s.date_of_birth) return '<span class="admin-status pending">Missing number or birthday</span>';
    if (s.status && s.status !== 'active') return '<span class="admin-status pending">Inactive</span>';
    return '<span class="admin-status">Active</span>';
  }

  // ---------- Pages ----------

  function dashboard() {
    const year = new Date().getFullYear();
    const firstName = data.me?.full_name ? data.me.full_name.split(/\s+/)[0] : '';

    let rows;
    if (data.students === null) {
      rows = errors.students ? messageRow(`Could not load students: ${errors.students}`, 4, 'students') : messageRow('Loading students…', 4);
    } else {
      const newest = [...data.students]
        .filter(s => s.student_number)
        .sort((a, b) => String(b.student_number).localeCompare(String(a.student_number)))
        .slice(0, 5);
      rows = newest.map(s => `<tr><td>${person(studentName(s), s.student_number)}</td><td>${esc(s.program || '—')}</td><td>${esc(s.year_level || '—')}</td><td>${studentStatus(s)}</td></tr>`).join('') ||
        messageRow('No students with a Student Number yet.', 4);
    }

    return head('ADMIN WORKSPACE', 'Dashboard', `Welcome back${firstName ? ', ' + esc(firstName) : ''}. Here is an overview of SINTALA.`, `<button class="admin-btn" data-page="Create Student Account">View students</button><button class="admin-btn primary" data-modal>＋ Create student</button>`) +
      `<div class="admin-stats">
        ${stat('Total students', statValue('students', l => l.length), 'Student records in SINTALA', '♙')}
        ${stat('Faculty members', statValue('faculty', l => l.length), 'Active faculty accounts', '♧')}
        ${stat('Subjects', statValue('subjects', l => l.length), 'In the subject catalog', '▤')}
        ${stat(`Students added in ${year}`, statValue('students', l => l.filter(s => String(s.student_number || '').startsWith(`${year}-`)).length), `Student Numbers starting with ${year}`, '＋')}
      </div>` +
      `<div class="admin-grid"><section class="admin-panel"><div class="admin-panel-head"><div><h2>Newest students</h2><p>Highest Student Numbers in the database</p></div><button class="admin-link" data-page="Create Student Account">View all →</button></div>${table(['Student', 'Program', 'Year', 'Status'], rows)}</section>` +
      `<section class="admin-panel"><div class="admin-panel-head"><div><h2>Administrative shortcuts</h2><p>Common tasks</p></div></div><div class="admin-quick">${quick('＋', 'Create student account', 'Add a student to SINTALA', 'Create Student Account')}${quick('▥', 'Subjects and curriculum', 'Manage subjects and program curricula', 'All Subjects and Modules')}${quick('♧', 'Notifications', 'Your latest notifications', 'Notifications')}${quick('◉', 'Profile', 'Your account information', 'Profile')}</div></section></div>`;
  }

  function studentsPage() {
    const q = state.query.trim().toLowerCase();
    let rows;
    let countLabel = '';

    if (data.students === null) {
      rows = errors.students ? messageRow(`Could not load students: ${errors.students}`, 5, 'students') : messageRow('Loading students…', 5);
    } else {
      const list = data.students
        .filter(s => [studentName(s), s.student_number, s.program, s.email, s.year_level].some(v => String(v || '').toLowerCase().includes(q)))
        .sort((a, b) => String(a.last_name || '').localeCompare(String(b.last_name || '')) || studentName(a).localeCompare(studentName(b)));
      countLabel = `${list.length} of ${data.students.length} students`;
      rows = list.map(s => `<tr><td>${person(studentName(s), s.student_number || 'No student number yet')}</td><td>${esc(s.program || '—')}</td><td>${esc(s.year_level || '—')}</td><td>${studentStatus(s)}</td><td><button class="admin-link" data-view-student="${esc(s.id)}">View details</button></td></tr>`).join('') ||
        messageRow('No matching students.', 5);
    }

    const isCreatePage = state.page === 'Create Student Account';
    return head(isCreatePage ? 'ADMINISTRATION' : 'FACULTY + ADMIN', isCreatePage ? 'Student accounts' : 'Student Monitoring',
      isCreatePage ? 'Create student accounts and view student records.' : 'Review student information across the system.',
      `<button class="admin-btn primary" data-modal>＋ Create student</button>`) +
      `<section class="admin-panel"><div class="admin-toolbar"><input id="filterStudents" placeholder="Search name, number, program, email..." value="${esc(state.query)}"><span class="eyebrow">${countLabel}</span></div>${table(['Student', 'Program', 'Year', 'Status', 'Action'], rows)}</section>` +
      `<div class="admin-notice">Student records come from the SINTALA database. Admins can create student accounts and view records; only the Super Admin can change a student's details.</div>`;
  }

  // ---------- Subjects and program curriculum ----------

  const countLabel = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const formatUnits = units => (units === null || units === undefined || units === '') ? '—' : String(Number(units));
  const termLabel = e => `${YEAR_LABELS[e.year_level] || `Year ${e.year_level}`} · ${SEMESTER_LABELS[e.semester] || `Term ${e.semester}`}`;
  const entryCode = e => e.subjects?.subject_code || subjectById(e.subject_id)?.subject_code || 'Subject';
  const subjectById = id => (data.subjects || []).find(s => s.id === id) || null;

  // Total units, counting each alternative group (electives) only once.
  function unitsOf(entries) {
    const seenGroups = new Set();
    let total = 0;
    entries.forEach(e => {
      if (e.alternative_group) {
        if (seenGroups.has(e.alternative_group)) return;
        seenGroups.add(e.alternative_group);
      }
      total += Number(e.subjects?.units ?? subjectById(e.subject_id)?.units ?? 0) || 0;
    });
    return String(Number(total.toFixed(2)));
  }

  function codeForSubject(subjectId) {
    const entry = (curriculum?.entries || []).find(e => e.subject_id === subjectId);
    return entry ? entryCode(entry) : (subjectById(subjectId)?.subject_code || 'Subject');
  }

  function subjectsPage() {
    const tab = state.subjectTab;
    const tabs = `<div class="admin-actions" style="margin-bottom:14px"><button class="admin-btn ${tab === 'catalog' ? 'primary' : ''}" data-subject-tab="catalog">Subject catalog</button><button class="admin-btn ${tab === 'curriculum' ? 'primary' : ''}" data-subject-tab="curriculum">Program curriculum</button></div>`;
    const action = tab === 'catalog'
      ? '<button class="admin-btn primary" data-add-subject>＋ Add subject</button>'
      : (state.program ? '<button class="admin-btn primary" data-add-entry>＋ Add subject to curriculum</button>' : '');
    return head('ADMINISTRATION', 'Subjects and curriculum', 'Manage the subject catalog and each program\'s curriculum. Students see their program\'s curriculum on their Curriculum progress page.', action) +
      tabs + (tab === 'catalog' ? catalogSection() : curriculumSection());
  }

  function catalogSection() {
    const q = state.subjectQuery.trim().toLowerCase();
    let rows;
    let count = '';
    if (data.subjects === null) {
      rows = errors.subjects ? messageRow(`Could not load subjects: ${errors.subjects}`, 5, 'subjects') : messageRow('Loading subjects…', 5);
    } else {
      const list = data.subjects
        .filter(s => [s.subject_code, s.subject_name, s.description].some(v => String(v || '').toLowerCase().includes(q)))
        .sort((a, b) => String(a.subject_code).localeCompare(String(b.subject_code)));
      count = `${list.length} of ${data.subjects.length} subjects`;
      rows = list.map(s => `<tr><td><b>${esc(s.subject_code)}</b></td><td>${esc(s.subject_name)}</td><td>${esc(formatUnits(s.units))}</td><td>${esc(s.description || '—')}</td><td><button class="admin-link" data-edit-subject="${esc(s.id)}">Edit</button> · <button class="admin-link" data-delete-subject="${esc(s.id)}">Delete</button></td></tr>`).join('') ||
        messageRow('No matching subjects.', 5);
    }
    return `<section class="admin-panel"><div class="admin-toolbar"><input id="filterSubjects" placeholder="Search code, name or description..." value="${esc(state.subjectQuery)}"><span class="eyebrow">${count}</span></div>${table(['Code', 'Subject', 'Units', 'Description', 'Actions'], rows)}</section>
      <div class="admin-notice">A subject can only be deleted when no class, program curriculum or prerequisite uses it.</div>`;
  }

  function curriculumSection() {
    const programs = data.programs;
    if (programs === null) {
      return `<section class="admin-panel"><p>${errors.programs ? `Could not load programs: ${esc(errors.programs)} <button class="admin-link" data-reload="programs">Try again</button>` : 'Loading programs…'}</p></section>`;
    }
    const isNew = state.program && !programs.some(p => p.program === state.program);
    const select = `<select id="programSelect" aria-label="Program"><option value="">Choose a program…</option>` +
      (isNew ? `<option value="${esc(state.program)}" selected>${esc(state.program)} (new, not saved yet)</option>` : '') +
      programs.map(p => `<option value="${esc(p.program)}" ${p.program === state.program ? 'selected' : ''}>${esc(p.program)} · ${countLabel(p.subjects, 'subject', 'subjects')} · ${countLabel(p.students, 'student', 'students')}</option>`).join('') +
      '<option value="__new__">＋ New program…</option></select>';

    const noCurriculum = programs.filter(p => p.students > 0 && p.subjects === 0);
    const warning = noCurriculum.length
      ? `<div class="admin-notice" style="margin-top:12px">These programs appear in student records but have no curriculum, so their students see an empty Curriculum page: ${noCurriculum.map(p => `<b>${esc(p.program)}</b> (${countLabel(p.students, 'student', 'students')})`).join(', ')}.</div>`
      : '';

    let summary = '';
    let body;
    if (!state.program) {
      body = '<section class="admin-panel"><p>Choose a program to see its curriculum.</p></section>';
    } else if (!curriculum || curriculum.program !== state.program) {
      body = `<section class="admin-panel"><p>${curriculumError ? `Could not load the curriculum: ${esc(curriculumError)} <button class="admin-link" data-reload-curriculum>Try again</button>` : 'Loading curriculum…'}</p></section>`;
    } else {
      summary = `${countLabel(curriculum.entries.length, 'subject', 'subjects')} · ${unitsOf(curriculum.entries)} units`;
      body = curriculumTerms();
    }

    return `<section class="admin-panel"><div class="admin-toolbar"><label class="workspace-label">Program ${select}</label><span class="eyebrow">${summary}</span></div>${warning}</section>${body}`;
  }

  function curriculumTerms() {
    if (!curriculum.entries.length) {
      return `<section class="admin-panel"><p>This program has no subjects yet. Click <b>＋ Add subject to curriculum</b> to start. The program is saved when its first subject is added.</p></section>`;
    }
    const groupsByTerm = new Map();
    [...curriculum.entries]
      .sort((a, b) => a.year_level - b.year_level || a.semester - b.semester || entryCode(a).localeCompare(entryCode(b)))
      .forEach(e => {
        const key = `${e.year_level}-${e.semester}`;
        if (!groupsByTerm.has(key)) groupsByTerm.set(key, []);
        groupsByTerm.get(key).push(e);
      });

    return [...groupsByTerm.values()].map(entries => {
      const rows = entries.map(e => {
        const links = curriculum.prerequisites.filter(l => l.curriculum_subject_id === e.id);
        const chips = links.map(l => `<span class="admin-status" style="margin:2px 4px 2px 0">${esc(codeForSubject(l.prerequisite_subject_id))} <button class="admin-link" data-remove-prereq="${esc(l.id)}" title="Remove this prerequisite" aria-label="Remove prerequisite ${esc(codeForSubject(l.prerequisite_subject_id))}">×</button></span>`).join('') || '<small>None</small>';
        return `<tr><td><b>${esc(entryCode(e))}</b></td><td>${esc(e.subjects?.subject_name || subjectById(e.subject_id)?.subject_name || '')}</td><td>${esc(formatUnits(e.subjects?.units ?? subjectById(e.subject_id)?.units))}</td><td>${chips}</td><td>${esc(e.alternative_group || '—')}</td>
          <td><button class="admin-link" data-add-prereq="${esc(e.id)}">＋ Prerequisite</button><br><button class="admin-link" data-edit-entry="${esc(e.id)}">Edit term</button> · <button class="admin-link" data-remove-entry="${esc(e.id)}">Remove</button></td></tr>`;
      }).join('');
      return `<section class="admin-panel"><div class="admin-panel-head"><div><h2>${esc(termLabel(entries[0]))}</h2><p>${countLabel(entries.length, 'subject', 'subjects')} · ${unitsOf(entries)} units</p></div></div>${table(['Code', 'Subject', 'Units', 'Prerequisites', 'Alternative group', 'Actions'], rows)}</section>`;
    }).join('');
  }

  async function loadCurriculum() {
    const program = state.program;
    if (!program) return;
    curriculumLoading = true;
    curriculumError = '';
    render();
    try {
      const result = await post(CURRICULUM_API, 'get-program-curriculum', { program });
      if (state.program === program) {
        curriculum = { program, entries: result?.entries || [], prerequisites: result?.prerequisites || [] };
      }
    } catch (error) {
      curriculumError = error.message;
    } finally {
      curriculumLoading = false;
    }
    render();
  }

  async function openSubjectsPage() {
    await load('subjects', 'programs');
    if (!state.program) {
      const first = (data.programs || []).find(p => p.subjects > 0);
      if (first) state.program = first.program;
    }
    if (state.subjectTab === 'curriculum' && state.program && (!curriculum || curriculum.program !== state.program)) {
      loadCurriculum();
    }
  }

  async function refreshAfterCurriculumChange() {
    await Promise.all([loadCurriculum(), load('programs')]);
  }

  function formFooter(label) {
    return `<p class="msg error-text full" id="adminFormMessage" role="alert"></p><div class="admin-modal-actions full"><button class="admin-btn" type="button" data-close>Cancel</button><button class="admin-btn primary" type="submit">${label}</button></div>`;
  }

  function termFields(entry) {
    const yearOptions = Object.entries(YEAR_LABELS).map(([v, l]) => `<option value="${v}" ${Number(v) === entry?.year_level ? 'selected' : ''}>${l}</option>`).join('');
    const semOptions = Object.entries(SEMESTER_LABELS).map(([v, l]) => `<option value="${v}" ${Number(v) === entry?.semester ? 'selected' : ''}>${l}</option>`).join('');
    return `<label>Year level<select name="year_level" required><option value="">Select year level</option>${yearOptions}</select></label>
      <label>Semester<select name="semester" required><option value="">Select semester</option>${semOptions}</select></label>
      <label class="full">Alternative group (optional)<input name="alternative_group" maxlength="100" value="${esc(entry?.alternative_group || '')}" placeholder="Only for electives where students take one of several subjects"></label>`;
  }

  function openSubjectForm(subjectId) {
    const s = subjectId ? subjectById(subjectId) : null;
    if (subjectId && !s) { say('Subject not found. Refresh the page and try again.'); return; }
    openModal(s ? `Edit ${s.subject_code}` : 'Add subject', `<form id="subjectForm" class="admin-form" data-id="${esc(s?.id || '')}">
        <label>Subject code<input name="subject_code" required maxlength="50" value="${esc(s?.subject_code || '')}" placeholder="e.g. COMP 101"></label>
        <label>Units<input name="units" type="number" required min="0.5" max="30" step="0.5" value="${esc(s ? formatUnits(s.units) : '3')}"></label>
        <label class="full">Subject name<input name="subject_name" required maxlength="255" value="${esc(s?.subject_name || '')}"></label>
        <label class="full">Description (optional)<textarea name="description" rows="3" maxlength="2000" style="padding:8px 11px;border:1px solid var(--field-border);border-radius:var(--radius-sm);background:var(--surface);color:var(--ink);font:500 11px var(--font-family)">${esc(s?.description || '')}</textarea></label>
        ${formFooter(s ? 'Save changes' : 'Add subject')}
      </form>`);
  }

  async function submitSubjectForm(form) {
    const fd = new FormData(form);
    const id = form.dataset.id;
    const payload = {
      subject_code: String(fd.get('subject_code') || '').trim(),
      subject_name: String(fd.get('subject_name') || '').trim(),
      description: String(fd.get('description') || '').trim(),
      units: Number(fd.get('units'))
    };
    if (!payload.subject_code || !payload.subject_name) throw new Error('Subject code and subject name are required.');
    if (!Number.isFinite(payload.units) || payload.units <= 0) throw new Error('Units must be greater than zero.');
    if (id) payload.id = id;
    await post(CURRICULUM_API, id ? 'update-subject' : 'create-subject', payload);
    closeModal();
    say(id ? `${payload.subject_code} updated.` : `${payload.subject_code} added to the catalog.`);
    await load('subjects');
    if (curriculum) loadCurriculum();
  }

  async function deleteSubject(subjectId) {
    const s = subjectById(subjectId);
    if (!s) return;
    if (!window.confirm(`Delete ${s.subject_code} – ${s.subject_name} from the subject catalog?\n\nThis cannot be undone. It is only allowed when no class, program curriculum or prerequisite uses this subject.`)) return;
    try {
      await post(CURRICULUM_API, 'delete-subject', { id: subjectId });
      say(`${s.subject_code} deleted.`);
      await load('subjects');
    } catch (error) {
      say(error.message);
    }
  }

  function openAddEntry() {
    if (!state.program) return;
    const inProgram = new Set((curriculum?.entries || []).map(e => e.subject_id));
    const choices = (data.subjects || []).filter(s => !inProgram.has(s.id)).sort((a, b) => String(a.subject_code).localeCompare(String(b.subject_code)));
    if (!choices.length) { say('Every subject in the catalog is already in this curriculum. Add the subject to the catalog first.'); return; }
    openModal(`Add subject to ${state.program}`, `<form id="entryForm" class="admin-form">
        <label class="full">Subject<select name="subject_id" required><option value="">Choose a subject</option>${choices.map(s => `<option value="${esc(s.id)}">${esc(s.subject_code)} – ${esc(s.subject_name)} (${esc(formatUnits(s.units))} units)</option>`).join('')}</select></label>
        ${termFields(null)}
        ${formFooter('Add to curriculum')}
      </form>`);
  }

  async function submitEntryForm(form) {
    const fd = new FormData(form);
    const result = await post(CURRICULUM_API, 'add-curriculum-subject', {
      program: state.program,
      subject_id: String(fd.get('subject_id') || ''),
      year_level: Number(fd.get('year_level')),
      semester: Number(fd.get('semester')),
      alternative_group: String(fd.get('alternative_group') || '').trim()
    });
    closeModal();
    say('Subject added to the curriculum.');
    await refreshAfterCurriculumChange();
    return result;
  }

  function openEditEntry(entryId) {
    const e = (curriculum?.entries || []).find(x => x.id === entryId);
    if (!e) return;
    openModal(`Edit term: ${entryCode(e)}`, `<form id="termForm" class="admin-form" data-id="${esc(e.id)}">
        ${termFields(e)}
        ${formFooter('Save changes')}
      </form>`);
  }

  async function submitTermForm(form) {
    const fd = new FormData(form);
    await post(CURRICULUM_API, 'update-curriculum-subject', {
      id: form.dataset.id,
      year_level: Number(fd.get('year_level')),
      semester: Number(fd.get('semester')),
      alternative_group: String(fd.get('alternative_group') || '').trim()
    });
    closeModal();
    say('Curriculum subject updated.');
    await loadCurriculum();
  }

  async function removeEntry(entryId) {
    const e = (curriculum?.entries || []).find(x => x.id === entryId);
    if (!e) return;
    if (!window.confirm(`Remove ${entryCode(e)} from the ${curriculum.program} curriculum?\n\nIts own prerequisite links are removed too, and students of this program will no longer see it on their Curriculum page.`)) return;
    try {
      await post(CURRICULUM_API, 'remove-curriculum-subject', { id: entryId });
      say(`${entryCode(e)} removed from the curriculum.`);
      await refreshAfterCurriculumChange();
    } catch (error) {
      say(error.message);
    }
  }

  function openAddPrerequisite(entryId) {
    const e = (curriculum?.entries || []).find(x => x.id === entryId);
    if (!e) return;
    const existing = new Set(curriculum.prerequisites.filter(l => l.curriculum_subject_id === e.id).map(l => l.prerequisite_subject_id));
    const choices = curriculum.entries
      .filter(x => x.subject_id !== e.subject_id && !existing.has(x.subject_id))
      .sort((a, b) => a.year_level - b.year_level || a.semester - b.semester || entryCode(a).localeCompare(entryCode(b)));
    if (!choices.length) { say('There are no other subjects in this curriculum to choose from.'); return; }
    openModal(`Add prerequisite to ${entryCode(e)}`, `<p>Students must pass the prerequisite before taking ${esc(entryCode(e))} (${esc(termLabel(e))}). Only subjects in the ${esc(curriculum.program)} curriculum can be chosen.</p>
      <form id="prereqForm" class="admin-form" data-id="${esc(e.id)}">
        <label class="full">Prerequisite<select name="prerequisite_subject_id" required><option value="">Choose a subject</option>${choices.map(x => `<option value="${esc(x.subject_id)}">${esc(entryCode(x))} – ${esc(x.subjects?.subject_name || '')} (${esc(termLabel(x))})</option>`).join('')}</select></label>
        ${formFooter('Add prerequisite')}
      </form>`);
  }

  async function submitPrereqForm(form) {
    const fd = new FormData(form);
    await post(CURRICULUM_API, 'add-curriculum-prerequisite', {
      curriculum_subject_id: form.dataset.id,
      prerequisite_subject_id: String(fd.get('prerequisite_subject_id') || '')
    });
    closeModal();
    say('Prerequisite added.');
    await loadCurriculum();
  }

  async function removePrerequisite(linkId) {
    const link = (curriculum?.prerequisites || []).find(l => l.id === linkId);
    if (!link) return;
    const entry = curriculum.entries.find(e => e.id === link.curriculum_subject_id);
    if (!window.confirm(`Remove ${codeForSubject(link.prerequisite_subject_id)} as a prerequisite of ${entry ? entryCode(entry) : 'this subject'}?`)) return;
    try {
      await post(CURRICULUM_API, 'remove-curriculum-prerequisite', { id: linkId });
      say('Prerequisite removed.');
      await loadCurriculum();
    } catch (error) {
      say(error.message);
    }
  }

  function openNewProgram() {
    openModal('New program', `<p>Use <b>exactly</b> the same program name as in student records (for example "BS Computer Engineering"). A student's Curriculum page only works when the two names match. The program is saved when you add its first subject.</p>
      <form id="programForm" class="admin-form">
        <label class="full">Program name<input name="program" required maxlength="150" placeholder="e.g. BS Information Technology"></label>
        ${formFooter('Continue')}
      </form>`);
  }

  async function submitProgramForm(form) {
    const name = String(new FormData(form).get('program') || '').trim().replace(/\s+/g, ' ');
    if (!name) throw new Error('Enter a program name.');
    const existing = (data.programs || []).find(p => p.program.toLowerCase() === name.toLowerCase());
    closeModal();
    state.program = existing ? existing.program : name;
    curriculum = existing ? null : { program: name, entries: [], prerequisites: [] };
    if (existing) loadCurriculum(); else render();
  }

  function notificationsPage() {
    const list = data.notifications;
    const unread = (list || []).filter(n => !n.is_read).length;
    let body;
    if (list === null) {
      body = errors.notifications
        ? `<p>Could not load notifications: ${esc(errors.notifications)} <button class="admin-link" data-reload="notifications">Try again</button></p>`
        : '<p>Loading notifications…</p>';
    } else if (!list.length) {
      body = '<p>You have no notifications.</p>';
    } else {
      body = list.map(n => `<article class="admin-panel" style="margin-bottom:10px;${n.is_read ? 'opacity:.7' : ''}">
          <div class="admin-panel-head" style="margin-bottom:6px"><div><h2>${esc(n.title)}</h2><p>${esc(n.category || 'general')} · ${fmtDateTime(n.created_at)}</p></div>
          ${n.is_read ? '<span class="admin-status">Read</span>' : `<button class="admin-link" data-mark-read="${esc(n.id)}">Mark as read</button>`}</div>
          <p style="margin:0;font-size:12px">${esc(n.message)}</p>
        </article>`).join('');
    }
    return head('ACCOUNT', 'Notifications', 'Notifications addressed to your account.', unread ? '<button class="admin-btn" data-mark-all-read>Mark all as read</button>' : '') + body;
  }

  function profilePage() {
    const me = data.me;
    const roleLabel = { super_admin: 'Super Admin', admin: me?.is_faculty ? 'Admin + Faculty' : 'Admin', teacher: 'Faculty', student: 'Student' };
    const field = (label, value) => `<label>${label}<input value="${esc(value || '—')}" disabled></label>`;
    const body = me
      ? `<section class="admin-panel"><div class="admin-person" style="margin-bottom:16px"><span class="admin-initials">${esc(initialsOf(me.full_name))}</span><span><b>${esc(me.full_name)}</b><small>${esc(roleLabel[me.role] || me.role)}</small></span></div>
          <div class="admin-form">${field('Full name', me.full_name)}${field('Email', me.email)}${field('Role', roleLabel[me.role] || me.role)}${field('Department', me.department)}</div></section>
         <div class="admin-notice">${me.is_faculty
           ? 'To change your password, click Switch to Faculty workspace (above Sign out) and open Profile and settings.'
           : 'Password changes are not available for Admin-only accounts yet.'}</div>`
      : `<section class="admin-panel"><p>${errors.me ? `Could not load your account: ${esc(errors.me)} <button class="admin-link" data-reload="me">Try again</button>` : 'Loading your account…'}</p></section>`;
    return head('ACCOUNT', 'Profile', 'Your account information.') + body;
  }

  // ---------- Step C5: system-wide grades and appointments (view only) ----------

  const STANDING = {
    satisfactory: ['Satisfactory', ''],
    risk: ['At risk', 'pending'],
    failed: ['Failing', 'bad'],
    incomplete: ['Incomplete', 'muted']
  };
  const APPOINTMENT_STATUS = {
    pending: ['Pending', 'info'],
    approved: ['Approved', ''],
    completed: ['Completed', ''],
    declined: ['Declined', 'bad'],
    cancelled: ['Cancelled', 'muted']
  };
  const APPOINTMENT_ORDER = ['pending', 'approved', 'completed', 'declined', 'cancelled'];
  const ROLE_NAMES = { student: 'Student', teacher: 'Faculty', admin: 'Admin', super_admin: 'Super Admin' };

  const titleCase = s => String(s || '').replace(/[_-]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  const badge = ([label, kind]) => `<span class="admin-status ${kind}">${esc(label)}</span>`;
  const standingBadge = s => badge(STANDING[s] || [titleCase(s) || '—', 'muted']);
  const appointmentBadge = s => badge(APPOINTMENT_STATUS[s] || [titleCase(s) || '—', 'muted']);
  const fmtPercent = p => (p === null || p === undefined) ? '—' : `${Number(p).toFixed(1)}%`;
  const fmtPoint = g => (g === null || g === undefined) ? '—' : Number(g).toFixed(2);
  const fmtScore = s => (s === null || s === undefined) ? '—' : String(Math.round(Number(s) * 100) / 100);
  const termKey = t => `${t.academic_year}|${t.semester}`;
  const needsAttention = x => x.standing === 'risk' || x.standing === 'failed';
  const byText = key => (a, b) => String(a[key] || '').localeCompare(String(b[key] || ''));
  const localDay = iso => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const selectOf = (id, label, list, value, allText) =>
    `<select id="${id}" aria-label="${esc(label)}"><option value="">${esc(allText)}</option>${list.map(v => `<option value="${esc(v)}" ${v === value ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>`;

  const grades = { data: null, loading: false, error: '', ticket: 0, record: null, recordLoading: false, recordError: '' };
  const appts = { list: null, loading: false, error: '' };

  async function loadSystemGrades() {
    const ticket = ++grades.ticket;
    grades.loading = true;
    grades.error = '';
    render();
    const [academic_year, semester] = state.gradeTerm ? state.gradeTerm.split('|') : ['', ''];
    try {
      const result = await post(CURRICULUM_API, 'get-system-grades', { academic_year, semester });
      if (ticket !== grades.ticket) return;
      grades.data = result;
      state.gradeTerm = `${result.academic_year}|${result.semester}`;
    } catch (error) {
      if (ticket !== grades.ticket) return;
      grades.error = error.message;
    }
    grades.loading = false;
    render();
  }

  async function openClassRecord(classId) {
    state.gradeClassId = classId;
    grades.record = null;
    grades.recordError = '';
    grades.recordLoading = true;
    render();
    try {
      const result = await post(CURRICULUM_API, 'get-system-class-record', { class_id: classId });
      if (state.gradeClassId === classId) grades.record = result;
    } catch (error) {
      if (state.gradeClassId === classId) grades.recordError = error.message;
    }
    grades.recordLoading = false;
    render();
  }

  async function loadAppointments() {
    appts.loading = true;
    appts.error = '';
    render();
    try {
      const list = await post(CURRICULUM_API, 'get-system-appointments');
      appts.list = Array.isArray(list) ? list : [];
    } catch (error) {
      appts.error = error.message;
    }
    appts.loading = false;
    render();
  }

  function gradesPage() {
    const intro = head('ADMINISTRATION', 'System-wide Grade Management',
      'View-only grades for every class. Final percentages, grade points and standings are computed the same way as the Faculty class record.');
    if (state.gradeClassId) return intro + classRecordView();
    if (state.gradeStudentId) return intro + studentGradesView();

    const tabs = `<div class="admin-actions" style="margin-bottom:14px"><button class="admin-btn ${state.gradeTab === 'class' ? 'primary' : ''}" data-grade-tab="class">By class</button><button class="admin-btn ${state.gradeTab === 'student' ? 'primary' : ''}" data-grade-tab="student">By student</button></div>`;
    const d = grades.data;
    if (!d) {
      const msg = grades.error
        ? `Could not load grades: ${esc(grades.error)} <button class="admin-link" data-reload-grades>Try again</button>`
        : 'Loading grades…';
      return intro + tabs + `<section class="admin-panel"><p style="margin:0;font-size:12px">${msg}</p></section>`;
    }

    const termSelect = `<select id="gradeTerm" aria-label="School year and semester">${(d.terms.length ? d.terms : [d]).map(t => `<option value="${esc(termKey(t))}" ${termKey(t) === state.gradeTerm ? 'selected' : ''}>${esc(t.academic_year)} · ${esc(t.semester)}</option>`).join('')}</select>`;
    const all = d.students.flatMap(s => s.subjects);
    const complete = all.filter(x => x.percent !== null);
    const average = complete.length ? Math.round(complete.reduce((sum, x) => sum + x.percent, 0) / complete.length * 10) / 10 : null;
    const stats = `<div class="admin-stats">
        ${stat('Classes', d.classes.length, `${d.academic_year} · ${d.semester}`, '▤')}
        ${stat('Students', d.students.length, 'Enrolled in this term', '♙')}
        ${stat('Average', fmtPercent(average), `${complete.length} of ${all.length} final grades complete`, '▧')}
        ${stat('At risk or failing', all.filter(needsAttention).length, 'Final grades below 76%', '!')}
      </div>`;
    const q = state.gradeQuery.trim().toLowerCase();
    const matches = values => values.some(v => String(v || '').toLowerCase().includes(q));
    const status = grades.loading ? 'Loading…' : grades.error ? `Could not refresh: ${esc(grades.error)}` : '';
    let section;

    if (state.gradeTab === 'student') {
      const programs = [...new Set(d.students.map(s => s.program).filter(Boolean))].sort();
      const list = d.students
        .filter(s => (!state.gradeProgram || s.program === state.gradeProgram) && matches([s.name, s.student_number, s.program]))
        .sort(byText('name'));
      const rows = list.map(s => {
        const done = s.subjects.filter(x => x.percent !== null).length;
        const flagged = s.subjects.filter(needsAttention).length;
        return `<tr><td>${person(s.name, s.student_number || 'No student number yet')}</td><td>${esc(s.program || '—')}</td><td>${esc(s.year_level || '—')}</td><td>${s.subjects.length}</td><td>${done} of ${s.subjects.length}</td><td>${flagged ? badge([String(flagged), 'bad']) : '0'}</td><td><button class="admin-link" data-grade-student="${esc(s.student_id)}">View grades</button></td></tr>`;
      }).join('') || messageRow('No matching students in this term.', 7);
      section = `<section class="admin-panel"><div class="admin-toolbar"><div class="admin-filters">${termSelect}${selectOf('gradeProgram', 'Program', programs, state.gradeProgram, 'All programs')}<input id="filterGrades" placeholder="Search name, number or program..." value="${esc(state.gradeQuery)}"></div><span class="eyebrow">${status || `${list.length} of ${d.students.length} students`}</span></div>${table(['Student', 'Program', 'Year', 'Subjects', 'Complete grades', 'At risk or failing', ''], rows)}</section>`;
    } else {
      const faculty = [...new Set(d.classes.map(c => c.faculty_name).filter(Boolean))].sort();
      const list = d.classes
        .filter(c => (!state.gradeFaculty || c.faculty_name === state.gradeFaculty) && matches([c.subject_code, c.subject_name, c.section, c.faculty_name]))
        .sort((a, b) => byText('subject_code')(a, b) || byText('section')(a, b));
      const rows = list.map(c => `<tr><td><b>${esc(c.subject_code)}</b><br><small>${esc(c.subject_name)}</small></td><td>${esc(c.section || '—')}</td><td>${esc(c.faculty_name || '—')}</td><td>${c.enrolled}</td><td>${c.complete} of ${c.enrolled}</td><td>${c.weights_ok ? fmtPercent(c.average) : badge(['Weights not 100%', 'pending'])}</td><td>${c.attention ? badge([String(c.attention), 'bad']) : '0'}</td><td><button class="admin-link" data-class-record="${esc(c.id)}">View class record</button></td></tr>`).join('') ||
        messageRow('No matching classes in this term.', 8);
      section = `<section class="admin-panel"><div class="admin-toolbar"><div class="admin-filters">${termSelect}${selectOf('gradeFaculty', 'Faculty', faculty, state.gradeFaculty, 'All Faculty')}<input id="filterGrades" placeholder="Search subject, section or Faculty..." value="${esc(state.gradeQuery)}"></div><span class="eyebrow">${status || `${list.length} of ${d.classes.length} classes`}</span></div>${table(['Subject', 'Section', 'Faculty', 'Enrolled', 'Complete grades', 'Class average', 'At risk or failing', ''], rows)}</section>`;
    }

    return intro + tabs + stats + section +
      `<div class="admin-notice">View only. Only the Faculty assigned to a class can change its grades. A final percentage appears once every assessment has a score and the class's assessment weights add up to 100%.</div>`;
  }

  function classRecordView() {
    const back = `<div style="margin-bottom:12px"><button class="admin-link" data-grade-back>← Back to all classes</button></div>`;
    const r = grades.record;
    if (!r) {
      const msg = grades.recordError
        ? `Could not load the class record: ${esc(grades.recordError)} <button class="admin-link" data-class-record="${esc(state.gradeClassId)}">Try again</button>`
        : 'Loading the class record…';
      return back + `<section class="admin-panel"><p style="margin:0;font-size:12px">${msg}</p></section>`;
    }
    const c = r.class;
    const complete = r.rows.filter(x => x.percent !== null);
    const average = complete.length ? Math.round(complete.reduce((sum, x) => sum + x.percent, 0) / complete.length * 10) / 10 : null;
    const totalWeight = Math.round(r.assessments.reduce((sum, a) => sum + Number(a.weight), 0) * 10) / 10;
    const headers = ['Student', ...r.assessments.map(a => `${esc(a.name)}<br><small>${esc(String(Number(a.weight)))}%</small>`), 'Final percentage', 'Grade point', 'Standing'];
    const rows = r.rows.map(x => `<tr><td>${person(x.name, x.student_number || 'No student number yet')}</td>${x.scores.map(s => `<td>${esc(fmtScore(s))}</td>`).join('')}<td><b>${fmtPercent(x.percent)}</b></td><td>${fmtPoint(x.grade_point)}</td><td>${standingBadge(x.standing)}</td></tr>`).join('') ||
      messageRow('No students are enrolled in this class.', headers.length);
    const where = [c.schedule, c.room].filter(Boolean).join(' · ');
    const warning = r.weights_ok ? '' : `<div class="admin-notice" style="margin:0 0 13px">${r.assessments.length ? `The assessment weights of this class add up to ${totalWeight}%, not 100%,` : 'This class has no assessments yet,'} so final percentages cannot be computed yet. The class's Faculty can fix this in Manage assessment structure.</div>`;
    return back + `<section class="admin-panel"><div class="admin-panel-head"><div><h2>${esc(c.subject_code)} · ${esc(c.subject_name)}</h2><p>${esc(c.section || '—')} · ${esc(c.faculty_name || '—')} · ${esc(c.academic_year)} ${esc(c.semester)}${where ? ' · ' + esc(where) : ''}</p></div>${badge(['View only', 'muted'])}</div>
        <p style="margin:0 0 13px;font-size:12px">Enrolled <b>${r.rows.length}</b> · Class average <b>${fmtPercent(average)}</b> · Complete grades <b>${complete.length} of ${r.rows.length}</b> · At risk or failing <b>${r.rows.filter(needsAttention).length}</b></p>
        ${warning}${table(headers, rows)}</section>
      <div class="admin-notice">View only. Only the Faculty assigned to this class can change its grades.</div>`;
  }

  function studentGradesView() {
    const back = `<div style="margin-bottom:12px"><button class="admin-link" data-grade-back>← Back to all students</button></div>`;
    const s = (grades.data?.students || []).find(x => x.student_id === state.gradeStudentId);
    if (!s) return back + `<section class="admin-panel"><p style="margin:0;font-size:12px">This student has no classes in the selected term.</p></section>`;
    const rows = [...s.subjects].sort(byText('subject_code')).map(x => `<tr><td><b>${esc(x.subject_code)}</b><br><small>${esc(x.subject_name)}</small></td><td>${esc(x.section || '—')}</td><td>${esc(x.faculty_name || '—')}</td><td>${esc(x.units ?? '—')}</td><td><b>${fmtPercent(x.percent)}</b></td><td>${fmtPoint(x.grade_point)}</td><td>${standingBadge(x.standing)}</td><td><button class="admin-link" data-class-record="${esc(x.class_id)}">Class record</button></td></tr>`).join('');
    return back + `<section class="admin-panel"><div class="admin-panel-head"><div>${person(s.name, s.student_number || 'No student number yet')}<p>${esc(s.program || 'No program')} · ${esc(s.year_level || 'No year level')} · ${esc(grades.data.academic_year)} ${esc(grades.data.semester)}</p></div>${badge(['View only', 'muted'])}</div>
        ${table(['Subject', 'Section', 'Faculty', 'Units', 'Final percentage', 'Grade point', 'Standing', ''], rows)}</section>
      <div class="admin-notice">View only. Only the Faculty assigned to a class can change its grades.</div>`;
  }

  function appointmentsPage() {
    const intro = head('ADMINISTRATION', 'System-wide Appointment Management',
      'View-only list of every advising appointment between students and Faculty.',
      `<button class="admin-btn" data-reload-appts>Refresh</button>`);
    const all = appts.list;
    if (!all) {
      const msg = appts.error
        ? `Could not load appointments: ${esc(appts.error)} <button class="admin-link" data-reload-appts>Try again</button>`
        : 'Loading appointments…';
      return intro + `<section class="admin-panel"><p style="margin:0;font-size:12px">${msg}</p></section>`;
    }

    const counts = {};
    all.forEach(a => { counts[a.status] = (counts[a.status] || 0) + 1; });
    const statuses = [...APPOINTMENT_ORDER, ...Object.keys(counts).filter(s => !APPOINTMENT_ORDER.includes(s)).sort()];
    const chips = `<div class="admin-chips"><button class="admin-btn ${state.apptStatus === '' ? 'primary' : ''}" data-appt-status="">All · ${all.length}</button>${statuses.map(s => `<button class="admin-btn ${state.apptStatus === s ? 'primary' : ''}" data-appt-status="${esc(s)}">${esc((APPOINTMENT_STATUS[s] || [titleCase(s)])[0])} · ${counts[s] || 0}</button>`).join('')}</div>`;

    const faculty = [...new Set(all.map(a => a.faculty_name).filter(Boolean))].sort();
    const q = state.apptQuery.trim().toLowerCase();
    const list = all.filter(a => {
      const day = localDay(a.appointment_date);
      return (!state.apptStatus || a.status === state.apptStatus) &&
        (!state.apptFaculty || a.faculty_name === state.apptFaculty) &&
        (!state.apptFrom || (day && day >= state.apptFrom)) &&
        (!state.apptTo || (day && day <= state.apptTo)) &&
        [a.student_name, a.student_number, a.faculty_name, a.subject_code, a.subject_name, a.section, a.reason, a.mode]
          .some(v => String(v || '').toLowerCase().includes(q));
    });
    const rows = list.map(a => `<tr><td><b>${esc(fmtDateTime(a.appointment_date))}</b>${a.proposed_date ? `<br><small>New time proposed: ${esc(fmtDateTime(a.proposed_date))}</small>` : ''}</td><td>${person(a.student_name || '(no name)', a.student_number || 'No student number yet')}</td><td>${esc(a.faculty_name || '—')}</td><td>${a.subject_code ? `<b>${esc(a.subject_code)}</b><br><small>${esc(a.section || '')}</small>` : '—'}</td><td>${esc(a.mode || '—')}</td><td>${appointmentBadge(a.status)}</td><td><button class="admin-link" data-appt="${esc(a.id)}">View details</button></td></tr>`).join('') ||
      messageRow(all.length ? 'No appointments match these filters.' : 'There are no appointments yet.', 7);
    const filtered = state.apptStatus || state.apptFaculty || state.apptFrom || state.apptTo || q;

    return intro + chips +
      `<section class="admin-panel"><div class="admin-toolbar"><div class="admin-filters">${selectOf('apptFaculty', 'Faculty', faculty, state.apptFaculty, 'All Faculty')}<label class="admin-date">From <input type="date" id="apptFrom" value="${esc(state.apptFrom)}"></label><label class="admin-date">To <input type="date" id="apptTo" value="${esc(state.apptTo)}"></label><input id="filterAppointments" placeholder="Search student, Faculty, subject or reason..." value="${esc(state.apptQuery)}">${filtered ? '<button class="admin-link" data-appt-clear>Clear filters</button>' : ''}</div><span class="eyebrow">${appts.loading ? 'Loading…' : `${list.length} of ${all.length} appointments`}</span></div>${table(['Date and time', 'Student', 'Faculty', 'Subject', 'Mode', 'Status', ''], rows)}</section>
      <div class="admin-notice">View only. Students and Faculty manage their own appointments from their workspaces.</div>`;
  }

  function showAppointment(id) {
    const a = (appts.list || []).find(x => x.id === id);
    if (!a) return;
    const line = (label, value) => `<tr><th>${esc(label)}</th><td>${value}</td></tr>`;
    const text = v => esc(v || '—');
    const student = [a.student_name, a.student_number].filter(Boolean).map(esc).join('<br>') || '—';
    const studentInfo = [a.program, a.year_level].filter(Boolean).map(esc).join(' · ');
    const klass = a.subject_code ? `${esc(a.subject_code)} · ${esc(a.subject_name || '')}<br><small>${esc([a.section, a.academic_year, a.semester].filter(Boolean).join(' · '))}</small>` : '—';
    const reschedule = a.proposed_date
      ? line('New time proposed', `${esc(fmtDateTime(a.proposed_date))}<br><small>By ${text(a.proposer_name)}${a.proposal_reason ? ` · ${esc(a.proposal_reason)}` : ''}</small>`)
      : '';
    openModal('Appointment details', `<table class="admin-details"><tbody>
        ${line('Date and time', esc(fmtDateTime(a.appointment_date)))}
        ${line('Status', appointmentBadge(a.status))}
        ${reschedule}
        ${line('Mode', text(a.mode))}
        ${line('Student', student + (studentInfo ? `<br><small>${studentInfo}</small>` : ''))}
        ${line('Faculty', text(a.faculty_name) + (a.department ? `<br><small>${esc(a.department)}</small>` : ''))}
        ${line('Class', klass)}
        ${line('Reason', text(a.reason))}
        ${line('Requested by', `${text(a.requester_name)}${a.requester_role ? ` <small>(${esc(ROLE_NAMES[a.requester_role] || titleCase(a.requester_role))})</small>` : ''}`)}
        ${line('Created', esc(fmtDateTime(a.created_at)))}
        ${line('Last updated', esc(fmtDateTime(a.updated_at)))}
      </tbody></table>
      <div class="admin-modal-actions"><button class="admin-btn" type="button" data-close>Close</button></div>`);
  }

  // Extra styles for the view-only grade and appointment pages.
  if (!document.getElementById('adminC5Styles')) {
    const style = document.createElement('style');
    style.id = 'adminC5Styles';
    style.textContent = '.admin-status.bad{background:#fde4e1;color:#a3271b}.admin-status.muted{background:var(--surface-subtle);color:var(--ink-secondary)}.admin-status.info{background:#e3edf9;color:#24569a}'
      + '.admin-table td small{color:var(--ink-secondary);font-size:9px}.admin-table th small{font-size:9px;text-transform:none;letter-spacing:0}'
      + '.admin-chips{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px}.admin-filters{display:flex;gap:8px;flex-wrap:wrap;align-items:center}'
      + '.admin-date{display:flex;align-items:center;gap:6px;color:var(--ink-secondary);font-size:10px;font-weight:700}.admin-toolbar .admin-date input{min-width:0}'
      + '.admin-details{width:100%;border-collapse:collapse;margin-top:10px}.admin-details th{width:32%;padding:9px 10px 9px 0;text-align:left;vertical-align:top;color:var(--ink-secondary);font-size:10px;text-transform:uppercase;letter-spacing:.05em}'
      + '.admin-details td{padding:9px 0;font-size:12px;border-bottom:1px solid var(--line)}.admin-details small{color:var(--ink-secondary);font-size:10px}.admin-modal{width:min(560px,100%)}.admin-content{width:100%}';
    document.head.append(style);
  }

  function comingSoonPage(page) {
    const [eyebrow, step, text] = comingSoon[page];
    return head(eyebrow, page, 'Not connected yet.') +
      `<section class="admin-panel"><div class="admin-panel-head"><div><h2>Coming in ${step}</h2><p>${esc(text)}</p></div><span class="admin-status pending">Not connected yet</span></div>
        <p style="margin:0;font-size:12px">This page does not show sample data, so nothing here can be mistaken for real records.</p></section>`;
  }

  function render() {
    renderNav();
    const page = state.page;
    out.innerHTML =
      page === 'Dashboard' ? dashboard()
      : page === 'Student Monitoring' || page === 'Create Student Account' ? studentsPage()
      : page === 'All Subjects and Modules' ? subjectsPage()
      : page === 'Notifications' ? notificationsPage()
      : page === 'Profile' ? profilePage()
      : page === 'System-wide Grade Management' ? gradesPage()
      : page === 'System-wide Appointment Management' ? appointmentsPage()
      : comingSoon[page] ? comingSoonPage(page)
      : dashboard();

    [['#filterStudents', 'query'], ['#filterSubjects', 'subjectQuery'], ['#filterGrades', 'gradeQuery'], ['#filterAppointments', 'apptQuery']].forEach(([selector, key]) => {
      const f = $(selector);
      if (!f) return;
      f.addEventListener('input', e => {
        state[key] = e.target.value;
        const p = e.target.selectionStart;
        render();
        const n = $(selector);
        n.focus();
        n.setSelectionRange(p, p);
      });
    });
  }

  function goTo(page) {
    state.page = page;
    render();
    if ((page === 'Create Student Account' || page === 'Student Monitoring') && data.students === null && !loading.students) load('students');
    if (page === 'Notifications') load('notifications');
    if (page === 'All Subjects and Modules') openSubjectsPage();
    if (page === 'System-wide Grade Management') {
      state.gradeClassId = null;
      state.gradeStudentId = null;
      loadSystemGrades();
    }
    if (page === 'System-wide Appointment Management') loadAppointments();
  }

  // ---------- Modal ----------

  function openModal(title, bodyHtml) {
    closeModal();
    const bg = document.createElement('div');
    bg.className = 'admin-modal-bg';
    bg.id = 'adminModal';
    bg.innerHTML = `<section class="admin-modal" role="dialog" aria-modal="true" aria-labelledby="adminModalTitle"><h2 id="adminModalTitle">${esc(title)}</h2>${bodyHtml}</section>`;
    document.body.append(bg);
    bg.addEventListener('click', e => {
      if (e.target === bg || e.target.closest('[data-close]')) closeModal();
    });
    const first = bg.querySelector('input:not([disabled]):not([readonly]), select');
    if (first) first.focus();
    return bg;
  }

  function closeModal() {
    const existing = document.getElementById('adminModal');
    if (existing) existing.remove();
  }

  function options(list, placeholder) {
    return `<option value="">${esc(placeholder)}</option>` + list.map(v => `<option value="${esc(v)}">${esc(v)}</option>`).join('');
  }

  function openCreateStudent() {
    const programs = [...new Set((data.students || []).map(s => s.program).filter(Boolean))].sort();
    const year = new Date().getFullYear();
    openModal('Create Student Account', `<p>The Student Number is generated automatically when you click <b>Create account</b>: the next free Main campus number for ${year}, in the format ${year}-NNNNN-MN-0.</p>
      <form id="adminStudentForm" class="admin-form">
        <label>First name<input name="first_name" required maxlength="100"></label>
        <label>Last name<input name="last_name" required maxlength="100"></label>
        <label class="full">Middle name (optional)<input name="middle_name" maxlength="100"></label>
        <label class="full">PUP student email<input name="email" type="email" required maxlength="255" placeholder="name@iskolarngbayan.pup.edu.ph"></label>
        <label>Temporary password<input name="password" type="password" required minlength="8" maxlength="72" autocomplete="new-password"></label>
        <label>Birthday<input name="birthday" type="date" max="${todayString()}" required></label>
        <label>Gender<select name="gender" required>${options(GENDERS, 'Select gender')}</select></label>
        <label>Year level<select name="year_level" required>${options(YEAR_LEVELS, 'Select year level')}</select></label>
        <label class="full">Program<input name="program" list="adminProgramList" required maxlength="255" placeholder="e.g. Bachelor of Science in Computer Engineering"><datalist id="adminProgramList">${programs.map(p => `<option value="${esc(p)}">`).join('')}</datalist></label>
        <label>Phone number<input name="phone" type="tel" required maxlength="30" placeholder="e.g. 0917 123 4567"></label>
        <label>Guardian phone<input name="guardian_phone" type="tel" required maxlength="30"></label>
        <label class="full">Guardian name<input name="guardian_name" required maxlength="255"></label>
        <label class="full">Address<input name="address" required maxlength="1000"></label>
        <p class="msg error-text full" id="adminFormMessage" role="alert"></p>
        <div class="admin-modal-actions full"><button class="admin-btn" type="button" data-close>Cancel</button><button class="admin-btn primary" type="submit">Create account</button></div>
      </form>`);
  }

  function showStudentCreated(result, birthday) {
    openModal('Student account created', `<p>Give these sign-in details to the student. They sign in on the <b>Student</b> tab with their Student Number, birthday and the temporary password you set.</p>
      <div class="admin-form">
        <label class="full">Student<input value="${esc(result.full_name || '')}" disabled></label>
        <label>Student number<input id="adminCreatedNumber" value="${esc(result.student_number || '')}" readonly style="font-weight:800;font-size:15px"></label>
        <label>Birthday<input value="${esc(birthday)}" disabled></label>
        <label class="full">Email<input value="${esc(result.email || '')}" disabled></label>
        <div class="admin-modal-actions full"><button class="admin-btn primary" type="button" data-close>Done</button></div>
      </div>`);
    const numberInput = document.getElementById('adminCreatedNumber');
    if (numberInput) numberInput.select();
  }

  function showStudentDetails(id) {
    const s = (data.students || []).find(x => x.id === id);
    if (!s) {
      say('Student record not found. Refresh the page and try again.');
      return;
    }
    const field = (label, value, full) => `<label class="${full ? 'full' : ''}">${label}<input value="${esc(value || '—')}" disabled></label>`;
    openModal('Student details', `<p>View only. Only the Super Admin can change a student's details.</p>
      <div class="admin-form">
        ${field('Name', studentName(s), true)}
        ${field('Student number', s.student_number)}
        ${field('Birthday', s.date_of_birth)}
        ${field('Email', s.email, true)}
        ${field('Program', s.program, true)}
        ${field('Year level', s.year_level)}
        ${field('Gender', s.gender)}
        ${field('Phone number', s.phone)}
        ${field('Guardian phone', s.guardian_phone)}
        ${field('Guardian name', s.guardian_name, true)}
        ${field('Address', s.address, true)}
        <div class="admin-modal-actions full"><button class="admin-btn primary" type="button" data-close>Close</button></div>
      </div>`);
  }

  async function submitCreateStudent(form) {
    const formData = new FormData(form);
    const value = name => String(formData.get(name) || '').trim();
    const payload = {
      first_name: value('first_name'),
      middle_name: value('middle_name'),
      last_name: value('last_name'),
      email: value('email').toLowerCase(),
      password: String(formData.get('password') || ''),
      birthday: value('birthday'),
      gender: value('gender'),
      year_level: value('year_level'),
      program: value('program'),
      phone: value('phone'),
      address: value('address'),
      guardian_name: value('guardian_name'),
      guardian_phone: value('guardian_phone')
    };
    if (!payload.email.endsWith(STUDENT_DOMAIN)) {
      throw new Error('Invalid email. Student accounts must use a PUP student email ending in @iskolarngbayan.pup.edu.ph.');
    }
    if (payload.password.length < 8) throw new Error('The temporary password must have at least 8 characters.');
    if (payload.birthday > todayString()) throw new Error('Birthday cannot be in the future.');

    const result = await post(AUTH_API, 'create-student', payload);
    showStudentCreated(result || {}, payload.birthday);
    state.page = 'Create Student Account';
    state.query = '';
    await load('students');
  }

  async function markRead(id) {
    try {
      await post(CURRICULUM_API, 'mark-notification-read', { notification_id: id });
      await load('notifications');
    } catch (error) {
      say(error.message);
    }
  }

  async function markAllRead() {
    try {
      await post(CURRICULUM_API, 'mark-all-notifications-read');
      await load('notifications');
      say('All notifications marked as read.');
    } catch (error) {
      say(error.message);
    }
  }

  // ---------- Events ----------

  nav.addEventListener('click', e => {
    const b = e.target.closest('[data-page]');
    if (b) goTo(b.dataset.page);
  });

  out.addEventListener('click', e => {
    if (e.target.closest('[data-modal]')) openCreateStudent();
    const p = e.target.closest('[data-page]');
    if (p) goTo(p.dataset.page);
    const view = e.target.closest('[data-view-student]');
    if (view) showStudentDetails(view.dataset.viewStudent);
    const reload = e.target.closest('[data-reload]');
    if (reload) load(reload.dataset.reload);
    const read = e.target.closest('[data-mark-read]');
    if (read) markRead(read.dataset.markRead);
    if (e.target.closest('[data-mark-all-read]')) markAllRead();

    const tab = e.target.closest('[data-subject-tab]');
    if (tab) {
      state.subjectTab = tab.dataset.subjectTab;
      render();
      if (state.subjectTab === 'curriculum' && state.program && (!curriculum || curriculum.program !== state.program)) loadCurriculum();
    }
    if (e.target.closest('[data-add-subject]')) openSubjectForm();
    const editSubject = e.target.closest('[data-edit-subject]');
    if (editSubject) openSubjectForm(editSubject.dataset.editSubject);
    const delSubject = e.target.closest('[data-delete-subject]');
    if (delSubject) deleteSubject(delSubject.dataset.deleteSubject);
    if (e.target.closest('[data-add-entry]')) openAddEntry();
    const editEntry = e.target.closest('[data-edit-entry]');
    if (editEntry) openEditEntry(editEntry.dataset.editEntry);
    const removeEntryBtn = e.target.closest('[data-remove-entry]');
    if (removeEntryBtn) removeEntry(removeEntryBtn.dataset.removeEntry);
    const addPrereq = e.target.closest('[data-add-prereq]');
    if (addPrereq) openAddPrerequisite(addPrereq.dataset.addPrereq);
    const removePrereq = e.target.closest('[data-remove-prereq]');
    if (removePrereq) removePrerequisite(removePrereq.dataset.removePrereq);
    if (e.target.closest('[data-reload-curriculum]')) loadCurriculum();

    // System-wide grades and appointments (view only)
    const gradeTab = e.target.closest('[data-grade-tab]');
    if (gradeTab) { state.gradeTab = gradeTab.dataset.gradeTab; render(); }
    const classRecord = e.target.closest('[data-class-record]');
    if (classRecord) openClassRecord(classRecord.dataset.classRecord);
    const gradeStudent = e.target.closest('[data-grade-student]');
    if (gradeStudent) { state.gradeStudentId = gradeStudent.dataset.gradeStudent; render(); }
    if (e.target.closest('[data-grade-back]')) {
      // From a class record opened inside a student's grades, go back to that student.
      if (state.gradeClassId && state.gradeStudentId) state.gradeClassId = null;
      else { state.gradeClassId = null; state.gradeStudentId = null; }
      render();
    }
    if (e.target.closest('[data-reload-grades]')) loadSystemGrades();
    const apptStatus = e.target.closest('[data-appt-status]');
    if (apptStatus) { state.apptStatus = apptStatus.dataset.apptStatus; render(); }
    if (e.target.closest('[data-appt-clear]')) {
      Object.assign(state, { apptStatus: '', apptFaculty: '', apptFrom: '', apptTo: '', apptQuery: '' });
      render();
    }
    const appt = e.target.closest('[data-appt]');
    if (appt) showAppointment(appt.dataset.appt);
    if (e.target.closest('[data-reload-appts]')) loadAppointments();
  });

  out.addEventListener('change', e => {
    // System-wide grades and appointments filters
    const filterKeys = { gradeFaculty: 'gradeFaculty', gradeProgram: 'gradeProgram', apptFaculty: 'apptFaculty', apptFrom: 'apptFrom', apptTo: 'apptTo' };
    if (e.target.id === 'gradeTerm') {
      state.gradeTerm = e.target.value;
      state.gradeFaculty = '';
      loadSystemGrades();
      return;
    }
    if (filterKeys[e.target.id]) {
      state[filterKeys[e.target.id]] = e.target.value;
      render();
      return;
    }

    if (e.target.id !== 'programSelect') return;
    const value = e.target.value;
    if (value === '__new__') {
      e.target.value = state.program;
      openNewProgram();
      return;
    }
    state.program = value;
    curriculum = null;
    curriculumError = '';
    render();
    loadCurriculum();
  });

  document.addEventListener('submit', async e => {
    const form = e.target;
    const handlers = {
      adminStudentForm: submitCreateStudent,
      subjectForm: submitSubjectForm,
      entryForm: submitEntryForm,
      termForm: submitTermForm,
      prereqForm: submitPrereqForm,
      programForm: submitProgramForm
    };
    const handler = handlers[form.id];
    if (!handler) return;
    e.preventDefault();
    const button = form.querySelector('button[type="submit"]');
    const message = document.getElementById('adminFormMessage');
    if (button?.disabled) return;
    if (button) button.disabled = true;
    if (message) message.textContent = '';
    try {
      await handler(form);
    } catch (error) {
      if (message && form.isConnected) message.textContent = error.message;
      else say(error.message);
    } finally {
      if (button) button.disabled = false;
    }
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeModal();
  });

  // This page is the Admin workspace. (The old Workspace drop-down in
  // the top bar stays hidden; the switch button is above Sign out.)
  try { sessionStorage.setItem('sintalaWorkspace', 'admin'); } catch (_) {}
  const workspaceLabel = document.querySelector('.topbar-tools .workspace-label');
  if (workspaceLabel) workspaceLabel.hidden = true;

  $('#notifications').addEventListener('click', () => goTo('Notifications'));
  $('#exitDemo').addEventListener('click', async () => {
    if (!(await window.sintalaSignOut())) say('Unable to sign out. Please try again.');
  });
  $('#globalSearch').addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      state.query = e.target.value;
      goTo('Create Student Account');
    }
  });

  render();
  load('me', 'students', 'faculty', 'subjects', 'notifications');
})();