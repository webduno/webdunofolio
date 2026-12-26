export function createScoreHud(root = document.body) {
  const hud = document.createElement('div');
  hud.className = 'hud';
  hud.innerHTML = `
    <div class="hud-top">
      <div data-left>0</div>
      <div data-right>0</div>
    </div>
    <div class="hud-banner" data-banner hidden></div>
    <div class="hud-help" data-help></div>
  `;
  root.appendChild(hud);

  return {
    setScore(left, right) {
      hud.querySelector('[data-left]').textContent = String(left);
      hud.querySelector('[data-right]').textContent = String(right);
    },
    setHelp(text) {
      hud.querySelector('[data-help]').textContent = text;
    },
    setBanner(text) {
      const banner = hud.querySelector('[data-banner]');
      banner.hidden = !text;
      banner.textContent = text || '';
    },
  };
}
