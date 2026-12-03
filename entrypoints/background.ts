import { origin } from "../lib/source";
export default defineBackground(() => {
  const menu = "export-youtube";
  browser.runtime.onInstalled.addListener(() => {
    browser.contextMenus.create({
      id: menu,
      title: "Export with transcribe.md",
      contexts: ["page", "video"],
      documentUrlPatterns: ["*://*.youtube.com/*", "*://youtu.be/*"],
    });
  });
  browser.contextMenus.onClicked.addListener((info) => {
    if (info.menuItemId !== menu) return;
    const fallback = () =>
      browser.windows.create({
        type: "popup",
        width: 480,
        height: 660,
        url:
          browser.runtime.getURL("/popup.html") +
          "?source=" +
          encodeURIComponent(info.pageUrl || origin),
      });
    const action = browser.action ?? browser.browserAction;
    if (action?.openPopup) void action.openPopup().catch(fallback);
    else void fallback();
  });
});
