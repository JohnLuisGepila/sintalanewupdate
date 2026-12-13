/* SINTALA page guard
   Lets a dashboard open only for the right signed-in role.
   Each page lists its allowed roles in data-roles on #appShell.
   Also provides window.sintalaSignOut() for the Sign out buttons. */
(function () {
  'use strict';

  const shell = document.getElementById('appShell');
  const allowedRoles = String(shell?.dataset.roles || '')
    .split(',')
    .map(role => role.trim())
    .filter(Boolean);

  const homeFor = {
    super_admin: 'superadmin.html',
    admin: 'admin.html',
    teacher: 'index.html',
    student: 'index.html'
  };

  function goToLogin() {
    try {
      sessionStorage.removeItem('sintalaRole');
      sessionStorage.removeItem('sintalaUser');
    } catch (_) {}
    window.location.replace('login.html');
  }

  async function checkAccess() {
    // A page without data-roles is treated as locked.
    if (!shell || !allowedRoles.length) {
      console.error('Page guard: add id="appShell" and data-roles to this page.');
      goToLogin();
      return;
    }

    try {
      const response = await fetch('../backend/public/auth.php?action=me', {
        credentials: 'same-origin',
        cache: 'no-store'
      });
      const result = await response.json();
      const user = result?.data;

      // Not signed in, or the session has ended.
      if (!response.ok || !result.success || !user?.role) {
        goToLogin();
        return;
      }

      // Signed in, but this page belongs to a different role.
      if (!allowedRoles.includes(user.role)) {
        window.location.replace(homeFor[user.role] || 'login.html');
        return;
      }

      // Allowed: show the page.
      window.sintalaUser = user;
      shell.hidden = false;
    } catch (_) {
      goToLogin();
    }
  }

  // Sign out: ends the PHP session on the server, then opens the login page.
  // Returns false if the server could not confirm the sign-out.
  async function signOut() {
    try {
      const csrfResponse = await fetch('../backend/public/auth.php?action=csrf', {
        credentials: 'same-origin',
        cache: 'no-store'
      });
      const csrfResult = await csrfResponse.json();

      if (!csrfResponse.ok || !csrfResult.success || !csrfResult.data?.csrf_token) {
        return false;
      }

      const response = await fetch('../backend/public/auth.php', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfResult.data.csrf_token
        },
        body: JSON.stringify({ action: 'logout' })
      });
      const result = await response.json();

      if (!response.ok || !result.success) {
        return false;
      }

      goToLogin();
      return true;
    } catch (_) {
      return false;
    }
  }

  window.sintalaSignOut = signOut;

  checkAccess();

  // Check again if the page is reopened with the Back button.
  window.addEventListener('pageshow', event => {
    if (event.persisted) {
      if (shell) shell.hidden = true;
      checkAccess();
    }
  });
})();