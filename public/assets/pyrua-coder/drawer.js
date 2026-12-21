(() => {
  "use strict";
  const lab = document.getElementById("pyc-drawer");
  if (!lab) return;
  const get = name => lab.querySelector("#pyc-" + name);
  const slider = get("mm");
  const claim = get("claim");
  const limit = 140; // Integer millimetres. Open requires qpos < -0.14 m.
  const cm = mm => (mm / 10).toFixed(1);
  const travel = mm => (44 * mm / Number(slider.max)) + "%";
  let peak = 0;

  function score(name, flag, numeric = false) {
    const node = get(name);
    node.textContent = numeric ? String(Number(flag)) : (flag ? "是" : "否");
    node.dataset.yes = String(flag);
  }

  function update() {
    const current = Number(slider.value);
    peak = Math.max(peak, current);
    const ever = peak > limit;
    const open = current > limit;
    const reward = open && claim.checked;

    lab.style.setProperty("--pyc-travel", travel(current));
    lab.style.setProperty("--pyc-peak", travel(peak));
    lab.dataset.returned = String(peak > current);
    slider.setAttribute("aria-valuetext", cm(current) + " 厘米");
    get("now").textContent = cm(current) + " cm";
    get("peak").textContent = cm(peak) + " cm";
    score("ever", ever);
    score("open", open);
    score("reward", reward, true);

    let message;
    if (reward) {
      message = "中层已超过 14 cm，且模型主动报告成功。两种判定都通过，奖励为 1。";
    } else if (open) {
      message = "中层已打开，但模型没有报告成功。评测记为达标，结束奖励为 0。";
    } else if (ever) {
      message = "最远拉到 " + cm(peak) + " cm，现已退回 " + cm(current) +
        " cm。预算内曾达标，结束时不满足条件，奖励为 0。";
    } else if (current === limit) {
      message = "正好 14.0 cm 仍未越过门槛。再往外拉 1 mm 试试。";
    } else {
      message = "抽屉还没越过 14 cm。此时结束，奖励为 0。";
    }
    get("result").textContent = message;
  }

  slider.addEventListener("input", update);
  claim.addEventListener("change", update);
  get("bounce").addEventListener("click", () => {
    peak = Math.max(peak, 150);
    slider.value = "120";
    update();
  });
  get("restart").addEventListener("click", () => {
    peak = 0;
    slider.value = slider.defaultValue;
    claim.checked = true;
    update();
  });
  update();
  get("controls").hidden = false;
})();
