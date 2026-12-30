// Runs only on the profile page of aicoworkerr. It passes on what the person chose to fill in, after they press the button there.
const tell = (o) => window.postMessage({ from: 'acw-helper', ...o }, location.origin);
window.addEventListener('message', async (e) => {
  if (e.source !== window || e.origin !== location.origin || e.data?.to !== 'acw-helper') return;
  if (e.data.type === 'hello') return tell({ type: 'here' });
  if (e.data.type !== 'fill') return;
  try { const r = await chrome.runtime.sendMessage({ type: 'fill', steps: e.data.steps }); tell({ type: 'started', error: r?.error || '' }); }
  catch { tell({ type: 'started', error: 'Reload this page and try again.' }); }
});
tell({ type: 'here' });
