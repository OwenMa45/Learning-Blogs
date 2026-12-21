// Evaluate the t004 branch only. No robot connection and no physics simulation.
(() => {
  const root = document.getElementById('fr-grip');
  if (!root) return;

  const width = root.querySelector('#fr-width');
  const holding = root.querySelector('#fr-holding');
  const mm = root.querySelector('#fr-mm');
  const lift = root.querySelector('#fr-lift');
  const result = root.querySelector('.fr-answer');

  function update() {
    const gap = width.valueAsNumber;
    const canLift = holding.checked && gap > 25 && gap < 45;
    const original = holding.checked && gap === 35;

    width.setAttribute('aria-valuetext', gap + ' 毫米');
    mm.value = gap + ' mm';
    lift.classList.toggle('fr-skipped', !canLift);
    lift.textContent = original ? '上抬 · 6 步' : canLift ? '执行上抬' : '跳过上抬';
    if (!holding.checked) {
      result.textContent = '未检测到夹持。即使间距合适，程序也会跳过上抬，直接取图。';
    } else if (!canLift) {
      const reason = (gap === 25 || gap === 45) ? ' 正好在边界上' : ' 超出允许范围';
      result.textContent = gap + ' mm' + reason + '。即使检测到夹持，程序也会跳过上抬，直接取图。';
    } else {
      result.textContent = gap + ' mm 在 25–45 mm 之间，且已检测到夹持。执行上抬，再取图。';
    }
  }

  width.addEventListener('input', update);
  holding.addEventListener('change', update);
  root.querySelector('#fr-reset').addEventListener('click', () => {
    width.value = '35';
    holding.checked = true;
    update();
  });
  update();
  root.querySelector('.fr-controls').hidden = false;
})();
