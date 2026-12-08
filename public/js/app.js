(function () {
  'use strict';

  var lang = document.documentElement.lang || 'zh-CN';

  // Close the language menu after a choice or an outside click; the <details> element already
  // works without this, it only trims the leftover open state.
  var switcher = document.querySelector('.lang-switch');
  if (switcher) {
    document.addEventListener('click', function (event) {
      if (switcher.open && !switcher.contains(event.target)) switcher.removeAttribute('open');
    });
  }

  // Copy the artwork ID on the order page.
  document.querySelectorAll('[data-copy]').forEach(function (button) {
    button.addEventListener('click', function () {
      var target = document.querySelector(button.getAttribute('data-copy'));
      if (!target) return;
      var text = target.textContent.trim();
      var done = function () {
        button.classList.add('is-done');
        button.textContent = button.dataset.copied || text;
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done);
      } else {
        var scratch = document.createElement('textarea');
        scratch.value = text;
        document.body.appendChild(scratch);
        scratch.select();
        try { document.execCommand('copy'); done(); } catch (err) { /* clipboard unavailable */ }
        document.body.removeChild(scratch);
      }
    });
  });

  // Live quote preview: same endpoint the API docs advertise, so the numbers on screen and the
  // numbers from curl always match. The form still submits normally without JavaScript.
  var form = document.querySelector('.quote-form');
  var preview = document.getElementById('live-quote');
  if (!form || !preview) return;

  var timer = null;
  var fields = ['theme', 'width', 'height', 'grade', 'framing', 'quantity', 'country', 'rush'];

  function params() {
    var data = new URLSearchParams();
    fields.forEach(function (name) {
      var input = form.querySelector('[name="' + name + '"]');
      if (!input) return;
      if (input.type === 'checkbox') {
        if (input.checked) data.set(name, 'true');
      } else if (input.value) {
        data.set(name, input.value);
      }
    });
    data.set('lang', lang);
    return data;
  }

  function render(payload) {
    if (!payload || !payload.ok) {
      preview.hidden = true;
      return;
    }
    var money = new Intl.NumberFormat(lang, { style: 'currency', currency: 'CNY', maximumFractionDigits: 0 });
    preview.hidden = false;
    preview.innerHTML =
      '<span class="live-row"><em>' + preview.dataset.total + '</em><strong>' + money.format(payload.lines.total) + '</strong></span>' +
      '<span class="live-row"><em>' + preview.dataset.production + '</em><strong>' + payload.days.production + ' ' + preview.dataset.days + '</strong></span>' +
      '<span class="live-row"><em>' + preview.dataset.arrival + '</em><strong>' + payload.arrival.earliest + ' → ' + payload.arrival.latest + '</strong></span>';
  }

  function request() {
    fetch('/api/v1/quote?' + params().toString(), { headers: { Accept: 'application/json' } })
      .then(function (response) { return response.json(); })
      .then(render)
      .catch(function () { preview.hidden = true; });
  }

  form.addEventListener('input', function () {
    clearTimeout(timer);
    timer = setTimeout(request, 220);
  });
  form.addEventListener('change', request);
  request();
})();
