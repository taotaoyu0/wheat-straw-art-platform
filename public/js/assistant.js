(function () {
  'use strict';

  // Local, deterministic "AI advisor": the browser only transports the sentence and paints the
  // SVG the server rendered. No message is stored anywhere, no third party is called.
  var root = document.getElementById('ai-widget');
  if (!root) return;

  var panel = document.getElementById('ai-panel');
  var launcher = document.getElementById('ai-launcher');
  var closeButton = document.getElementById('ai-close');
  var log = document.getElementById('ai-log');
  var chips = document.getElementById('ai-chips');
  var form = document.getElementById('ai-form');
  var input = document.getElementById('ai-input');

  var lang = root.getAttribute('data-lang') || document.documentElement.lang || 'zh-CN';
  var endpoint = root.getAttribute('data-endpoint') || '/api/v1/assistant/chat';
  var label = {
    welcome: root.getAttribute('data-welcome') || '',
    thinking: root.getAttribute('data-thinking') || '…',
    error: root.getAttribute('data-error') || 'Error',
    art: root.getAttribute('data-label-art') || 'AI concept',
    quote: root.getAttribute('data-label-quote') || 'Quote',
    production: root.getAttribute('data-label-production') || 'Production',
    transit: root.getAttribute('data-label-transit') || 'Transit',
    ctaCustom: root.getAttribute('data-cta-custom') || 'Quote',
    ctaTrack: root.getAttribute('data-cta-track') || 'Track'
  };

  var greeted = false;
  var busy = false;

  function scrollDown() {
    log.scrollTop = log.scrollHeight;
  }

  function bubble(who, text) {
    var node = document.createElement('div');
    node.className = 'ai-msg ai-msg-' + who;
    var body = document.createElement('p');
    body.textContent = text;
    node.appendChild(body);
    log.appendChild(node);
    scrollDown();
    return node;
  }

  function typing() {
    var node = document.createElement('div');
    node.className = 'ai-msg ai-msg-bot ai-typing';
    node.innerHTML = '<span></span><span></span><span></span><em></em>';
    node.querySelector('em').textContent = label.thinking;
    log.appendChild(node);
    scrollDown();
    return node;
  }

  function artworkFigure(artwork) {
    var figure = document.createElement('figure');
    figure.className = 'ai-art';
    var frame = document.createElement('div');
    frame.className = 'ai-art-frame';

    if (artwork.mode === 'photo' && artwork.photo) {
      var img = document.createElement('img');
      img.src = artwork.photo.src;
      img.alt = artwork.photo.title || '';
      img.loading = 'lazy';
      img.decoding = 'async';
      frame.appendChild(img);
    } else if (artwork.svg) {
      // Fallback: server-rendered SVG from our own motif renderer (never user input).
      frame.innerHTML = artwork.svg;
    }

    var caption = document.createElement('figcaption');
    var chip = document.createElement('span');
    chip.className = 'chip';
    chip.textContent = label.art;
    var name = document.createElement('strong');
    name.textContent = artwork.photo ? artwork.photo.title : artwork.motifName;
    caption.appendChild(chip);
    caption.appendChild(document.createTextNode(' '));
    caption.appendChild(name);
    if (artwork.cm) {
      caption.appendChild(document.createTextNode(' · ' + artwork.cm.width + ' × ' + artwork.cm.height + ' cm'));
    }

    figure.appendChild(frame);
    figure.appendChild(caption);

    if (artwork.photo && artwork.photo.credit && artwork.photo.credit.source) {
      var credit = document.createElement('a');
      credit.className = 'ai-credit';
      credit.href = artwork.photo.credit.source;
      credit.target = '_blank';
      credit.rel = 'noopener nofollow';
      credit.textContent = artwork.photo.credit.author || artwork.photo.credit.source;
      figure.appendChild(credit);
    }
    return figure;
  }

  function quoteCard(quote, links) {
    var card = document.createElement('div');
    card.className = 'ai-quote';

    var head = document.createElement('p');
    head.className = 'ai-quote-label';
    head.textContent = label.quote;
    card.appendChild(head);

    var total = document.createElement('strong');
    total.className = 'ai-quote-total';
    total.textContent = quote.totalFormatted;
    card.appendChild(total);

    var meta = document.createElement('dl');
    meta.className = 'ai-quote-meta';
    var rows = [
      [label.production, quote.productionDays + ' d'],
      [label.transit, quote.transitDays[0] + '–' + quote.transitDays[1] + ' d']
    ];
    rows.forEach(function (row) {
      var wrap = document.createElement('div');
      var dt = document.createElement('dt');
      dt.textContent = row[0];
      var dd = document.createElement('dd');
      dd.textContent = row[1];
      wrap.appendChild(dt);
      wrap.appendChild(dd);
      meta.appendChild(wrap);
    });
    card.appendChild(meta);

    if (quote.quantity > 1) {
      var qty = document.createElement('p');
      qty.className = 'ai-quote-qty';
      qty.textContent = '× ' + quote.quantity;
      card.appendChild(qty);
    }

    var actions = document.createElement('div');
    actions.className = 'ai-quote-actions';
    var primary = document.createElement('a');
    primary.className = 'btn btn-primary';
    primary.href = links.custom;
    primary.textContent = label.ctaCustom;
    actions.appendChild(primary);
    card.appendChild(actions);
    return card;
  }

  function renderChips(list) {
    if (!Array.isArray(list) || !list.length) return;
    chips.innerHTML = '';
    list.forEach(function (text) {
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'ai-chip';
      button.setAttribute('data-ai-chip', '');
      button.textContent = text;
      chips.appendChild(button);
    });
  }

  function render(payload) {
    var message = bubble('bot', payload.reply);
    if (payload.artwork) {
      var figure = artworkFigure(payload.artwork);
      message.appendChild(figure);
    }
    if (payload.quote) {
      message.appendChild(quoteCard(payload.quote, payload.links));
    }
    if (payload.intent === 'tracking' && payload.links) {
      var link = document.createElement('a');
      link.className = 'ai-track-link';
      link.href = payload.links.track;
      link.textContent = label.ctaTrack + ' →';
      message.appendChild(link);
    }
    renderChips(payload.chips);
    scrollDown();
  }

  function send(text) {
    var message = String(text || '').trim();
    if (!message || busy) return;
    busy = true;
    form.classList.add('is-busy');
    bubble('user', message);
    input.value = '';
    var pending = typing();

    fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ message: message, lang: lang })
    })
      .then(function (response) {
        return response.json().then(function (body) { return { ok: response.ok, body: body }; });
      })
      .then(function (result) {
        pending.remove();
        if (!result.ok || !result.body || !result.body.ok) {
          bubble('bot', label.error);
          return;
        }
        render(result.body);
      })
      .catch(function () {
        pending.remove();
        bubble('bot', label.error);
      })
      .finally(function () {
        busy = false;
        form.classList.remove('is-busy');
        input.focus();
      });
  }

  function open() {
    panel.hidden = false;
    root.classList.add('is-open');
    launcher.setAttribute('aria-expanded', 'true');
    if (!greeted) {
      greeted = true;
      bubble('bot', label.welcome);
    }
    window.setTimeout(function () { input.focus(); }, 60);
    scrollDown();
  }

  function close() {
    panel.hidden = true;
    root.classList.remove('is-open');
    launcher.setAttribute('aria-expanded', 'false');
    launcher.focus();
  }

  launcher.addEventListener('click', function () {
    if (panel.hidden) open();
    else close();
  });

  closeButton.addEventListener('click', close);

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && !panel.hidden) close();
  });

  // The advisor now lives in the header, so a click anywhere else should dismiss its dropdown —
  // except on the "open the advisor" triggers, which are handled below.
  document.addEventListener('click', function (event) {
    if (panel.hidden) return;
    if (root.contains(event.target)) return;
    if (event.target.closest('[data-ai-open]')) return;
    close();
  });

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    send(input.value);
  });

  chips.addEventListener('click', function (event) {
    var chip = event.target.closest('[data-ai-chip]');
    if (!chip) return;
    open();
    send(chip.textContent);
  });

  // Any element on the page can wake the widget, optionally with a prompt to send right away.
  document.addEventListener('click', function (event) {
    var trigger = event.target.closest('[data-ai-open]');
    if (!trigger) return;
    event.preventDefault();
    open();
    var prompt = trigger.getAttribute('data-ai-prompt');
    if (prompt) send(prompt);
  });
})();