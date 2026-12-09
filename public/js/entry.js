(function () {
  // The archive photos are lazy and the cards are tall, so the browser's own fragment jump lands on
  // a stale layout: it scrolls to where the commentary was, then the images above it finish loading
  // and push the target away. Re-scroll until the position stops moving. This only refines the
  // landing — without JS the plain anchor still navigates, it just may need one manual scroll.
  var target = function () {
    var id = decodeURIComponent(location.hash || '').replace(/^#/, '');
    return id ? document.getElementById(id) : null;
  };

  var land = function () {
    var el = target();
    if (!el) return;
    var last = null;
    var tries = 0;
    var step = function () {
      el.scrollIntoView({ block: 'start', behavior: 'instant' });
      var top = Math.round(el.getBoundingClientRect().top);
      tries += 1;
      if (top === last || tries > 12) return;
      last = top;
      window.setTimeout(step, 120);
    };
    step();
  };

  document.addEventListener('DOMContentLoaded', land);
  window.addEventListener('load', land);
  window.addEventListener('hashchange', land);
})();
