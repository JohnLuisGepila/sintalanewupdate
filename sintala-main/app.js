(function () {
  'use strict';
  const store = window.SintalaStore;
  const model = store.get();

  console.log("SINTALA MODEL:", model);
  console.log("SINTALA CLASSES:", model.classes);
  console.log("SINTALA STUDENTS:", model.students);

  const scale = window.SintalaData.gradingScale;
  const PROGRAM_UNITS = window.SintalaData.programUnits;
  const app = document.getElementById('content');
  const toastEl = document.getElementById('toast');
  const params = { page: 'Dashboard', search: '', classId: model.settings.classId, selectedStudentId: null, semesterId: null, alertFilter: 'all', gradeFilter: 'all', gradeSearch: '', gradeSort: 'name', profileEditing: false, passwordMessage: '' };
  const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

  let toastTimer;
  let pendingImport = null;
  
  function safeSession(key) {
    try { const value = sessionStorage.getItem(key); if (value) return value; } catch (_) {}
    try { const fallback = JSON.parse(localStorage.getItem('sintala-fallback-session') || '{}'); return fallback[key] || null; } catch (_) { return null; }
  }

  let role = safeSession('sintalaRole');
  if (!role) { window.location.replace('login.html'); return; }

  // An Admin who is also Faculty can open this Faculty workspace
  // from the Admin dashboard (the server confirms it below).
  let workspace = '';
  try { workspace = sessionStorage.getItem('sintalaWorkspace') || ''; } catch (_) {}
  const adminFacultyMode = role === 'admin' && workspace === 'faculty';

  // Otherwise Admin and Super Admin have their own dashboards.
  const staffHome = { admin: 'admin.html', super_admin: 'superadmin.html' };
  if (staffHome[role] && !adminFacultyMode) { window.location.replace(staffHome[role]); return; }
  if (adminFacultyMode) role = 'teacher';
  if (!['student', 'teacher'].includes(role)) role = 'student';
  
  window.addEventListener('pageshow', event => {
    if (event.persisted && !safeSession('sintalaRole')) { const shell = document.getElementById('appShell'); if (shell) shell.hidden = true; window.location.replace('login.html'); }
  });
  
  const userId = safeSession('sintalaUser') || (role === 'teacher' ? 'TCH-0001' : 'STU-2023-00123');
  const ICON_PATHS = {
    'dashboard': '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
    'evaluation': '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
    'curriculum': '<path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/>',
    'records': '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
    'classes': '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
    'gradebook': '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M12 3v18"/><path d="M3 9h18"/><path d="M3 15h18"/>',
    'students': '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    'advising': '<path d="M14 9a2 2 0 0 1-2 2H6l-4 4V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2z"/><path d="M18 9h2a2 2 0 0 1 2 2v11l-4-4h-6a2 2 0 0 1-2-2v-1"/>',
    'appointments': '<path d="M8 2v4"/><path d="M16 2v4"/><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M3 10h18"/>',
    'bell': '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
    'profile': '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    'logout': '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
    'arrow-right': '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
    'arrow-left': '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
    'chevron-right': '<path d="m9 18 6-6-6-6"/>',
    'chevron-down': '<path d="m6 9 6 6 6-6"/>',
    'download': '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
    'upload': '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>',
    'clock': '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    'trash': '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
    'alert': '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    'info': '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
    'check-circle': '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="m9 11 3 3L22 4"/>',
    'x': '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'
  };

  function ic(name) { return `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICON_PATHS[name] || ''}</svg>`; }
  const icons = {
    Dashboard: 'dashboard', Evaluation: 'evaluation', Curriculum: 'curriculum', Records: 'records', Classes: 'classes', Gradebook: 'gradebook', Students: 'students', Advising: 'advising', Appointments: 'appointments', Alerts: 'bell', Profile: 'profile'
  };
  const studentPages = [
    ['Dashboard', 'Dashboard', 'WORKSPACE'], ['Evaluation', 'Academic evaluation'], ['Curriculum', 'Curriculum progress'], ['Records', 'Academic records'], ['Appointments', 'Advising appointments', 'ADVISING'], ['Alerts', 'Notifications'], ['Profile', 'Profile and settings', 'ACCOUNT']
  ];
  const teacherPages = [
    ['Dashboard', 'Dashboard', 'WORKSPACE'], ['Classes', 'Assigned classes'], ['Gradebook', 'Class record'], ['Students', 'Student monitoring', 'MONITORING AND ADVISING'], ['Advising', 'Advising and support plans'], ['Appointments', 'Advising appointments'], ['Alerts', 'Notifications'], ['Profile', 'Profile and settings', 'ACCOUNT']
  ];

  // Admin + Faculty: label the sidebar, and add a button to switch to the Admin workspace.
  function showAdminWorkspaceLink() {
    const brand = document.querySelector('.sidebar .brand');
    if (brand && !document.getElementById('facultyWorkspaceLabel')) {
      const label = document.createElement('div');
      label.id = 'facultyWorkspaceLabel';
      label.textContent = 'FACULTY WORKSPACE';
      label.style.cssText = 'padding:8px 12px 12px;color:var(--on-brand-muted);font-size:10px;font-weight:800;letter-spacing:.13em';
      brand.after(label);
    }
    const bottom = document.querySelector('.sidebar-bottom');
    if (!bottom || document.getElementById('adminWorkspaceLink')) return;
    const link = document.createElement('button');
    link.type = 'button';
    link.id = 'adminWorkspaceLink';
    link.className = 'logout';
    link.innerHTML = `<span class="nav-icon" aria-hidden="true">${ic('dashboard')}</span><span>Switch to Admin workspace</span>`;
    link.addEventListener('click', () => {
      try { sessionStorage.setItem('sintalaWorkspace', 'admin'); } catch (_) {}
      window.location.href = 'admin.html';
    });
    bottom.prepend(link);
  }
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const fmtDate = value => value ? new Date(`${value}T00:00:00`).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '—';
  const fmtDateTime = value => value ? new Date(value).toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—';

  function localDateString(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  
  const toMinutes = value => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
  
  function appointmentTimeOptions(selectedTime = '') {
  let options = '<option value="">Select time</option>';

  for (let minutes = 0; minutes < 1440; minutes += 30) {
    const hour = Math.floor(minutes / 60);
    const minute = minutes % 60;

    const value =
      String(hour).padStart(2, '0') + ':' +
      String(minute).padStart(2, '0');

    const period = hour < 12 ? 'AM' : 'PM';
    const displayHour = hour % 12 || 12;

    const label =
      displayHour + ':' +
      String(minute).padStart(2, '0') +
      ' ' + period;

    options += `<option value="${value}"
      ${value === selectedTime ? 'selected' : ''}>
      ${label}
    </option>`;
  }

  return options;
}
  
  function isFutureDateTime(date, time) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !TIME_PATTERN.test(time)) return false;
    const value = new Date(`${date}T${time}:00`);
    return Number.isFinite(value.getTime()) && localDateString(value) === date && value > new Date();
  }
  
  const initials = name => String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0]).join('').toUpperCase();
  
  const FACULTY_ASSESSMENTS = [
    { name: 'Quizzes', category: 'Quizzes', weight: 20 },
    { name: 'Written Outputs', category: 'Activities', weight: 30 },
    { name: 'Midterm Exam', category: 'Examinations', weight: 25 },
    { name: 'Final Exam', category: 'Examinations', weight: 25 }
  ];

  let serverStudentProfile = null;
  let serverAccount = null;
  let serverNotifications = [];

  let serverStudentInterventions = [];
  let serverStudentEnrollments = [];
  let serverStudentAssessments = [];
  let serverStudentGrades = [];
  let serverCurriculumSubjects = [];
  let serverCurriculumPrerequisites = [];

  // Faculty data from Supabase
  let serverFacultyClasses = [];
  let serverClassEnrollments = [];
  let serverClassEnrollmentCounts = {};
  let serverEnrollmentsByClass = {};
  let serverUniqueStudentsMonitored = 0;
  let serverClassGrades = [];
  let serverFacultyInterventions = [];
  let serverAppointments = [];
  let serverGradesByClass = {};
  let serverAssessmentsByClass = {};
  let serverFacultyDataLoading = false;
  let serverFacultyHistoricalClasses = [];
  let facultyClassScope = 'current';
  let serverClassAssessments = [];

  const currentStudent = () => {
    const profile = serverStudentProfile;

    return {
      id: profile?.id ?? '',
      userId: serverAccount?.role === 'student'
        ? serverAccount.id
        : '',

      first: profile?.first_name ?? '',
      middle: profile?.middle_name ?? '',
      last: profile?.last_name ?? '',

      studentNo: profile?.student_number ?? '',
      course: profile?.program ?? '',
      year: profile?.year_level ?? '',

      section: [...new Set(
        serverStudentEnrollments
          .filter(e =>
            e.status === 'enrolled' &&
            e.classes?.academic_year === '2026-2027' &&
            e.classes?.semester === '1st Semester'
          )
          .map(e => e.classes?.section)
          .filter(Boolean)
      )]
        .sort((a, b) => b.localeCompare(a))[0]
        || 'Not assigned',

      email: serverAccount?.role === 'student'
        ? serverAccount.email ?? ''
        : '',

      mobile: profile?.phone ?? '',
      dob: profile?.date_of_birth ?? '',
      address: profile?.address ?? '',
      gender: profile?.gender ?? '',
      guardianName: profile?.guardian_name ?? '',
      guardianPhone: profile?.guardian_phone ?? '',
      adviser: ''
    };
  };  

  const currentUser = () => {
    if (role === 'teacher') {
      const account = serverAccount?.role === 'teacher'
        ? serverAccount
        : null;

      const nameParts = (account?.full_name ?? '')
        .trim()
        .split(/\s+/)
        .filter(Boolean);

      return {
        id: account?.id ?? '',
        first: nameParts[0] ?? '',
        middle: '',
        last: nameParts.slice(1).join(' '),
        email: account?.email ?? '',
        department: account?.department ?? ''
      };
    }

    return currentStudent();
  };

  async function loadServerStudentProfile() {
    try {
      // Retrieve the authenticated account for both students and teachers.
      const accountResponse = await fetch(
        '../backend/public/auth.php?action=me',
        {
          credentials: 'same-origin',
          cache: 'no-store'
        }
      );

      const accountResult = await accountResponse.json();
      if (!accountResponse.ok || !accountResult.success) {
        throw new Error(
          accountResult.message || 'Could not retrieve account information.'
        );
      }

      let verifiedAccount = accountResult.data;

      // An Admin who is also Faculty works here as Faculty.
      if (adminFacultyMode && verifiedAccount?.role === 'admin') {
        if (!verifiedAccount.is_faculty) {
          // Admin-only account: back to the Admin dashboard.
          try { sessionStorage.removeItem('sintalaWorkspace'); } catch (_) {}
          window.location.replace('admin.html');
          return;
        }
        verifiedAccount = { ...verifiedAccount, role: 'teacher', adminWorkspace: true };
        showAdminWorkspaceLink();
      }

      if (
        !verifiedAccount?.id ||
        !['student', 'teacher'].includes(verifiedAccount.role) ||
        verifiedAccount.role !== role
      ) {
        throw new Error(
          'Invalid account session. Please log in again.'
        );
      }

      serverAccount = verifiedAccount;
      // Display the application after account retrieval.
      render();
      document.getElementById('appShell').hidden = false;
      // Load notifications from Supabase
      await loadServerNotifications();
      console.log(
        'Notification loading finished. Total:',
        serverNotifications.length,
        serverNotifications
      );
      console.log('Authenticated account retrieved:', serverAccount);
  
      // Load actual faculty data from Supabase.
      if (role === 'teacher') {
        await loadServerFacultyClasses();
        await loadServerFacultyGradebook();
        await loadServerFacultyInterventions();
        await loadServerAppointments();
        await loadServerFacultyAvailability();
      }

      // Load the additional student profile in the background.
      if (role === 'student') {
        try {
          const profileResponse = await fetch(
            '../backend/public/auth.php?action=student-profile',
            { credentials: 'same-origin' }
          );

          const profileResult = await profileResponse.json();
          if (!profileResponse.ok || !profileResult.success) {
            throw new Error(
              profileResult.message || 'Could not retrieve student profile.'
            );
          }

          serverStudentProfile = profileResult.data;
          render();
          await loadServerStudentAcademicRecords();
          await loadServerStudentInterventions();
          await loadServerAppointments();
          await loadServerStudentCurriculum();
        
        } catch (error) {
          console.error('Student profile loading error:', error);
        }
      }
    } 
    catch (error) {
      console.error('Account loading error:', error);

      // Prevent access to an unverified application.
      document.getElementById('appShell').hidden = true;

      serverAccount = null;
      serverStudentProfile = null;
      curriculumCsrfToken = null;

      // Remove invalid browser authentication markers.
      try {
        sessionStorage.removeItem('sintalaRole');
        sessionStorage.removeItem('sintalaUser');
        sessionStorage.removeItem('sintalaWorkspace');
      } catch (_) {}

      try {
        localStorage.removeItem('sintala-fallback-session');
      } catch (_) {}

      // Require the user to log in again.
      window.location.replace('login.html');
    }
  }

  async function loadServerStudentEnrollments() {
    if (serverAccount?.role !== 'student') return;
    try {
      const response = await fetch(
        '../backend/public/curriculum.php?action=get-student-enrollments',
        {
          credentials: 'same-origin'
        }
      );

      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(
          result.message || 'Could not retrieve student enrollments.'
        );
      }

      serverStudentEnrollments = result.data || []; 
      render();
    }
    catch (error) {
      console.error('Student enrollment loading error:', error);
      toast(error.message || 'Unable to load student enrollments.', 'error');
    }
  }

  async function loadServerStudentGrades() {
  if (serverAccount?.role !== 'student') return;
    try {
      const response = await fetch(
        '../backend/public/curriculum.php?action=get-student-grades',
        {
          credentials: 'same-origin'
        }
      );

      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(
          result.message || 'Could not retrieve student grades.'
        );
      }

      serverStudentGrades = result.data || [];
      console.log('Grades retrieved from Supabase:', serverStudentGrades);
      render();
    } 
    catch (error) {
      console.error('Student grades loading error:', error);
      toast(error.message || 'Unable to load student grades.', 'error');
    }
  }

  async function loadServerFacultyClasses() {
    if (role !== 'teacher') return;
    try {
      const response = await fetch(
        '../backend/public/curriculum.php?action=get-faculty-classes',
        {
          credentials: 'same-origin'
        }
      );
    
      const result = await response.json(); 
      if (!response.ok || !result.success) {
        throw new Error(
          result.message || 'Could not retrieve faculty classes.'
        );
      }

      serverFacultyClasses = result.data || [];
      console.log(
        'Faculty classes retrieved from Supabase:',
        serverFacultyClasses
      );
      render();
    }
    catch (error) {
      console.error('Faculty classes loading error:', error);
      toast(error.message || 'Unable to load faculty classes.', 'error');
    }
  }

  async function loadServerFacultyHistoricalClasses() {
    if (role !== 'teacher') return;
    try {
      const response = await fetch(
        '../backend/public/curriculum.php?action=get-faculty-classes&scope=historical',
        {
          credentials: 'same-origin'
        }
      );

      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(
          result.message ||
          'Could not retrieve historical faculty classes.'
        );
      }

      serverFacultyHistoricalClasses = result.data || []; 
      console.log(
        'Historical faculty classes retrieved:',
        serverFacultyHistoricalClasses
      );
      render();
    }  
    catch (error) {
      console.error(
        'Historical faculty classes loading error:',
        error
      );
      toast(
        error.message || 'Unable to load historical classes.',
        'error'
      );
    }
  }

  async function loadServerClassEnrollments(classId) {
    if (role !== 'teacher' || !classId) return;
    try {
      const csrfResponse = await fetch(
        '../backend/public/auth.php?action=csrf',
        { credentials: 'same-origin' }
      );

      const csrfResult = await csrfResponse.json();
      if (!csrfResponse.ok || !csrfResult.success) {
        throw new Error('Could not retrieve CSRF token.');
      }
      const response = await fetch(
        '../backend/public/curriculum.php',
        {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRF-Token': csrfResult.data.csrf_token
          },
          body: JSON.stringify({
            action: 'get-class-enrollments',
            class_id: classId
          })
        }
      );

      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(
          result.message || 'Could not retrieve class enrollments.'
        );
      }

      serverClassEnrollments = result.data || [];
      console.log(
        'Class enrollments retrieved from Supabase:',
        serverClassEnrollments
      );  
      render();
    }
    catch (error) {
      console.error('Class enrollments loading error:', error);
      toast(error.message || 'Unable to load class enrollments.', 'error');
    }
  }

  async function loadServerClassGrades(classId) {
    if (role !== 'teacher' || !classId) return;

    try {
      const csrfResponse = await fetch(
        '../backend/public/auth.php?action=csrf',
        { credentials: 'same-origin' }
      );

      const csrfResult = await csrfResponse.json();
      if (!csrfResponse.ok || !csrfResult.success) {
        throw new Error('Could not retrieve CSRF token.');
      }

      const response = await fetch(
        '../backend/public/curriculum.php',
        {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRF-Token': csrfResult.data.csrf_token
          },
          body: JSON.stringify({
            action: 'get-class-grades',
            class_id: classId
          })
        }
      );

      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(
          result.message || 'Could not retrieve class grades.'
        );
      }

    serverClassGrades = result.data || [];
    await loadServerClassAssessments(classId);
    serverGradesByClass[classId] = serverClassGrades;

    console.log(
      'Class grades retrieved from Supabase:',
      serverClassGrades
    );
    render();
  } catch (error) {
    console.error('Class grades loading error:', error);
    toast(error.message || 'Unable to load class grades.', 'error');
  }
}

async function loadServerStudentCurriculum() {
  if (serverAccount?.role !== 'student') return;
  try {
    const csrfResponse = await fetch(
      '../backend/public/auth.php?action=csrf',
      { credentials: 'same-origin' }
    );

    const csrfResult = await csrfResponse.json();
    if (!csrfResponse.ok || !csrfResult.success) {
      throw new Error('Could not retrieve CSRF token.');
    }
    const response = await fetch(
      '../backend/public/curriculum.php',
      {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfResult.data.csrf_token
        },
        body: JSON.stringify({
          action: 'get-student-curriculum'
        })
      }
    );

    const result = await response.json();
    if (!response.ok || !result.success) {
      throw new Error(
        result.message || 'Could not retrieve student curriculum.'
      );
    }

    serverCurriculumSubjects = result.data.subjects || [];
    serverCurriculumPrerequisites = result.data.prerequisites || [];
    console.log(
      'Curriculum subjects retrieved from Supabase:',
      serverCurriculumSubjects
    );
    console.log(
      'Curriculum prerequisites retrieved from Supabase:',
      serverCurriculumPrerequisites
    );
    render();
  } catch (error) {
    console.error('Student curriculum loading error:', error);
    toast(
      error.message || 'Unable to load student curriculum.',
      'error'
    );
  }
}

async function loadServerStudentAcademicRecords() {
  if (role !== 'student') return;
  try {
    const csrfToken = await getCurriculumCsrfToken();
    const response = await fetch(
      '../backend/public/curriculum.php',
      {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken
        },
        body: JSON.stringify({
          action: 'get-student-academic-records'
        })
      }
    );
    const result = await response.json();
    if (!response.ok || !result.success) {
      throw new Error(
        result.message ||
        'Could not retrieve student academic records.'
      );
    }

    serverStudentEnrollments = result.data?.enrollments || [];
    serverStudentAssessments = result.data?.assessments || [];
    serverStudentGrades = result.data?.grades || [];

    console.log(
      'Student enrollments retrieved from Supabase:',
      serverStudentEnrollments
    );
    console.log(
      'Student assessments retrieved from Supabase:',
      serverStudentAssessments
    );
    console.log(
      'Student grades retrieved from Supabase:',
      serverStudentGrades
    );
    render();
  } catch (error) {
    console.error(
      'Student academic records loading error:',
      error
    );
    toast(error.message, 'error');
  }
}

async function loadServerStudentInterventions() {
  if (role !== 'student') return;
  try {
    const csrfToken = await getCurriculumCsrfToken();
    const response = await fetch(
      '../backend/public/curriculum.php',
      {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken
        },
        body: JSON.stringify({
          action: 'get-student-interventions'
        })
      }
    );
    const result = await response.json();
    if (!response.ok || !result.success) {
      throw new Error(
        result.message || 'Unable to retrieve support plans.'
      );
    }
    const statusMap = {
      open: 'planned',
      in_progress: 'in-progress',
      resolved: 'completed',
      closed: 'completed'
    };
    serverStudentInterventions = (result.data || []).map(item => ({
      id: item.id,
      studentId: item.student_id,
      classId: item.class_id,
      course:
        item.classes?.subjects?.subject_code ||
        'Class not specified',
      title: item.intervention_type,
      description: item.description,
      dueDate: item.follow_up_date,
      status: statusMap[item.status] || 'planned',
      outcome: item.outcome || '',
      createdAt: item.created_at
    }));
    console.log(
      'Student support plans retrieved:',
      serverStudentInterventions
    );
    render();
  } catch (error) {
    console.error('Student support plan loading error:', error);

    toast(
      error.message || 'Unable to load support plans.',
      'error'
    );
  }
}

async function requestFacultyAvailability(payload) {
  const csrfToken = await getCurriculumCsrfToken();
  const response = await fetch(
    '../backend/public/curriculum.php',
    {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrfToken
      },
      body: JSON.stringify(payload)
    }
  );
  const result = await response.json();
  if (!response.ok || !result.success) {
    throw new Error(
      result.message || 'Unable to process consultation availability.'
    );
  }
  return result.data || [];
}

async function loadServerAppointments() {
  if (!['teacher', 'student'].includes(role)) return;

  try {
    const records = await requestFacultyAvailability({
      action: 'get-appointments'
    });

    const formatDateTime = value => {
      const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Manila',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23'
      }).formatToParts(new Date(value));

      const get = type =>
        parts.find(part => part.type === type)?.value;

      return {
        date: `${get('year')}-${get('month')}-${get('day')}`,
        time: `${get('hour')}:${get('minute')}`
      };
    };

serverAppointments = records.map(record => {
        const schedule = formatDateTime(
        record.appointment_date
      );
      return {
        id: record.id,
        studentId: record.student_id,
        teacherId: record.teacher_id,
        classId: record.class_id,

        course: record.classes?.subjects?.subject_code || '',
        courseName: record.classes?.subjects?.subject_name || '',
        studentName: [
          record.students?.first_name,
          record.students?.middle_name,
          record.students?.last_name
        ].filter(Boolean).join(' '),
        teacherName: record.users?.full_name || '',
        date: schedule.date,
        time: schedule.time,

        purpose: record.reason || '',
        reason: record.reason || '',
        notes: record.notes || '',
        mode: record.mode || 'On campus',
        recommendation: record.recommendation || '',

        status: record.status === 'approved'
          ? 'confirmed'
          : record.status,
        initiatedBy: record.requested_by
  ? (
      record.requested_by === record.teacher_id
        ? 'teacher'
        : 'student'
    )
  : null,
        createdAt: record.created_at,
        updatedAt: record.updated_at,
        proposedSchedule: record.proposed_date
          ? {
              ...formatDateTime(record.proposed_date),
              reason: record.proposal_reason || '',
              initiatedBy: record.proposed_by
                ? (
                    record.proposed_by === record.teacher_id
                      ? 'teacher'
                      : 'student'
                  )
                : null,
              status: 'pending'
            }
          : undefined
      };
    });

console.log(
  'Appointments retrieved from Supabase:',
  serverAppointments
);
    render();
  } catch (error) {
    console.error(
      'Appointments loading error:',
      error
    );
    toast(error.message, 'error');
  }
}

async function loadServerFacultyAvailability() {
  if (role !== 'teacher') return;
  try {
    const records = await requestFacultyAvailability({
      action: 'get-faculty-availability'
    });

    model.availability = {
      teacherId: serverAccount.id,
      days: records.map(record => Number(record.day_of_week)),
      start: records.length
        ? records[0].start_time.slice(0, 5)
        : '',
      end: records.length
        ? records[0].end_time.slice(0, 5)
        : '',
      slotMinutes: 30
    };
    console.log(
      'Faculty availability retrieved from Supabase:',
      records
    );
    render();
  } catch (error) {
    console.error(
      'Faculty availability loading error:',
      error
    );
    toast(error.message, 'error');
  }
}

async function loadServerFacultyInterventions() {
  if (role !== 'teacher') return;
  try {
    const csrfToken = await getCurriculumCsrfToken();
    const response = await fetch(
      '../backend/public/curriculum.php',
      {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken
        },
        body: JSON.stringify({
          action: 'get-faculty-interventions'
        })
      }
    );
    const result = await response.json();
    if (!response.ok || !result.success) {
      throw new Error(
        result.message || 'Unable to retrieve support plans.'
      );
    }
    const statusMap = {
      open: 'planned',
      in_progress: 'in-progress',
      resolved: 'completed',
      closed: 'completed'
    };

    serverFacultyInterventions = (result.data || []).map(item => ({
      id: item.id,
      studentId: item.student_id,
      classId: item.class_id,
      studentName: [
        item.students?.first_name,
        item.students?.middle_name,
        item.students?.last_name
      ].filter(Boolean).join(' '),
      course: item.classes?.subjects?.subject_code ||
              'Class not specified',
      title: item.intervention_type,
      description: item.description,
      dueDate: item.follow_up_date,
      status: statusMap[item.status] || 'planned',
      outcome: item.outcome || '',
      createdAt: item.created_at
    }));

    console.log(
      'Faculty support plans retrieved:',
      serverFacultyInterventions
    );
    render();
  } catch (error) {
    console.error('Support plan loading error:', error);
    toast(
      error.message || 'Unable to load support plans.',
      'error'
    );
  }
}

async function loadServerFacultyGradebook() {
  if (role !== 'teacher') return;
  try {
    const csrfToken = await getCurriculumCsrfToken();
    const response = await fetch(
      '../backend/public/curriculum.php',
      {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken
        },
        body: JSON.stringify({
          action: 'get-faculty-gradebook'
        })
      }
    );

    const result = await response.json();
    if (!response.ok || !result.success) {
      throw new Error(
        result.message || 'Unable to retrieve faculty gradebook.'
      );
    }

    const enrollments = result.data.enrollments || [];
    const assessments = result.data.assessments || [];
    const grades = result.data.grades || [];
    const enrollmentCache = {};
    const assessmentCache = {};
    const gradeCache = {};
    const enrollmentCounts = {};
    const uniqueStudents = new Set();

    // Initialize assigned classes.
    serverFacultyClasses.forEach(classRecord => {
      enrollmentCache[classRecord.id] = [];
      assessmentCache[classRecord.id] = [];
      gradeCache[classRecord.id] = [];
      enrollmentCounts[classRecord.id] = 0;
    });

    // Group enrollments by class.
    enrollments.forEach(enrollment => {
      const classId = enrollment.class_id;
      if (!enrollmentCache[classId]) return;
      enrollmentCache[classId].push(enrollment);
      enrollmentCounts[classId]++;
      uniqueStudents.add(enrollment.student_id);
    });

    // Group assessments by class.
    assessments.forEach(assessment => {
      const classId = assessment.class_id;
      if (!assessmentCache[classId]) return;
      assessmentCache[classId].push(assessment);
    });

    // Group grades by class.
    grades.forEach(grade => {
      const classId = grade.enrollments?.class_id;
      if (!gradeCache[classId]) return;
      gradeCache[classId].push(grade);
    });

    // Update shared caches.
    serverEnrollmentsByClass = enrollmentCache;
    serverAssessmentsByClass = assessmentCache;
    serverGradesByClass = gradeCache;
    serverClassEnrollmentCounts = enrollmentCounts;
    serverUniqueStudentsMonitored = uniqueStudents.size;

    // Identify a valid assigned class.
    const selectedClass = serverFacultyClasses.find(
      classRecord => classRecord.id === params.classId
    ) || serverFacultyClasses[0];

    const classId = selectedClass?.id;
    // Synchronize the selected class.
    if (classId) {
      params.classId = classId;
      model.settings.classId = classId;
    }

// Retrieve assessments from the selected class cache.
serverClassAssessments =
  serverAssessmentsByClass[classId] || [];

// Retrieve grades from the selected class cache.
serverClassGrades =
  serverGradesByClass[classId] || [];
    console.log('Faculty gradebook loaded successfully:', {
      classes: serverFacultyClasses.length,
      enrollments: enrollments.length,
      assessments: assessments.length,
      grades: grades.length
    });
    // Render only once after loading all records.
    render();
  } catch (error) {
    console.error('Faculty gradebook loading error:', error);
    toast(
      error.message || 'Unable to load faculty gradebook.',
      'error'
    );
  }
}

async function loadAllServerClassGrades() {
  if (role !== 'teacher') return;
  const selectedClassId =
    params.classId || serverFacultyClasses[0]?.id;
  for (const classRecord of serverFacultyClasses) {
    await loadServerClassGrades(classRecord.id);
  }
  if (selectedClassId) {
    serverClassGrades = serverGradesByClass[selectedClassId] || [];
    serverClassAssessments = serverAssessmentsByClass[selectedClassId] || [];
  }
  render();
}

async function loadServerClassAssessments(classId) {
  if (role !== 'teacher' || !classId) return;
  try {
    const csrfToken = await getCurriculumCsrfToken();
    const response = await fetch(
      '../backend/public/curriculum.php',
      {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken
        },
        body: JSON.stringify({
          action: 'get-class-assessments',
          class_id: classId
        })
      }
    );

    const result = await response.json();
    if (!response.ok || !result.success) {
      throw new Error(
        result.message || 'Unable to retrieve class assessments.'
      );
    }

    serverClassAssessments = result.data || [];
    serverAssessmentsByClass[classId] = serverClassAssessments;
    console.log(
      'Class assessments retrieved from Supabase:',
      serverClassAssessments
    );
    render();
  } catch (error) {
    console.error('Class assessments loading error:', error);
    serverClassAssessments = [];
    toast(
      'Unable to load the class assessment structure.',
      'error'
    );
  }
}

async function loadServerClassEnrollmentCounts() {
  if (role !== 'teacher') return;
  try {
    // Generate CSRF token
    const csrfResponse = await fetch(
      '../backend/public/auth.php?action=csrf',
      { credentials: 'same-origin' }
    );
    const csrfResult = await csrfResponse.json();
    if (!csrfResponse.ok || !csrfResult.success) {
      throw new Error('Unable to generate CSRF token.');
    }
    const token = csrfResult.data.csrf_token;
    const counts = {};
    const uniqueStudentIds = new Set();
    const enrollmentsByClass = {};

    // Retrieve students for every assigned class
    for (const assignedClass of serverFacultyClasses) {
      const response = await fetch(
        '../backend/public/curriculum.php?action=get-class-enrollments',
        {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRF-Token': token
          },
          body: JSON.stringify({
            action: 'get-class-enrollments',
            class_id: assignedClass.id
          })
        }
      );

      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(
          result.message ||
          `Unable to retrieve students for ${assignedClass.section}.`
        );
      }

      const enrollments = result.data || [];
      // Store enrollment records for this class
      enrollmentsByClass[assignedClass.id] = enrollments;
      // Store enrollment count
      counts[assignedClass.id] = enrollments.length;
      // Count unique students
      enrollments.forEach(enrollment => {
        const studentId =
          enrollment.students?.id || enrollment.student_id;
        if (studentId) {
          uniqueStudentIds.add(studentId);
        }
      });
    }

    serverEnrollmentsByClass = enrollmentsByClass;
    serverClassEnrollmentCounts = counts;
    serverUniqueStudentsMonitored = uniqueStudentIds.size;

    console.log(
      'Enrollment counts by class:',
      serverClassEnrollmentCounts
    );
    console.log(
      'Enrolled students by class:',
      serverEnrollmentsByClass
    );
    render();
  } catch (error) {
    console.error('Enrollment count loading error:', error);
    toast(
      error.message || 'Unable to load enrollment counts.',
      'error'
    );
  }
}

const fullName = person => [person?.first, person?.middle, person?.last].filter(Boolean).join(' ') || person?.name || 'Unknown';
const activeClass = () => model.classes.find(c => c.id === params.classId) || model.classes[0];
const activeFacultyClass = () => serverFacultyClasses.find(c => c.id === params.facultyClassId) || serverFacultyClasses[0] || null;
const facultyStudents = () => serverClassEnrollments.map(enrollment => {
  const student = enrollment.students || {};
    return {
      id: student.id || enrollment.student_id,
      enrollmentId: enrollment.id,
      studentNo: student.student_number || '',
      first: student.first_name || '',
      middle: student.middle_name || '',
      last: student.last_name || '',
      program: student.program || '',
      yearLevel: student.year_level || ''
    };
  });

function studentsForClass(classId) {
  const enrollments = serverEnrollmentsByClass[classId] || [];
  return enrollments.map(enrollment => {
    const student = enrollment.students || {};
    return {
      id: student.id || enrollment.student_id,
      enrollmentId: enrollment.id,
      studentNo: student.student_number || '',
      first: student.first_name || '',
      middle: student.middle_name || '',
      last: student.last_name || '',
      program: student.program || '',
      yearLevel: student.year_level || ''
    };
  }).sort((a, b) =>
    a.last.localeCompare(b.last) ||
    a.first.localeCompare(b.first) ||
    a.studentNo.localeCompare(b.studentNo)
  );
}

function serverStudentSubjectResult(enrollmentId, classId) {
  const assessments = (serverStudentAssessments || []).filter(assessment => assessment.class_id === classId);
  const grades = (serverStudentGrades || []).filter(grade => grade.enrollment_id === enrollmentId);
  const totalWeight = assessments.reduce((sum, assessment) => sum + Number(assessment.weight),0);
  const scores = assessments.map(assessment => {
    const savedGrade = grades.find(
      grade => grade.assessment_id === assessment.id
    );
    return {
  id: assessment.id,
  name: assessment.assessment_name,
  weight: Number(assessment.weight),
  score:
    savedGrade?.score != null &&
    Number(savedGrade.maximum_score) > 0
      ? Number(savedGrade.score) /
        Number(savedGrade.maximum_score) * 100
      : null
};
  });

  const isComplete =
    assessments.length > 0 &&
    Math.abs(totalWeight - 100) < 0.0001 &&
    scores.every(item =>
      item.score !== null &&
      item.score !== '' &&
      Number.isFinite(Number(item.score)) &&
      Number(item.score) >= 0 &&
      Number(item.score) <= 100
    );

  const percent = isComplete
    ? scores.reduce(
        (sum, item) =>
          sum + Number(item.score) * item.weight / 100,
        0
      )
    : null;

  const grade = percent !== null
    ? gradeOfPercent(percent)
    : null;

  return {
    enrollmentId,
    classId,
    assessments: scores,
    totalWeight,
    percent,
    grade,
    standing: standingFor(percent),
    isComplete
  };
}

function serverClassRows(classId) {
  const assessments = serverAssessmentsByClass[classId] || [];
  const grades = serverGradesByClass[classId] || [];
  const totalWeight = assessments.reduce((sum, assessment) =>sum + Number(assessment.weight),0);
  return studentsForClass(classId).map(student => {
    const scores = assessments.map(assessment => {
      const savedGrade = grades.find(g =>
        g.enrollment_id === student.enrollmentId &&
        g.assessment_id === assessment.id
      );
      return {
        score: savedGrade?.score ?? null,
        weight: Number(assessment.weight)
      };
    });

    const isComplete =
      assessments.length > 0 &&
      Math.abs(totalWeight - 100) < 0.0001 &&
      scores.every(item =>
        item.score !== null &&
        item.score !== '' &&
        Number.isFinite(Number(item.score)) &&
        Number(item.score) >= 0 &&
        Number(item.score) <= 100
      );

    const percent = isComplete
      ? scores.reduce(
          (sum, item) =>
            sum + Number(item.score) * item.weight / 100,
          0
        )
      : null;

    const grade = percent !== null
      ? gradeOfPercent(percent)
      : null;

    return {
      student,
      percent,
      grade,
      standing: standingFor(percent)
    };
  });
}

function serverClassStatistics(classId) {
  const rows = serverClassRows(classId);
  return {
    rows,
    studentCount: rows.length,
    gradedCount: rows.filter(
      row => row.percent !== null
    ).length,
    average: averagePercent(rows),
    attention: rows.filter(row =>
      ['risk', 'failed'].includes(row.standing)
    ).length
  };
}

function allFacultyStudents() {
  const students = new Map();
  serverFacultyClasses.forEach(classRecord => {
    studentsForClass(classRecord.id).forEach(student => {
      if (student.id && !students.has(student.id)) {
        students.set(student.id, student);
      }
    });
  });

  return [...students.values()].sort((a, b) =>
    a.last.localeCompare(b.last) ||
    a.first.localeCompare(b.first) ||
    a.studentNo.localeCompare(b.studentNo)
  );
}

function classesForStudent(studentId) {
  return serverFacultyClasses.filter(classRecord =>
    studentsForClass(classRecord.id).some(
      student => student.id === studentId
    )
  );
}

async function respondToServerAppointment(id, decision) {
  try {
    await requestFacultyAvailability({
      action: 'respond-to-appointment',
      appointment_id: id,
      decision: decision
    });

    await loadServerAppointments();
    toast(
      decision === 'approve'
        ? 'Appointment accepted successfully.'
        : 'Appointment declined successfully.'
    );
    render();
  } catch (error) {
    console.error('Appointment response error:', error);
    toast(
      error.message || 'Unable to respond to appointment.',
      'error'
    );
  }
}

function updateAppointmentSubjects() {
  const personSelect = document.querySelector(
    '#appointmentForm select[name="otherId"]'
  );

  const subjectSelect = document.querySelector(
    '#appointmentForm select[name="course"]'
  );

  if (!personSelect || !subjectSelect) return;

  if (isStudent()) {
    subjectSelect.innerHTML = studentAppointmentClasses()
      .filter(e => e.classes.teacher_id === personSelect.value)
      .map(e => {
        const c = e.classes;

        return `<option value="${esc(c.id)}">
          ${esc(c.subjects.subject_code)} ·
          ${esc(c.subjects.subject_name)}
        </option>`;
      }).join('');

  } else if (isTeacher()) {
    subjectSelect.innerHTML = classesForStudent(personSelect.value)
      .map(c => {
        const code =
          c.subjects?.subject_code ||
          c.subject_code ||
          c.code;

        return `<option value="${esc(c.id)}">
          ${esc(code)} · ${esc(c.section)}
        </option>`;
      }).join('');
  }

  if (!subjectSelect.options.length) {
    subjectSelect.innerHTML =
      '<option value="">No available subjects</option>';
  }
}

document.addEventListener('change', event => {
  if (event.target.matches(
    '#appointmentForm select[name="otherId"]'
  )) {
    updateAppointmentSubjects();
  }
});

document.addEventListener('change', event => {
  if (!event.target.matches(
    '#interventionForm select[name="studentId"]'
  )) return;
  const studentId = event.target.value;
  const subjectSelect = document.querySelector(
    '#interventionForm select[name="course"]'
  );

  if (!subjectSelect) return;
  subjectSelect.innerHTML = classesForStudent(studentId)
    .map(c => {
      const code =
        c.subjects?.subject_code ||
        c.subject_code ||
        c.code;
      return `<option value="${esc(code)}">${esc(code)} · ${esc(c.section)}</option>`;
    }).join('');
});

const facultyAssessments = () =>
  serverClassAssessments.map(assessment => ({
    id: assessment.id,
    name: assessment.assessment_name,
    category: assessment.category,
    weight: Number(assessment.weight)
  }));

const facultyGradeFor = (enrollmentId, assessmentId) =>
  serverClassGrades.find(grade =>
    grade.enrollment_id === enrollmentId &&
    grade.assessment_id === assessmentId
  ) || null;

  let curriculumCsrfToken = null;

async function getCurriculumCsrfToken() {
  if (curriculumCsrfToken) {
    return curriculumCsrfToken;
  }
  const response = await fetch(
    '../backend/public/auth.php?action=csrf',
    {
      credentials: 'same-origin'
    }
  );
  const result = await response.json();
  if (!response.ok || !result.success || !result.data?.csrf_token) {
    throw new Error('Unable to obtain CSRF token.');
  }
  curriculumCsrfToken = result.data.csrf_token;
  return curriculumCsrfToken;
}


async function loadServerNotifications() {
  if (!serverAccount?.id) return;

  try {
    const csrfToken = await getCurriculumCsrfToken();

    const response = await fetch(
      '../backend/public/curriculum.php',
      {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken
        },
        body: JSON.stringify({
          action: 'get-notifications'
        })
      }
    );

    const result = await response.json();

    if (!response.ok || !result.success) {
      throw new Error(
        result.message || 'Unable to load notifications.'
      );
    }

    serverNotifications = (result.data || []).map(item => ({
      id: item.id,
      title: item.title,
      message: item.message,
      read: item.is_read,
      createdAt: item.created_at,
      category: item.category || 'general'  ,
      level: 'info',
      related: ''
    }));

    render();

    console.log(
      'Server notifications loaded:',
      serverNotifications
    );

  } catch (error) {
    console.error('Notification loading error:', error);
    toast(error.message || 'Unable to load notifications.', 'error');
  }
}

async function markNotificationAsRead(notificationId) {
  if (!serverAccount?.id) {
    const notification = myNotifications().find(
      n => n.id === notificationId
    );

    if (notification) {
      notification.read = true;
      persist();
      render();
    }

    return;
  }

  try {
    const csrfToken = await getCurriculumCsrfToken();

    const response = await fetch(
      '../backend/public/curriculum.php',
      {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken
        },
        body: JSON.stringify({
          action: 'mark-notification-read',
          notification_id: notificationId
        })
      }
    );

    const result = await response.json();

    if (!response.ok || !result.success) {
      throw new Error(
        result.message || 'Failed to mark notification as read.'
      );
    }

    await loadServerNotifications();

  } catch (error) {
    console.error('Mark notification error:', error);
    toast(error.message, 'error');
  }
}

async function markAllNotificationsAsRead() {
  if (!serverAccount?.id) {
    myNotifications().forEach(n => {
      n.read = true;
    });

    persist('All notifications marked as read');
    render();
    return;
  }

  try {
    const csrfToken = await getCurriculumCsrfToken();

    const response = await fetch(
      '../backend/public/curriculum.php',
      {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken
        },
        body: JSON.stringify({
          action: 'mark-all-notifications-read'
        })
      }
    );

    const result = await response.json();

    if (!response.ok || !result.success) {
      throw new Error(
        result.message || 'Failed to mark all notifications as read.'
      );
    }

    await loadServerNotifications();

    toast('All notifications marked as read');

  } catch (error) {
    console.error('Mark all notifications error:', error);
    toast(error.message, 'error');
  }
}

async function saveServerClassGrade(input) {
  const classId = input.dataset.classId;
  const enrollmentId = input.dataset.enrollmentId;
  const assessmentId = input.dataset.assessmentId;
  const gradeId = input.dataset.gradeId || '';
  const score = input.value;

  if (!enrollmentId || !assessmentId) {
    toast('Missing enrollment or assessment information.', 'error');
    return;
  }

  if (
    score === '' ||
    !Number.isFinite(Number(score)) ||
    Number(score) < 0 ||
    Number(score) > 100
  ) {
    toast('Enter a score between 0 and 100.', 'error');
    return;
  }

  try {
    const csrfToken = await getCurriculumCsrfToken();

    const response = await fetch(
      '../backend/public/curriculum.php',
      {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken
        },
        body: JSON.stringify({
          action: 'save-class-grade',
          enrollment_id: enrollmentId,
          assessment_id: assessmentId,
          grade_id: gradeId,
          score: Number(score),
          maximum_score: 100,
          remarks: ''
        })
      }
    );

    const result = await response.json();
    if (!response.ok || !result.success) {
      throw new Error(result.message || 'Unable to save grade.');
    }

    const savedGrade = Array.isArray(result.data)
      ? result.data[0]
      : result.data;
    if (savedGrade?.id) {
      input.dataset.gradeId = savedGrade.id;
    }

    // Update the existing server-side grade cache.
    // Synchronize the saved grade with the correct class.
if (savedGrade?.id && classId) {
  const classGrades = serverGradesByClass[classId] || [];
  const index = classGrades.findIndex(grade =>
    grade.id === savedGrade.id ||
    (
      grade.enrollment_id === enrollmentId &&
      grade.assessment_id === assessmentId
    )
  );

  const updatedGrade = {
    ...(index >= 0 ? classGrades[index] : {}),
    ...savedGrade,
    enrollment_id: enrollmentId,
    assessment_id: assessmentId,
    score: Number(score),
    maximum_score: 100
  };

  if (index >= 0) {
    classGrades[index] = updatedGrade;
  } else {
    classGrades.push(updatedGrade);
  }

  // Update the shared academic records.
  serverGradesByClass[classId] = classGrades;
  // Update the currently displayed class record.
  if (params.classId === classId) {
    serverClassGrades = classGrades;
  }
}
// Recalculate and refresh the interface.
render();
toast('Grade saved successfully.', 'success');
  } catch (error) {
    console.error('Grade saving error:', error);
    toast(error.message || 'Unable to save grade.', 'error');
  }
}

const studentById = id => {
  if (role === 'teacher') {
    return allFacultyStudents().find(s => s.id === id);
  }
  return model.students.find(s => s.id === id);
};
const classById = id => model.classes.find(c => c.id === id);
const isStudent = () => role === 'student';
const isTeacher = () => role === 'teacher';
const studentName = id => fullName(studentById(id));
const assessmentLabel = item => item.name || item.category || 'Assessment';
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

function toast(message, kind) {toastEl.textContent = message;toastEl.className = `toast show${kind ? ` ${kind}` : ''}`;clearTimeout(toastTimer);toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2800);}
function persist(successMessage) { const ok = store.save(); if (successMessage) toast(successMessage, ok ? 'success' : 'warning'); return ok; }
function addActivity(text) { model.activity.unshift({ id: makeId('ACT'), text, createdAt: new Date().toISOString() }); model.activity = model.activity.slice(0, 60); }
function makeId(prefix) { return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`; }

function addNotification(recipientId, title, message, category, level, related) {
  model.notifications.unshift({
    id: makeId('NT'),
    recipientId,
    title,
    message,
    category,
    level: level || 'info',
    related: related || '',
    createdAt: new Date().toISOString(),
    read: false
  });

  model.notifications = model.notifications.slice(0, 120);
}

function myNotifications() {
  if (serverAccount?.id) {
    return serverNotifications;
  }

  return model.notifications.filter(
    n => n.recipientId === userId
  );
}


function unreadCount() { return myNotifications().filter(n => !n.read).length; }

function myAppointments() {
  if (role === 'teacher') {
    return serverAppointments.filter(
      appointment =>
        appointment.teacherId === serverAccount?.id
    );
  }
if (serverAccount?.role === 'student') {    return serverAppointments.filter(
      appointment =>
        appointment.studentId === serverStudentProfile?.id
    );
  }
  return [];
}

function notifyAppointment(appointment, title, message) {
  addNotification(appointment.studentId, title, message, 'appointment', 'info', appointment.course);
  addNotification(appointment.teacherId, title, message, 'appointment', 'info', appointment.course);
}

function percentForParts(parts) {
  if (!Array.isArray(parts) || !parts.length) return null;
  let weightTotal = 0;
  let weightedScore = 0;
  for (const part of parts) {
    if (!Array.isArray(part) || part.length < 3 || part[2] === null || part[2] === undefined || part[2] === '') return null;
    const weight = Number(part[1]);
    const score = Number(part[2]);
    if (!Number.isFinite(weight) || weight < 0 || !Number.isFinite(score) || score < 0 || score > 100) return null;
    weightTotal += weight;
    weightedScore += weight * score / 100;
  }
  if (Math.round(weightTotal * 10) / 10 !== 100) return null;
  return Math.round(weightedScore * 10) / 10;
}

function percentFor(classRecord, studentId) {
  const grades = classRecord.grades?.[studentId] || [];
  if (!Array.isArray(classRecord.assessments) || !classRecord.assessments.length) return null;
  const parts = classRecord.assessments.map((assessment, index) => [assessmentLabel(assessment), assessment.weight, grades[index]]);
  return percentForParts(parts);
}

function gradeOfPercent(percent) {
  if (percent === null || !Number.isFinite(percent)) return null;
  const row = scale.find(entry => percent >= entry[0]);
  return { percent, roundedPercent: Math.round(percent), gradePoint: row ? row[1] : 5, description: row ? row[2] : 'Failure' };
}

function standingFor(percent) {
  if (percent === null || !Number.isFinite(percent)) {
    return 'incomplete';
  }

  if (percent < 75) {
    return 'failed';
  }

  const result = gradeOfPercent(percent);

  if (result.gradePoint >= 3.00) {
    return 'risk';
  }

  return 'satisfactory';
}

function statusMeta(status) {
  return ({ satisfactory: ['Satisfactory', 'success'], passed: ['Passed', 'success'], risk: ['At risk', 'warning'], failed: ['Failing', 'error'], incomplete: ['Incomplete', 'neutral'], missing: ['Missing', 'neutral'], pending: ['Pending', 'info'], confirmed: ['Confirmed', 'success'], declined: ['Declined', 'error'], completed: ['Completed', 'success'], cancelled: ['Cancelled', 'neutral'], 'in-progress': ['In progress', 'info'], planned: ['Planned', 'neutral'], remaining: ['Remaining', 'neutral'] })[status] || [status, 'neutral'];
}

function pill(status, extraClass) { const [label, color] = statusMeta(status); return `<span class="pill ${color} ${extraClass || ''}">${esc(label)}</span>`; }
function syncStudentRecord(classRecord, studentId) {
  const student = studentById(studentId);
  if (!student || studentId !== currentStudent().id) return;
  const currentSemester = student.semesters?.find(s => s.current) || student.semesters?.[0];
  if (!currentSemester) return;
  let subject = currentSemester.subjects.find(s => s.code === classRecord.code);
  if (!subject) {
    subject = { code: classRecord.code, title: classRecord.title, units: classRecord.units, instructor: classRecord.teacherName, abs: 0, parts: [] };
    currentSemester.subjects.push(subject);
  }
  subject.title = classRecord.title;
  subject.instructor = classRecord.teacherName;
  subject.parts = classRecord.assessments.map((assessment, index) => [assessmentLabel(assessment), Number(assessment.weight), classRecord.grades[studentId]?.[index] ?? null]);
  subject.remarks = 'Grades are synchronized with the faculty class record.';
}

function checkGradeTransition(classRecord, studentId, oldStanding, shouldPersist = true) {
  const student = studentById(studentId);
  const percent = percentFor(classRecord, studentId);
  const nextStanding = standingFor(percent);
  const key = `${studentId}|${classRecord.code}`;
  const previous = oldStanding ?? model.gradeStates[key] ?? 'incomplete';
  model.gradeStates[key] = nextStanding;
  if (nextStanding !== previous && (nextStanding === 'risk' || nextStanding === 'failed')) {
    const label = nextStanding === 'failed' ? 'failing' : 'at-risk';
    const detail = `${student ? fullName(student) : 'A student'} has a current percentage of ${percent?.toFixed(1)}% (grade point ${gradeOfPercent(percent)?.gradePoint.toFixed(2)}) in ${classRecord.code} and is now in ${label} standing. Review the class record and consider scheduling an advising consultation.`;
    addNotification(studentId, `${nextStanding === 'failed' ? 'Failing' : 'At-risk'} standing alert · ${classRecord.code}`, `Your current percentage in ${classRecord.code} is ${percent?.toFixed(1)}%. ${nextStanding === 'failed' ? 'This is below the passing threshold.' : 'This is at the lowest passing grade point.'} Please request an advising appointment to discuss academic support.`, 'academic', nextStanding === 'failed' ? 'error' : 'warning', classRecord.code);
    addNotification(classRecord.teacherId, `Student requiring attention · ${classRecord.code}`, detail, 'academic', nextStanding === 'failed' ? 'error' : 'warning', classRecord.code);
    addActivity(`${student ? fullName(student) : 'A student'} moved to ${label} standing in ${classRecord.code}`);
  } else if ((previous === 'risk' || previous === 'failed') && nextStanding === 'satisfactory') {
    addNotification(studentId, `Academic standing updated · ${classRecord.code}`, `Your current percentage in ${classRecord.code} is ${percent?.toFixed(1)}%. Your standing is now satisfactory.`, 'academic', 'success', classRecord.code);
    addNotification(classRecord.teacherId, `Student standing improved · ${classRecord.code}`, `${student ? fullName(student) : 'A student'} now has a satisfactory standing in ${classRecord.code}.`, 'academic', 'success', classRecord.code);
    addActivity(`${student ? fullName(student) : 'A student'} returned to satisfactory standing in ${classRecord.code}`);
  }
  syncStudentRecord(classRecord, studentId);
  if (shouldPersist) persist();
}

function classRows(classRecord) {
  return model.students
    .filter(student =>
      Object.prototype.hasOwnProperty.call(
        classRecord.grades,
        student.id
      )
    )
    .map(student => {
      const percent = percentFor(classRecord, student.id);
      const grade = gradeOfPercent(percent);

      return {
        student,
        percent,
        grade,
        standing: standingFor(percent)
      };
    });
}

function averagePercent(rows) { const graded = rows.filter(row => row.percent !== null); return graded.length ? graded.reduce((sum, row) => sum + row.percent, 0) / graded.length : null; }
function standingsByStudent(classRecord) { return Object.keys(classRecord.grades).reduce((acc, id) => { acc[id] = standingFor(percentFor(classRecord, id)); return acc; }, {}); }

function myStudentSemesters() {
  const semesters = new Map();
  const enrollments = (serverStudentEnrollments || [])
    .filter(enrollment =>
      enrollment.classes &&
      enrollment.classes.subjects
    );
  enrollments.forEach(enrollment => {
    const classInfo = enrollment.classes;
    const subject = classInfo.subjects;
    const semester = classInfo.semester || 'Not specified';
    const academicYear = classInfo.academic_year || 'Not specified';
    const semesterId = `${academicYear}-${semester}`;

    if (!semesters.has(semesterId)) {
      semesters.set(semesterId, {
        id: semesterId,
        label: `${semester} · AY ${academicYear}`,
        short: `${semester} · ${academicYear}`,
current:
  academicYear === '2026-2027' &&
  semester === '1st Semester',        academicYear,
        semester,
        subjects: []
      });

    }
    const result = serverStudentSubjectResult(
      enrollment.id,
      enrollment.class_id
    );
    semesters.get(semesterId).subjects.push({
      id: subject.id,
      classId: enrollment.class_id,
      enrollmentId: enrollment.id,
      code: subject.subject_code,
      title: subject.subject_name,
      units: Number(subject.units || 0),
      instructor: classInfo.instructor_name,
      sched: classInfo.schedule,
      room: classInfo.room,
      parts: result.assessments.map(assessment => [
        assessment.name,
        assessment.weight,
        assessment.score
      ]),
      percent: result.percent,
      grade: result.grade,
      standing: result.standing,
      isComplete: result.isComplete
    });
  });
return Array.from(semesters.values()).sort((a, b) =>
  a.academicYear.localeCompare(b.academicYear) ||
  (
    ['1st Semester', '2nd Semester', 'Summer']
      .indexOf(a.semester)
    -
    ['1st Semester', '2nd Semester', 'Summer']
      .indexOf(b.semester)
  )
);}

function semesterStats(semester) {
  const rows = (semester?.subjects || []).map(subject => ({
    ...subject,
    ...(subject.grade || {})
  }));

  const completed = rows.filter(row =>
    row.isComplete &&
    row.gradePoint != null &&
    Number.isFinite(Number(row.gradePoint))
  );

  const units = completed.reduce(
    (sum, row) => sum + Number(row.units),
    0
  );

  const points = completed.reduce(
    (sum, row) =>
      sum + Number(row.units) * Number(row.gradePoint),
    0
  );

  return {
    rows,
    units,

    gpa: units ? points / units : 0,

    passed: completed.filter(
      row => Number(row.gradePoint) <= 3
    ).length,

    risk: completed.filter(
      row => ['risk', 'failed'].includes(row.standing)
    ).length,

    earned: completed.filter(
      row => Number(row.gradePoint) <= 3
    ).reduce(
      (sum, row) => sum + Number(row.units),
      0
    )
  };
}

function cumulativeStats() {
  let units = 0;
  let points = 0;

  const passedSubjects = new Map();

  myStudentSemesters().forEach(semester => {
    const stats = semesterStats(semester);

    units += stats.units;
    points += stats.gpa * stats.units;
  });

  serverStudentEnrollments.forEach(enrollment => {
    if (!['enrolled', 'completed'].includes(enrollment.status)) {
      return;
    }

    const subject = enrollment.classes?.subjects;

    if (!subject?.id) return;

    const result = serverStudentSubjectResult(
      enrollment.id,
      enrollment.class_id
    );

    const gradePoint = result.grade?.gradePoint;

    if (
      result.isComplete &&
      gradePoint != null &&
      Number.isFinite(Number(gradePoint)) &&
      Number(gradePoint) <= 3.00
    ) {
      passedSubjects.set(
        subject.id,
        Number(subject.units || 0)
      );
    }
  });

  const earned = [...passedSubjects.values()]
    .reduce((sum, value) => sum + value, 0);

  return {
    units,
    earned,
    gpa: units ? points / units : 0
  };
}

function currentSemester() {
  return myStudentSemesters().find(s =>
    s.academicYear === '2026-2027' &&
    s.semester === '1st Semester'
  ) || null;
}

function subjectStatus(row) {
  if (!row.isComplete) return 'incomplete';
  if (row.standing === 'failed') return 'failed';
  if (row.standing === 'risk') return 'risk';
  if (row.standing === 'satisfactory') return 'passed';
  return 'incomplete';
}

function upcomingAppointments() {
  return myAppointments().filter(a => ['pending', 'confirmed'].includes(a.status) && isFutureDateTime(a.date, a.time)).sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
}

function availabilityText() {
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const hours = model.availability;
  return `${hours.days.map(day => days[day]).join(', ')} · ${hours.start}–${hours.end}`;
}

function checkSlot(date, time, teacherId, excludeId) {
  const availability = model.availability;
  const dateValue = new Date(`${date}T00:00:00`);
  if (!date || Number.isNaN(dateValue.getTime())) throw new Error('Choose a valid appointment date.');
  const day = dateValue.getDay();
  if (!availability.days.includes(day)) throw new Error(`The faculty adviser is not available on ${dateValue.toLocaleDateString('en-PH', { weekday: 'long' })}. Consultation hours: ${availabilityText()}.`);
  if (!TIME_PATTERN.test(time)) throw new Error('Choose a valid appointment time.');
  const slot = Math.max(1, Number(availability.slotMinutes) || 30);
  const proposed = toMinutes(time);
  const start = toMinutes(availability.start), end = toMinutes(availability.end);
  if (proposed < start || proposed + slot > end) throw new Error(`Choose a ${slot}-minute time slot within the consultation hours of ${availability.start}–${availability.end}.`);
  if (proposed % slot !== start % slot) throw new Error(`Consultation times follow ${slot}-minute intervals beginning at ${availability.start}.`);
  const overlaps = serverAppointments.some(a => {
    if (a.id === excludeId || a.teacherId !== teacherId || a.date !== date || !['pending', 'confirmed'].includes(a.status)) return false;
    const existing = toMinutes(a.time);
    return proposed < existing + slot && existing < proposed + slot;
  });
  if (overlaps) throw new Error('The selected time conflicts with another appointment or pending request. Choose a different time slot.');
}

function appointmentStatusActions(appointment) {
  const proposal = appointment.proposedSchedule;
  const button = (cls, action, attr, label) => `<button type="button" class="${cls}" data-action="${action}" data-id="${appointment.id}" ${attr}>${label}</button>`;
  const primary = (action, attr, label) => button('btn btn-small', action, attr, label);
  const item = (action, attr, label, danger) => button(`menu-item${danger ? ' danger' : ''}`, action, attr, label);
  const status = value => `data-status="${value}"`;
  const reply = value => `data-response="${value}"`;
  let main = '';
  const more = [];
  if (
  ['pending', 'confirmed'].includes(appointment.status) &&
  proposal?.status === 'pending'
) {
  if (proposal.initiatedBy !== role) {
    main = primary(
      'reschedule-response',
      reply('accept'),
      'Accept proposed schedule'
    );
    more.push(
      item(
        'reschedule-response',
        reply('decline'),
        'Decline proposed schedule',
        true
      )
    );
  } else {
  main = '<small>Awaiting response</small>';
  more.push(
    item(
      'reschedule-response',
      reply('withdraw'),
      'Withdraw proposed schedule'
    )
  );
}
} 
  else if (appointment.status === 'pending') {
    if (isTeacher() && appointment.initiatedBy === 'student') { main = primary('appointment-status', status('confirmed'), 'Confirm appointment'); more.push(item('appointment-status', status('declined'), 'Decline appointment', true)); }
    else if (isStudent() && appointment.initiatedBy === 'teacher') { main = primary('appointment-status', status('confirmed'), 'Accept appointment'); more.push(item('appointment-status', status('declined'), 'Decline appointment', true)); }
    else more.push(item('appointment-status', status('cancelled'), 'Cancel request', true));
  } else if (appointment.status === 'confirmed') {

    if (isTeacher()) {
      const consultationStart = new Date(
        `${appointment.date}T${appointment.time}:00+08:00`
      ).getTime();

      const consultationEnd =
        consultationStart + (30 * 60 * 1000);

      const consultationHasEnded =
        Number.isFinite(consultationStart) &&
        Date.now() >= consultationEnd;

      if (consultationHasEnded) {
        main = primary(
          'appointment-status',
          status('completed'),
          'Mark as completed'
        );
      } else {
        main = `
          <button
            type="button"
            class="btn btn-small"
            disabled
            style="opacity: 0.5; cursor: not-allowed;"
            title="Available after the scheduled consultation ends."
          >
            Mark as completed
          </button>
        `;
      }
    }

    more.push(
      item(
        'appointment-status',
        status('cancelled'),
        'Cancel appointment',
        true
      )
    );
  }
  const menu = more.length ? `<details class="more-menu"><summary aria-label="More actions" title="More actions">&bull;&bull;&bull;</summary><div class="more-menu-panel" role="group" aria-label="More actions">${more.join('')}</div></details>` : '';
  return { main, menu };
}

function appointmentCard(appointment) {
  const otherName = isStudent()
  ? (appointment.teacherName || 'Assigned faculty')
  : (appointment.studentName || 'Student');
  const status = pill(appointment.status);
  const consultationStart = new Date(`${appointment.date}T${appointment.time}:00+08:00`).getTime();
  const consultationEnd = consultationStart + (30 * 60 * 1000);
  const consultationHasEnded = Date.now() >= consultationEnd;
  const teacherNotes = isTeacher() && appointment.status === 'confirmed' && consultationHasEnded ? `<form class="consultation-form" data-form="consultation" data-id="${appointment.id}"><label>Consultation notes<textarea name="notes" rows="2" placeholder="Record the key points discussed"></textarea></label><label>Recommended follow-up<textarea name="recommendation" rows="2" placeholder="Suggested academic support or next steps"></textarea></label><button class="btn btn-small" type="submit">Save notes and complete consultation</button></form>` : '';
  const savedNotes = appointment.status === 'completed' && (appointment.notes || appointment.recommendation) ? `<div class="consultation-summary"><b>Consultation record</b><p>${esc(appointment.notes || 'No consultation notes were recorded.')}</p>${appointment.recommendation ? `<small>Recommended follow-up: ${esc(appointment.recommendation)}</small>` : ''}</div>` : '';
  const proposal = appointment.proposedSchedule?.status === 'pending' ? `<div class="reschedule-proposal"><b>Proposed schedule change</b><p>${fmtDate(appointment.proposedSchedule.date)} · ${esc(appointment.proposedSchedule.time)}</p><p>${esc(appointment.proposedSchedule.reason || '')}</p>
<small>The original appointment remains scheduled for ${fmtDate(appointment.date)} at ${esc(appointment.time)} until this proposal is accepted.</small></div>` : '';
const canPropose =
  ['pending', 'confirmed'].includes(appointment.status) &&
  !appointment.proposedSchedule &&
  isFutureDateTime(appointment.date, appointment.time);
    const actions = appointmentStatusActions(appointment);
  const dateValue = new Date(`${appointment.date}T00:00:00`);
  return `<article class="appointment-row"><div class="date-block"><strong>${dateValue.getDate()}</strong><span>${dateValue.toLocaleDateString('en-PH', { month: 'short' })}</span></div><div class="appointment-main"><div class="row-between"><div><strong>Consultation with ${esc(otherName)}</strong><span class="table-sub">${fmtDate(appointment.date)} · ${esc(appointment.time)} · ${esc(appointment.course)} · ${appointment.mode === 'Online' ? 'Online' : esc(appointment.location || 'On campus')}</span></div><div class="appointment-status">${status}${actions.menu}</div></div><p class="appointment-reason">${esc(appointment.reason)}</p>${proposal}${savedNotes}${teacherNotes}${canPropose ? `<details class="reschedule-box"><summary>Propose a new schedule</summary><form class="reschedule-form" data-form="reschedule" data-id="${appointment.id}"><div class="form-grid"><label>New date<input type="date" name="date" min="${localDateString()}" value="${appointment.date}" required></label><label>New time<select name="time" required>${appointmentTimeOptions(appointment.time)}</select></label></div><label>
  Reason for rescheduling
  <textarea
    name="reason"
    rows="2"
    maxlength="1000"
    placeholder="Explain why you need a different schedule."
    required
  ></textarea>
</label>
<button class="btn btn-small btn-quiet" type="submit">
  Send proposed schedule
</button></form></details>` : ''}${actions.main ? `<div class="row-actions">${actions.main}</div>` : ''}</div></article>`;
}

function sectionHead(title, subtitle, actions) { return `<div class="section-heading"><div><h1 id="pageHeading">${title}</h1><p>${subtitle}</p></div>${actions || ''}</div>`; }
function statBlock(label, value, note, color, extra) {return `<article class="stat-block ${color || ''}"><div class="stat-top"><span>${label}</span></div><strong>${value}</strong><small>${note || ''}</small>${extra || ''}</article>`;}
function emptyState(title, body, action) { return `<div class="empty-state"><strong>${title}</strong><p>${body}</p>${action || ''}</div>`; }

function pageNav() {
  const pages = isStudent() ? studentPages : teacherPages;
  let lastGroup = '';
  const markup = pages.map(([key, label, group]) => {
    const heading = group && group !== lastGroup ? `<div class="nav-group-label">${group}</div>` : '';
    if (group) lastGroup = group;
    return `${heading}<button type="button" class="nav-item ${params.page === key ? 'active' : ''}" data-action="navigate" data-page="${key}" aria-label="${esc(label)}" title="${esc(label)}" ${params.page === key ? 'aria-current="page"' : ''}><span class="nav-icon" aria-hidden="true">${ic(icons[key])}</span><span>${label}</span>${key === 'Alerts' && unreadCount() ? `<em>${unreadCount()}</em>` : ''}</button>`;
  }).join('');
  document.getElementById('nav').innerHTML = markup;
  const person = currentUser();
  const name = isStudent() ? fullName(person) : `${person.first} ${person.last}`;
  document.getElementById('avatar').textContent = initials(name);
  const unread = document.getElementById('bellCount');
  unread.textContent = unreadCount();
  unread.hidden = unreadCount() === 0;
}

function setPage(page) {
  params.historicalClassId = null;
  const allowed = isStudent() ? studentPages.map(p => p[0]) : teacherPages.map(p => p[0]);
  params.page = allowed.includes(page) ? page : 'Dashboard';
  if (params.page !== 'Gradebook') pendingImport = null;
  params.search = '';
  closeSearchResults();
  const search = document.getElementById('globalSearch');
  if (search) search.value = '';
  params.selectedStudentId = null;
  render();
  document.querySelector('.main').scrollTop = 0;
  const heading = app.querySelector('h1');
  if (heading) { heading.setAttribute('tabindex', '-1'); heading.focus(); }
}

function studentDashboard() {
  const student = currentStudent();
  // Get actual student enrollments from Supabase.
  const enrollmentsLoaded = Array.isArray(serverStudentEnrollments);
  const enrollments = enrollmentsLoaded
    ? serverStudentEnrollments.filter(enrollment =>
        String(enrollment.status || '').toLowerCase() === 'enrolled' &&
        enrollment.classes &&
        enrollment.classes.subjects
      )
    : [];
// Calculate academic results using actual faculty grades.
const subjectResults = enrollments.map(enrollment =>
  serverStudentSubjectResult(
    enrollment.id,
    enrollment.class_id
  )
);

// Retrieve subjects with complete grading records.
const gradedSubjects = subjectResults.filter(
  result => result.isComplete && result.grade !== null
);

// Calculate cumulative units earned across all semesters.
const earnedUnits = cumulativeStats().earned;

// Count subjects requiring academic attention.
const attentionCount = subjectResults.filter(
  result => ['risk', 'failed'].includes(result.standing)
).length;

  // Get semester and academic year from actual enrollments.
  const semesterLabels = [...new Set(
    enrollments.map(enrollment => {
      const classInfo = enrollment.classes;
      return `${classInfo.semester || 'Semester not specified'} · AY ${classInfo.academic_year || 'Not specified'}`;
    })
  )];

  const semesterLabel = semesterLabels.length
    ? semesterLabels.join(', ')
    : enrollmentsLoaded ? 'No current enrollments' : 'Loading enrollments...';

  // Get actual class sections.
  const sectionLabels = [...new Set(
    enrollments.map(enrollment => enrollment.classes.section).filter(Boolean)
  )];

  const sectionDisplay = sectionLabels.length
    ? sectionLabels.join(', ')
    : student.section || 'No section assigned';

// Calculate the weighted GPA of available graded subjects.
let gradedUnits = 0;
let totalGradePoints = 0;

enrollments.forEach(enrollment => {
  const result = subjectResults.find(
    item => item.enrollmentId === enrollment.id
  );
  if (!result?.isComplete || !result.grade) return;
  const units = Number(
    enrollment.classes.subjects.units || 0
  );
  const gradePoint = Number(result.grade.gradePoint);
  if (
    !Number.isFinite(gradePoint) ||
    !Number.isFinite(units) ||
    units <= 0
  ) return;
  gradedUnits += units;
  totalGradePoints += gradePoint * units;
});

const studentGPA = gradedUnits > 0
  ? totalGradePoints / gradedUnits
  : null;
  const appointments = upcomingAppointments().slice(0, 2);
  const unread = unreadCount();

  // Do not claim that subjects are passing when grades are unavailable.
  const nextStep = !enrollmentsLoaded
  ? 'Loading your academic enrollment information...'
  : !enrollments.length
    ? 'You currently have no enrolled subjects recorded. Contact your academic adviser if you believe this is incorrect.'
    : attentionCount > 0
      ? `You have ${attentionCount} subject(s) requiring academic attention. Review your academic evaluation or request an advising appointment.`
      : gradedSubjects.length === 0
        ? 'Your enrolled subjects have been retrieved. Academic results will appear when your professors complete the grading records.'
        : gradedSubjects.length < enrollments.length
          ? 'Your available grades have been updated. Some subjects are still awaiting complete grading records.'
          : 'Your academic records are up to date. Continue monitoring your academic progress.';

  // Build the subject table using actual Supabase enrollment data.
  const records = !enrollmentsLoaded
    ? `<tr><td colspan="4">Loading your enrolled subjects...</td></tr>`
    : enrollments.length
      ? enrollments.map(enrollment => {
          const classInfo = enrollment.classes;
          const subject = classInfo.subjects;
          const result = subjectResults.find(
  item => item.enrollmentId === enrollment.id
);

const gradePoint = result?.grade?.gradePoint;
const percentage = result?.percent;
const standing = result?.standing || 'incomplete';

  return `<tr>
    <td>
      <span class="table-link">${esc(subject.subject_code || 'N/A')}</span>
      <span class="table-sub">${esc(subject.subject_name || 'Unnamed subject')}</span>
    </td>
    <td>

    ${gradePoint != null
    ? Number(gradePoint).toFixed(2)
    : '—'}
  </td>

  <td>
  ${percentage != null
    ? `${percentage.toFixed(1)}%`
    : '—'}
  </td>

  <td>${pill(standing)}</td>
    </tr>`;
      }).join('')
      : `<tr><td colspan="4">No enrolled subjects found.</td></tr>`;

  const notification = myNotifications().slice(0, 2).map(n =>
    `<div class="activity-line">
      <span class="activity-dot ${n.level}"></span>
      <div>
        <strong>${esc(n.title)}</strong>
        <p>${esc(n.message)}</p>
        <small>${fmtDateTime(n.createdAt)}</small>
      </div>
    </div>`
  ).join('') || emptyState(
    'No notifications',
    'Academic and appointment notifications will appear here.'
  );

  const appointmentContent = appointments.map(appointment =>
    appointmentCard(appointment)
  ).join('') || emptyState(
    'No upcoming consultations',
    'Request an appointment when you need academic advising.',
    `<button class="btn btn-small" data-action="navigate" data-page="Appointments">Request an appointment</button>`
  );
  return `<section class="welcome-band">
      <div>
        <span class="overline">STUDENT WORKSPACE</span>
        <h1 id="pageHeading">${esc(student.first)} ${esc(student.last)}</h1>
        <p>${nextStep}</p>
        <button class="btn btn-hero" type="button" data-action="navigate" data-page="Appointments">Request advising</button>
        <div class="welcome-meta">
          <span>${esc(student.studentNo)}</span>
          <span>${esc(student.course)}</span>
          <span>${esc(sectionDisplay)}</span>
        </div>
      </div>
      <div class="welcome-grade">
  <small>Current grade point average</small>

  <strong>
    ${studentGPA !== null
      ? studentGPA.toFixed(2)
      : '—'}
  </strong>

  <span>
    ${gradedSubjects.length
      ? `Based on ${gradedSubjects.length} fully graded subject(s)`
      : 'Awaiting complete grading records'}
  </span>
</div>
</section>

  <div class="stats-grid">
    ${statBlock(
      'Current subjects',
      enrollmentsLoaded ? enrollments.length : '—',
      semesterLabel
    )}
    
    ${statBlock(
      'Units earned',
      enrollmentsLoaded ? earnedUnits : '—',
      `of ${getProgramUnits() || '—'} program units`
    )}
    
    ${statBlock(
      'Subjects requiring attention',
      gradedSubjects.length ? attentionCount : '—',
      gradedSubjects.length
      ? 'Based on available academic results'
      : 'Awaiting complete grading records',
      attentionCount > 0 ? 'warning' : ''
    )}
      
    ${statBlock(
      'Unread notifications',
      unread,
      'Academic and appointment notifications'
    )}
  </div>

  <div class="dashboard-columns">
    <div class="bento-col">
      <section class="panel">
        <div class="panel-heading">
          <div><h2>Current semester enrollment</h2></div>
          <button class="text-button" data-action="navigate" data-page="Evaluation">
            View academic evaluation ${ic('arrow-right')}
          </button>
        </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Subject</th>
                  <th>Grade point</th>
                  <th>Current percentage</th>
                  <th>Standing</th>
                </tr>
              </thead>
            <tbody>${records}</tbody>
          </table>
        </div>
      </section>

        <section class="panel">
          <div class="panel-heading">
            <div><h2>Upcoming consultations</h2></div>
            <button class="text-button" data-action="navigate" data-page="Appointments">
              View appointments ${ic('arrow-right')}
            </button>
          </div>
          <div class="appointment-list compact">${appointmentContent}</div>
        </section>
      </div>

      <div class="bento-col">
        <section class="panel">
          <div class="panel-heading">
            <div><h2>Recent notifications</h2></div>
            <button class="text-button" data-action="navigate" data-page="Alerts">
              View all notifications ${ic('arrow-right')}
            </button>
          </div>
          <div class="activity-list">${notification}</div>
        </section>

        <section class="panel">
          <div class="panel-heading">
            <div><h2>Recommended actions</h2></div>
          </div>
          <div class="quick-links">
            <button data-action="navigate" data-page="Curriculum">
              <span>${ic('curriculum')}</span>
              <b>Review curriculum progress</b>
              <small>View passed, in-progress, and remaining subjects</small>
              <i aria-hidden="true">${ic('chevron-right')}</i>
            </button>
            <button data-action="navigate" data-page="Appointments">
              <span>${ic('appointments')}</span>
              <b>Request an advising appointment</b>
              <small>Discuss academic concerns with your faculty adviser</small>
              <i aria-hidden="true">${ic('chevron-right')}</i>
            </button>
            <button data-action="download-record">
              <span>${ic('records')}</span>
              <b>Download academic record</b>
              <small>Save your academic history as a CSV file</small>
              <i aria-hidden="true">${ic('download')}</i>
            </button>
          </div>
        </section>
      </div>
    </div>

    <section class="panel">
      <div class="panel-heading">
        <div><h2>Academic support plans</h2></div>
        <span class="fine-print">${plural(
          serverStudentInterventions.length,
          'plan',
          'plans'
        )}</span>
      </div>
      <div class="intervention-list">
        ${serverStudentInterventions.map(i =>
          `<div class="intervention-row">
            <div>
              <b>${esc(i.title)}</b>
              <small>${esc(i.course)} · Due ${fmtDate(i.dueDate)}</small>
              <p>${esc(i.description)}</p>
              ${i.outcome ? `<small>Latest update: ${esc(i.outcome)}</small>` : ''}
            </div>
            ${pill(i.status)}
          </div>`
        ).join('') || emptyState(
          'No academic support plans',
          'When an academic support plan is recommended, its progress will appear here.'
        )}
      </div>
    </section>`;
}

function teacherDashboard() {
  const assignedClassCount = serverFacultyClasses.length;
  const allRows = serverFacultyClasses.flatMap(c =>
    serverClassRows(c.id).map(row => ({
      ...row,
      course:
        c.subjects?.subject_code ||
        c.subject_code ||
        c.code ||
        '',
      classId: c.id
    }))
  );

  const concerns = allRows.filter(row =>['risk', 'failed'].includes(row.standing));
  const attentionCount = new Set(concerns.map(row => row.student.id)).size;
  const appointments = upcomingAppointments().slice(0, 3);
  const pending = myAppointments().filter(a => a.status === 'pending').length;
  const avg = averagePercent(allRows);
  const classItems = serverFacultyClasses.map(c => {
    const subject = c.subjects || {};
    const code =
      subject.subject_code ||
      subject.code ||
      'Subject';
    const title =
      subject.subject_name ||
      subject.title ||
      subject.name ||
      code;
    const studentCount =
      serverClassEnrollmentCounts[c.id];
    const statistics = serverClassStatistics(c.id);
    const classAverage = statistics.average;
    return `
      <button class="class-row"
        data-action="open-class"
        data-id="${c.id}">

        <span class="class-code">
          ${esc(code)}
        </span>

        <span class="class-info">
          <b>${esc(title)}</b>

          <small>
            ${esc(c.section || '')} ·
            ${studentCount === undefined
              ? 'Loading students'
              : plural(studentCount, 'student', 'students')}
          </small>
        </span>

        <span class="class-average">
          ${classAverage !== null &&
            classAverage !== undefined
              ? classAverage.toFixed(1) + '%'
              : '—'}

          <small>class average</small>
        </span>

        <i aria-hidden="true">
          ${ic('chevron-right')}
        </i>

      </button>
    `;
  }).join('');

const totalSupportPlans = serverFacultyInterventions.length;
const activeSupportPlans = serverFacultyInterventions.filter(
  i => ['planned', 'in-progress'].includes(i.status)
).length;
const completedSupportPlans = serverFacultyInterventions.filter(
  i => i.status === 'completed'
).length;
  const latest = model.activity.slice(0, 4).map(item => `
    <div class="activity-line">
      <span class="activity-dot"></span>
      <div>
        <strong>${esc(item.text)}</strong>
        <small>${fmtDateTime(item.createdAt)}</small>
      </div>
    </div>
  `).join('');
  return `
    <section class="welcome-band teacher-band">
      <div>
        <span class="overline">
          FACULTY WORKSPACE
        </span>
        <h1 id="pageHeading">
          Good day, Prof. ${esc(currentUser().last)}.
        </h1>
        <p>
          Monitor class performance, maintain class records,
          and connect students with timely academic support.
        </p>
        <div class="welcome-meta">
          <span>${esc(currentUser().department)}</span>
          <span>
            ${plural(
              assignedClassCount,
              'assigned class',
              'assigned classes'
            )}
          </span>
        </div>
      </div>
      <div class="welcome-grade">
        <small>Class average</small>
        <strong>
          ${avg !== null
            ? avg.toFixed(1) + '%'
            : '—'}
        </strong>
        <span>Across assigned classes</span>
      </div>
    </section>

    <div class="stats-grid">
      ${statBlock(
        'Assigned classes',
        assignedClassCount,
        'Current class assignments'
      )}
      ${statBlock(
        'Students monitored',
        serverUniqueStudentsMonitored,
        'Unique students across assigned classes'
      )}
      ${statBlock(
        'Requiring attention',
        attentionCount,
        'Failing or at-risk standing',
        attentionCount ? 'warning' : ''
      )}
      ${statBlock(
        'Pending requests',
        pending,
        'Appointment requests awaiting a response'
      )}
    </div>

    <div class="dashboard-columns">
      <div class="bento-col">
        <section class="panel">
          <div class="panel-heading">
            <div>
              <h2>Assigned classes</h2>
            </div>
            <button class="text-button"
              data-action="navigate"
              data-page="Classes">
              View assigned classes ${ic('arrow-right')}
            </button>
          </div>

          <div class="class-list">
            ${classItems || emptyState(
              'No classes assigned',
              'Class assignments will appear here once they are recorded.'
            )}
          </div>
        </section>
        <section class="panel">
          <div class="panel-heading">
            <div>
              <h2>Upcoming appointments</h2>
            </div>
            <button class="text-button"
              data-action="navigate"
              data-page="Appointments">
              View appointments ${ic('arrow-right')}
            </button>
          </div>
          <div class="appointment-list compact">
            ${appointments.map(appointmentCard).join('') ||
              emptyState(
                'No upcoming appointments',
                'Pending and confirmed appointments will appear here.'
              )}
          </div>
        </section>
      </div>
      <div class="bento-col">
        <section class="panel">
          <div class="panel-heading">
            <div>
              <h2>Students requiring attention</h2>
            </div>
            <button class="text-button"
              data-action="navigate"
              data-page="Students">
              View student monitoring ${ic('arrow-right')}
            </button>
          </div>

          <div class="attention-list">
            ${concerns.slice(0, 4).map(r => `
              <div class="attention-row">
                <span class="avatar small-avatar">
                  ${initials(fullName(r.student))}
                </span>
                <div>
                  <button class="table-link"
                    data-action="student-detail"
                    data-id="${r.student.id}">
                    ${esc(fullName(r.student))}
                  </button>
                  <small>
                    ${esc(r.course)} ·
                    ${r.percent?.toFixed(1) ?? '—'}%
                  </small>
                </div>
                ${pill(r.standing)}
              </div>
            `).join('') || emptyState(
              'No students requiring attention',
              'No students currently meet the configured academic alert thresholds.'
            )}
          </div>
        </section>

        <section class="panel">
          <div class="panel-heading">
            <div>
              <h2>Workspace activity</h2>
            </div>
          </div>
          <div class="activity-list">
            ${latest || emptyState(
              'No recent activity',
              'Grade changes and advising actions will appear here.'
            )}
          </div>
        </section>
      </div>
    </div>
  `;
}

function renderEvaluation() {
  const semesters = [...myStudentSemesters()].sort((a, b) => Number(Boolean(b.current)) - Number(Boolean(a.current)));
  if (!semesters.length) return emptyState('Academic records not available', 'Your academic history is not available in this demonstration workspace.');
  const selected =
  semesters.find(s => s.id === params.semesterId) ||
  currentSemester() ||
  semesters[semesters.length - 1];
  params.semesterId = selected.id;
  const currentStats = semesterStats(selected);
  const cumulative = cumulativeStats();
  const programUnits = getProgramUnits();

  const progress = programUnits > 0? Math.min(100,Math.round(cumulative.earned / programUnits * 100)): 0;  
  const tabs = semesters.map(s => `<button class="tab ${s.id === selected.id ? 'active' : ''}" data-action="semester" data-id="${s.id}" aria-pressed="${s.id === selected.id}">${esc(s.short)}${s.current ? ' · Current' : ''}</button>`).join('');
  const subjects = currentStats.rows.map(row => {
    const status = subjectStatus(row);
    const parts = row.parts.map(part => `<tr><td>${esc(part[0])}</td><td>${part[1]}%</td><td>${part[2] === null ? '—' : `${Number(part[2]).toFixed(1)}%`}</td><td>${part[2] === null ? '—' : `${(Number(part[1]) * Number(part[2]) / 100).toFixed(2)}%`}</td></tr>`).join('');
    const consultationAction = ['risk', 'failed'].includes(status) ? `<div class="inline-advice"><span>${status === 'failed' ? 'This subject is below the passing threshold.' : 'This subject is at the lowest passing grade.'} An advising consultation can help you plan your next steps.</span><button class="btn btn-small" data-action="request-subject-appointment" data-id="${esc(row.classId)}">Request appointment</button></div>` : '';
    return `<details class="subject-card" ${row.gradePoint >= 3 ? 'open' : ''}><summary><div class="subject-name"><b>${esc(row.code)}</b><span>${esc(row.title)}</span></div><div class="subject-result"><span><small>Units</small>${row.units}</span><span><small>Grade point</small>${row.gradePoint === undefined ? '—' : row.gradePoint.toFixed(2)}</span><span><small>Percentage</small>${row.roundedPercent ?? '—'}%</span></div>${pill(status)}<i class="disclosure" aria-hidden="true">${ic('chevron-down')}</i></summary><div class="subject-detail"><div><h3>Assessment breakdown</h3><div class="table-wrap"><table class="data-table compact-table"><thead><tr><th>Component</th><th>Weight</th><th>Score</th><th>Weighted</th></tr></thead><tbody>${parts}</tbody></table></div><p class="fine-print">Weighted scores are calculated from the assessment weights shown above.</p></div><div><h3>Subject information</h3><dl class="detail-list"><div><dt>Instructor</dt><dd>${esc(row.instructor || 'Not recorded')}</dd></div><div><dt>Schedule</dt><dd>${esc(row.sched || 'Not recorded')}</dd></div><div><dt>Room</dt><dd>${esc(row.room || 'Not recorded')}</dd></div><div><dt>Attendance</dt><dd>${row.abs ?? '—'} absence${row.abs === 1 ? '' : 's'} recorded</dd></div><div><dt>Remarks</dt><dd>${esc(row.remarks || 'No additional remarks.')}</dd></div></dl>${consultationAction}</div></div></details>`;
  }).join('');
  const history = semesters.slice().reverse().map(s => {
    const st = semesterStats(s);
    return `<tr><td><b>${esc(s.label)}</b>${s.current ? '<span class="subtle-label">Current</span>' : ''}</td><td>${st.units}</td><td>${st.gpa.toFixed(2)}</td><td>${st.passed} / ${st.rows.length}</td></tr>`;
  }).join('');
  const scaleRows = scale.map(row => `<tr><td><b>${row[1].toFixed(2)}</b></td><td>${esc(row[3])}</td><td>${esc(row[2])}</td></tr>`).join('');
  return `${sectionHead('Academic evaluation', 'Review subject grades, assessment components, and semester performance.')}<div class="tabs" aria-label="Select academic semester">${tabs}</div><div class="stats-grid">${statBlock('Semester grade point average', currentStats.gpa.toFixed(2), selected.label)}${statBlock('Cumulative grade point average', cumulative.gpa.toFixed(2), '1.00 is the highest grade point')}${statBlock('Units earned', cumulative.earned, `of ${programUnits || '—'} program units · ${progress}%`, '', `<div class="progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progress}" aria-label="Program units earned"><span style="width:${progress}%"></span></div>`)}${statBlock('Subjects at risk', currentStats.risk, 'In the selected semester', currentStats.risk ? 'warning' : '')}</div><section><div class="section-subhead"><div><span class="eyebrow">SUBJECT DETAILS</span><h2>${esc(selected.label)}</h2></div><small>${plural(currentStats.rows.length, 'subject', 'subjects')} recorded</small></div><div class="subject-list">${subjects}</div></section><section class="panel"><div class="panel-heading"><div><h2>Semester summary</h2></div></div><div class="table-wrap"><table class="data-table"><thead><tr><th>Semester</th><th>Units</th><th>Semester grade point average</th><th>Passed subjects</th></tr></thead><tbody>${history}</tbody></table></div></section><details class="panel reference-panel"><summary>View grading scale <i class="disclosure" aria-hidden="true">${ic('chevron-down')}</i></summary><div class="table-wrap"><table class="data-table"><thead><tr><th>Grade point</th><th>Percentage</th><th>Description</th></tr></thead><tbody>${scaleRows}<tr><td><b>INC</b></td><td>—</td><td>Incomplete</td></tr><tr><td><b>W</b></td><td>—</td><td>Withdrawn</td></tr></tbody></table></div><p class="fine-print">This demonstration applies the grading scale shown above. Confirm current grading policies with the appropriate university office before relying on these results.</p></details>`;
}

function getProgramUnits() {
  let totalUnits = 0;
  const countedAlternatives = new Set();
  for (const subject of serverCurriculumSubjects) {
    const group = subject.alternative_group;
    // Count alternative subjects only once.
    if (group) {
      if (countedAlternatives.has(group)) {
        continue;
      }
      countedAlternatives.add(group);
    }
    totalUnits += Number(subject.units) || 0;
  }
  return totalUnits;
}

function curriculumRows() {
  const yearLabels = {
    1: '1st Year',
    2: '2nd Year',
    3: '3rd Year',
    4: '4th Year'
  };
  const semesterLabels = {
    1: '1st Semester',
    2: '2nd Semester',
    3: 'Summer'
  };
  const subjectMap = new Map(
    serverCurriculumSubjects.map(subject => [
      subject.id,
      subject
    ])
  );
  return serverCurriculumSubjects.map(subject => {

    // Retrieve prerequisite subject codes.
    const prerequisites = serverCurriculumPrerequisites
      .filter(p => p.subject_id === subject.id)
      .map(p =>
        subjectMap.get(p.prerequisite_subject_id)
          ?.subject_code
      )
      .filter(Boolean);

    // Retrieve the student's enrollments for this subject.
    const enrollments = serverStudentEnrollments.filter(
      enrollment =>
        enrollment.classes?.subject_id === subject.id
    );

const completedResults = enrollments
  .filter(enrollment => enrollment.status === 'completed')
  .map(enrollment =>
    serverStudentSubjectResult(
      enrollment.id,
      enrollment.class_id
    )
  );

const hasPassed = completedResults.some(result =>
  result.isComplete &&
  result.grade?.gradePoint != null &&
  result.grade.gradePoint <= 3
);

const hasFailed = completedResults.some(result =>
  result.isComplete &&
  result.grade?.gradePoint != null &&
  result.grade.gradePoint > 3
);

const hasActiveEnrollment = enrollments.some(
  enrollment => enrollment.status === 'enrolled'
);

let status = 'remaining';
if (hasPassed) {
  status = 'passed';
} else if (hasActiveEnrollment) {
  status = 'in-progress';
} else if (hasFailed) {
  status = 'failed';
} else if (completedResults.length > 0) {
  status = 'incomplete';
}
    return {
      id: subject.id,
      code: subject.subject_code,
      title: subject.subject_name,
      units: Number(subject.units),
      year: yearLabels[subject.year_level],
      semester: semesterLabels[subject.semester],
      prerequisite: prerequisites.join(', '),
      alternativeGroup: subject.alternative_group,
      status: status
    };
  });
}

function curriculumRequirementRows(entries) {
  const requirements = new Map();
  const priority = {
    passed: 5,
    'in-progress': 4,
    incomplete: 3,
    failed: 2,
    remaining: 1
  };

  for (const entry of entries) {
    const key = entry.alternativeGroup
      ? `group:${entry.alternativeGroup}`
      : `subject:${entry.id}`;

    const existing = requirements.get(key);
    if (
      !existing ||
      priority[entry.status] > priority[existing.status]
    ) {
      requirements.set(key, entry);
    }
  }
  return Array.from(requirements.values());
}

function renderCurriculum() {
  const entries = curriculumRows();
  const requirements = curriculumRequirementRows(entries);
  const counts = {
  passed: requirements.filter(
    e => e.status === 'passed'
  ).length,

  ongoing: requirements.filter(
    e => e.status === 'in-progress'
  ).length,

  incomplete: requirements.filter(
    e => e.status === 'incomplete'
  ).length,

  failed: requirements.filter(
    e => e.status === 'failed'
  ).length,

  remaining: requirements.filter(
    e => e.status === 'remaining'
  ).length
};

const rows = entries.map(e => `<tr><td><b>${esc(e.code)}</b><span class="table-sub">${esc(e.title)}</span></td><td>${esc(e.year)}</td><td>${esc(e.semester)}</td><td>${e.units}</td><td>${e.prerequisite ? `<span class="table-sub">${esc(e.prerequisite)}</span>` : '—'}</td><td>${pill(e.status)}</td></tr>`).join('');
  return `${sectionHead('Curriculum progress', 'Monitor passed, in-progress, incomplete, failed, and remaining subjects in your program.')}<div class="stats-grid stats-five">${statBlock('Passed', counts.passed, 'Subjects with a passing grade')}${statBlock('In progress', counts.ongoing, 'Current semester')}${statBlock('Incomplete', counts.incomplete, 'Grades not yet complete', counts.incomplete ? 'warning' : '')}${statBlock('Failed', counts.failed, 'Requires academic planning', counts.failed ? 'danger' : '')}${statBlock('Remaining', counts.remaining, 'Subjects not yet taken')}</div><section class="panel"><div class="panel-heading"><div><span class="eyebrow">PROGRAM CURRICULUM</span><h2>${esc(currentStudent().course)}</h2></div><span class="fine-print">Program curriculum</span></div><div class="table-wrap"><table class="data-table"><thead><tr><th>Subject</th><th>Year</th><th>Semester</th><th>Units</th><th>Prerequisite</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div><p class="fine-print">Curriculum progress is based on your recorded enrollments, academic results, and program requirements. Currently enrolled subjects remain in progress until their academic results are completed.</p></section>`;
}

function renderRecords() {
  const stats = cumulativeStats();
  const semesters = myStudentSemesters();
  const all = semesters.flatMap(s =>
    s.subjects.map(subject => ({
      ...subject,
      semester: s.label
    }))
  );

  const rows = all.map(row => {
    const result = row.grade;
    const s = !result
      ? 'incomplete'
      : result.gradePoint > 3
        ? 'failed'
        : result.gradePoint === 3
          ? 'risk'
          : 'passed';
    return `
      <tr>
        <td>
          <b>${esc(row.code)}</b>
          <span class="table-sub">
            ${esc(row.title)}
          </span>
        </td>
        <td>${esc(row.semester)}</td>
        <td>${row.units}</td>
        <td>
          ${result
            ? result.gradePoint.toFixed(2)
            : '—'}
        </td>
        <td>
          ${result
            ? `${result.roundedPercent}%`
            : '—'}
        </td>
        <td>${pill(s)}</td>
      </tr>
    `;
  }).join('');
  return `
    ${sectionHead(
      'Academic records',
      'A consolidated history of your recorded subjects, grades, and academic standing.',
      `<button
        class="btn btn-primary"
        data-action="download-record">
        ${ic('download')}
        Export academic record
      </button>`
    )}

    <div class="stats-grid">
      ${statBlock(
        'Recorded subjects',
        all.length,
        'Across available semesters'
      )}
      ${statBlock(
        'Cumulative grade point average',
        stats.gpa.toFixed(2),
        'Based on recorded grades'
      )}
      ${statBlock(
        'Units earned',
        stats.earned,
      `of ${getProgramUnits() || '—'} program units`      )}
      ${statBlock(
        'Semesters recorded',
        semesters.length,
        'Academic semesters on file'
      )}

    </div>
    <section class="panel">
      <div class="panel-heading">
        <div>
          <h2>Subject records</h2>
        </div>
        <span class="fine-print">
          Database records
        </span>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Subject</th>
              <th>Semester</th>
              <th>Units</th>
              <th>Grade point</th>
              <th>Percentage</th>
              <th>Standing</th>
            </tr>
          </thead>
          <tbody>
            ${rows}
          </tbody>
        </table>
      </div>
      <div class="notice-box">
        <b>Record status</b>
        <p>
          This is a database-backed academic record.
          It is not an official transcript or a
          certified academic document of the
          Polytechnic University of the Philippines.
        </p>
      </div>
    </section>
  `;
}

function renderClasses() {
  if (role !== 'teacher') {
    return emptyState('Access restricted', 'This page is for faculty members.');
  }
  const isHistorical = facultyClassScope === 'historical';
  const classes = isHistorical
    ? serverFacultyHistoricalClasses || []
    : serverFacultyClasses || [];
  const cards = classes.map(c => {
    const subject = c.subjects || {};
  const statistics = isHistorical
  ? {
      studentCount: Number(
        c.statistics?.student_count ?? 0
      ),
      average: c.statistics?.average_percentage != null
        ? Number(c.statistics.average_percentage)
        : null,
      attention: Number(
        c.statistics?.attention_count ?? 0
      )
    }
  : serverClassStatistics(c.id);
    const code = subject.subject_code || subject.code || 'Subject';
    const title = subject.subject_name || subject.title || subject.name || code;
    return `
      <article class="class-card">
        <div class="class-card-top">
          <span class="class-code">${esc(code)}</span>
          <span class="term-label">${esc(c.semester || '')}</span>
        </div>
        <h2>${esc(title)}</h2>
        <p>
          Academic Year ${esc(c.academic_year || '')}
        </p>
        <p>
          ${esc(c.section || '')} ·
          ${esc(c.schedule || 'Schedule not recorded')} ·
          ${esc(c.room || '')}
        </p>
        <div class="class-metrics">
          <div>
            <strong>${isHistorical
            ? statistics.studentCount
            : (serverClassEnrollmentCounts[c.id] ?? '—')
            }</strong>            
            <small>Students</small>
          </div>

          <div>
            <strong>${statistics.average !== null &&
              statistics.average !== undefined
                ? statistics.average.toFixed(1) + '%'
                : '—'}</strong>
            <small>Class average</small>
          </div>

          <div>
            <strong>${statistics.attention}</strong>
            <small>${isHistorical ? 'At risk or failed' : 'Requiring attention'}</small>
          </div>
        </div>

<div class="class-card-actions">
  <button
    class="btn btn-small"
    data-action="open-class"
    data-id="${c.id}"
    style="width:auto; min-width:150px; color:#ffffff; font-size:13px;">
    Open class record
  </button>

  <button
    class="btn btn-small btn-quiet"
    data-action="class-students"
    data-id="${c.id}"
    style="width:auto; min-width:120px; color:#7a0f1a; font-size:13px;">
    View students
  </button>

</div>
      </article>
    `;
  }).join('');

  return `
    ${sectionHead(
      'Assigned classes',
      'Review your class assignments and open the class record or student list for each class.'
    )}

    <div class="section-toolbar">
      <label class="select-label">
        Class assignments

        <select id="faculty-class-scope"
          onchange="changeFacultyClassScope(this.value)">

          <option value="current"
            ${!isHistorical ? 'selected' : ''}>
            Current Classes
          </option>

          <option value="historical"
            ${isHistorical ? 'selected' : ''}>
            Historical Classes
          </option>

        </select>
      </label>
    </div>

    <div class="section-subhead">
      <div>
        <h2>
          ${isHistorical
            ? 'Historical class assignments'
            : 'Current class assignments'}
        </h2>
      </div>

      <span class="fine-print">
        ${plural(classes.length, 'class', 'classes')}
      </span>
    </div>

    <div class="class-card-grid">
      ${cards || emptyState(
        'No assigned classes',
        'Class assignments will appear here once they are recorded.'
      )}
    </div>
  `;
}

async function changeFacultyClassScope(scope) {
  if (role !== 'teacher') return;
  if (!['current', 'historical'].includes(scope)) return;
  facultyClassScope = scope;
  if (scope === 'historical') {
    await loadServerFacultyHistoricalClasses();
  }
  render();
}

window.changeFacultyClassScope = changeFacultyClassScope;

function gradeCell(
  classRecord,
  studentId,
  assessmentIndex,
  score,
  enrollmentId,
  assessmentId,
  gradeId
) {
  const assessment = classRecord.assessments[assessmentIndex];
  const stateClass =
    score === null || score === undefined || score === ''
      ? 'missing-cell'
      : Number(score) < Number(model.thresholds.failingPercent)
        ? 'low-cell'
        : '';
  return `<td class="grade-cell-wrap">
    <input
      class="grade-cell ${stateClass}"
      type="number"
      inputmode="decimal"
      min="0"
      max="100"
      step="0.1"
      value="${score ?? ''}"
      placeholder="—"
      aria-label="${esc(studentName(studentId))}, ${esc(assessmentLabel(assessment))}"
      data-grade-student="${studentId}"
      data-grade-index="${assessmentIndex}"
      data-class-id="${classRecord.id}"
      data-enrollment-id="${enrollmentId || ''}"
      data-assessment-id="${assessmentId || ''}"
      data-grade-id="${gradeId || ''}"
      title="Enter a score from 0 to 100"
    >
  </td>`;
}

async function openHistoricalClass(classId, page) {
  setPage(page);
  params.historicalClassId = classId;
  render();
  try {
    const data = await requestFacultyAvailability({
      action: 'get-faculty-gradebook',
      historical_class_id: classId
    });

    serverEnrollmentsByClass[classId] =
      data.enrollments || [];
    serverAssessmentsByClass[classId] =
      data.assessments || [];
    serverGradesByClass[classId] =
      data.grades || [];
    serverClassEnrollmentCounts[classId] =
      serverEnrollmentsByClass[classId].length;
    if (params.historicalClassId === classId) {
      render();
    }
  } catch (error) {
    toast(error.message, 'error');
  }
}

function renderHistoricalClass() {
  const c = serverFacultyHistoricalClasses.find(
    item => item.id === params.historicalClassId
  );
  if (!c) {
    return emptyState(
      'Class unavailable',
      'Return to Assigned classes.'
    );
  }
  const assessments = serverAssessmentsByClass[c.id] || [];
  const grades = serverGradesByClass[c.id] || [];
  const rows = serverClassRows(c.id);
  const showScores = params.page === 'Gradebook';
  const heads = showScores? assessments.map(a => `<th>${esc(a.assessment_name)}· ${esc(a.weight)}%</th>`).join(''): '';
  
  const body = rows.map(row => `
    <tr>
      <td>
        <b>${esc(fullName(row.student))}</b>
        <span class="table-sub">
          ${esc(row.student.studentNo)}
        </span>
      </td>

      ${showScores ? assessments.map(a => {
        const g = grades.find(g =>
          g.enrollment_id === row.student.enrollmentId &&
          g.assessment_id === a.id
        );
        return `
          <td>
            ${g?.score == null
              ? '—'
              : esc(g.score) + '/' + esc(g.maximum_score)}
          </td>
        `;
      }).join('') : ''}

      <td>
        ${row.percent == null
          ? '—'
          : row.percent.toFixed(1) + '%'}
      </td>
      <td>
        ${row.grade?.gradePoint.toFixed(2) ?? '—'}
      </td>
      <td>${pill(row.standing)}</td>
    </tr>
  `).join('');

  return `

    ${sectionHead(
      showScores
        ? 'Historical class record'
        : 'Historical students',
      'Read-only academic history.',
      `<button
        class="btn"
        data-action="navigate"
        data-page="Classes">
        Back to assigned classes
      </button>`
    )}

    <section class="panel">
      <div class="panel-heading">
        <div>
          <h2>
            ${esc(c.subjects?.subject_code)}
            ·
            ${esc(c.subjects?.subject_name)}
          </h2>
          <p>
            ${esc(c.academic_year)}
            · ${esc(c.semester)}
            · ${esc(c.section)}
          </p>
          <p>
            ${esc(c.schedule)}
            · ${esc(c.room)}
          </p>
        </div>
        <span class="fine-print">
          ${rows.length} students · Read-only
        </span>
      </div>

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Student</th>
              ${heads}
              <th>Percentage</th>
              <th>Grade point</th>
              <th>Standing</th>
            </tr>
          </thead>
          <tbody>
            ${body}
          </tbody>
        </table>
      </div>
    </section>
  `;
}

function renderGradebook() {
  if (params.historicalClassId) {
  return renderHistoricalClass();
}
const classes = serverFacultyClasses.map(c => ({
  ...c,
  code: c.subjects?.subject_code ||
        c.subject_code ||
        c.code,
  title: c.subjects?.subject_name ||
         c.subject_name ||
         c.title ||
         ''
}));  

const selectedClass =
  classes.find(c => c.id === params.classId) ||
  classes[0];

const classRecord = selectedClass
  ? {
      ...selectedClass,
assessments: (serverAssessmentsByClass[selectedClass.id] || [])
  .filter(a => a.class_id === selectedClass.id)
  .sort((a, b) => {
    const order = {
      'Quizzes': 1,
      'Written Outputs': 2,
      'Midterm Exam': 3,
      'Final Exam': 4
    };
    return (order[a.assessment_name] ?? 99) -
           (order[b.assessment_name] ?? 99);
  })
  .map(a => ({
    id: a.id,
    name: a.assessment_name,
    category: a.category,
    weight: Number(a.weight)
  })),
      grades: {}
    }
  : null;
    if (!classRecord) return emptyState('No class record available', 'A class assignment is required to view and encode grades.');

const enrolledRows = studentsForClass(classRecord.id).map(student => {
  const assessments = classRecord.assessments;
  const totalWeight = assessments.reduce(
    (sum, assessment) => sum + Number(assessment.weight),
    0
  );

  const scores = assessments.map(assessment => {
    const savedGrade = (serverGradesByClass[selectedClass.id] || []).find(g =>
      g.enrollment_id === student.enrollmentId &&
      g.assessment_id === assessment.id
    );
    return {
      score: savedGrade?.score ?? null,
      weight: Number(assessment.weight)
    };
  });

  const isComplete =
    assessments.length > 0 &&
    Math.abs(totalWeight - 100) < 0.0001 &&
    scores.every(item =>
      item.score !== null &&
      item.score !== '' &&
      Number.isFinite(Number(item.score)) &&
      Number(item.score) >= 0 &&
      Number(item.score) <= 100
    );

  const percent = isComplete
    ? scores.reduce(
        (sum, item) =>
          sum + Number(item.score) * item.weight / 100,
        0
      )
    : null;

  const grade = percent !== null
    ? gradeOfPercent(percent)
    : null;

  return {
    student,
    percent,
    grade,
    standing: standingFor(percent)
  };
});

let rows = enrolledRows.filter(row => {
    const search = params.gradeSearch.toLowerCase();
    const matchesText = !search || `${fullName(row.student)} ${row.student.studentNo}`.toLowerCase().includes(search);
    const matchesStatus = params.gradeFilter === 'all' || (params.gradeFilter === 'attention' ? ['risk', 'failed'].includes(row.standing) : params.gradeFilter === row.standing);
    return matchesText && matchesStatus;
  });
  if (params.gradeSort === 'name') rows.sort((a, b) => fullName(a.student).localeCompare(fullName(b.student)));
  else if (params.gradeSort === 'grade') rows.sort((a, b) => (b.grade?.gradePoint ?? 99) - (a.grade?.gradePoint ?? 99));
  else if (params.gradeSort === 'percentage') rows.sort((a, b) => (a.percent ?? -1) - (b.percent ?? -1));

  const all = enrolledRows;
  const graded = all.filter(r => r.percent !== null);
  const average = averagePercent(all) ?? 0;
  const weights = classRecord.assessments.reduce((sum, a) => sum + Number(a.weight), 0);
  const attention = all.filter(r => ['risk', 'failed'].includes(r.standing)).length;
  const header = classRecord.assessments.map(assessment => `<th class="assessment-head"><span>${esc(assessment.name)}</span><small>${esc(assessment.category)} · ${assessment.weight}%</small></th>`).join('');
  const body = rows.map(row => {
    const grades = classRecord.grades[row.student.id] || [];

const cells = classRecord.assessments.map((a, index) => {
  const savedGrade = (serverGradesByClass[selectedClass.id] || []).find(g =>
    g.enrollment_id === row.student.enrollmentId &&
    g.assessment_id === a.id
  );
  return gradeCell(
    classRecord,
    row.student.id,
    index,
    savedGrade?.score ?? null,
    row.student.enrollmentId,
    a.id,
    savedGrade?.id || ''
  );
}).join('');
    const final = row.percent === null ? '<span class="grade-incomplete">Incomplete</span>' : `<b>${row.percent.toFixed(1)}%</b>`;
    return `<tr><td class="student-sticky"><button class="student-cell-link" data-action="student-detail" data-id="${row.student.id}"><b>${esc(fullName(row.student))}</b><small>${esc(row.student.studentNo)}</small></button></td>${cells}<td class="final-cell">${final}</td><td>${row.grade ? row.grade.gradePoint.toFixed(2) : '—'}</td><td>${pill(row.standing)}</td></tr>`;
  }).join('');
  const weightWarning = weights !== 100 ? `<div class="notice-box warning-box"><b>Assessment weights total ${weights}%</b><p>Weighted final grades are disabled until the assessment weights add up to exactly 100%.</p></div>` : '';
  const assessmentRows = classRecord.assessments.map(a => `
  <div class="assessment-edit-row">
    <div>
      <b>${esc(a.name)}</b>
      <small>${esc(a.category)}</small>
    </div>

    <label>
      ${esc(a.weight)}%
      <input
        name="weight-${a.id}"
        type="number"
        min="0"
        max="100"
        step="0.1"
        value="${a.weight}"
        required
      >
    </label>

    <button
      class="icon-button danger-text"
      type="button"
      data-action="remove-assessment"
      data-id="${a.id}"
      aria-label="Remove ${esc(a.name)} assessment"
    >
      ${ic('trash')}
    </button>
  </div>
`).join('');
  const importPreview = pendingImport ? renderImportPreview() : '';
  return `${sectionHead('Class record', 'Encode and review student scores for every assessment in the selected class.')}${weightWarning}${importPreview}<section class="panel gradebook-panel"><div class="panel-heading"><div><span class="eyebrow">CLASS RECORD</span><h2>${esc(classRecord.code)} · ${esc(classRecord.title)}</h2><small>${esc(classRecord.semester)} · ${esc(classRecord.teacherName)}</small></div><div class="toolbar-actions"><button class="btn btn-small btn-ghost" data-action="download-template">${ic('download')} Download template</button><button class="btn btn-small btn-quiet" data-action="export-gradebook">${ic('download')} Export class record</button><button class="btn btn-small btn-primary" data-action="choose-import">${ic('upload')} Import grades</button><input id="gradeImportFile" type="file" accept=".csv,.tsv,.xls,.xlsx,.pdf" hidden></div></div><div class="gradebook-summary" role="group" aria-label="Class summary"><span class="gb-stat"><small>Enrolled</small><strong>${all.length}</strong></span><span class="gb-stat"><small>Class average</small><strong>${average.toFixed(1)}%</strong><span>${plural(graded.length, 'student', 'students')} with complete grades</span></span><span class="gb-stat ${attention ? 'warning' : ''}"><small>At risk or failing</small><strong>${attention}</strong></span><span class="gb-stat ${weights === 100 ? '' : 'warning'}"><small>Assessment weight</small><strong>${weights}%</strong><span>${weights === 100 ? 'Balanced' : 'Requires adjustment'}</span></span><span class="save-state"><i></i> Database-connected</span></div><div class="gradebook-controls"><select id="gradeClassSelect" aria-label="Class">${classes.map(c => `<option value="${c.id}" ${c.id === classRecord.id ? 'selected' : ''}>${esc(c.code)} · ${esc(c.section)}</option>`).join('')}</select><input id="gradeSearch" type="search" value="${esc(params.gradeSearch)}" placeholder="Search by student name or student number" aria-label="Search the class roster"><select id="gradeFilter" aria-label="Filter students by standing"><option value="all" ${params.gradeFilter === 'all' ? 'selected' : ''}>All students</option><option value="attention" ${params.gradeFilter === 'attention' ? 'selected' : ''}>At risk or failing</option><option value="satisfactory" ${params.gradeFilter === 'satisfactory' ? 'selected' : ''}>Satisfactory</option><option value="incomplete" ${params.gradeFilter === 'incomplete' ? 'selected' : ''}>Incomplete</option></select><select id="gradeSort" aria-label="Sort students"><option value="name" ${params.gradeSort === 'name' ? 'selected' : ''}>Sort by name</option><option value="grade" ${params.gradeSort === 'grade' ? 'selected' : ''}>Sort by grade point</option><option value="percentage" ${params.gradeSort === 'percentage' ? 'selected' : ''}>Sort by percentage</option></select><button class="text-button" data-action="toggle-assessments">Manage assessment structure</button></div><div class="spreadsheet-wrap"><table class="gradebook-table"><thead><tr><th class="student-sticky">Student and student number</th>${header}<th>Final percentage</th><th>Grade point</th><th>Standing</th></tr></thead><tbody>${body || `<tr><td colspan="${classRecord.assessments.length + 4}">${emptyState('No students match the selected filters', 'Try a different student name, student number, or standing filter.')}</td></tr>`}</tbody></table></div><div class="spreadsheet-foot"><span>Enter scores from 0 to 100. Use the Tab or arrow keys to move between cells, or paste tab-separated cells from a spreadsheet.</span><span>${rows.length} of ${all.length} students shown</span></div></section><section class="panel assessment-manager" id="assessmentManager" hidden><div class="panel-heading"><div><h2>Assessment structure</h2></div><button class="text-button" data-action="toggle-assessments">Close ${ic('x')}</button></div><p class="fine-print">Assessment weights must total exactly 100%. Existing student scores remain attached to their assessment column.</p><form id="weightsForm"><div class="assessment-edit-list">${assessmentRows}</div><div class="row-end"><span id="weightTotal" class="weight-total">Total: ${weights}%</span><button class="btn btn-small" type="submit">Save assessment weights</button></div></form><form id="addAssessmentForm" class="add-assessment-form"><label>Assessment name<input name="name" required maxlength="40" placeholder="For example, Laboratory Activities"></label><label>Category<select name="category"><option>Quizzes</option><option>Activities</option><option>Projects</option><option>Examinations</option><option>Other</option></select></label><label>Weight (%)<input name="weight" type="number" min="0.1" max="100" step="0.1" value="10" required></label><button class="btn btn-small btn-quiet" type="submit">Add assessment</button></form></section><p class="fine-print">Class records and imported grades are stored in the SINTALA database. Review all imported scores before confirming changes.</p>`;
}

function renderServerFacultyGradebook() {
  const classRecord = activeFacultyClass();
  if (!classRecord) {
    return emptyState(
      'No assigned class',
      'You do not currently have a class assigned to your faculty account.'
    );
  }

  const students = facultyStudents();
  const assessments = facultyAssessments();
  const subject = classRecord.subjects || {};
  const studentRows = students.map(enrollment => {
    const gradeCells = assessments.map(assessment => {
      const grade = facultyGradeFor(enrollment.id, assessment);
      if (!grade) {
        return '<td class="grade-cell-wrap"><span class="grade-incomplete">—</span></td>';
      }
      return `
        <td class="grade-cell-wrap">
          <b>${esc(grade.score)} / ${esc(grade.maximum_score)}</b>
        </td>
      `;
    }).join('');
    return `
      <tr>
        <td class="student-sticky">
          <b>${esc(fullName(enrollment))}</b>
          <small>${esc(enrollment.studentNo)}</small>
        </td>
        ${gradeCells}
      </tr>
    `;
  }).join('');

  const assessmentHeaders = assessments.map(assessment => `
    <th class="assessment-head">
      <span>${esc(assessment.name)}</span>
      <small>${esc(assessment.category)} · ${esc(assessment.maxScore)} points</small>
    </th>
  `).join('');
  return `
    ${sectionHead(
      'Class record',
      'View assessment scores retrieved from the database.'
    )}
    <section class="panel gradebook-panel">
      <div class="panel-header">
        <div>
          <h2>${esc(subject.subject_code || '')} - ${esc(subject.subject_name || 'Class')}</h2>
          <p>
            ${esc(classRecord.section || '')}
            · ${esc(classRecord.semester || '')}
            · ${esc(classRecord.academic_year || '')}
          </p>
        </div>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th class="student-sticky">Student</th>
              ${assessmentHeaders}
            </tr>
          </thead>
          <tbody>
            ${
              studentRows ||
              '<tr><td colspan="10">No enrolled students found.</td></tr>'
            }
          </tbody>
        </table>
      </div>
      <div class="panel-footer">
        <span>${students.length} enrolled student(s)</span>
        <span>${assessments.length} assessment(s)</span>
      </div>
    </section>
  `;
}

function renderStudents() {
  if (params.historicalClassId) {
  return renderHistoricalClass();
}
  if (params.selectedStudentId) return renderStudentDetail(params.selectedStudentId);
  const classRecord =
  serverFacultyClasses.find(c => c.id === params.classId) ||
  serverFacultyClasses[0];

if (!classRecord) {
  return emptyState(
    'No assigned classes',
    'There are no classes assigned to your account.'
  );
}  
const rows = serverClassRows(classRecord.id)
  .filter(row =>
    !params.search ||
    `${fullName(row.student)} ${row.student.studentNo}`
      .toLowerCase()
      .includes(params.search.toLowerCase())
  );
    const body = rows.map(row => `<tr><td><button class="table-link" data-action="student-detail" data-id="${row.student.id}">${esc(fullName(row.student))}</button><span class="table-sub">${esc(row.student.studentNo)}</span></td><td>${row.percent?.toFixed(1) ?? '—'}%</td><td>${row.grade?.gradePoint.toFixed(2) ?? '—'}</td><td>${pill(row.standing)}</td></tr>`).join('');
  return `${sectionHead('Student monitoring', 'Review student performance in the selected class and identify students who may need academic support.')}<div class="section-toolbar"><label class="select-label">Class<select id="studentClassSelect">${serverFacultyClasses.map(c => `<option value="${c.id}" ${c.id === classRecord.id ? 'selected' : ''}>${esc(c.subjects?.subject_code || c.subject_code || c.code)} · ${esc(c.section)}</option>`).join('')}</select></label><input id="studentSearch" type="search" value="${esc(params.search)}" placeholder="Search by student name or student number" aria-label="Search students"></div><section class="panel"><div class="panel-heading"><div><span class="eyebrow">ENROLLMENT AND PERFORMANCE</span><h2>${esc(classRecord.subjects?.subject_code || classRecord.subject_code || classRecord.code)} · ${esc(classRecord.section)}</h2></div><span class="fine-print">${plural(rows.length, 'student', 'students')}</span></div><div class="table-wrap"><table class="data-table"><thead><tr><th>Student</th><th>Current percentage</th><th>Grade point</th><th>Standing</th></tr></thead><tbody>${body}</tbody></table></div></section>`;
}

function renderStudentDetail(id) {
  const student = studentById(id);
  const studentClasses = classesForStudent(id);
  const classRecord = studentClasses.find(c => c.id === params.classId) || studentClasses[0];
  if (!student || !classRecord) return emptyState('Student record not found', 'The requested student could not be found in your class records.', '<button class="btn btn-small" data-action="back-students">Back to student list</button>');
  const percent = percentFor(classRecord, id);
  const grade = gradeOfPercent(percent);
  const semesters = student.semesters || [];
  const past = semesters.flatMap(s => s.subjects.map(subject => `<tr><td><b>${esc(subject.code)}</b><span class="table-sub">${esc(subject.title)}</span></td><td>${esc(s.label)}</td><td>${gradeOfPercent(subject.parts.reduce((sum, p) => sum + Number(p[1]) * Number(p[2] || 0) / 100, 0))?.gradePoint.toFixed(2) ?? '—'}</td></tr>`)).join('');
  const interventions = model.interventions.filter(i => i.studentId === id).map(i => `<div class="intervention-row"><div><b>${esc(i.title)}</b><small>${esc(i.course)} · Due ${fmtDate(i.dueDate)}</small><p>${esc(i.description)}</p>${i.outcome ? `<small>Outcome: ${esc(i.outcome)}</small>` : ''}</div>${pill(i.status)}</div>`).join('') || '<p class="fine-print">No academic support plans have been recorded for this student.</p>';
  const academicAlerts = model.notifications.filter(n => n.recipientId === id && n.category === 'academic');
  const acknowledgement = academicAlerts.length ? academicAlerts.every(n => n.read) ? 'All academic alerts have been read' : `${plural(academicAlerts.filter(n => !n.read).length, 'academic alert', 'academic alerts')} not yet read` : 'No academic alerts recorded';
  const ackLevel = academicAlerts.length ? (academicAlerts.every(n => n.read) ? 'success' : 'warning') : 'neutral';
  const appointmentHistory = model.appointments.filter(a => a.studentId === id).sort((a, b) => `${b.date}${b.time}`.localeCompare(`${a.date}${a.time}`)).map(a => `<div class="intervention-row"><div><b>${esc(a.course)} consultation · ${fmtDate(a.date)}</b><small>${esc(a.time)} · ${esc(a.mode)}</small>${a.notes ? `<p>${esc(a.notes)}</p>` : ''}</div>${pill(a.status)}</div>`).join('') || '<p class="fine-print">No consultations have been recorded for this student.</p>';
  const appointmentButton = `<button class="btn btn-small" data-action="new-appointment-for" data-id="${id}">Schedule consultation</button>`;
  return `${sectionHead('Student profile', 'Review academic performance, record history, and advising needs.', `<button class="btn btn-quiet" data-action="back-students">${ic('arrow-left')} Back to student list</button>`)}<section class="panel student-profile-head"><span class="large-avatar">${initials(fullName(student))}</span><div><span class="eyebrow">STUDENT RECORD</span><h2>${esc(fullName(student))}</h2><p>${esc(student.studentNo)} · ${esc(student.program)} · ${esc(classRecord.section)}</p><div class="profile-head-status"><span class="pill ${ackLevel}">${esc(acknowledgement)}</span></div></div><div class="profile-actions">${appointmentButton}</div></section><div class="stats-grid">${statBlock(
  'Current subject',
  classRecord.subjects?.subject_code ||
  classRecord.subject_code ||
  classRecord.code ||
  '—',
  classRecord.subjects?.subject_name ||
  classRecord.subject_name ||
  classRecord.title ||
  classRecord.section
)}${statBlock('Current percentage', percent === null ? '—' : `${percent.toFixed(1)}%`, 'Based on class assessments')}${statBlock('Grade point', grade?.gradePoint.toFixed(2) ?? '—', grade?.description || 'Incomplete')}${statBlock('Standing', statusMeta(standingFor(percent))[0], 'Based on current thresholds', standingFor(percent) === 'failed' ? 'danger' : standingFor(percent) === 'risk' ? 'warning' : '')}</div><div class="dashboard-columns"><section class="panel"><div class="panel-heading"><div><span class="eyebrow">CURRENT ASSESSMENTS</span><h2>${esc(classRecord.code)} · ${esc(
  classRecord.subjects?.subject_name ||
  classRecord.subject_name ||
  classRecord.title ||
  classRecord.section
)}</h2></div>${pill(standingFor(percent))}</div><div class="table-wrap"><table class="data-table"><thead><tr><th>Assessment</th><th>Weight</th><th>Score</th><th>Weighted score</th></tr></thead><tbody>${(classRecord.assessments || []).map((a, index) => `<tr><td>${esc(a.name)}</td><td>${a.weight}%</td><td>${classRecord.grades?.[id]?.[index] ?? '—'}</td><td>${classRecord.grades?.[id]?.[index] == null ? '—' : (classRecord.grades[id][index] * a.weight / 100).toFixed(2)}</td></tr>`).join('')}</tbody></table></div><p class="fine-print">These scores also appear in the student's academic evaluation.</p></section><section class="panel"><div class="panel-heading"><div><h2>Academic support plans</h2></div></div>${interventions}</section></div><section class="panel"><div class="panel-heading"><div><h2>Advising consultations</h2></div></div><div class="intervention-list">${appointmentHistory}</div></section><section class="panel"><div class="panel-heading"><div><h2>Previous academic records</h2></div></div><div class="table-wrap"><table class="data-table"><thead><tr><th>Subject</th><th>Semester</th><th>Grade point</th></tr></thead><tbody>${past || '<tr><td colspan="3">No previous academic records are available.</td></tr>'}</tbody></table></div></section>`;
}

function studentAppointmentClasses() {
  return serverStudentEnrollments.filter(enrollment => {
    const c = enrollment.classes;
    return enrollment.status === 'enrolled' &&
      c?.academic_year === '2026-2027' &&
      c?.semester === '1st Semester' &&
      c?.teacher_id;
  });
}

function renderAppointments() {
  const appointments = myAppointments().slice().sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
  const eligibleClasses = studentAppointmentClasses();
  const personOptions = isStudent()
  ? [...new Map(
      eligibleClasses.map(e => [
        e.classes.teacher_id,
        e.classes.instructor_name || 'Assigned faculty'
      ])
    )].map(([id, name]) =>
      `<option value="${esc(id)}">${esc(name)}</option>`
    ).join('')
  : allFacultyStudents().map(s =>
      `<option value="${s.id}">${esc(fullName(s))} · ${esc(s.studentNo)}</option>`
    ).join('');  const appointmentRows = appointments.map(appointmentCard).join('') || emptyState('No appointments recorded', 'Request or schedule a consultation to begin an advising record.');
  return `${sectionHead('Advising appointments', 'Request, schedule, and review advising consultations. Requests, decisions, and consultation records are shared between students and faculty.')}<div class="office-hours-strip"><span class="office-hours-icon">${ic('clock')}</span><div><b>Faculty consultation hours</b><small>${esc(availabilityText())} · 30-minute consultation slots</small></div>${isTeacher() ? '<span class="fine-print">Update these hours under consultation availability.</span>' : '<span class="pill success">Available for requests</span>'}</div><div class="appointment-layout"><section class="panel appointment-create"><div class="panel-heading"><div><h2>${isStudent() ? 'Request an appointment' : 'Schedule a consultation'}</h2></div></div><form id="appointmentForm"><label>${isStudent() ? 'Faculty adviser' : 'Student'}<select name="otherId" required>${personOptions}</select></label>
<label>Subject
  <select name="course" required>
    ${isTeacher()
      ? classesForStudent(allFacultyStudents()[0]?.id)
          .map(c => {
            const code =
              c.subjects?.subject_code ||
              c.subject_code ||
              c.code;

return `<option value="${esc(c.id)}">${esc(code)} · ${esc(c.section)}</option>`;
          }).join('')
      : eligibleClasses
      .filter(e =>
      e.classes.teacher_id ===
      eligibleClasses[0]?.classes?.teacher_id
    )
    .map(e => {
      const c = e.classes;
      const subject = c.subjects;

      return `<option value="${esc(c.id)}"
        data-teacher="${esc(c.teacher_id)}">
        ${esc(subject.subject_code)} ·
        ${esc(subject.subject_name)}
      </option>`;
    })
    .join('')
    }
  </select>
</label>
<div class="form-grid"><label>Date<input name="date" type="date" min="${localDateString()}" required></label><label>Time<select name="time" required>${appointmentTimeOptions()}</select></label></div><label>Consultation method<select name="mode"><option>On campus</option><option>Online</option></select></label><label>Location or meeting details<input name="location" maxlength="100" placeholder="Room number or online meeting details"></label><label>Reason for consultation<textarea name="reason" rows="3" maxlength="500" required placeholder="Briefly describe the purpose of the consultation"></textarea></label><button class="btn btn-primary" type="submit">Send appointment request</button><p class="fine-print">The other participant will see this request and receive an in-app notification. This demonstration does not send email or text messages.</p></form></section><section class="panel appointments-panel"><div class="panel-heading"><div><h2>Appointment history</h2></div><span class="fine-print">${plural(appointments.length, 'record', 'records')}</span></div><div class="appointment-list">${appointmentRows}</div></section></div>${isTeacher() ? `<section class="panel availability-panel"><div class="panel-heading"><div><h2>Manage consultation availability</h2></div></div><form id="availabilityForm" class="availability-form"><div class="availability-days"><span>Available days</span>${['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'].map((day, index) => `<label><input type="checkbox" name="day" value="${index}" ${model.availability.days.includes(index) ? 'checked' : ''}>${day.slice(0, 3)}</label>`).join('')}</div><div class="form-grid availability-times"><label>Start time<input type="time" name="start" value="${model.availability.start}" required></label><label>End time<input type="time" name="end" value="${model.availability.end}" required></label></div><button class="btn" type="submit">Save consultation availability</button></form></section>` : ''}`;
}

function renderAdvising() {
  const concerns = serverFacultyClasses.flatMap(c =>
    serverClassRows(c.id)
      .filter(row =>
        ['risk', 'failed'].includes(row.standing)
      )
      .map(row => ({
        ...row,
        classId: c.id,
        course:
          c.subjects?.subject_code ||
          c.subject_code ||
          c.code ||
          ''
      }))
  );

  const uniqueConcernCount = new Set(
  concerns.map(row => row.student.id)
).size;
  const interventions = serverFacultyInterventions.map(i => `<div class="intervention-row"><div><b>${esc(i.title)}</b><small>${esc(i.studentName || 'Unknown student')} · ${esc(i.course)} · Due ${fmtDate(i.dueDate)}</small><p>${esc(i.description)}</p>${i.outcome ? `<small>Outcome: ${esc(i.outcome)}</small>` : ''}<details class="outcome-editor"><summary>Record progress or outcome</summary><form class="outcome-form" data-form="intervention-outcome" data-id="${i.id}"><textarea name="outcome" rows="2" maxlength="500" placeholder="Record progress, result, or remaining concern">${esc(i.outcome || '')}</textarea><button class="btn btn-small btn-quiet" type="submit">Save outcome</button></form></details></div><div class="intervention-actions">${pill(i.status)}<select data-intervention-status="${i.id}" aria-label="Update support plan status"><option value="planned" ${i.status === 'planned' ? 'selected' : ''}>Planned</option><option value="in-progress" ${i.status === 'in-progress' ? 'selected' : ''}>In progress</option><option value="completed" ${i.status === 'completed' ? 'selected' : ''}>Completed</option></select></div></div>`).join('') || emptyState('No academic support plans', 'Create an academic support plan for a student who needs assistance.');
  return `${sectionHead('Advising and support plans', 'Review students requiring attention, schedule advising consultations, and document academic support plans.')}<div class="dashboard-columns"><div class="bento-col"><section class="panel"><div class="panel-heading"><div><h2>Students requiring attention</h2></div><span class="fine-print">${plural(uniqueConcernCount, 'student', 'students')} requiring attention</span></div><div class="attention-list">${concerns.map(row => `<div class="attention-row"><span class="avatar small-avatar">${initials(fullName(row.student))}</span><div><button class="table-link" data-action="student-detail" data-id="${row.student.id}">${esc(fullName(row.student))}</button><small>${esc(row.course)} · ${row.percent?.toFixed(1) ?? '—'}%</small></div>${pill(row.standing)}<button class="text-button" data-action="new-appointment-for" data-id="${row.student.id}">Schedule consultation ${ic('arrow-right')}</button></div>`).join('') || emptyState('No students requiring attention', 'Students who meet the configured academic alert thresholds will appear here.')}</div></section><section class="panel"><div class="panel-heading"><div><h2>Support plan tracker</h2></div><span class="fine-print">${plural(serverFacultyInterventions.length, 'plan', 'plans')}</span></div><div class="intervention-list">${interventions}</div></section></div><div class="bento-col"><section class="panel"><div class="panel-heading"><div><h2>New academic support plan</h2></div></div><form id="interventionForm"><label>Student<select name="studentId" required>${allFacultyStudents().map(s => `<option value="${s.id}">${esc(fullName(s))}</option>`).join('')}</select></label>
<label>Subject
  <select name="course" required>
    ${classesForStudent(allFacultyStudents()[0]?.id)
      .map(c => {
        const code =
          c.subjects?.subject_code ||
          c.subject_code ||
          c.code;

        return `<option value="${esc(code)}">${esc(code)} · ${esc(c.section)}</option>`;
      }).join('')}
  </select>
</label>
<label>Support plan title<input name="title" maxlength="100" required placeholder="For example, weekly writing consultations"></label><label>Recommended action<textarea name="description" rows="3" required placeholder="Describe the academic support activities to be completed"></textarea></label><label>Target date<input type="date" name="dueDate" min="${localDateString()}" required></label><button class="btn btn-primary" type="submit">Create support plan</button></form></section></div></div><section class="panel threshold-panel">
  <div class="panel-heading">
    <div>
      <h2>Academic alert thresholds</h2>
    </div>
  </div>

  <div class="threshold-form">
    <label>
      Minimum passing percentage
      <input type="number" value="75" readonly>
    </label>

    <label>
      At-risk grade point
      <input type="text" value="3.00" readonly>
    </label>
  </div>

    <p class="fine-print">
    Academic alert thresholds follow the system grading
    policy and are synchronized with the database.
  </p>
</section>`;
}

function renderAlerts() {
  const notifications = myNotifications().filter(n => params.alertFilter === 'all' || (params.alertFilter === 'unread' && !n.read) || n.category === params.alertFilter);
  const rows = notifications.map(n => `<article class="notification-row ${n.read ? 'is-read' : 'unread'}"><span class="notification-symbol ${n.level}">${ic(n.category === 'academic' ? (n.level === 'success' ? 'check-circle' : 'alert') : n.category === 'appointment' ? 'appointments' : 'info')}</span><div class="notification-copy"><div class="notification-top"><span class="eyebrow">${esc(n.category)}</span><time>${fmtDateTime(n.createdAt)}</time></div><strong>${esc(n.title)}</strong><p>${esc(n.message)}</p>${n.related ? `<small>Related subject: ${esc(n.related)}</small>` : ''}</div>${n.read ? '<span class="read-label">Read</span>' : `<button class="text-button" data-action="mark-read" data-id="${n.id}">Mark as read</button>`}</article>`).join('');
  return `<div class="page-narrow">${sectionHead('Notifications', 'Review academic alerts, appointment updates, and record notices addressed to your account.', unreadCount() ? '<button class="btn btn-quiet" data-action="mark-all-read">Mark all as read</button>' : '')}<div class="filter-tabs"><button class="tab ${params.alertFilter === 'all' ? 'active' : ''}" data-action="alert-filter" data-filter="all">All</button><button class="tab ${params.alertFilter === 'unread' ? 'active' : ''}" data-action="alert-filter" data-filter="unread">Unread (${unreadCount()})</button><button class="tab ${params.alertFilter === 'academic' ? 'active' : ''}" data-action="alert-filter" data-filter="academic">Academic</button><button class="tab ${params.alertFilter === 'appointment' ? 'active' : ''}" data-action="alert-filter" data-filter="appointment">Appointments</button></div><section class="panel notification-panel">${rows || emptyState('No notifications to display', 'Notifications matching the selected filter will appear here.')}</section></div>`;
}

function renderProfile() {
  if (
    !serverAccount ||
    (isStudent() && !serverStudentProfile)
  ) {
    return sectionHead(
      'Profile and settings',
      'Account information is not yet available.'
    );
  }

  const person = currentUser();

  const fields = isStudent()
    ? [
        ['first', 'First name', 'text', 100],
        ['middle', 'Middle name', 'text', 100],
        ['last', 'Last name', 'text', 100],
        ['email', 'Email address', 'email', 255],
        ['mobile', 'Mobile number', 'tel', 30],
        ['address', 'Address', 'text', 1000]
      ]
    : [
        ['first', 'First name', 'text', 100],
        ['last', 'Last name', 'text', 100],
        ['email', 'Email address', 'email', 255]
      ];

  const readonlyFields = isStudent()
    ? [
        ['Date of birth', person.dob],
        ['Student number', serverStudentProfile.student_number],
        ['Program', serverStudentProfile.program],
        [
          'Year level and section',
          [
            serverStudentProfile.year_level,
            person.section
          ].filter(Boolean).join(' · ')
        ]
      ]
    : [
        ['Department', person.department]
      ];

  const readonlyView = readonlyFields.map(
    ([label, value]) => `
      <div class="profile-detail">
        <dt>${esc(label)}</dt>
        <dd>${esc(value || '—')}</dd>
      </div>
    `
  ).join('');

  const view = params.profileEditing
    ? fields.map(([key, label, type, max]) => `
        <label>
          ${esc(label)}
          <input
            name="${key}"
            type="${type}"
            maxlength="${max}"
            value="${esc(person[key] || '')}"
            ${['first', 'last', 'email'].includes(key)
              ? 'required'
              : ''}
          >
        </label>
      `).join('')
    : fields.map(([key, label]) => `
        <div class="profile-detail">
          <dt>${esc(label)}</dt>
          <dd>${esc(person[key] || '—')}</dd>
        </div>
      `).join('');

  return `
    ${sectionHead(
      'Profile and settings',
      'Manage your personal information and account security.'
    )}

    <div class="profile-layout">

      <div class="bento-col">
        <section class="panel">

          <div class="profile-identity">
            <span class="large-avatar">
              ${initials(fullName(person))}
            </span>

            <div>
              <h2>${esc(fullName(person))}</h2>
              <p>
                ${isStudent()
                  ? `${esc(serverStudentProfile.student_number || '')}
                    · ${esc(serverStudentProfile.program || '')}`
                  : 'Faculty · Polytechnic University of the Philippines'}
              </p>
            </div>

            <span class="account-role">
              ${isStudent() ? 'STUDENT' : 'FACULTY'}
            </span>
          </div>

          <div class="profile-toolbar">
            <span class="eyebrow">
              PERSONAL INFORMATION
            </span>

            <div class="profile-tools">
              <button
                class="btn btn-small
                  ${params.profileEditing
                    ? 'btn-ghost'
                    : 'btn-quiet'}"
                data-action="toggle-profile-edit"
              >
                ${params.profileEditing
                  ? 'Cancel editing'
                  : 'Edit profile'}
              </button>

              <button
                class="btn btn-small btn-ghost mobile-only"
                data-action="logout"
                type="button"
              >
                ${ic('logout')} Sign out
              </button>
            </div>
          </div>

          ${params.profileEditing
            ? `
              <form id="profileForm" class="profile-form">
                ${view}

                <button
                  class="btn btn-primary"
                  type="submit"
                >
                  Save profile
                </button>
              </form>

              <dl class="profile-details">
                ${readonlyView}
              </dl>
            `
            : `
              <dl class="profile-details">
                ${view}
                ${readonlyView}
              </dl>
            `}

        </section>
      </div>

      <div class="bento-col">

        <section class="panel security-panel">

          <div class="panel-heading">
            <div>
              <h2>Change password</h2>
            </div>
          </div>

          <form id="passwordForm">

            <label>
              Current password
              <input
                type="password"
                name="oldPassword"
                required
                autocomplete="current-password"
              >
            </label>

            <label>
              New password
              <input
                type="password"
                name="newPassword"
                minlength="8"
                required
                autocomplete="new-password"
              >
            </label>

            <label>
              Confirm new password
              <input
                type="password"
                name="confirmPassword"
                minlength="8"
                required
                autocomplete="new-password"
              >
            </label>

            <p class="msg" id="passwordMessage">
              ${esc(params.passwordMessage || '')}
            </p>

            <button
              class="btn btn-primary"
              type="submit"
            >
              Update password
            </button>

          </form>

          <div class="notice-box">
            <b>Account security</b>
            <p>
              Use a strong, unique password containing
              at least 8 characters. Your current password
              is required to authorize any password change.
            </p>
          </div>

        </section>

      </div>

    </div>
  `;
}

function render() {
  pageNav();
  const pageEntry = (isStudent() ? studentPages : teacherPages).find(entry => entry[0] === params.page);
  document.title = `${pageEntry ? pageEntry[1] : params.page} | SINTALA`;
  const views = {
    Dashboard: isStudent() ? studentDashboard : teacherDashboard,
    Evaluation: renderEvaluation,
    Curriculum: renderCurriculum,
    Records: renderRecords,
    Classes: renderClasses,
    Gradebook: renderGradebook,
    Students: renderStudents,
    Advising: renderAdvising,
    Appointments: renderAppointments,
    Alerts: renderAlerts,
    Profile: renderProfile
  };
  const view = views[params.page] || views.Dashboard;
  app.innerHTML = view();
  const globalSearch = document.getElementById('globalSearch');
  if (globalSearch && globalSearch.value !== params.search) globalSearch.value = params.search;
  const manager = document.getElementById('assessmentManager');
  if (manager && params.assessmentManagerOpen) manager.hidden = false;
}

function updateGrade(classId, studentId, index, value, quiet) {
  const classRecord = classById(classId);
  if (!classRecord || !classRecord.grades[studentId]) return false;
  if (value !== '' && (!Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > 100)) { toast('Enter a valid score between 0 and 100.', 'error'); return false; }
  const oldStanding = standingFor(percentFor(classRecord, studentId));
  classRecord.grades[studentId][index] = value === '' ? null : Number(value);
  checkGradeTransition(classRecord, studentId, oldStanding, false);
  addActivity(`Grade updated for ${studentName(studentId)} in ${classRecord.code}`);
  persist(quiet ? '' : 'Grade saved and student academic record updated');
  return true;
}

async function cancelServerAppointment(id) {
  try {
    await requestFacultyAvailability({
      action: 'cancel-appointment',
      appointment_id: id
    });

    await loadServerAppointments();
    toast('Appointment cancelled successfully.');
    render();
  } catch (error) {
    console.error('Appointment cancellation error:', error);
    toast(
      error.message || 'Unable to cancel appointment.',
      'error'
    );
  }
}

async function respondToServerAppointment(id, decision) {
  try {
    await requestFacultyAvailability({
      action: 'respond-to-appointment',
      appointment_id: id,
      decision: decision
    });
    await loadServerAppointments();
    toast(
      decision === 'approve'
        ? 'Appointment accepted successfully.'
        : 'Appointment declined successfully.'
    );
    render();
  } catch (error) {
    console.error('Appointment response error:', error);
    toast(
      error.message || 'Unable to respond to appointment.',
      'error'
    );
  }
}

async function completeServerAppointment(id) {
  const appointment = serverAppointments.find(
    a => a.id === id
  );
  if (!appointment) {
    toast('Appointment not found.', 'error');
    return;
  }
  if (role !== 'teacher') return;
  if (appointment.status !== 'confirmed') {
    toast(
      'Only confirmed appointments can be completed.',
      'error'
    );
    return;
  }

  const scheduledTime = new Date(
    `${appointment.date}T${appointment.time}:00+08:00`
  ).getTime();
  if (Date.now() < scheduledTime + 30 * 60 * 1000) {
    toast(
      'The scheduled consultation has not ended yet.',
      'error'
    );
    return;
  }

  try {
    await requestFacultyAvailability({
      action: 'complete-appointment',
      appointment_id: id
    });
    await loadServerAppointments();
    toast('Consultation completed successfully.');
    render();
  } catch (error) {
    console.error('Consultation completion error:', error);
    toast(
      error.message || 'Unable to complete consultation.',
      'error'
    );
  }
}

function updateAppointmentStatus(id, status) {
    if (status === 'completed') {
    return completeServerAppointment(id);
  }
  if (status === 'confirmed' || status === 'approved') {
    return respondToServerAppointment(id, 'approve');
  }
  if (status === 'declined') {
    return respondToServerAppointment(id, 'decline');
  }
  if (status === 'cancelled') {
    return cancelServerAppointment(id);
  }
  const appointment = model.appointments.find(a => a.id === id);
  if (!appointment || !['pending', 'confirmed'].includes(appointment.status)) return;
  if ((isStudent() && appointment.studentId !== userId) || (isTeacher() && appointment.teacherId !== userId)) return;
  if (!['confirmed', 'declined', 'cancelled', 'completed'].includes(status)) return;
  if (status === 'completed' && (!isTeacher() || appointment.status !== 'confirmed')) return;
  if (appointment.status === 'pending') {
    if (status === 'cancelled' && appointment.initiatedBy !== role) return;
    if (['confirmed', 'declined'].includes(status) && appointment.initiatedBy === role) return;
  }
  if (status !== 'confirmed') delete appointment.proposedSchedule;
  appointment.status = status;
  appointment.updatedAt = new Date().toISOString();
  const actionText = ({ confirmed: 'confirmed', declined: 'declined', cancelled: 'cancelled', completed: 'marked as completed' })[status];
  notifyAppointment(appointment, `Appointment ${actionText}`, `${isStudent() ? fullName(currentStudent()) : 'Prof. Maria Reyes'} ${actionText} the ${appointment.course} consultation scheduled for ${fmtDate(appointment.date)} at ${appointment.time}.`);
  addActivity(`Appointment ${appointment.id} ${actionText}`);
  persist(`Appointment ${actionText}`);
  render();
}

async function createAppointment(form) {
  const data = new FormData(form);
  const mode = String(data.get('mode') || 'On campus');
  const otherId = String(data.get('otherId') || '');
  const classId = String(data.get('course') || '');
  const date = String(data.get('date') || '');
  const time = String(data.get('time') || '');
  const reason = String(data.get('reason') || '').trim();

  if (!isFutureDateTime(date, time)) {
    throw new Error('Choose a valid future date and time.');
  }
  if (reason.length < 8) {
    throw new Error(
      'Provide at least 8 characters for the consultation reason.'
    );
  }
  let payload;
  if (isStudent()) {
    const selectedClass = studentAppointmentClasses()
      .find(e => e.classes.id === classId);
    if (!selectedClass) {
      throw new Error('Select a valid enrolled subject.');
    }
    if (selectedClass.classes.teacher_id !== otherId) {
      throw new Error(
        'The selected professor does not teach this subject.'
      );
    }
    payload = {
      action: 'create-student-appointment',
      class_id: classId,
      appointment_date: `${date}T${time}:00+08:00`,
      reason: reason,
      mode: mode
    };
  } else if (isTeacher()) {

    const selectedStudent = allFacultyStudents()
      .find(student => student.id === otherId);
    if (!selectedStudent) {
      throw new Error('Select a valid student.');
    }

    const selectedClass = classesForStudent(otherId)
      .find(c => c.id === classId);
    if (!selectedClass) {
      throw new Error(
        'The selected student is not enrolled in this class.'
      );
    }

    payload = {
      action: 'create-faculty-appointment',
      student_id: otherId,
      class_id: classId,
      appointment_date: `${date}T${time}:00+08:00`,
      reason: reason,
      mode: mode    };
  } else {
    throw new Error('Unauthorized appointment request.');
  }

  const submitButton = form.querySelector(
    'button[type="submit"]'
  );
  if (submitButton) {
    submitButton.disabled = true;
  }

  try {
    await requestFacultyAvailability(payload);
    await loadServerAppointments();
    toast('Appointment request sent successfully.');
    render();
  } finally {
    if (submitButton) {
      submitButton.disabled = false;
    }
  }
}
async function saveReschedule(form) {
  const appointment = serverAppointments.find(
    a => a.id === form.dataset.id
  );
  if (
    !appointment ||
    !['pending', 'confirmed'].includes(appointment.status) ||
    appointment.proposedSchedule?.status === 'pending'
  ) {
    toast('This appointment cannot be rescheduled.', 'error');
    return;
  }

  const data = new FormData(form);
  const date = String(data.get('date') || '');
  const time = String(data.get('time') || '');
  const reason = String(data.get('reason') || '').trim();

  if (!isFutureDateTime(date, time)) {
    toast('Choose a future date and time.', 'error');
    return;
  }
  if (
    date === appointment.date &&
    time === appointment.time
  ) {
    toast('Choose a different schedule.', 'error');
    return;
  }
  if (!reason) {
    toast('Provide a rescheduling reason.', 'error');
    return;
  }
  const submitButton = form.querySelector(
    'button[type="submit"]'
  );
  if (submitButton) submitButton.disabled = true;
  try {
    await requestFacultyAvailability({
      action: 'propose-appointment-reschedule',
      appointment_id: appointment.id,
      proposed_date: `${date}T${time}:00+08:00`,
      reason: reason
    });

    await loadServerAppointments();
    toast('Proposed schedule sent successfully.');
    render();
  } catch (error) {
    console.error('Rescheduling error:', error);
    toast(
      error.message || 'Unable to propose schedule.',
      'error'
    );
  } finally {
    if (submitButton) submitButton.disabled = false;
  }
}

async function withdrawServerReschedule(id) {
  try {
    await requestFacultyAvailability({
      action: 'withdraw-appointment-reschedule',
      appointment_id: id
    });

    await loadServerAppointments();
    toast('Proposed schedule withdrawn successfully.');
    render();
  } catch (error) {
    console.error('Reschedule withdrawal error:', error);
    toast(
      error.message || 'Unable to withdraw proposed schedule.',
      'error'
    );
  }
}

async function respondToReschedule(id, response) {
  if (response === 'withdraw') {
  return withdrawServerReschedule(id);
}
  const appointment = serverAppointments.find(
    a => a.id === id
  );
  const proposal = appointment?.proposedSchedule;
  if (
    !appointment ||
    !['pending', 'confirmed'].includes(appointment.status) ||
    proposal?.status !== 'pending'
  ) {
    toast('This proposal is no longer available.', 'error');
    return;
  }
  if (proposal.initiatedBy === role) {
    toast(
      'The other participant must respond to this proposal.',
      'error'
    );
    return;
  }
  const decision = response === 'decline'
    ? 'reject'
    : response;
  if (!['accept', 'reject'].includes(decision)) {
    return;
  }
  try {
    await requestFacultyAvailability({
      action: 'respond-to-appointment-reschedule',
      appointment_id: id,
      decision: decision
    });
    await loadServerAppointments();
    toast(
      decision === 'accept'
        ? 'New appointment schedule accepted.'
        : 'Proposed schedule declined.'
    );
    render();
  } catch (error) {
    console.error('Reschedule response error:', error);
    toast(
      error.message || 'Unable to process proposal.',
      'error'
    );
  }
}

async function saveAvailability(form) {
  if (!isTeacher()) {
    toast(
      'Only faculty members can change consultation availability.',
      'error'
    );
    return;
  }
  try {
    const data = new FormData(form);
    const days = data.getAll('day')
      .map(Number)
      .filter(value =>
        Number.isInteger(value) &&
        value >= 0 &&
        value <= 6
      );

    const start = String(data.get('start') || '');
    const end = String(data.get('end') || '');

    if (!days.length) {
      throw new Error(
        'Select at least one available day.'
      );
    }

    if (
      !start ||
      !end ||
      !TIME_PATTERN.test(start) ||
      !TIME_PATTERN.test(end) ||
      start >= end
    ) {
      throw new Error(
        'Enter valid consultation hours.'
      );
    }

    if (toMinutes(end) - toMinutes(start) < 30) {
      throw new Error(
        'Consultation hours must allow at least one 30-minute consultation slot.'
      );
    }

    const records = await requestFacultyAvailability({
      action: 'save-faculty-availability',
      days: [...new Set(days)].sort((a, b) => a - b),
      start_time: start,
      end_time: end
    });

    model.availability = {
      teacherId: serverAccount.id,
      days: records.map(record => Number(record.day_of_week)),
      start: records[0].start_time.slice(0, 5),
      end: records[0].end_time.slice(0, 5),
      slotMinutes: 30
    };

    console.log(
      'Faculty availability saved to Supabase:',
      records
    );

    toast('Consultation availability saved successfully.');

    render();

  } catch (error) {
    console.error(
      'Faculty availability saving error:',
      error
    );

    toast(error.message, 'error');
  }
}

async function createIntervention(form) {
  const data = new FormData(form);
  const studentId = String(data.get('studentId') || '');
  const course = String(data.get('course') || '').trim();
  const title = String(data.get('title') || '').trim();
  const description = String(data.get('description') || '').trim();
  const dueDate = String(data.get('dueDate') || '');

  // Identify the selected class.
  const matchingClasses = serverFacultyClasses.filter(c =>
    (
      c.id === course ||
      (c.subjects?.subject_code || c.subject_code || c.code) === course
    ) &&
    studentsForClass(c.id).some(s => s.id === studentId)
  );
  if (matchingClasses.length !== 1) {
    toast('Select a valid student and assigned class.', 'error');
    return;
  }

  const classRecord = matchingClasses[0];
  // Validate the submitted information.
  if (!title || title.length > 100) {
    toast('Enter a valid support plan title.', 'error');
    return;
  }
  if (description.length < 10 || description.length > 2000) {
    toast(
      'Recommended action must contain 10 to 2000 characters.',
      'error'
    );
    return;
  }
  if (!dueDate) {
    toast('Select a follow-up date.', 'error');
    return;
  }

  const submitButton = form.querySelector('[type="submit"]');
  if (submitButton) {
    if (submitButton.disabled) return;
    submitButton.disabled = true;
  }

  try {
    const csrfToken = await getCurriculumCsrfToken();
    const response = await fetch(
      '../backend/public/curriculum.php',
      {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken
        },
        body: JSON.stringify({
          action: 'create-intervention',
          student_id: studentId,
          class_id: classRecord.id,
          title: title,
          description: description,
          due_date: dueDate
        })
      }
    );

    const result = await response.json();
    if (!response.ok || !result.success) {
      throw new Error(
        result.message || 'Unable to create support plan.'
      );
    }

    form.reset();
    await loadServerFacultyInterventions();
    toast('Academic support plan created successfully.');
  } catch (error) {
    console.error('Support plan creation error:', error);
    toast(
      error.message || 'Unable to create support plan.',
      'error'
    );
  } finally {
    if (submitButton) {
      submitButton.disabled = false;
    }
  }
}

function saveThresholds(form) {
  throw new Error(
    'Academic alert thresholds are fixed by the system grading policy.'
  );
}

async function saveConsultation(form) {
  const appointment = serverAppointments.find(
    a => a.id === form.dataset.id
  );
  if (
    role !== 'teacher' ||
    !appointment ||
    appointment.status !== 'confirmed'
  ) {
    toast(
      'Only the assigned faculty can complete a confirmed consultation.',
      'error'
    );
    return;
  }

  const data = new FormData(form);
  const notes = String(
    data.get('notes') || ''
  ).trim();
  const recommendation = String(
    data.get('recommendation') || ''
  ).trim();
  if (notes.length < 5 && recommendation.length < 5) {
    toast(
      'Provide consultation notes or a recommendation.',
      'error'
    );
    return;
  }
  if (notes.length > 5000 || recommendation.length > 5000) {
    toast(
      'Consultation content must not exceed 5000 characters per field.',
      'error'
    );
    return;
  }
  const submitButton = form.querySelector('[type="submit"]');
  if (submitButton) {
    if (submitButton.disabled) return;
    submitButton.disabled = true;
  }

  try {
    await requestFacultyAvailability({
  action: 'save-consultation',
  appointment_id: appointment.id,
  notes: notes,
  recommendation: recommendation
});
    await loadServerAppointments();
    toast('Consultation completed and notes saved.');
    render();
  } catch (error) {
    console.error('Consultation saving error:', error);
    toast(
      error.message || 'Unable to save consultation.',
      'error'
    );
  } finally {
    if (submitButton) {
      submitButton.disabled = false;
    }

  }
}

async function addAssessment(form) {
  const data = new FormData(form);
  const classId = params.classId || serverFacultyClasses[0]?.id;
  
  const assessmentName = String(
    data.get('name') || ''
  ).trim();
  const category = String(
    data.get('category') || ''
  );
  const weight = Number(data.get('weight'));

  // Validate class.
  if (!classId) {
    toast('Please select a class.', 'error');
    return;
  }

  // Validate assessment name.
  if (!assessmentName || assessmentName.length > 40) {
    toast('Enter a valid assessment name.', 'error');
    return;
  }

  // Validate weight.
  if (
    !Number.isFinite(weight) ||
    weight < 0.1 ||
    weight > 100
  ) {
    toast(
      'Assessment weight must be between 0.1 and 100.',
      'error'
    );
    return;
  }

  try {
    const csrfToken = await getCurriculumCsrfToken();
    const response = await fetch(
      '../backend/public/curriculum.php',
      {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken
        },
        body: JSON.stringify({
          action: 'add-class-assessment',
          class_id: classId,
          assessment_name: assessmentName,
          category: category,
          weight: weight
        })
      }
    );

    const result = await response.json();
    if (!response.ok || !result.success) {
      throw new Error(
        result.message || 'Unable to add assessment.'
      );
    }

    // Update the assessment cache.
    serverAssessmentsByClass[classId] = result.data || [];
    if (params.classId === classId || !params.classId) {
      serverClassAssessments =
        serverAssessmentsByClass[classId];
    }

    // Keep the assessment manager open.
    params.assessmentManagerOpen = true;
    form.reset();
    // Refresh the class record and computations.
    render();
    toast(
      'Assessment added and weights rebalanced successfully.',
      'success'
    );
  } catch (error) {
    console.error('Assessment creation error:', error);
    toast(
      error.message || 'Unable to add assessment.',
      'error'
    );
  }
}

async function saveWeights(form) {
  const classId =
    params.classId || serverFacultyClasses[0]?.id;
  const assessments =
    serverAssessmentsByClass[classId] || [];
  const data = new FormData(form);
  if (!classId || !assessments.length) {
    toast('No assessment structure found.', 'error');
    return;
  }

  const weights = assessments.map(assessment => {
    const value = data.get(`weight-${assessment.id}`);
    return {
      id: assessment.id,
      weight: value === null || value === ''
        ? NaN
        : Number(value)
    };
  });

  // Validate individual weights.
  if (
    weights.some(item =>
      !Number.isFinite(item.weight) ||
      item.weight < 0 ||
      item.weight > 100 ||
      Math.abs(
        item.weight * 10 - Math.round(item.weight * 10)
      ) > 0.000001
    )
  ) {
    toast(
      'Enter valid weights between 0 and 100 with at most one decimal place.',
      'error'
    );
    return;
  }

  // Validate total weight.
  const total = weights.reduce(
    (sum, item) => sum + Math.round(item.weight * 10),
    0
  );

  if (total !== 1000) {
    toast(
      `Assessment weights must total 100%. Current total: ${total / 10}%.`,
      'error'
    );
    return;
  }

  try {
    const csrfToken = await getCurriculumCsrfToken();
    const response = await fetch(
      '../backend/public/curriculum.php',
      {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken
        },
        body: JSON.stringify({
          action: 'update-assessment-weights',
          class_id: classId,
          weights: weights
        })
      }
    );

    const result = await response.json();
    if (!response.ok || !result.success) {
      throw new Error(
        result.message || 'Unable to save assessment weights.'
      );
    }

    // Update the shared assessment cache.
    serverAssessmentsByClass[classId] = result.data || [];
    if (params.classId === classId || !params.classId) {
      serverClassAssessments =
        serverAssessmentsByClass[classId];
    }

    params.assessmentManagerOpen = true;
    render();
    toast(
      'Assessment weights saved successfully.',
      'success'
    );
  } catch (error) {
    console.error('Assessment weights error:', error);
    toast(
      error.message || 'Unable to save assessment weights.',
      'error'
    );
  }
}

async function removeAssessment(id) {
  const classId =
    params.classId || serverFacultyClasses[0]?.id;
  const assessments =
    serverAssessmentsByClass[classId] || [];
  const assessment = assessments.find(
    item => item.id === id
  );

  if (!classId || !assessment) {
    toast('Assessment not found.', 'error');
    return;
  }
  // Retain at least one assessment.
  if (assessments.length <= 1) {
    toast(
      'At least one assessment must remain.',
      'error'
    );
    return;
  }

  // Check for existing student scores.
  const grades = serverGradesByClass[classId] || [];
  const recordedGrades = grades.filter(
  grade => grade.assessment_id === id
);

// Display the appropriate deletion warning.
const message = recordedGrades.length > 0
  ? `WARNING: "${assessment.assessment_name}" contains ` +
    `${recordedGrades.length} recorded student score(s).\n\n` +
    'Deleting this assessment will permanently delete all ' +
    'its associated student scores.\n\n' +
    'The remaining assessment weights will be rebalanced ' +
    'and student grades will be recalculated.\n\n' +
    'Do you want to continue?'
  : `Delete "${assessment.assessment_name}"?\n\n` +
    'The remaining assessment weights will be automatically rebalanced.';

const confirmed = window.confirm(message);
if (!confirmed) return;
  try {
    const csrfToken = await getCurriculumCsrfToken();
    const response = await fetch(
      '../backend/public/curriculum.php',
      {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken
        },
        body: JSON.stringify({
          action: 'delete-class-assessment',
          class_id: classId,
          assessment_id: id
        })
      }
    );

    const result = await response.json();
    if (!response.ok || !result.success) {
      throw new Error(
        result.message || 'Unable to delete assessment.'
      );
    }

// Remove deleted assessment scores from the local cache.
serverGradesByClass[classId] =
  (serverGradesByClass[classId] || []).filter(
    grade => grade.assessment_id !== id
  );

// Keep the assessment manager open.
params.assessmentManagerOpen = true;

// Retrieve the latest grades and assessment structure.
await loadServerClassGrades(classId);

// Synchronize the currently displayed class.
serverClassGrades = serverGradesByClass[classId] || [];
serverClassAssessments = serverAssessmentsByClass[classId] || [];

// Refresh the interface.
render();
    toast(
      'Assessment deleted and weights rebalanced successfully.',
      'success'
    );
  } catch (error) {
    console.error('Assessment deletion error:', error);
    toast(
      error.message || 'Unable to delete assessment.',
      'error'
    );
  }
}

async function requestInterventionUpdate(payload) {
  const csrfToken = await getCurriculumCsrfToken();
  const response = await fetch(
    '../backend/public/curriculum.php',
    {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrfToken
      },
      body: JSON.stringify(payload)
    }
  );

  const result = await response.json();
  if (!response.ok || !result.success) {
    throw new Error(
      result.message || 'Unable to update support plan.'
    );
  }
  return result;
}

async function saveInterventionOutcome(form) {
  if (role !== 'teacher') return;
  const item = serverFacultyInterventions.find(
    i => i.id === form.dataset.id
  );
  if (!item) {
    toast('The support plan could not be found.', 'error');
    return;
  }

  const data = new FormData(form);
  const outcome = String(data.get('outcome') || '').trim();
  if (outcome.length < 5 || outcome.length > 500) {
    toast(
      'Enter a progress note or outcome of 5 to 500 characters.',
      'error'
    );
    return;
  }

  const submitButton = form.querySelector('[type="submit"]');
  if (submitButton) {
    if (submitButton.disabled) return;
    submitButton.disabled = true;
  }

  try {
    await requestInterventionUpdate({
      action: 'update-intervention-outcome',
      intervention_id: item.id,
      outcome: outcome
    });
    item.outcome = outcome;
    render();
    toast('Support plan outcome saved successfully.');
  } catch (error) {
    console.error('Support plan outcome error:', error);
    toast(
      error.message || 'Unable to save support plan outcome.',
      'error'
    );
  } finally {
    if (submitButton) {
      submitButton.disabled = false;
    }
  }
}

async function updateIntervention(id, status) {
  if (role !== 'teacher') return;
  const item = serverFacultyInterventions.find(
    i => i.id === id
  );
  if (
    !item ||
    !['planned', 'in-progress', 'completed'].includes(status)
  ) {
    return;
  }
  if (item.status === status) return;
  const statusSelect = Array.from(
    document.querySelectorAll('[data-intervention-status]')
  ).find(element => element.dataset.interventionStatus === id);
  if (statusSelect) {
    if (statusSelect.disabled) return;
    statusSelect.disabled = true;
  }

  try {
    await requestInterventionUpdate({
      action: 'update-intervention-status',
      intervention_id: id,
      status: status
    });
    item.status = status;
    render();
    toast('Support plan status updated successfully.');
  } catch (error) {
    console.error('Support plan status error:', error);
    render();
    toast(
      error.message || 'Unable to update support plan status.',
      'error'
    );
  } finally {
    if (statusSelect) {
      statusSelect.disabled = false;
    }
  }
}

function parseCSV(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  const source = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (char === '"') {
      if (quoted && source[i + 1] === '"') { field += '"'; i++; } else quoted = !quoted;
    } else if (char === ',' && !quoted) { row.push(field.trim()); field = ''; }
    else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && source[i + 1] === '\n') i++;
      row.push(field.trim());
      if (row.some(value => value !== '')) rows.push(row);
      row = []; field = '';
    } else field += char;
  }
  row.push(field.trim());
  if (row.some(value => value !== '')) rows.push(row);
  return rows;
}

function rowsToMatrix(rows) {
  if (!rows.length) {
    throw new Error(
      'The selected file does not contain readable rows.'
    );
  }

  if (rows.length > 2001) {
    throw new Error(
      'Imports are limited to 2000 student rows.'
    );
  }

  const { assessments } = getServerImportContext();

  const normalizeHeader = value =>
    String(value ?? '')
      .trim()
      .toLowerCase();

  const headers = rows[0].map(normalizeHeader);

  const idAliases = [
    'student id',
    'student no',
    'student no.',
    'student number',
    'studentid',
    'studentno',
    'studentnumber',
    'id'
  ];

  const nameAliases = [
    'student name',
    'studentname',
    'name',
    'student'
  ];

  const idIndexes = headers
    .map((header, index) =>
      idAliases.includes(header) ? index : -1
    )
    .filter(index => index >= 0);

  const nameIndexes = headers
    .map((header, index) =>
      nameAliases.includes(header) ? index : -1
    )
    .filter(index => index >= 0);

  if (
    idIndexes.length > 1 ||
    nameIndexes.length > 1
  ) {
    throw new Error(
      'Duplicate student identification columns found.'
    );
  }

  const idIndex = idIndexes[0] ?? -1;
  const nameIndex = nameIndexes[0] ?? -1;

  if (idIndex < 0 && nameIndex < 0) {
    throw new Error(
      'The file needs a Student ID or Student Name column.'
    );
  }

  const assessmentIndexes = assessments.map(
    assessment => {
      const expected = normalizeHeader(
        assessment.assessment_name
      );

      const matches = headers
        .map((header, index) =>
          header === expected ? index : -1
        )
        .filter(index => index >= 0);

      if (matches.length > 1) {
        throw new Error(
          `Duplicate assessment column: ${assessment.assessment_name}`
        );
      }

      return matches[0] ?? -1;
    }
  );

  const mappedIndexes = assessmentIndexes.filter(
    index => index >= 0
  );

  if (!mappedIndexes.length) {
    throw new Error(
      'No assessment columns matched this class. Use the exact assessment names.'
    );
  }

  if (
    new Set(mappedIndexes).size !== mappedIndexes.length ||
    mappedIndexes.includes(idIndex) ||
    mappedIndexes.includes(nameIndex)
  ) {
    throw new Error(
      'Assessment headings are ambiguous.'
    );
  }

  return rows
    .slice(1)
    .filter(row =>
      row.some(value =>
        String(value ?? '').trim() !== ''
      )
    )
    .map(row => {
      const rawId = idIndex >= 0
        ? String(row[idIndex] ?? '').trim()
        : '';

      const rawName = nameIndex >= 0
        ? String(row[nameIndex] ?? '').trim()
        : '';

      const grades = assessmentIndexes.map(index => {
        if (index < 0) return undefined;

        const raw = String(
          row[index] ?? ''
        ).trim();

        if (raw === '') return undefined;

        const cleaned = raw
          .replace(/%$/, '')
          .trim();

        if (
          !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(cleaned)
        ) {
          return NaN;
        }

        return Number(cleaned);
      });

      return {
        rawId,
        rawName,
        grades
      };
    });
}

function getServerImportContext() {
  if (!serverAccount || serverAccount.role !== 'teacher') {
    throw new Error(
      'Only authenticated faculty members can import grades.'
    );
  }

  const classId = params.classId;

  const classRecord = serverFacultyClasses.find(
    item => item.id === classId
  );

  if (!classRecord) {
    throw new Error(
      'Please select one of your assigned classes.'
    );
  }

  const students = studentsForClass(classId);

  const assessments =
    serverAssessmentsByClass[classId] || [];

  if (!students.length) {
    throw new Error(
      'There are no enrolled students in this class.'
    );
  }

  if (!assessments.length) {
    throw new Error(
      'Create class assessments before importing grades.'
    );
  }

  return {
    classId,
    classRecord,
    students,
    assessments
  };
}

function stageImportRows(rows, fileName) {
  const context = getServerImportContext();

  const {
    classId,
    students,
    assessments
  } = context;

  pendingImport = null;

  if (!Array.isArray(rows) || !rows.length) {
    throw new Error(
      'No student rows were found in this file.'
    );
  }

  const normalize = value =>
    String(value ?? '').trim().toLowerCase();

  const staged = rows.map(row => {
    const rawId = normalize(row.rawId);
    const rawName = normalize(row.rawName);
    const suppliedId = normalize(row.studentId);

    let matches = [];

    if (rawId) {
      matches = students.filter(student =>
        normalize(student.studentNo) === rawId ||
        normalize(student.id) === rawId
      );
    } else if (rawName) {
      matches = students.filter(student =>
        normalize(fullName(student)) === rawName
      );
    } else if (suppliedId) {
      matches = students.filter(student =>
        normalize(student.id) === suppliedId
      );
    }

    const student =
      matches.length === 1 ? matches[0] : null;

    let issue = '';

    if (matches.length > 1) {
      issue = 'Ambiguous student record';
    } else if (!student || !student.enrollmentId) {
      issue = 'Student is not enrolled in this class';
    }

    const grades = Array.isArray(row.grades)
      ? row.grades
      : [];

    const supplied = assessments.map((_, index) => {
      const value = grades[index];

      if (
        value === undefined ||
        value === null ||
        String(value).trim() === ''
      ) {
        return undefined;
      }

      return Number(value);
    });

    if (
      !issue &&
      grades.length > assessments.length
    ) {
      issue = 'Too many assessment columns';
    }

    if (
      !issue &&
      supplied.some(value =>
        value !== undefined &&
        (
          !Number.isFinite(value) ||
          value < 0 ||
          value > 100
        )
      )
    ) {
      issue = 'One or more scores are outside the range of 0 to 100';
    }

    if (
      !issue &&
      !supplied.some(value => value !== undefined)
    ) {
      issue = 'No score values found';
    }

    return {
      studentId: student?.id || null,
      enrollmentId: student?.enrollmentId || null,
      studentName: student
        ? fullName(student)
        : (row.rawName || row.rawId || 'Unmatched record'),
      grades: supplied,
      issue
    };
  });

  // Identify duplicate student rows.
  const counts = new Map();

  staged.forEach(row => {
    if (!row.enrollmentId) return;

    counts.set(
      row.enrollmentId,
      (counts.get(row.enrollmentId) || 0) + 1
    );
  });

  staged.forEach(row => {
    if (
      row.enrollmentId &&
      counts.get(row.enrollmentId) > 1
    ) {
      row.issue = 'Duplicate student row';
    }
  });

  const valid = staged.filter(row => !row.issue);

  const updates = valid.reduce(
    (sum, row) =>
      sum + row.grades.filter(
        value => value !== undefined
      ).length,
    0
  );

  if (!updates) {
    throw new Error(
      'No valid grades were found. Check student numbers, assessment headings, and score ranges.'
    );
  }

  if (updates > 2000) {
    throw new Error(
      'A maximum of 2000 grades is allowed per import.'
    );
  }

  pendingImport = {
    fileName,
    rows: staged,
    validRows: valid.length,
    updateCount: updates,
    skippedRows: staged.length - valid.length,
    classId,
    assessments: assessments.map(assessment => ({
      id: assessment.id,
      name: assessment.assessment_name
    }))
  };

  render();

  toast(
    `${plural(valid.length, 'row', 'rows')} ready for review. No grades have been changed yet.`,
    'success'
  );
}

function renderImportPreview() {
  const classRecord = {
    assessments: pendingImport.assessments || []
  };
  const previewRows = pendingImport.rows.map(row => {
    const scoreSummary = row.grades.map((value, index) => value === undefined ? '' : `${esc(classRecord.assessments[index]?.name || `Assessment ${index + 1}`)}: ${esc(value)}`).filter(Boolean).join('<br>') || '—';
    return `<tr><td>${esc(row.studentName)}</td><td>${scoreSummary}</td><td>${row.issue ? '<span class="pill warning">Review</span>' : '<span class="pill success">Ready</span>'}</td><td>${esc(row.issue || 'Ready to import')}</td></tr>`;
  }).join('');
  return `<section class="panel import-preview" aria-labelledby="importPreviewTitle"><div class="panel-heading"><div><span class="eyebrow">IMPORT REVIEW</span><h2 id="importPreviewTitle">${esc(pendingImport.fileName)}</h2></div><span class="pill ${pendingImport.skippedRows ? 'warning' : 'success'}">${pendingImport.validRows} ready</span></div><p>${plural(pendingImport.updateCount, 'score', 'scores')} will be updated for ${plural(pendingImport.validRows, 'student row', 'student rows')}. ${plural(pendingImport.skippedRows, 'row', 'rows')} will be skipped. Blank cells leave existing scores unchanged. No grades have been changed yet.</p><div class="table-wrap"><table class="data-table import-preview-table"><thead><tr><th>Student</th><th>Scores to update</th><th>Status</th><th>Details</th></tr></thead><tbody>${previewRows}</tbody></table></div><div class="row-actions"><button class="btn btn-small btn-primary" data-action="apply-import">Apply ${plural(pendingImport.updateCount, 'score update', 'score updates')}</button><button class="btn btn-small btn-ghost" data-action="cancel-import">Cancel import</button></div></section>`;
}

let bulkImportInProgress = false;

async function applyImportRows(rows) {
  if (bulkImportInProgress) return;

  const stagedImport = pendingImport;

  if (!stagedImport) {
    throw new Error('No pending import found.');
  }

  const context = getServerImportContext();

  if (stagedImport.classId !== context.classId) {
    throw new Error(
      'The selected class has changed. Review the import again.'
    );
  }

  // Verify that the assessment structure has not changed.
  const currentAssessments = new Map(
    context.assessments.map(assessment => [
      assessment.id,
      assessment.assessment_name
    ])
  );

  if (
    stagedImport.assessments.length !==
      context.assessments.length ||
    stagedImport.assessments.some(assessment =>
      currentAssessments.get(assessment.id) !==
        assessment.name
    )
  ) {
    throw new Error(
      'The assessment structure has changed. Import the file again.'
    );
  }

  const activeEnrollments = new Set(
    context.students.map(
      student => student.enrollmentId
    )
  );

  const grades = [];

  rows.forEach(row => {
    if (!activeEnrollments.has(row.enrollmentId)) {
      throw new Error(
        'A student enrollment has changed. Review the import again.'
      );
    }

    row.grades.forEach((score, index) => {
      if (score === undefined) return;

      const assessment =
        stagedImport.assessments[index];

      if (!assessment?.id) {
        throw new Error(
          'Invalid assessment information.'
        );
      }

      grades.push({
        enrollment_id: row.enrollmentId,
        assessment_id: assessment.id,
        score: Number(score)
      });
    });
  });

  if (!grades.length || grades.length > 2000) {
    throw new Error(
      'Submit between 1 and 2000 grades per import.'
    );
  }

  bulkImportInProgress = true;

  const buttons = document.querySelectorAll(
    '[data-action="apply-import"], ' +
    '[data-action="cancel-import"], ' +
    '[data-action="choose-import"]'
  );

  buttons.forEach(button => {
    button.disabled = true;
  });

  try {
    const summary = await requestFacultyAvailability({
      action: 'bulk-save-class-grades',
      class_id: stagedImport.classId,
      grades
    });

    if (
      !summary ||
      summary.submitted !== grades.length ||
      !Number.isInteger(summary.saved) ||
      !Number.isInteger(summary.unchanged) ||
      summary.saved < 0 ||
      summary.unchanged < 0 ||
      summary.saved + summary.unchanged !== grades.length
    ) {
      throw new Error(
        'Unable to confirm the import result. Refresh the class record.'
      );
    }

    pendingImport = null;

    window.alert(
      'Grade import completed successfully.\n\n' +
      `Submitted: ${summary.submitted}\n` +
      `Saved or updated: ${summary.saved}\n` +
      `Unchanged: ${summary.unchanged}`
    );

    // Reload authoritative database records.
    window.location.reload();

  } catch (error) {
    console.error('Bulk grade import error:', error);

    pendingImport = null;
    render();

    toast(
      (error.message || 'Unable to confirm grade import.') +
      ' Refresh the class record before retrying.',
      'error'
    );

  } finally {
    bulkImportInProgress = false;

    buttons.forEach(button => {
      button.disabled = false;
    });
  }
}

async function confirmImport() {
  if (!pendingImport || bulkImportInProgress) {
    return;
  }

  if (pendingImport.classId !== params.classId) {
    throw new Error(
      'The selected class has changed. Review the import again.'
    );
  }

  const validRows = pendingImport.rows.filter(
    row => !row.issue
  );

  if (!validRows.length) {
    throw new Error(
      'There are no valid rows to import.'
    );
  }

  await applyImportRows(validRows);
}

async function loadScript(src, globalName) {
  if (window[globalName]) return;
  await new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[data-library="${globalName}"]`);
    if (existing) { existing.addEventListener('load', resolve, { once: true }); existing.addEventListener('error', reject, { once: true }); return; }
    const script = document.createElement('script'); script.src = src; script.async = true; script.dataset.library = globalName;
    script.onload = resolve; script.onerror = () => reject(new Error('The Excel file reader could not be loaded. Check your internet connection or import a comma-separated values (CSV) file.'));
    document.head.appendChild(script);
  });
}

async function readPDF(file) {
  const pdfjs = await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/pdf.worker.min.mjs';
  const buffer = await file.arrayBuffer();
  const pdf = await pdfjs.getDocument({ data: buffer, isEvalSupported: false, enableScripting: false }).promise;
  const textLines = [];
  try {
    if (pdf.numPages > 30) throw new Error('PDF imports are limited to 30 pages. Split the document and try again.');
    for (let pageNo = 1; pageNo <= pdf.numPages; pageNo++) {
      const page = await pdf.getPage(pageNo);
      const content = await page.getTextContent();
      const grouped = new Map();
      content.items.forEach(item => { const y = Math.round(item.transform[5] / 3) * 3; if (!grouped.has(y)) grouped.set(y, []); grouped.get(y).push({ x: item.transform[4], text: item.str }); });
      [...grouped.entries()].sort((a, b) => b[0] - a[0]).forEach(([, items]) => textLines.push(items.sort((a, b) => a.x - b.x).map(x => x.text).join('  ')));
    }
  } finally { await pdf.destroy(); }
  const classRecord = activeClass();
  const matches = [];
  textLines.forEach(line => {
    const student = model.students.find(s => classRecord.grades[s.id] && (line.toLowerCase().includes(s.studentNo.toLowerCase()) || line.toLowerCase().includes(fullName(s).toLowerCase())));
    if (!student) return;
    const scoreText = line.replace(new RegExp(student.studentNo, 'i'), '').replace(new RegExp(fullName(student).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), '');
    const numbers = (scoreText.match(/(?:^|\s)(100(?:\.0+)?|\d{1,2}(?:\.\d+)?)(?=\s|$)/g) || []).map(v => Number(v.trim()));
    if (numbers.length >= classRecord.assessments.length) matches.push({ studentId: student.id, grades: numbers.slice(0, classRecord.assessments.length) });
  });
  if (!matches.length) throw new Error('The PDF text could not be matched to the class roster. Use a searchable PDF containing student numbers and assessment scores, or import a comma-separated values (CSV) or Excel file.');
  return matches;
}

async function importGradeFile(file) {
  try {
    if (file.size > 5 * 1024 * 1024) throw new Error('Import files must be 5 MB or smaller.');
    const ext = file.name.split('.').pop().toLowerCase();
    let rows;
    if (ext === 'csv' || ext === 'tsv') {
      const content = await file.text();
      rows = rowsToMatrix(ext === 'tsv' ? content.split(/\r?\n/).filter(Boolean).map(line => line.split('\t')) : parseCSV(content));
    } else if (ext === 'xls' || ext === 'xlsx') {
      await loadScript('https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js', 'XLSX');
      const book = window.XLSX.read(await file.arrayBuffer(), { type: 'array', cellFormula: false, cellHTML: false, bookVBA: false, sheetRows: 2001 });
      const firstSheet = book.SheetNames?.[0];
      if (!firstSheet || !book.Sheets[firstSheet]) throw new Error('The workbook does not contain a readable worksheet.');
      rows = rowsToMatrix(window.XLSX.utils.sheet_to_json(book.Sheets[firstSheet], { header: 1, raw: false, defval: '' }));
    } else if (ext === 'pdf') rows = await readPDF(file); else throw new Error('Choose a comma-separated values (CSV), tab-separated values (TSV), Excel, or PDF file.');
    if (!rows.length) throw new Error('No student rows were found in this file.');
    stageImportRows(rows, file.name);
  } catch (error) { toast(error.message || 'The file could not be imported.', 'error'); }
  finally { const input = document.getElementById('gradeImportFile'); if (input) input.value = ''; }
}

function csvEscape(value) { let text = String(value ?? ''); if (/^[\s\u0000-\u001f]*[=+\-@]/.test(text)) text = `'${text}`; return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text; }
function downloadFile(name, content, type) {
  const blob = new Blob([content], { type: type || 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportGradebook(template) {
  try {
    const {
      classId,
      classRecord,
      students,
      assessments
    } = getServerImportContext();

    if (bulkImportInProgress) {
      throw new Error(
        'Please wait for the current import to finish.'
      );
    }

    const grades =
      serverGradesByClass[classId] || [];

    const headers = [
      'Student ID',
      'Student Name',
      ...assessments.map(
        assessment => assessment.assessment_name
      )
    ];

    // Include computed results only in class record exports.
    if (!template) {
      headers.push(
        'Final Percentage',
        'Grade Point',
        'Standing'
      );
    }

    const gradeMap = new Map(
      grades.map(grade => [
        `${grade.enrollment_id}:${grade.assessment_id}`,
        grade
      ])
    );

    const totalWeight = assessments.reduce(
      (sum, assessment) =>
        sum + Number(assessment.weight),
      0
    );

    const rows = students.map(student => {
      const scores = assessments.map(assessment => {
        const grade = gradeMap.get(
          `${student.enrollmentId}:${assessment.id}`
        );

        if (
          grade?.score == null ||
          Number(grade.maximum_score) <= 0
        ) {
          return null;
        }

        const score =
          Number(grade.score) /
          Number(grade.maximum_score) * 100;

        return Number.isFinite(score) &&
          score >= 0 &&
          score <= 100
            ? score
            : null;
      });

      const row = [
        student.studentNo,
        fullName(student),
        ...scores.map(score =>
          template || score === null
            ? ''
            : score
        )
      ];

      if (!template) {
        const isComplete =
          assessments.length > 0 &&
          Math.abs(totalWeight - 100) < 0.0001 &&
          scores.every(score => score !== null);

        const percent = isComplete
          ? scores.reduce(
              (sum, score, index) =>
                sum +
                score *
                Number(assessments[index].weight) /
                100,
              0
            )
          : null;

        const grade = percent !== null
          ? gradeOfPercent(percent)
          : null;

        row.push(
          percent === null
            ? ''
            : percent.toFixed(2),

          grade
            ? Number(grade.gradePoint).toFixed(2)
            : '',

          standingFor(percent)
        );
      }

      return row;
    });

    const outputRows = [
      headers,
      ...rows
    ];

    const csv = outputRows
      .map(row =>
        row.map(csvEscape).join(',')
      )
      .join('\r\n');

    const subjectCode =
      classRecord.subjects?.subject_code ||
      classRecord.subject_code ||
      classRecord.code ||
      classId;

    const filePrefix = [
      subjectCode,
      classRecord.section
    ]
      .filter(Boolean)
      .join('-')
      .replace(/[^a-zA-Z0-9_-]/g, '-');

    const fileName =
      `${filePrefix}-${template
        ? 'grade-template'
        : 'class-record'}.csv`;

    downloadFile(
      fileName,
      csv,
      'text/csv;charset=utf-8'
    );

    toast(
      template
        ? 'Grade template downloaded'
        : 'Class record exported',
      'success'
    );

  } catch (error) {
    console.error('Gradebook export error:', error);

    toast(
      error.message || 'Unable to export class record.',
      'error'
    );
  }
}

async function downloadStudentRecord() {
  try {
    // Allow authenticated students only.
    if (
      !serverAccount ||
      serverAccount.role !== 'student' ||
      !serverStudentProfile
    ) {
      throw new Error(
        'Only authenticated students can export their academic records.'
      );
    }

    const student = currentStudent();

    if (!student.id || !student.studentNo) {
      throw new Error(
        'Student profile is not available.'
      );
    }

    if (
      !Array.isArray(serverStudentEnrollments) ||
      !serverStudentEnrollments.length
    ) {
      throw new Error(
        'No academic records are available for export.'
      );
    }

    const lines = [[
      'Student ID',
      'Student Name',
      'Program',
      'Academic Year',
      'Semester',
      'Subject Code',
      'Subject Title',
      'Units',
      'Enrollment Status',
      'Percentage',
      'Grade Point',
      'Description',
      'Standing'
    ]];

    const enrollments = serverStudentEnrollments
      .filter(enrollment =>
        enrollment.student_id === student.id &&
        ['enrolled', 'completed'].includes(
          enrollment.status
        )
      )
      .sort((a, b) => {
        const classA = a.classes || {};
        const classB = b.classes || {};

        return String(classA.academic_year || '')
          .localeCompare(
            String(classB.academic_year || '')
          ) ||
          String(classA.semester || '')
            .localeCompare(
              String(classB.semester || '')
            ) ||
          String(
            classA.subjects?.subject_code || ''
          ).localeCompare(
            String(
              classB.subjects?.subject_code || ''
            )
          );
      });

    if (!enrollments.length) {
      throw new Error(
        'No eligible academic records were found.'
      );
    }

    enrollments.forEach(enrollment => {
      const classRecord = enrollment.classes;

      if (!classRecord) {
        throw new Error(
          'Incomplete class information. Refresh the page before exporting.'
        );
      }

      const subject = classRecord.subjects;

      if (!subject) {
        throw new Error(
          'Incomplete subject information. Refresh the page before exporting.'
        );
      }

      const result = serverStudentSubjectResult(
        enrollment.id,
        enrollment.class_id || classRecord.id
      );

      const percent = result.percent;
      const grade = result.grade;

      const standingLabels = {
        satisfactory: 'Satisfactory',
        risk: 'At risk',
        failed: 'Failed',
        incomplete: 'Incomplete'
      };

      lines.push([
        student.studentNo,
        fullName(student),
        student.course,
        classRecord.academic_year || '',
        classRecord.semester || '',
        subject.subject_code || '',
        subject.subject_name || '',
        subject.units ?? '',
        enrollment.status,

        percent === null
          ? ''
          : Number(percent).toFixed(2),

        grade
          ? Number(grade.gradePoint).toFixed(2)
          : '',

        grade?.description || 'Incomplete',

        standingLabels[result.standing] ||
          'Incomplete'
      ]);
    });

    const csv = lines
      .map(row =>
        row.map(csvEscape).join(',')
      )
      .join('\r\n');

    downloadFile(
      'sintala-academic-record.csv',
      csv,
      'text/csv;charset=utf-8'
    );

    toast(
      'Academic record exported successfully.',
      'success'
    );

  } catch (error) {
    console.error(
      'Academic record export error:',
      error
    );

    toast(
      error.message ||
        'Unable to export academic records.',
      'error'
    );
  }
}

function exportBackup() { downloadFile('sintala-demo-backup.json', store.exportJSON(), 'application/json'); toast('Workspace backup exported'); }
async function restoreBackupFile(file) {
  try {
    if (file.size > 5 * 1024 * 1024) throw new Error('Backup files must be 5 MB or smaller.');
    const parsed = JSON.parse(await file.text());
    if (!window.confirm('Restore this SINTALA backup? The current local workspace will be replaced. Export a backup of the current data first if you may need it.')) return;
    store.importJSON(parsed);
    toast('Workspace backup restored', 'success');
    window.location.reload();
  } catch (error) { toast(error.message || 'The backup could not be restored.', 'error'); } finally { const input = document.getElementById('backupImportFile'); if (input) input.value = ''; }
}

let searchHits = [];
const searchTypeLabels = { subject: 'Subject', class: 'Class', student: 'Student', notification: 'Notification', appointment: 'Appointment' };

function buildSearchIndex() {
  const items = [];
  const snippet = text => { const value = String(text || ''); return value.length > 80 ? `${value.slice(0, 77)}...` : value; };
  if (isStudent()) {
    myStudentSemesters().forEach(semester => semester.subjects.forEach(subject => items.push({ type: 'subject', title: `${subject.code} · ${subject.title}`, hint: [semester.short, subject.instructor].filter(Boolean).join(' · '), text: `${subject.code} ${subject.title} ${subject.instructor || ''} ${semester.short}`, open: () => { params.semesterId = semester.id; setPage('Evaluation'); } })));
  } else {
    const classes = model.classes.filter(c => c.teacherId === userId);
    classes.forEach(c => items.push({ type: 'class', title: `${c.code} · ${c.title}`, hint: [c.section, c.schedule].filter(Boolean).join(' · '), text: `${c.code} ${c.title} ${c.section || ''}`, open: () => { params.classId = c.id; model.settings.classId = c.id; setPage('Gradebook'); } }));
    new Set(classes.flatMap(c => Object.keys(c.grades))).forEach(id => { const student = studentById(id); if (student) items.push({ type: 'student', title: fullName(student), hint: [student.studentNo, student.section].filter(Boolean).join(' · '), text: `${fullName(student)} ${student.studentNo || ''}`, open: () => { setPage('Students'); params.selectedStudentId = id; render(); } }); });
  }
  myNotifications().forEach(n => items.push({ type: 'notification', title: n.title, hint: snippet(n.message), text: `${n.title} ${n.message}`, open: () => setPage('Alerts') }));
  myAppointments().forEach(a => {
    const other = isStudent() ? model.teachers.find(t => t.id === a.teacherId)?.name : studentName(a.studentId);
    items.push({ type: 'appointment', title: `${a.course || 'Advising'} consultation · ${a.date}`, hint: [other, snippet(a.reason)].filter(Boolean).join(' · '), text: `${a.course || ''} ${a.reason || ''} ${other || ''} ${a.date}`, open: () => setPage('Appointments') });
  });
  return items;
}

function renderSearchResults(query) {
  const box = document.getElementById('searchResults');
  if (!box) return;
  const q = query.trim().toLowerCase();
  if (!q) { closeSearchResults(); return; }
  searchHits = buildSearchIndex().filter(item => item.text.toLowerCase().includes(q)).slice(0, 8);
  box.innerHTML = searchHits.length ? searchHits.map((hit, index) => `<button type="button" class="search-result" data-action="search-open" data-index="${index}"><span class="search-result-type">${searchTypeLabels[hit.type]}</span><span class="search-result-main"><b>${esc(hit.title)}</b><small>${esc(hit.hint)}</small></span></button>`).join('') : '<p class="search-empty">No matches in your workspace.</p>';
  box.hidden = false;
}

function closeSearchResults() { const box = document.getElementById('searchResults'); if (box) { box.hidden = true; box.innerHTML = ''; } searchHits = []; }
function openSearchResult(index) { const hit = searchHits[index]; if (!hit) return; closeSearchResults(); hit.open(); }
(function initSearchShortcut() {
  const hint = document.getElementById('searchHint');
  if (hint) { hint.textContent = /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent) ? '⌘K' : 'Ctrl K'; hint.hidden = false; }
  document.addEventListener('keydown', event => {
    const input = document.getElementById('globalSearch');
    if (!input) return;
    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'k') { event.preventDefault(); input.focus(); input.select(); return; }
    if (event.target !== input) return;
    if (event.key === 'Escape') closeSearchResults(); else if (event.key === 'Enter' && searchHits.length) { event.preventDefault(); openSearchResult(0); }
  });
  document.addEventListener('click', event => { if (!event.target.closest('.search-box')) closeSearchResults(); });
})();
(function initMoreMenus() {
  document.addEventListener('click', event => document.querySelectorAll('.more-menu[open]').forEach(menu => { if (!menu.contains(event.target) || event.target.closest('.menu-item')) menu.removeAttribute('open'); }));
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    const menu = document.querySelector('.more-menu[open]');
    if (menu) { menu.removeAttribute('open'); menu.querySelector('summary').focus(); }
  });
})();

document.addEventListener('click', event => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const action = button.dataset.action;
  if (action === 'navigate') { if (button.tagName === 'A') event.preventDefault(); setPage(button.dataset.page); }
  else if (action === 'logout') {
  event.preventDefault();
  logoutAccount(button);
  }
  else if (action === 'search-open') openSearchResult(Number(button.dataset.index));
else if (action === 'open-evaluation') {
  params.semesterId = currentSemester()?.id || null;
  setPage('Evaluation');
}  else if (action === 'semester') { params.semesterId = button.dataset.id; render(); }
  else if (action === 'download-record') downloadStudentRecord();
  else if (action === 'mark-read') {
  markNotificationAsRead(button.dataset.id);
}
else if (action === 'mark-all-read') {
  markAllNotificationsAsRead();
}

  else if (action === 'alert-filter') { params.alertFilter = button.dataset.filter; render(); }
else if (action === 'open-class') {

  if (
    serverFacultyHistoricalClasses.some(
      c => c.id === button.dataset.id
    )
  ) {
    openHistoricalClass(
      button.dataset.id,
      'Gradebook'
    );
    return;
  }

  params.classId = button.dataset.id;
  model.settings.classId = params.classId;
  setPage('Gradebook');
}  
else if (action === 'class-students') {
  if (
    serverFacultyHistoricalClasses.some(
      c => c.id === button.dataset.id
    )
  ) {
    openHistoricalClass(
      button.dataset.id,
      'Students'
    );
    return;
  }

  params.classId = button.dataset.id;
  model.settings.classId = params.classId;

  setPage('Students');
}  else if (action === 'student-detail') { params.selectedStudentId = button.dataset.id; render(); }
  else if (action === 'back-students') { params.selectedStudentId = null; render(); }
  else if (action === 'appointment-status') updateAppointmentStatus(button.dataset.id, button.dataset.status);
  else if (action === 'reschedule-response') respondToReschedule(button.dataset.id, button.dataset.response);
  else if (action === 'request-subject-appointment') {
  const enrollment = studentAppointmentClasses().find(
    e => e.classes.id === button.dataset.id
  );

  if (!enrollment) {
    toast(
      'Appointments are only available for currently enrolled subjects.',
      'error'
    );
    return;
  }

  setPage('Appointments');

  const facultySelect = document.querySelector(
    '#appointmentForm select[name="otherId"]'
  );

  const subjectSelect = document.querySelector(
    '#appointmentForm select[name="course"]'
  );

  if (facultySelect && subjectSelect) {
    facultySelect.value = enrollment.classes.teacher_id;

    updateAppointmentSubjects();

    subjectSelect.value = enrollment.classes.id;
  }
}
  else if (action === 'new-appointment-for') {
  setPage('Appointments');

  const select = document.querySelector(
    '#appointmentForm select[name="otherId"]'
  );
  if (select) {
    select.value = button.dataset.id;
    updateAppointmentSubjects();
  }
}  else if (action === 'toggle-assessments') { params.assessmentManagerOpen = !params.assessmentManagerOpen; render(); const manager = document.getElementById('assessmentManager'); if (manager) manager.hidden = !params.assessmentManagerOpen; }
  else if (action === 'remove-assessment') removeAssessment(button.dataset.id);
  else if (action === 'choose-import') document.getElementById('gradeImportFile')?.click();
  else if (action === 'apply-import') {
  confirmImport().catch(error => {
    toast(error.message, 'error');
  });
}
  else if (action === 'cancel-import') {
  if (bulkImportInProgress) return;

  pendingImport = null;
  render();
  toast('Import cancelled');
}
  else if (action === 'download-template') exportGradebook(true);
  else if (action === 'export-gradebook') exportGradebook(false);
  else if (action === 'toggle-profile-edit') { params.profileEditing = !params.profileEditing; params.passwordMessage = ''; render(); }
  else if (action === 'export-backup') exportBackup();
  else if (action === 'choose-restore') document.getElementById('backupImportFile')?.click();
  else if (action === 'reset-demo') { if (window.confirm('Reset all SINTALA demonstration data in this browser? This action cannot be undone.')) { try { store.reset(); window.location.reload(); } catch (error) { toast(error.message || 'The workspace could not be reset.', 'error'); } } }
});
document.addEventListener('change', async event => {
  const target = event.target;

  if (target.matches('[data-grade-student]')) {
    saveServerClassGrade(target);
  }
  else if (
  target.id === 'gradeClassSelect' ||
  target.id === 'studentClassSelect'
) {
  const classId = target.value;
  params.classId = classId;
  model.settings.classId = classId;
  pendingImport = null;

  // Retrieve previously loaded class records.
  serverClassGrades = serverGradesByClass[classId] || [];
  serverClassAssessments = serverAssessmentsByClass[classId] || [];
  persist();
  render();
}
  else if (target.id === 'gradeFilter') {
    params.gradeFilter = target.value;
    render();
  }
  else if (target.id === 'gradeSort') {
    params.gradeSort = target.value;
    render();
  }
  else if (target.dataset.interventionStatus) {
    updateIntervention(target.dataset.interventionStatus, target.value);
  }
  else if (target.id === 'gradeImportFile' && target.files?.[0]) {
    importGradeFile(target.files[0]);
  }
  else if (target.id === 'backupImportFile' && target.files?.[0]) {
    restoreBackupFile(target.files[0]);
  }
});

document.addEventListener('input', event => {
  const target = event.target;
  if (target.id === 'globalSearch') {
    params.search = target.value;
    const page = params.page;
    const query = target.value.toLowerCase();
    const searchable = document.querySelectorAll('.data-table tbody tr, .gradebook-table tbody tr, .appointment-row, .notification-row, .class-card, .subject-card, .intervention-row, .attention-row');
    searchable.forEach(item => { item.hidden = !!query && !item.textContent.toLowerCase().includes(query); });
    if (page === 'Students') { const input = document.getElementById('studentSearch'); if (input) input.value = target.value; }
    renderSearchResults(target.value);
  } else if (target.id === 'gradeSearch') {
    params.gradeSearch = target.value;
    const caret = target.selectionStart;
    render();
    const search = document.getElementById('gradeSearch'); if (search) { search.focus(); search.setSelectionRange(caret, caret); }
  } else if (target.id === 'studentSearch') {
    params.search = target.value;
    const rows = document.querySelectorAll('.data-table tbody tr'); rows.forEach(row => { row.hidden = !row.textContent.toLowerCase().includes(target.value.toLowerCase()); });
  }
});

document.addEventListener('keydown', event => {
  if (!event.target.matches('.grade-cell')) return;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter'].includes(event.key)) {
    const cells = [...document.querySelectorAll('.grade-cell')];
    const index = cells.indexOf(event.target);
    const classRecord = activeClass();
    const columns = classRecord.assessments.length;
    const rows = classRows(classRecord).length;
    let next = index;
    if (event.key === 'ArrowUp') next -= columns;
    if (event.key === 'ArrowDown' || event.key === 'Enter') next += columns;
    if (event.key === 'ArrowLeft') next--;
    if (event.key === 'ArrowRight') next++;
    if (next >= 0 && next < cells.length) { event.preventDefault(); cells[next].focus(); cells[next].select(); } else if (rows && next === index) event.preventDefault();
  }
});

document.addEventListener('paste', event => {
  if (!event.target.matches('.grade-cell')) return;

  const text = event.clipboardData?.getData('text');

  if (!text || !/[\t\r\n]/.test(text)) return;

  event.preventDefault();

  if (bulkImportInProgress) {
    toast(
      'Please wait for the current import to finish.',
      'error'
    );
    return;
  }

  try {
    const context = getServerImportContext();

    const {
      classId,
      students,
      assessments
    } = context;

    if (event.target.dataset.classId !== classId) {
      throw new Error(
        'The selected class does not match the grade record.'
      );
    }

    const matrix = text
      .replace(/\r\n?/g, '\n')
      .replace(/\n+$/, '')
      .split('\n')
      .map(line => line.split('\t'));

    const targetRow = event.target.closest('tr');
    const table = event.target.closest('.gradebook-table');

    if (!table) {
      throw new Error('Class record table not found.');
    }

    // Use the current visible student row order.
    const visibleRows = [
      ...table.querySelectorAll('tbody tr')
    ].filter(row =>
      !row.hidden &&
      row.getClientRects().length > 0 &&
      row.querySelector('.grade-cell')
    );

    const startRow = visibleRows.indexOf(targetRow);

    const startColumn = Number(
      event.target.dataset.gradeIndex
    );

    if (
      startRow < 0 ||
      !Number.isInteger(startColumn) ||
      startColumn < 0
    ) {
      throw new Error('Invalid starting grade cell.');
    }

    const assessmentIndexes = new Map(
      assessments.map((assessment, index) => [
        assessment.id,
        index
      ])
    );

    const studentsByEnrollment = new Map(
      students.map(student => [
        student.enrollmentId,
        student
      ])
    );

    const stagedRows = new Map();

    let updateCount = 0;

    for (
      let rowOffset = 0;
      rowOffset < matrix.length;
      rowOffset++
    ) {
      const rowElement =
        visibleRows[startRow + rowOffset];

      for (
        let columnOffset = 0;
        columnOffset < matrix[rowOffset].length;
        columnOffset++
      ) {
        const value =
          matrix[rowOffset][columnOffset].trim();

        // Blank cells leave existing grades unchanged.
        if (value === '') continue;

        const column = startColumn + columnOffset;

        if (!rowElement) {
          throw new Error(
            'Pasted scores exceed the available student rows.'
          );
        }

        const input = rowElement.querySelector(
          `.grade-cell[data-grade-index="${column}"]`
        );

        if (!input) {
          throw new Error(
            'Pasted scores exceed the available assessment columns.'
          );
        }

        if (input.dataset.classId !== classId) {
          throw new Error('Invalid class record.');
        }

        const enrollmentId =
          input.dataset.enrollmentId;

        const assessmentId =
          input.dataset.assessmentId;

        const student =
          studentsByEnrollment.get(enrollmentId);

        const assessmentIndex =
          assessmentIndexes.get(assessmentId);

        if (!student || assessmentIndex === undefined) {
          throw new Error(
            'Invalid student enrollment or assessment.'
          );
        }

        // Validate the pasted score.
        const cleaned = value
          .replace(/%$/, '')
          .trim();

        if (
          !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(cleaned)
        ) {
          throw new Error(
            `Paste cancelled. "${value.slice(0, 18)}" is not a valid score.`
          );
        }

        const score = Number(cleaned);

        if (
          !Number.isFinite(score) ||
          score < 0 ||
          score > 100
        ) {
          throw new Error(
            `Paste cancelled. "${value.slice(0, 18)}" is outside the range of 0 to 100.`
          );
        }

        if (!stagedRows.has(enrollmentId)) {
          stagedRows.set(enrollmentId, {
            studentId: student.id,
            rawId: student.studentNo,
            rawName: fullName(student),
            grades: Array(
              assessments.length
            ).fill(undefined)
          });
        }

        const stagedRow =
          stagedRows.get(enrollmentId);

        if (
          stagedRow.grades[assessmentIndex] !==
          undefined
        ) {
          throw new Error(
            'Duplicate pasted grade entry found.'
          );
        }

        stagedRow.grades[assessmentIndex] = score;

        updateCount++;

        if (updateCount > 2000) {
          throw new Error(
            'A maximum of 2000 grades is allowed per import.'
          );
        }
      }
    }

    if (!updateCount) {
      throw new Error(
        'No valid score values were found.'
      );
    }

    // Reuse the existing import preview workflow.
    stageImportRows(
      [...stagedRows.values()],
      'Pasted spreadsheet grades'
    );

  } catch (error) {
    console.error('Bulk grade paste error:', error);

    toast(
      error.message || 'Unable to process pasted grades.',
      'error'
    );
  }
});

document.addEventListener('submit', async event => {
    const form = event.target;
  if (!form.matches('form')) return;
  event.preventDefault();
  try {
if (form.id === 'appointmentForm') await createAppointment(form);
    else if (form.dataset.form === 'reschedule') saveReschedule(form);
    else if (form.id === 'availabilityForm') saveAvailability(form);
    else if (form.dataset.form === 'consultation') await saveConsultation(form);
    else if (form.dataset.form === 'intervention-outcome') saveInterventionOutcome(form);
    else if (form.id === 'interventionForm') createIntervention(form);
    else if (form.id === 'addAssessmentForm') addAssessment(form);
    else if (form.id === 'weightsForm') saveWeights(form);
    else if (form.id === 'thresholdForm')
      saveThresholds(form);

    else if (form.id === 'profileForm')
      await saveProfile(form);

    else if (form.id === 'passwordForm')
      await updatePassword(form);
  } catch (error) { toast(error.message || 'Please review the form and try again.', 'error'); }
});

let logoutInProgress = false;

async function logoutAccount(button) {
  if (logoutInProgress) return;

  logoutInProgress = true;

  if (button) button.disabled = true;

  try {
    // Terminate the actual PHP session.
    await requestAccountSettings({
      action: 'logout'
    });

    // Remove browser authentication markers.
    try {
      sessionStorage.removeItem('sintalaRole');
      sessionStorage.removeItem('sintalaUser');
      sessionStorage.removeItem('sintalaWorkspace');
    } catch (_) {}

    try {
      localStorage.removeItem('sintala-fallback-session');
    } catch (_) {}

    // Clear cached authentication information.
    serverAccount = null;
    serverStudentProfile = null;
    curriculumCsrfToken = null;

    // Return to the login page.
    window.location.replace('login.html');

  } catch (error) {
    toast(
      error.message || 'Unable to sign out. Please try again.',
      'error'
    );

  } finally {
    logoutInProgress = false;

    if (button) button.disabled = false;
  }
}

async function requestAccountSettings(payload) {
  const csrfResponse = await fetch(
    '../backend/public/auth.php?action=csrf',
    {
      credentials: 'same-origin',
      cache: 'no-store'
    }
  );

  const csrfResult = await csrfResponse.json();

  if (
    !csrfResponse.ok ||
    !csrfResult.success ||
    !csrfResult.data?.csrf_token
  ) {
    throw new Error(
      'Unable to authorize account settings request.'
    );
  }

  const response = await fetch(
    '../backend/public/auth.php',
    {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrfResult.data.csrf_token
      },
      body: JSON.stringify(payload)
    }
  );

  const result = await response.json();

  if (!response.ok || !result.success) {
    throw new Error(
      result.message ||
      'Unable to update account settings.'
    );
  }

  return result.data;
}


async function saveProfile(form) {
  if (!serverAccount) {
    throw new Error(
      'Please log in before updating your profile.'
    );
  }

  if (isStudent() && !serverStudentProfile) {
    throw new Error(
      'Student profile is not available.'
    );
  }

  const data = new FormData(form);

  const next = {
    first: String(data.get('first') || '').trim(),
    last: String(data.get('last') || '').trim(),
    email: String(data.get('email') || '').trim()
  };

  if (isStudent()) {
    next.middle = String(
      data.get('middle') || ''
    ).trim();

    next.mobile = String(
      data.get('mobile') || ''
    ).trim();

    next.address = String(
      data.get('address') || ''
    ).trim();
  }

  if (!next.first || !next.last || !next.email) {
    throw new Error(
      'First name, last name, and email address are required.'
    );
  }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next.email)) {
    throw new Error(
      'Enter a valid email address.'
    );
  }

  // Students keep an @iskolarngbayan.pup.edu.ph address;
  // Faculty (and Admins in the Faculty workspace) keep an @pup.edu.ph address.
  const emailLower = next.email.toLowerCase();

  if (role === 'student' && !emailLower.endsWith('@iskolarngbayan.pup.edu.ph')) {
    throw new Error(
      'Invalid email. Student accounts must use a PUP student email ending in @iskolarngbayan.pup.edu.ph.'
    );
  }

  if (role !== 'student' && !emailLower.endsWith('@pup.edu.ph')) {
    throw new Error(
      'Invalid email. Faculty and Admin accounts must use a PUP Webmail address ending in @pup.edu.ph. Student emails (@iskolarngbayan.pup.edu.ph) and personal emails are not allowed.'
    );
  }

  const button = form.querySelector(
    'button[type="submit"]'
  );

  if (button?.disabled) return;

  if (button) button.disabled = true;

  try {
    const updated = await requestAccountSettings({
      action: 'update-profile',
      ...next
    });

    if (!updated?.user) {
      throw new Error(
        'Invalid profile update response.'
      );
    }

    // An Admin working as Faculty stays in Faculty mode after saving.
    serverAccount = serverAccount?.adminWorkspace
      ? { ...updated.user, role: 'teacher', adminWorkspace: true }
      : updated.user;

    if (isStudent() && updated.student) {
      serverStudentProfile = updated.student;
    }

    params.profileEditing = false;

    toast('Profile updated successfully.');

    render();

  } finally {
    if (button) button.disabled = false;
  }
}


async function updatePassword(form) {
  if (!serverAccount) {
    throw new Error(
      'Please log in before changing your password.'
    );
  }

  const data = new FormData(form);

  const old = String(
    data.get('oldPassword') || ''
  );

  const next = String(
    data.get('newPassword') || ''
  );

  const confirm = String(
    data.get('confirmPassword') || ''
  );

  if (!old) {
    throw new Error(
      'Current password is required.'
    );
  }

  if (
    [...next].length < 8 ||
    new TextEncoder().encode(next).length > 72
  ) {
    throw new Error(
      'New password must contain at least 8 characters and must not exceed 72 bytes.'
    );
  }

  if (next !== confirm) {
    throw new Error(
      'The new passwords do not match.'
    );
  }

  if (old === next) {
    throw new Error(
      'New password must be different from the current password.'
    );
  }

  const button = form.querySelector(
    'button[type="submit"]'
  );

  if (button?.disabled) return;

  if (button) button.disabled = true;

  try {
    await requestAccountSettings({
      action: 'change-password',
      current_password: old,
      new_password: next,
      confirm_password: confirm
    });

    try {
      localStorage.removeItem(
        'sintala-password-student'
      );

      localStorage.removeItem(
        'sintala-password-teacher'
      );
    } catch (_) {}

    params.passwordMessage =
      'Password changed successfully.';

    form.reset();

    toast('Password changed successfully.');

    render();

  } finally {
    if (button) button.disabled = false;
  }
}

model.classes.forEach(c => Object.keys(c.grades).forEach(studentId => {
  const key = `${studentId}|${c.code}`;
  if (!model.gradeStates[key]) model.gradeStates[key] = standingFor(percentFor(c, studentId));
  if (studentId === currentStudent().id) syncStudentRecord(c, studentId);
}));

persist();
render();

// Keep the application hidden until the authenticated account is retrieved.
loadServerStudentProfile();
loadServerStudentEnrollments();
loadServerStudentGrades();
})();