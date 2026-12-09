(function () {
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
  var mode = 'login';
  var lastTrigger = null;

  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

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

  function applyMode(next) {
    mode = next;
    var registering = mode === 'register';
    title.textContent = registering ? copy.registerTitle : copy.loginTitle;
    submit.textContent = registering ? copy.registerSubmit : copy.loginSubmit;
    confirmField.hidden = !registering;
    switchHint.textContent = registering ? copy.hintLogin : copy.hintRegister;
    switchBtn.textContent = registering ? copy.switchToLogin : copy.switchToRegister;
    clearErrors();
    notice.hidden = true;
    notice.textContent = '';
  }

  function open(next, trigger) {
    lastTrigger = trigger || null;
    applyMode(next);
    panel.hidden = false;
    root.classList.add('is-open');
    Array.prototype.forEach.call(launchers, function (button) {
      button.setAttribute('aria-expanded', button === trigger ? 'true' : 'false');
    });
    window.setTimeout(function () { email.focus(); }, 60);
  }

  function close() {
    panel.hidden = true;
    root.classList.remove('is-open');
    Array.prototype.forEach.call(launchers, function (button) {
      button.setAttribute('aria-expanded', 'false');
    });
    // Whatever was typed is worthless here, so it never survives a close.
    password.value = '';
    confirm.value = '';
    clearErrors();
    notice.hidden = true;
    if (lastTrigger) lastTrigger.focus();
  }

  Array.prototype.forEach.call(launchers, function (button) {
    if (button.tagName !== 'BUTTON') return;
    button.addEventListener('click', function () {
      if (!panel.hidden && button.getAttribute('aria-expanded') === 'true') close();
      else open(button.getAttribute('data-account-mode'), button);
    });
  });

  switchBtn.addEventListener('click', function () {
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
    // There is no account system behind this form: nothing is sent, nothing is stored, and the
    // fields are wiped on close. Keep it that way if a real auth service is ever wired in.
    clearErrors();
    notice.hidden = true;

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

    password.value = '';
    confirm.value = '';
    notice.hidden = false;
    notice.textContent = copy.notice;
  });
})();
