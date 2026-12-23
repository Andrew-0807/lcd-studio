import { onLcd } from './nzxt.js';
import { SIZE } from './elements.js';

if (onLcd) {
  const { Stage, ctx, connect } = await import('./stage.js');
  document.body.className = 'lcd';
  const stage = new Stage(document.body);
  const draw = () => {
    stage.root.style.transform = `scale(${Math.min(innerWidth, innerHeight) / SIZE})`;
    const active = ctx.state?.presets.find(p => p.id === ctx.state.active);
    if (active) stage.draw(active);
  };
  addEventListener('resize', draw);
  connect(draw);
} else {
  await import('./editor.js');
}
