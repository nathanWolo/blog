;(() => {
  const demo = document.querySelector('.ledge-demo');
  const scene = demo.querySelector('svg');
  const button = demo.querySelector('button');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let playing = !reduced.matches;
  let visible = false;
  function sync() {
    if (playing && visible) scene.unpauseAnimations();
    else scene.pauseAnimations();
    button.textContent = playing ? 'Pause' : 'Play';
    button.setAttribute('aria-label', button.textContent + ' jump animation');
  }
  button.hidden = false;
  scene.setCurrentTime(0.32);
  sync();
  button.onclick = () => { playing = !playing; sync(); };
  reduced.addEventListener('change', () => { playing = !reduced.matches; sync(); });
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  }, {threshold:0.25}).observe(scene);
})();


;(() => {
  const attempt = document.getElementById('attempt');
  if (!attempt) return;
  const bars = [...document.querySelectorAll('.batch .bars i')];
  const outcome = document.getElementById('outcome');
  const params = document.getElementById('params');
  function select(n) {
    attempt.value = n;
    const {detail, result} = bars[n - 1].dataset;
    bars.forEach((bar, i) => bar.classList.toggle('selected', i === n - 1));
    outcome.textContent = '#' + n + ' · ' + result;
    params.textContent = detail;
    attempt.setAttribute('aria-valuetext', 'Attempt ' + n + '. ' + result + '. ' + detail);
  }
  attempt.oninput = () => select(attempt.valueAsNumber);
  document.querySelectorAll('.batch [data-pick]').forEach(b => {
    b.onclick = () => select(Number(b.dataset.pick));
  });
  const plot = document.querySelector('.batch .bars');
  plot.onclick = e => {
    const rect = plot.getBoundingClientRect();
    select(Math.max(1, Math.min(bars.length, 1 + Math.floor((e.clientX - rect.left) / rect.width * bars.length))));
  };
  select(attempt.valueAsNumber);
})();


;(() => {
  for (const reel of document.querySelectorAll(".completion-reel")) {
    const video = reel.querySelector("video");
    const menu = reel.querySelector("select");
    let pending;
    function jump() {
      if (pending == null) return;
      video.currentTime = pending;
      pending = null;
    }
    video.addEventListener("loadedmetadata", jump);
    menu.addEventListener("change", () => {
      if (!menu.value) return;
      pending = Number(menu.value);
      menu.selectedIndex = 0;
      if (video.readyState >= 1) jump();
      else video.load();
      video.play().catch(() => {});
    });
    video.addEventListener("play", () => {
      for (const other of document.querySelectorAll(".completion-reel video")) {
        if (video !== other) other.pause();
      }
    });
  }
})();


// Keep real anchor links for touch, keyboard navigation and script-free reading.
;(() => {
  const preview = document.createElement('div');
  preview.className = 'note-preview';
  preview.setAttribute('aria-hidden', 'true');
  preview.hidden = true;
  document.body.append(preview);
  let timer;
  function hide() {
    clearTimeout(timer);
    preview.hidden = true;
  }
  function leave() {
    clearTimeout(timer);
    timer = setTimeout(hide, 180);
  }
  function show(ref) {
    hide();
    const rect = ref.getBoundingClientRect();
    preview.textContent = document.getElementById(ref.hash.slice(1)).firstElementChild.textContent;
    preview.hidden = false;
    const above = rect.top - preview.offsetHeight - 6;
    const below = rect.bottom + 6;
    if (below + preview.offsetHeight > innerHeight - 12 && above < 12) return hide();
    preview.style.top = (below + preview.offsetHeight <= innerHeight - 12 ? below : above) + 'px';
    preview.style.left = Math.max(12, Math.min(rect.left - 24, innerWidth - preview.offsetWidth - 12)) + 'px';
  }
  for (const ref of document.querySelectorAll('.note-ref')) {
    ref.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') show(ref); });
    ref.addEventListener('pointerleave', leave);
    ref.addEventListener('focus', () => { if (ref.matches(':focus-visible')) show(ref); });
    ref.addEventListener('blur', hide);
    ref.addEventListener('click', hide);
  }
  preview.addEventListener('pointerenter', () => clearTimeout(timer));
  preview.addEventListener('pointerleave', leave);
  window.addEventListener('scroll', hide, {passive:true});
  window.addEventListener('resize', hide);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') hide(); });
})();
