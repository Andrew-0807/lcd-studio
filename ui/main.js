import { onLcd } from './nzxt.js';
import { SIZE } from './elements.js';

if (onLcd) {
  const { Stage, ctx, connect, lcdPreset, updateAudio } = await import('./stage.js');
  document.body.className = 'lcd';
  const stage = new Stage(document.body);
  let shown;
  const draw = () => {
    stage.root.style.transform = `scale(${Math.min(innerWidth, innerHeight) / SIZE})`;
    if (!ctx.state) return;
    const now = lcdPreset();
    if (now !== shown) { shown = now; updateAudio(); }
    stage.draw(now);
  };
  addEventListener('resize', draw);
  connect(draw);
} else {
  await import('./editor.js');
}
