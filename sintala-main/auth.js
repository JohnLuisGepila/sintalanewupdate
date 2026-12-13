(function () {
  'use strict';
  const form = document.getElementById('loginForm');
  const roleInputs = Array.from(document.querySelectorAll('input[name="role"]'));
  const role = {
    get value() { const checked = roleInputs.find(input => input.checked); return checked ? checked.value : 'student'; },
    addEventListener: (type, listener) => roleInputs.forEach(input => input.addEventListener(type, listener))
  };
  const studentNumber = document.getElementById('studentNumber');
  const birthMonth = document.getElementById('birthMonth');
  const birthDay = document.getElementById('birthDay');
  const birthYear = document.getElementById('birthYear');
  const birthdayInputs = [birthMonth, birthDay, birthYear];
  const birthdayMessage = document.getElementById('birthdayMessage');
  const webmail = document.getElementById('webmail');
  const roleFields = Array.from(document.querySelectorAll('[data-role-field]'));
  const password = document.getElementById('password');
  const message = document.getElementById('loginMessage');
  const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const STUDENT_NUMBER_PATTERN = /^\d{4}-\d{5}-[A-Z]{2}-\d$/;
  const FACULTY_DOMAIN = '@pup.edu.ph';
  const STUDENT_DOMAIN = '@iskolarngbayan.pup.edu.ph';
  const normalizeStudentNumber = value => String(value || '').trim().toUpperCase();
  const isFacultyWebmail = value => EMAIL_PATTERN.test(value) && value.trim().toLowerCase().endsWith(FACULTY_DOMAIN);
  const STUDENT_NUMBER_ERROR = 'Enter your Student Number as YYYY-NNNNN-BB-S, for example 2026-12345-MN-0.';
  const webmailError = value => value.trim().toLowerCase().endsWith(STUDENT_DOMAIN) ? 'Student accounts sign in with a Student Number. Faculty and personnel use a @pup.edu.ph address.' : 'Enter a valid PUP Webmail address ending in @pup.edu.ph.';
  const compact = value => String(value || '').replace(/[^a-z0-9]/gi, '').toLowerCase();
  const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  
// Remove legacy demonstration passwords from browser storage.
try {
  localStorage.removeItem('sintala-password-student');
  localStorage.removeItem('sintala-password-teacher');
} catch (_) {}

// Start with empty login credentials.
studentNumber.value = '';
birthMonth.value = '';
birthDay.value = '';
birthYear.value = '';
webmail.value = '';
password.value = '';

let activeRole = role.value;

  function applyRole() {
    if (role.value !== activeRole) {
      activeRole = role.value;

      // Do not retain passwords when switching account roles.
      password.value = '';
    }

    roleFields.forEach(field => {
      const active = field.dataset.roleField === role.value;

      field.hidden = !active;

      field.querySelectorAll('input, select').forEach(input => {
        input.disabled = !active;
        input.removeAttribute('aria-invalid');
      });
    });

    message.textContent = '';
    birthdayMessage.textContent = '';
  }
  
  role.addEventListener('change', applyRole);
  applyRole();
  form.addEventListener('input', event => {
    const group = event.target.closest('.birthday-field');
    (group ? group.querySelectorAll('input, select') : [event.target]).forEach(input => input.removeAttribute('aria-invalid'));
    if (group) birthdayMessage.textContent = '';
  });
  const typedBirthdayInputs = [birthDay, birthYear];
  typedBirthdayInputs.forEach((input, index) => input.addEventListener('input', event => {
    input.value = input.value.replace(/\D/g, '');
    if (event.inputType && event.inputType.startsWith('insert') && input.value.length >= input.maxLength && typedBirthdayInputs[index + 1]) typedBirthdayInputs[index + 1].focus();
  }));
  
  function readBirthday() {
    const empty = birthdayInputs.filter(input => !input.value.trim());
    if (empty.length) return { error: 'Enter your complete birthday as month, day, and year.', invalid: empty };
    const month = Number(birthMonth.value);
    const day = Number(birthDay.value);
    const year = Number(birthYear.value);
    if (birthYear.value.length !== 4) return { error: 'Enter the year as four digits.', invalid: [birthYear] };
    if (month < 1 || month > 12) return { error: 'Month must be between 1 and 12.', invalid: [birthMonth] };
    if (year < 1900) return { error: 'Enter a year from 1900 onward.', invalid: [birthYear] };
    const daysInMonth = new Date(year, month, 0).getDate();
    if (day < 1 || day > daysInMonth) return { error: `Day must be between 1 and ${daysInMonth} for ${MONTH_NAMES[month - 1]} ${year}.`, invalid: [birthDay] };
    const now = new Date();
    if (new Date(year, month - 1, day) > new Date(now.getFullYear(), now.getMonth(), now.getDate())) return { error: 'Birthday cannot be in the future.', invalid: birthdayInputs };
    return { iso: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}` };
  } 

  const formSide = document.querySelector('.login-form-side');
  const loginHeading = document.getElementById('loginHeading');
  const forgotButton = document.getElementById('forgotPassword');
  const rv = id => document.getElementById(id);
  const recoveryView = rv('recoveryView');
  const recoveryTitle = rv('recoveryTitle');
  const recoveryIntro = rv('recoveryIntro');
  const recoveryIdentifier = rv('recoveryIdentifier');
  const recoveryRequestForm = rv('recoveryRequestForm');
  const recoveryResetForm = rv('recoveryResetForm');
  const recoveryMessage = rv('recoveryMessage');
  const recoveryResetMessage = rv('recoveryResetMessage');
  const recoverySubmit = rv('recoverySubmit');
  const recoveryResetSubmit = rv('recoveryResetSubmit');
  const recoveryCode = rv('recoveryCode');
  const recoveryNew = rv('recoveryNew');
  const recoveryConfirm = rv('recoveryConfirm');
  const recoverySteps = { request: [recoveryRequestForm], verify: [rv('recoverySent')], done: [rv('recoveryDone'), rv('recoveryReturn')] };
  const RECOVERY_COPY = {
    student: { eyebrow: 'STUDENT ACCOUNT RECOVERY', label: 'Student Number', placeholder: 'e.g. 2026-12345-MN-0', type: 'text', channel: 'the email registered to the account', intro: 'Enter your Student Number. We’ll send a one-time, time-limited verification to the registered PUP student email (@iskolarngbayan.pup.edu.ph). Your birthday is not used to verify ownership.', missing: 'Enter your Student Number.', invalid: STUDENT_NUMBER_ERROR, noun: 'Student Number' },
    teacher: { eyebrow: 'FACULTY ACCOUNT RECOVERY', label: 'PUP Webmail', placeholder: 'name@pup.edu.ph', type: 'email', channel: 'your institution’s verified recovery channel', intro: 'Enter your PUP Webmail address (@pup.edu.ph). We’ll send a one-time, time-limited verification through your institution’s verified recovery channel.', missing: 'Enter your PUP Webmail address.', noun: 'PUP Webmail' }
  };
  const STEP_TITLES = { request: 'Reset your password', verify: 'Check your email', done: 'Password updated' };
  let recoveryState = { identifier: '', method: 'link' };
  const recoveryService = () => { const service = window.SintalaRecovery; return service && typeof service.request === 'function' ? service : null; };
  const setBusy = (button, busy) => { if (busy) button.setAttribute('aria-busy', 'true'); else button.removeAttribute('aria-busy'); };
  const isBusy = button => button.getAttribute('aria-busy') === 'true';
  const flag = (input, on) => { if (on) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid'); };
  
  function showStep(step) {
    Object.keys(recoverySteps).forEach(name => recoverySteps[name].forEach(el => { el.hidden = name !== step; }));
    const withCode = step === 'verify' && recoveryState.method === 'code';
    recoveryResetForm.hidden = !withCode;
    recoveryTitle.textContent = STEP_TITLES[step];
    recoveryIntro.hidden = step !== 'request';
    rv('recoveryBack').hidden = step === 'done';
  }

  function openRecovery() {
    const copy = RECOVERY_COPY[role.value];
    const available = !!recoveryService();
    rv('recoveryEyebrow').textContent = copy.eyebrow;
    rv('recoveryIdentifierLabel').textContent = copy.label;
    recoveryIdentifier.type = copy.type;
    recoveryIdentifier.placeholder = copy.placeholder;
    recoveryIntro.textContent = copy.intro;
    recoveryIdentifier.value = (role.value === 'teacher' ? webmail : studentNumber).value.trim();
    [recoveryIdentifier, recoveryCode, recoveryNew, recoveryConfirm].forEach(input => flag(input, false));
    recoveryMessage.textContent = '';
    recoveryResetMessage.textContent = '';
    rv('recoveryUnavailable').hidden = available;
    recoverySubmit.disabled = !available;
    if (available) recoverySubmit.removeAttribute('aria-describedby'); else recoverySubmit.setAttribute('aria-describedby', 'recoveryUnavailable');
    recoveryState = { identifier: '', method: 'link' };
    showStep('request');
    [loginHeading, form].forEach(el => { el.hidden = true; });
    recoveryView.hidden = false;
    formSide.classList.add('is-recovering');
    recoveryTitle.focus();
  }
  
  function closeRecovery() {
    recoveryResetForm.reset();
    recoveryView.hidden = true;
    [loginHeading, form].forEach(el => { el.hidden = false; });
    formSide.classList.remove('is-recovering');
    forgotButton.focus();
  }

  forgotButton.addEventListener('click', openRecovery);
    [rv('recoveryBack'), rv('recoveryReturn')].forEach(button => button.addEventListener('click', closeRecovery));
    rv('recoveryRestart').addEventListener('click', () => {
    recoveryResetForm.reset();
    recoveryResetMessage.textContent = '';
    showStep('request');
    recoveryIdentifier.focus();
  });
  
  recoveryView.addEventListener('input', event => { flag(event.target, false); });
  recoveryRequestForm.addEventListener('submit', async event => {
    event.preventDefault();
    const service = recoveryService();
    if (!service || isBusy(recoverySubmit)) return;
    const copy = RECOVERY_COPY[role.value];
    const identifier = role.value === 'student' ? normalizeStudentNumber(recoveryIdentifier.value) : recoveryIdentifier.value.trim();
    if (role.value === 'student') recoveryIdentifier.value = identifier;
    recoveryMessage.textContent = '';
    flag(recoveryIdentifier, false);
    const identifierValid = role.value === 'teacher' ? isFacultyWebmail(identifier) : STUDENT_NUMBER_PATTERN.test(identifier);
    if (!identifierValid) {
      recoveryMessage.className = 'msg error-text';
      recoveryMessage.textContent = !identifier ? copy.missing : role.value === 'teacher' ? webmailError(identifier) : copy.invalid;
      flag(recoveryIdentifier, true);
      recoveryIdentifier.focus();
      return;
    }
    setBusy(recoverySubmit, true);
    try {
      const result = await service.request({ role: role.value, identifier });
      const method = result && result.method === 'code' && typeof service.confirm === 'function' ? 'code' : 'link';
      recoveryState = { identifier, method };
      rv('recoverySentText').textContent = `If that ${copy.noun} matches an account, a verification ${method === 'code' ? 'code' : 'link'} has been sent through ${copy.channel}. It works once and expires after a short time. If nothing arrives, check your spam folder or try again in a few minutes.`;
      showStep('verify');
      (method === 'code' ? recoveryCode : rv('recoverySent')).focus();
    } catch (_) {
      recoveryMessage.className = 'msg error-text';
      recoveryMessage.textContent = 'We couldn’t start password recovery right now. Please try again in a few minutes.';
    } finally { setBusy(recoverySubmit, false); }
  });
  
  recoveryResetForm.addEventListener('submit', async event => {
    event.preventDefault();
    const service = recoveryService();
    if (!service || typeof service.confirm !== 'function' || isBusy(recoveryResetSubmit)) return;
    const code = recoveryCode.value.trim();
    const fail = (text, input) => { recoveryResetMessage.className = 'msg error-text'; recoveryResetMessage.textContent = text; flag(input, true); input.focus(); };
    [recoveryCode, recoveryNew, recoveryConfirm].forEach(input => flag(input, false));
    recoveryResetMessage.textContent = '';
    if (!code) { fail('Enter the verification code you received.', recoveryCode); return; }
    if (recoveryNew.value.length < 8) { fail('The new password must contain at least 8 characters.', recoveryNew); return; }
    if (recoveryNew.value !== recoveryConfirm.value) { fail('The new passwords do not match.', recoveryConfirm); return; }
    setBusy(recoveryResetSubmit, true);
    try {
      await service.confirm({ role: role.value, identifier: recoveryState.identifier, code, password: recoveryNew.value });
      recoveryResetForm.reset();
      showStep('done');
      rv('recoveryDone').focus();
    } catch (_) {
      fail('That code is incorrect or has expired. Check the code, or request a new one.', recoveryCode);
    } finally { setBusy(recoveryResetSubmit, false); }
  });
  
  document.getElementById('togglePassword').addEventListener('click', event => {
    const visible = password.type === 'password';
    password.type = visible ? 'text' : 'password';
    event.currentTarget.textContent = visible ? 'Hide' : 'Show';
    event.currentTarget.setAttribute('aria-label', visible ? 'Hide password' : 'Show password');
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();

    const selectedRole = role.value;
    const fields = selectedRole === 'teacher'
      ? [webmail, password]
      : [studentNumber, ...birthdayInputs, password];

    const fail = (text, invalid) => {
      const inBirthday = invalid.every(field =>
        birthdayInputs.includes(field)
      );
      message.textContent = '';
      birthdayMessage.textContent = '';
      const target = inBirthday ? birthdayMessage : message;
      if (!inBirthday) message.className = 'msg error-text';
      target.textContent = text;
      invalid.forEach(field =>
        field.setAttribute('aria-invalid', 'true')
      );
      invalid[0].focus();
    };
    fields.forEach(field =>
      field.removeAttribute('aria-invalid')
    );

    const blank = field =>
      field === password ? !field.value : !field.value.trim();
    const birthdayBlank = birthdayInputs.every(blank);
    const missing = fields.filter(field =>
      blank(field) &&
      (!birthdayInputs.includes(field) || birthdayBlank)
    );

    if (missing.length) {
      fail(
        selectedRole === 'teacher'
          ? 'Enter your PUP Webmail and password.'
          : missing.every(field => birthdayInputs.includes(field))
            ? 'Enter your complete birthday as month, day, and year.'
            : 'Enter your student number, birthday, and password.',
        missing
      );
      return;
    }

    if (selectedRole === 'teacher' && !isFacultyWebmail(webmail.value)) {
      fail(webmailError(webmail.value), [webmail]);
      return;
    }

    let birthdayIso = '';  
    if (selectedRole === 'student') {
      studentNumber.value = normalizeStudentNumber(studentNumber.value);
      if (!STUDENT_NUMBER_PATTERN.test(studentNumber.value)) {
        fail(STUDENT_NUMBER_ERROR, [studentNumber]);
        return;
      }

      const result = readBirthday();

      if (result.error) {
        fail(result.error, result.invalid);
        return;
      }

      birthdayIso = result.iso;
    }

    message.textContent = 'Signing in...';
    message.className = 'msg';

    try {
      // 1. Obtain a CSRF token
      const csrfResponse = await fetch(
        '../backend/public/auth.php?action=csrf',
        { credentials: 'same-origin' }
      );

      const csrfData = await csrfResponse.json();

      if (!csrfResponse.ok || !csrfData.success) {
        throw new Error(
          csrfData.message || 'Unable to initialize authentication.'
        );
      }

      // 2. Prepare the backend login request
        const loginData = selectedRole === 'student'
        ? {
            action: 'login',
            login_type: 'student',
            student_number: studentNumber.value,
            birthday: birthdayIso,
            password: password.value
          }
        : {
            action: 'login',
            login_type: 'faculty',
            email: webmail.value.trim(),
            password: password.value
          };

      // 3. Send credentials to PHP
      const response = await fetch('../backend/public/auth.php', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfData.data.csrf_token
        },
        body: JSON.stringify(loginData)
      });

      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(
          result.message || 'Login failed. Please try again.'
        );
      } 

      // 4. Read the authenticated user
      const user = result.data.user;

      if (!user || !user.id || !user.role) {
        throw new Error('Invalid user information returned by the server.');
      }

      // 5. Keep the frontend session markers for the existing index.html
      sessionStorage.setItem('sintalaRole', user.role);
      sessionStorage.setItem('sintalaUser', user.id);
      // Every sign-in starts in the account's main workspace.
      sessionStorage.removeItem('sintalaWorkspace');

      // 6. Open the workspace that matches the account role
      const destinations = {
        super_admin: 'superadmin.html',
        admin: 'admin.html',
        teacher: 'index.html',
        student: 'index.html'
      };

      // Admins who are also Faculty choose a workspace first.
      if (user.role === 'admin' && user.is_faculty) {
        window.location.href = 'workspace.html';
        return;
      }

      window.location.href = destinations[user.role] || 'index.html';
    } catch (error) {
      message.className = 'msg error-text';
      message.textContent = error.message;
    }
  });
  }
)();