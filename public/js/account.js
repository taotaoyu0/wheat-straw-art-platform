(function () {
  'use strict';

  // Buyer account panel for /api/v1/auth/*. Client-side checks stay because they are instant, but the
  // verdict is the server's: every failure is rendered from the localized error key the API returns,
  // and the password is wiped from the field as soon as the answer arrives.
  var root = document.getElementById('account-widget');
  if (!root) return;

  var panel = document.getElementById('account-panel');
  var form = document.getElementById('account-form');
  var title = document.getElementById('account-title');
  var submit = document.getElementById('account-submit');
  var notice = document.getElementById('account-notice');
  var switchHint = document.getElementById('account-switch-hint');
  var switchBtn = document.getElementById('account-switch-btn');
  var confirmField = document.getElementById('account-confirm-field');
  var closeButton = document.getElementById('account-close');
  var launchers = root.querySelectorAll('[data-account-mode]');
  var email = document.getElementById('account-email');
  var password = document.getElementById('account-password');
  var confirm = document.getElementById('account-confirm');
  var copy = root.dataset;
  var endpoint = copy.endpoint || '/api/v1/auth';

  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  var FIELD_FOR_ERROR = {
    'account.errors.email': 'email',
    'account.errors.emailTaken': 'email',
    'account.errors.password': 'password',
    'account.errors.credentials': 'password',
    'account.errors.match': 'confirm'
  };
  var COPY_FOR_ERROR = {
    'account.errors.email': 'errorEmail',
    'account.errors.password': 'errorPassword',
    'account.errors.match': 'errorMatch',
    'account.errors.emailTaken': 'errorEmailTaken',
    'account.errors.credentials': 'errorCredentials',
    'account.errors.rateLimited': 'errorRateLimited',
    'account.errors.csrf': 'errorCsrf',
    'account.errors.server': 'errorServer'
  };

  var mode = 'login';
  var lastTrigger = null;
  var busy = false;
  var csrfToken = '';
  var sessionChecked = false;
  var signedInEmail = '';

  function showError(name, message) {
    var slot = panel.querySelector('[data-error-for="' + name + '"]');
    if (!slot) return;
    var input = document.getElementById('account-' + name);
    if (!message) {
      slot.hidden = true;
      slot.textContent = '';
      if (input) input.removeAttribute('aria-invalid');
      return;
    }
    slot.hidden = false;
    slot.textContent = message;
    if (input) input.setAttribute('aria-invalid', 'true');
  }

  function clearErrors() {
    ['email', 'password', 'confirm'].forEach(function (name) { showError(name, ''); });
  }

  function showNotice(message) {
    if (!message) {
      notice.hidden = true;
      notice.textContent = '';
      return;
    }
    notice.hidden = false;
    notice.textContent = message;
  }

  function applyMode(next) {
    mode = next;
    var registering = mode === 'register';
    var session = mode === 'session';
    title.textContent = session ? copy.signedTitle : registering ? copy.registerTitle : copy.loginTitle;
    submit.hidden = session;
    submit.textContent = registering ? copy.registerSubmit : copy.loginSubmit;
    confirmField.hidden = !registering;
    email.readOnly = session;
    password.disabled = session;
    switchHint.textContent = session ? '' : registering ? copy.hintLogin : copy.hintRegister;
    switchBtn.textContent = session ? copy.logout : registering ? copy.switchToLogin : copy.switchToRegister;
    if (session) email.value = signedInEmail;
  }

  function wipeSecrets() {
    password.value = '';
    confirm.value = '';
  }

  function open(next, trigger) {
    lastTrigger = trigger || null;
    applyMode(next === 'session' ? 'session' : next);
    panel.hidden = false;
    root.classList.add('is-open');
    Array.prototype.forEach.call(launchers, function (button) {
      button.setAttribute('aria-expanded', button === trigger ? 'true' : 'false');
    });
    if (!sessionChecked) {
      sessionChecked = true;
      request('GET', '/session').then(function (result) {
        if (result.ok && result.body && result.body.signedIn) {
          signedInEmail = result.body.user.email;
          applyMode('session');
          showNotice(fill(copy.noticeSignedIn));
        }
      });
    }
    window.setTimeout(function () { (mode === 'session' ? switchBtn : email).focus(); }, 60);
  }

  function close() {
    panel.hidden = true;
    root.classList.remove('is-open');
    Array.prototype.forEach.call(launchers, function (button) {
      button.setAttribute('aria-expanded', 'false');
    });
    // Whatever was typed is worthless here, so it never survives a close.
    wipeSecrets();
    clearErrors();
    showNotice('');
    if (lastTrigger) lastTrigger.focus();
  }

  function fill(message) {
    return String(message || '').replace('{{email}}', signedInEmail);
  }

  function readCsrfToken() {
    if (csrfToken) return Promise.resolve(csrfToken);
    return request('GET', '/csrf').then(function (result) {
      csrfToken = (result.body && result.body.token) || '';
      return csrfToken;
    });
  }

  function request(method, path, payload) {
    var options = {
      method: method,
      credentials: 'same-origin',
      headers: { Accept: 'application/json' }
    };
    if (payload) {
      options.headers['Content-Type'] = 'application/json';
      options.headers['X-CSRF-Token'] = csrfToken;
      options.body = JSON.stringify(payload);
    }
    return fetch(endpoint + path, options)
      .then(function (response) {
        return response.json().then(function (body) {
          return { status: response.status, ok: response.ok, body: body };
        });
      })
      .catch(function () {
        return { status: 0, ok: false, body: { ok: false, error: 'account.errors.server' } };
      });
  }

  function renderFailure(result) {
    var key = result.body && result.body.error;
    var message = key ? copy[COPY_FOR_ERROR[key]] : '';
    if (!message) message = copy.errorServer;
    csrfToken = key === 'account.errors.csrf' ? '' : csrfToken;

    var field = result.body && result.body.field ? result.body.field : FIELD_FOR_ERROR[key];
    if (field) showError(field, message);
    else showNotice(message);
    var target = field ? document.getElementById('account-' + field) : null;
    if (target) target.focus();
  }

  function handleSignedIn(body) {
    signedInEmail = body.user.email;
    wipeSecrets();
    clearErrors();
    applyMode('session');
    showNotice(fill(copy.noticeSignedIn));
  }

  Array.prototype.forEach.call(launchers, function (button) {
    if (button.tagName !== 'BUTTON') return;
    button.addEventListener('click', function () {
      if (!panel.hidden && button.getAttribute('aria-expanded') === 'true') close();
      else open(button.getAttribute('data-account-mode'), button);
    });
  });

  switchBtn.addEventListener('click', function () {
    if (mode === 'session') {
      readCsrfToken()
        .then(function () { return request('POST', '/logout', {}); })
        .then(function (result) {
          signedInEmail = '';
          email.readOnly = false;
          password.disabled = false;
          applyMode('login');
          showNotice(result.ok ? copy.noticeSignedOut : '');
          if (!result.ok) renderFailure(result);
          email.focus();
        });
      return;
    }
    applyMode(mode === 'register' ? 'login' : 'register');
    password.focus();
  });

  closeButton.addEventListener('click', close);

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && !panel.hidden) close();
  });

  document.addEventListener('click', function (event) {
    if (panel.hidden) return;
    if (root.contains(event.target)) return;
    close();
  });

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    if (busy || mode === 'session') return;

    clearErrors();
    showNotice('');

    var failed = null;
    if (!EMAIL_RE.test(email.value.trim())) {
      showError('email', copy.errorEmail);
      failed = email;
    }
    if (password.value.length < 8) {
      showError('password', copy.errorPassword);
      failed = failed || password;
    }
    if (mode === 'register' && confirm.value !== password.value) {
      showError('confirm', copy.errorMatch);
      failed = failed || confirm;
    }
    if (failed) {
      failed.focus();
      return;
    }

    busy = true;
    form.classList.add('is-busy');
    var action = mode === 'register' ? 'register' : 'login';
    var payload = { email: email.value.trim(), password: password.value };
    if (action === 'register') payload.confirm = confirm.value;

    readCsrfToken()
      .then(function () { return request('POST', '/' + action, payload); })
      .then(function (result) {
        // The typed secret has done its job either way.
        wipeSecrets();
        if (result.ok && result.body && result.body.ok && result.body.user) {
          handleSignedIn(result.body);
          return;
        }
        renderFailure(result);
      })
      .finally(function () {
        busy = false;
        form.classList.remove('is-busy');
      });
  });
})();
