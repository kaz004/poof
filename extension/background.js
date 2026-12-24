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
