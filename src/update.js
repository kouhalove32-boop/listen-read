// Registers the service worker and tells the page when a newer version is ready.
// onReady(apply) is called when a new version is waiting; apply() switches to it and reloads.
const CHECK_EVERY = 60 * 60 * 1000;

export async function watchUpdates(onReady) {
  const sw = navigator.serviceWorker;
  const reg = await sw.register('sw.js', {updateViaCache: 'none'});

  const apply = () => {
    const reload = () => location.reload();
    if (!reg.waiting) return reload(); // another tab has already switched
    sw.addEventListener('controllerchange', reload, {once: true});
    reg.waiting.postMessage('skipWaiting');
  };
  // Without a controller this is the first visit: nothing to update from.
  const notify = () => { if (reg.waiting && sw.controller) onReady(apply); };
  const track = worker => worker && worker.addEventListener('statechange', () => {
    // The delay ignores a worker that takes over by itself (see install in sw.js).
    if (worker.state === 'installed') setTimeout(notify, 500);
  });

  notify();
  track(reg.installing);
  reg.addEventListener('updatefound', () => track(reg.installing));

  // An installed iPhone app is resumed rather than reloaded, so also check when it comes back.
  let last = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || Date.now() - last < CHECK_EVERY) return;
    last = Date.now();
    reg.update().catch(() => {});
  });
}
