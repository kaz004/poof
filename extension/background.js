/* Poof: toolbar button and keyboard shortcuts. */
const studio = () => chrome.tabs.create({ url: chrome.runtime.getURL('studio/index.html') });

// Resolves to true when a frame in that tab has a live camera and handled the message.
const tell = async (tab, poof) => {
  try { return (await chrome.tabs.sendMessage(tab.id, { poof })) === true; } catch { return false; }
};

chrome.action.onClicked.addListener(async tab => { if (!(await tell(tab, 'panel'))) studio(); });

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (tab && await tell(tab, command)) return;
  chrome.runtime.sendMessage({ poof: command }).catch(() => {}); // the studio, if it is open
});

chrome.runtime.onInstalled.addListener(({ reason }) => { if (reason === 'install') studio(); });

// The model that draws hidden parts of the room lives in one hidden page, shared by all calls.
let making = null;
chrome.runtime.onMessage.addListener((m, _s, reply) => {
  if (m.poof !== 'fill-page') return;
  (async () => {
    if (await chrome.offscreen.hasDocument()) return;
    await (making ??= chrome.offscreen.createDocument({ url: 'ai/fill.html', reasons: ['WORKERS'], justification: 'Draws the part of the room behind you, on this computer.' }).finally(() => { making = null; }));
  })().then(() => reply(true), e => reply(String(e)));
  return true;
});
