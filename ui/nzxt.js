// Monitoring data in NZXT CAM's format (github.com/NZXTCorp/web-integrations-types):
// from window.nzxt.v1 inside CAM, otherwise from the local server, which sends the same shape.
export const onLcd = new URLSearchParams(location.search).get('kraken') === '1'; // CAM adds ?kraken=1

export function onMonitoring(events, handler) {
  let camAt = 0;
  const fromCam = data => {
    camAt = Date.now();
    handler(data);
    if (!onLcd) return;
    // Pass CAM's readings on, so the editor window sees the coolant and the real screen shape too.
    const { width, height, shape } = window.nzxt.v1;
    fetch('/api/monitoring', { method: 'POST', body: JSON.stringify({ ...data, screen: { width, height, shape } }) }).catch(() => {});
  };
  const attach = () => {
    if (window.nzxt?.v1 && window.nzxt.v1.onMonitoringDataUpdate !== fromCam) window.nzxt.v1.onMonitoringDataUpdate = fromCam;
  };
  attach();
  setInterval(attach, 1000); // CAM may inject its API after page load
  events.addEventListener('monitoring', e => {
    const data = JSON.parse(e.data);
    if (data && Date.now() - camAt > 3000) handler(data);
  });
}
