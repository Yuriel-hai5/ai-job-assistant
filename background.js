// AI求职助手 - Background Service Worker
// 点击插件图标时打开侧边栏

chrome.action.onClicked.addListener((tab) => {
  chrome.sidePanel.open({ tabId: tab.id });
});