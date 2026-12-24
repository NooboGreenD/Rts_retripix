'use strict';

const { contextBridge } = require('electron');

// Lets the UI tell a desktop launch apart from a browser tab (no download button).
contextBridge.exposeInMainWorld('malayaDesktop', {
  isDesktop: true,
  platform: process.platform,
  electron: process.versions.electron,
  chrome: process.versions.chrome,
  node: process.versions.node,
});
