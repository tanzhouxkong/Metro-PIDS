const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  // 拖拽文件时获取真实路径（contextIsolation 下 dataTransfer.files[].path 不可用）
  getPathForFile: (file) => {
    if (!file || typeof file !== 'object') return '';
    try {
      return (typeof webUtils !== 'undefined' && webUtils.getPathForFile) ? webUtils.getPathForFile(file) : (file.path || '');
    } catch (e) {
      return file.path || '';
    }
  },
  logRendererAudio: (payload) => {
    try {
      ipcRenderer.send('renderer/audio-log', payload || {});
    } catch (e) {}
  },
  // 平台信息
  audio: {
    playNativeManagedWav: async (absolutePath) => {
      try { return await ipcRenderer.invoke('audio/playNativeManagedWav', absolutePath); } catch (e) { return { ok: false, error: String(e), stopped: false }; }
    },
    stopNativeManagedWav: async () => {
      try { return await ipcRenderer.invoke('audio/stopNativeManagedWav'); } catch (e) { return { ok: false, error: String(e) }; }
    }
  },
  platform: process.platform,
  isPackaged: async () => {
    try {
      return await ipcRenderer.invoke('app/is-packaged');
    } catch (e) {
      return false;
    }
  },
  openDisplay: async (width, height, displayId) => {
    try {
      return await ipcRenderer.invoke('open-display', { 
        width: Number(width) || undefined, 
        height: Number(height) || undefined,
        displayId: displayId || 'display-1'
      });
    } catch (e) {
      return false;
    }
  },
  switchDisplay: async (displayId, width, height) => {
    try {
      return await ipcRenderer.invoke('switch-display', displayId, Number(width) || 1900, Number(height) || 600);
    } catch (e) {
      console.error('switchDisplay failed:', e);
      return false;
    }
  },
  // 用户显示端（userData 动态 manifest）：同步列出 / 新建 / 删除
  displays: {
    listSync: () => {
      try {
        const result = ipcRenderer.sendSync('displays/list-sync');
        if (!result || typeof result !== 'object') return { version: 1, displays: [] };
        return {
          version: result.version || 1,
          displays: Array.isArray(result.displays) ? result.displays : []
        };
      } catch (e) {
        console.error('displays.listSync failed:', e);
        return { version: 1, displays: [] };
      }
    },
    create: async (payload) => {
      try {
        return await ipcRenderer.invoke('displays/create', payload);
      } catch (e) {
        console.error('displays.create failed:', e);
        return { ok: false, error: String(e && (e.message || e) || e) };
      }
    },
    remove: async (id) => {
      try {
        return await ipcRenderer.invoke('displays/remove', id);
      } catch (e) {
        console.error('displays.remove failed:', e);
        return { ok: false, error: String(e && (e.message || e) || e) };
      }
    }
  },
  syncSettings: async (settings) => {
    try {
      return await ipcRenderer.invoke('settings/sync', settings);
    } catch (e) {
      console.error('syncSettings failed:', e);
      return false;
    }
  },
  getLanIPs: async () => {
    try {
      return await ipcRenderer.invoke('network/lan-ips');
    } catch (e) {
      console.error('getLanIPs failed:', e);
      return { ok: false, error: String(e.message || e) };
    }
  },
  getMultiScreenPort: async () => {
    try {
      return await ipcRenderer.invoke('network/multi-screen-port');
    } catch (e) {
      console.error('getMultiScreenPort failed:', e);
      return { ok: false, error: String(e.message || e), port: 9517 };
    }
  },
  getWsClients: async () => {
    try {
      return await ipcRenderer.invoke('network/ws-clients');
    } catch (e) {
      console.error('getWsClients failed:', e);
      return { ok: false, error: String(e.message || e), clients: [] };
    }
  },
  onWsPortAutoSwitched: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (event, payload) => callback(payload);
    ipcRenderer.on('ws/port-auto-switched', handler);
    return () => ipcRenderer.removeListener('ws/port-auto-switched', handler);
  },
  openLineManager: async (target) => {
    try {
      return await ipcRenderer.invoke('open-line-manager', target);
    } catch (e) {
      return false;
    }
  },
  openDevWindow: async () => {
    try {
      return await ipcRenderer.invoke('open-dev-window');
    } catch (e) {
      return false;
    }
  },
  closeDevWindow: async () => {
    try {
      return await ipcRenderer.invoke('close-dev-window');
    } catch (e) {
      return false;
    }
  },
  openDevTools: async () => {
    try {
      return await ipcRenderer.invoke('dev/open-dev-tools');
    } catch (e) {
      return false;
    }
  },
  updateF12DevToolsSetting: async (enabled) => {
    try {
      return await ipcRenderer.invoke('dev/update-f12-setting', enabled);
    } catch (e) {
      return false;
    }
  },
  switchLine: async (lineName, options) => {
    try {
      return await ipcRenderer.invoke('line-manager/switch-line', lineName, options);
    } catch (e) {
      return { ok: false, error: String(e) };
    }
  },
  switchRuntimeLine: async (lineData) => {
    try {
      return await ipcRenderer.invoke('line-manager/switch-runtime-line', lineData);
    } catch (e) {
      return { ok: false, error: String(e) };
    }
  },
  onSwitchRuntimeLine: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (event, lineData) => callback(lineData);
    ipcRenderer.on('switch-runtime-line', handler);
    return () => ipcRenderer.removeListener('switch-runtime-line', handler);
  },
  closeWindow: async () => {
    try {
      return await ipcRenderer.invoke('line-manager/close');
    } catch (e) {
      return { ok: false, error: String(e) };
    }
  },
  // 监听线路切换请求（用于主窗口）
  onSwitchLineRequest: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (event, lineName, target, folderPath) => callback(lineName, target, folderPath);
    ipcRenderer.on('switch-line-request', handler);
    return () => ipcRenderer.removeListener('switch-line-request', handler);
  },
  // 监听API编辑显示端请求
  onEditDisplayRequest: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (event, displayId, displayData) => callback(displayId, displayData);
    ipcRenderer.on('api/edit-display-request', handler);
    return () => ipcRenderer.removeListener('api/edit-display-request', handler);
  },
  // 发送编辑显示端响应
  sendEditDisplayResult: (result) => {
    try {
      ipcRenderer.send('api/edit-display-result', result);
    } catch (e) {
      console.error('发送编辑显示端响应失败:', e);
    }
  },
  openExternal: async (url) => {
    try { return await ipcRenderer.invoke('open-external', url); } catch (e) { return { ok: false, error: String(e) }; }
  },
  alert: async (msg) => ipcRenderer.invoke('dialog/alert', msg),
  confirm: async (msg) => ipcRenderer.invoke('dialog/confirm', msg),
  onboarding: {
    getState: async () => {
      try { return await ipcRenderer.invoke('onboarding/get-state'); } catch (e) { return { ok: false, error: String(e.message || e) }; }
    },
    listBundledLines: async () => {
      try { return await ipcRenderer.invoke('onboarding/bundled-lines/list'); } catch (e) { return { ok: false, error: String(e.message || e) }; }
    },
    importBundledLine: async (bundledName) => {
      try { return await ipcRenderer.invoke('onboarding/bundled-lines/import', bundledName); } catch (e) { return { ok: false, error: String(e.message || e) }; }
    },
    applyDisplayPreset: async (preset) => {
      try { return await ipcRenderer.invoke('onboarding/apply-display-preset', preset); } catch (e) { return { ok: false, error: String(e.message || e) }; }
    },
    complete: async () => {
      try { return await ipcRenderer.invoke('onboarding/complete'); } catch (e) { return { ok: false, error: String(e.message || e) }; }
    },
    getPendingGuide: async () => {
      try { return await ipcRenderer.invoke('onboarding/get-pending-guide'); } catch (e) { return { ok: false, error: String(e.message || e) }; }
    },
    dismissGuide: async (guideId) => {
      try { return await ipcRenderer.invoke('onboarding/dismiss-guide', guideId); } catch (e) { return { ok: false, error: String(e.message || e) }; }
    },
    listMonitors: async () => {
      try { return await ipcRenderer.invoke('onboarding/list-monitors'); } catch (e) { return { ok: false, error: String(e.message || e), displays: [] }; }
    },
    reset: async () => {
      try { return await ipcRenderer.invoke('onboarding/reset'); } catch (e) { return { ok: false, error: String(e.message || e) }; }
    }
  },
  lines: {
    list: async (dir) => {
      return await ipcRenderer.invoke('lines/list', dir);
    },
    browse: async (dir) => {
      return await ipcRenderer.invoke('lines/browse', dir);
    },
    rootDir: async () => {
      return await ipcRenderer.invoke('lines/rootDir');
    },
    read: async (filename, dir) => {
      return await ipcRenderer.invoke('lines/read', filename, dir);
    },
    save: async (filename, contentObj, dir, sourceLinePath) => {
      return await ipcRenderer.invoke('lines/save', filename, contentObj, dir, sourceLinePath);
    },
    delete: async (filename, dir) => {
      return await ipcRenderer.invoke('lines/delete', filename, dir);
    },
    openFolder: async (dir) => {
      return await ipcRenderer.invoke('lines/openFolder', dir);
    },
    getLineDir: async (lineFilePath) => {
      try { return await ipcRenderer.invoke('lines/getLineDir', lineFilePath); } catch (e) { return { ok: false, error: String(e) }; }
    },
    copyAudioToLineDir: async (lineDirOrLineFilePath, sourceFilePath, options) => {
      try {
        return await ipcRenderer.invoke('lines/copyAudioToLineDir', lineDirOrLineFilePath, sourceFilePath, options);
      } catch (e) { return { ok: false, error: String(e) }; }
    },
    listAudioFilesInDir: async (dirPath, options) => {
      try { return await ipcRenderer.invoke('lines/listAudioFilesInDir', dirPath, options || {}); } catch (e) { return { ok: false, error: String(e) }; }
    },
    copyImageToLineDir: async (lineDirOrLineFilePath, sourceFilePath) => {
      try { return await ipcRenderer.invoke('lines/copyImageToLineDir', lineDirOrLineFilePath, sourceFilePath); } catch (e) { return { ok: false, error: String(e) }; }
    },
    resolveAudioPath: async (lineFilePath, relativePath) => {
      try { return await ipcRenderer.invoke('lines/resolveAudioPath', lineFilePath, relativePath); } catch (e) { return { ok: false, error: String(e) }; }
    },
    readAudioFile: async (absolutePath) => {
      try { return await ipcRenderer.invoke('lines/readAudioFile', absolutePath); } catch (e) { return { ok: false, error: String(e) }; }
    },
    findAudioByStationName: async (lineFilePath, stationName, opts) => {
      try { return await ipcRenderer.invoke('lines/findAudioByStationName', lineFilePath, stationName, opts || {}); } catch (e) { return { ok: false, error: String(e) }; }
    },
    resolveImagePath: async (lineFilePath, relativePath) => {
      try { return await ipcRenderer.invoke('lines/resolveImagePath', lineFilePath, relativePath); } catch (e) { return { ok: false, error: String(e) }; }
    },
    cleanupAudioDir: async (lineData, lineFilePath, options) => {
      try { return await ipcRenderer.invoke('lines/cleanupAudioDir', lineData, lineFilePath, options); } catch (e) { return { ok: false, error: String(e) }; }
    },
      saveAsZip: async (lineData, lineFilePath, targetZipPath, audioSourceDir) => {
        try { return await ipcRenderer.invoke('lines/saveAsZip', lineData, lineFilePath, targetZipPath, audioSourceDir); } catch (e) { return { ok: false, error: String(e) }; }
      },
      extractZipToTemp: async (zipPath) => {
        try { return await ipcRenderer.invoke('lines/extractZipToTemp', zipPath); } catch (e) { return { ok: false, error: String(e) }; }
      },
      fs: {
        createFolder: async (parentDir, folderName) => {
          try { return await ipcRenderer.invoke('lines/fs/createFolder', parentDir, folderName); } catch (e) { return { ok: false, error: String(e) }; }
        },
        rename: async (targetPath, newName) => {
          try { return await ipcRenderer.invoke('lines/fs/rename', targetPath, newName); } catch (e) { return { ok: false, error: String(e) }; }
        },
        delete: async (targetPath) => {
          try { return await ipcRenderer.invoke('lines/fs/delete', targetPath); } catch (e) { return { ok: false, error: String(e) }; }
        },
        copy: async (sourcePath, destinationDir) => {
          try { return await ipcRenderer.invoke('lines/fs/copy', sourcePath, destinationDir); } catch (e) { return { ok: false, error: String(e) }; }
        },
        move: async (sourcePath, destinationDir) => {
          try { return await ipcRenderer.invoke('lines/fs/move', sourcePath, destinationDir); } catch (e) { return { ok: false, error: String(e) }; }
        }
      },
      folders: {
        list: async () => {
          try { return await ipcRenderer.invoke('lines/folders/list'); } catch (e) { return { ok: false, error: String(e) }; }
        },
      open: async (folderPath) => {
        try { return await ipcRenderer.invoke('lines/folders/open', folderPath); } catch (e) { return { ok: false, error: String(e) }; }
      },
      add: async (folderName) => {
        try { return await ipcRenderer.invoke('lines/folders/add', folderName); } catch (e) { return { ok: false, error: String(e) }; }
      },
      remove: async (folderPathOrId) => {
        try { return await ipcRenderer.invoke('lines/folders/remove', folderPathOrId); } catch (e) { return { ok: false, error: String(e) }; }
      },
      rename: async (folderId, newName) => {
        try { return await ipcRenderer.invoke('lines/folders/rename', folderId, newName); } catch (e) { return { ok: false, error: String(e) }; }
      },
      switch: async (folderId) => {
        try { return await ipcRenderer.invoke('lines/folders/switch', folderId); } catch (e) { return { ok: false, error: String(e) }; }
      },
      current: async () => {
        try { return await ipcRenderer.invoke('lines/folders/current'); } catch (e) { return { ok: false, error: String(e) }; }
      }
    }
  },
  shortturns: {
    list: async (lineName) => {
      return await ipcRenderer.invoke('shortturns/list', lineName);
    },
    save: async (presetName, presetData) => {
      return await ipcRenderer.invoke('shortturns/save', presetName, presetData);
    },
    read: async (presetName) => {
      return await ipcRenderer.invoke('shortturns/read', presetName);
    },
    rename: async (oldName, newName) => {
      return await ipcRenderer.invoke('shortturns/rename', oldName, newName);
    },
    delete: async (presetName) => {
      return await ipcRenderer.invoke('shortturns/delete', presetName);
    }
  },
  utils: {
    calculateMD5: async (data) => {
      try { return await ipcRenderer.invoke('utils/calculate-md5', data); } catch (e) { return { ok: false, error: String(e) }; }
    }
  }
  ,
  clipboard: {
    appLineFormat: 'application/x-metro-pids-line',
    write: async (payload) => {
      try { return await ipcRenderer.invoke('clipboard/write', payload || {}); } catch (e) { return { ok: false, error: String(e) }; }
    },
    readText: async () => {
      try { return await ipcRenderer.invoke('clipboard/read-text'); } catch (e) { return { ok: false, error: String(e), text: '' }; }
    },
    readCustom: async (formatName) => {
      try { return await ipcRenderer.invoke('clipboard/read-custom', formatName); } catch (e) { return { ok: false, error: String(e), exists: false, text: '' }; }
    },
    readFilePaths: async () => {
      try { return await ipcRenderer.invoke('clipboard/read-file-paths'); } catch (e) { return { ok: false, error: String(e), paths: [], operation: 'copy' }; }
    },
    getState: async () => {
      try { return await ipcRenderer.invoke('clipboard/get-state'); } catch (e) { return { ok: false, error: String(e), hasText: false, hasFilePaths: false, hasLinePayload: false, filePathsCount: 0, operation: 'copy' }; }
    }
  }
  ,
  windowControls: {
    minimize: async () => { try { return await ipcRenderer.invoke('window/minimize'); } catch(e){return {ok:false,error:String(e)}} },
    toggleMax: async () => { try { return await ipcRenderer.invoke('window/toggleMax'); } catch(e){return {ok:false,error:String(e)}} },
    close: async () => { try { return await ipcRenderer.invoke('window/close'); } catch(e){return {ok:false,error:String(e)}} }
  }
  ,
  effects: {
    setDialogBlur: async (enable) => {
      try {
        return await ipcRenderer.invoke('effects/dialog-blur', !!enable);
      } catch (e) {
        return { ok: false, error: String(e) };
      }
    },
    setMainBlur: async (enable) => {
      try {
        return await ipcRenderer.invoke('effects/main-blur', !!enable);
      } catch (e) {
        return { ok: false, error: String(e) };
      }
    }
  }
  ,
  onMaxState: (cb) => {
    const listener = (e, state) => cb(state);
    ipcRenderer.on('window/maxstate', listener);
    return () => ipcRenderer.removeListener('window/maxstate', listener);
  }
  ,
  // 更新相关 API
  checkForUpdates: async () => {
    try { return await ipcRenderer.invoke('update/check'); } catch (e) { return { ok: false, error: String(e) }; }
  },
  downloadUpdate: async () => {
    try { return await ipcRenderer.invoke('update/download'); } catch (e) { return { ok: false, error: String(e) }; }
  },
  clearCacheAndDownload: async () => {
    try { return await ipcRenderer.invoke('update/clear-cache-and-download'); } catch (e) { return { ok: false, error: String(e) }; }
  },
  installUpdate: async () => {
    try { return await ipcRenderer.invoke('update/install'); } catch (e) { return { ok: false, error: String(e) }; }
  },
  skipVersion: async (version) => {
    try { return await ipcRenderer.invoke('update/skip-version', version); } catch (e) { return { ok: false, error: String(e) }; }
  },
  onUpdateAvailable: (cb) => {
    const l = (e, info) => cb(info);
    ipcRenderer.on('update/available', l);
    return () => ipcRenderer.removeListener('update/available', l);
  },
  onUpdateNotAvailable: (cb) => {
    const l = (e, info) => cb(info);
    ipcRenderer.on('update/not-available', l);
    return () => ipcRenderer.removeListener('update/not-available', l);
  },
  onUpdateError: (cb) => {
    const l = (e, err) => cb(err);
    ipcRenderer.on('update/error', l);
    return () => ipcRenderer.removeListener('update/error', l);
  },
  onUpdateProgress: (cb) => {
    const l = (e, progress) => cb(progress);
    ipcRenderer.on('update/progress', l);
    return () => ipcRenderer.removeListener('update/progress', l);
  },
  onUpdateDownloaded: (cb) => {
    const l = (e, info) => cb(info);
    ipcRenderer.on('update/downloaded', l);
    return () => ipcRenderer.removeListener('update/downloaded', l);
  },
  onUpdateHasUpdate: (cb) => {
    const l = (e, data) => cb(data);
    ipcRenderer.on('update/has-update', l);
    return () => ipcRenderer.removeListener('update/has-update', l);
  },
  // 获取 GitHub Releases 列表
  getGitHubReleases: async () => {
    try { return await ipcRenderer.invoke('github/get-releases'); } catch (e) { return { ok: false, error: String(e) }; }
  },
  // 获取 Gitee Releases 列表
  getGiteeReleases: async () => {
    try { return await ipcRenderer.invoke('gitee/get-releases'); } catch (e) { return { ok: false, error: String(e) }; }
  },
  // 设置更新源
  setUpdateSource: async (source) => {
    try { return await ipcRenderer.invoke('update/set-source', source); } catch (e) { return { ok: false, error: String(e) }; }
  },
  // 获取更新源
  getUpdateSource: async () => {
    try { return await ipcRenderer.invoke('update/get-source'); } catch (e) { return { ok: false, error: String(e) }; }
  },
  // 获取静默/强制更新配置
  getUpdateSilent: async () => {
    try { return await ipcRenderer.invoke('update/get-silent'); } catch (e) { return { ok: false, error: String(e) }; }
  },
  getAppVersion: async () => {
    try { return await ipcRenderer.invoke('app/get-version'); } catch (e) { return { ok: false, error: String(e) }; }
  },
  getOSVersion: async () => {
    try { return await ipcRenderer.invoke('app/get-os-version'); } catch (e) { return { ok: false, error: String(e) }; }
  },
  // 获取系统信息（完整信息）
  getSystemInfo: async () => {
    try {
      const result = await ipcRenderer.invoke('app/get-system-info');
      return result;
    } catch (e) {
      console.error('[preload] getSystemInfo 错误:', e);
      return { ok: false, error: String(e) };
    }
  },
  // 获取设备唯一ID
  getDeviceId: async () => {
    try {
      const result = await ipcRenderer.invoke('app/get-device-id');
      return result;
    } catch (e) {
      console.error('[preload] getDeviceId 错误:', e);
      return { ok: false, error: String(e) };
    }
  },
  // 获取环境变量中的 Gitee Token
  getGiteeTokenFromEnv: async () => {
    try { return await ipcRenderer.invoke('env/get-gitee-token'); } catch (e) { return null; }
  },
  // 重启应用（用于重置数据后彻底刷新）
  relaunchApp: async () => {
    try { return await ipcRenderer.invoke('app/relaunch'); } catch (e) { return { ok: false, error: String(e) }; }
  },
  // 监听主进程日志
  onMainConsoleLog: (cb) => {
    const l = (e, msg) => cb(msg);
    ipcRenderer.on('main-console-log', l);
    return () => ipcRenderer.removeListener('main-console-log', l);
  },
  onMainConsoleError: (cb) => {
    const l = (e, msg) => cb(msg);
    ipcRenderer.on('main-console-error', l);
    return () => ipcRenderer.removeListener('main-console-error', l);
  },
  // 允许模态页将 alert 结果回传主进程
  sendAlertResponse: (data) => {
    try { ipcRenderer.send('electron-alert-response', data); } catch (e) {}
  },
  // 取色相关 API
  startColorPick: async () => {
    try { return await ipcRenderer.invoke('color/startPick'); } catch (e) { return { ok: false, error: String(e) }; }
  },
  sendColorPickClick: (x, y) => {
    try { ipcRenderer.send('color-picker-click', x, y); } catch (e) {}
  },
  cancelColorPick: () => {
    try { ipcRenderer.send('color-picker-cancel'); } catch (e) {}
  },
  // 通知 API
  showNotification: async (title, body, options) => {
    try { return await ipcRenderer.invoke('notification/show', { title, body, options }); } catch (e) { return { ok: false, error: String(e) }; }
  },
  // 文件选择对话框
  showOpenDialog: async (options) => {
    try { return await ipcRenderer.invoke('dialog/showOpenDialog', options); } catch (e) { return { canceled: true, error: String(e) }; }
  },
  // 更新主窗口进度条
  setProgressBar: async (progress) => {
    try { return await ipcRenderer.invoke('window/set-progress-bar', progress); } catch (e) { return { ok: false, error: String(e) }; }
  },
  // BrowserView 复合布局 API
  browserView: {
    create: async (viewId, url, bounds) => {
      try {
        return await ipcRenderer.invoke('browserview/create', { viewId, url, bounds });
      } catch (e) {
        return { ok: false, error: String(e) };
      }
    },
    remove: async (viewId) => {
      try {
        return await ipcRenderer.invoke('browserview/remove', viewId);
      } catch (e) {
        return { ok: false, error: String(e) };
      }
    },
    updateBounds: async (viewId, bounds) => {
      try {
        return await ipcRenderer.invoke('browserview/update-bounds', viewId, bounds);
      } catch (e) {
        return { ok: false, error: String(e) };
      }
    },
    list: async () => {
      try {
        return await ipcRenderer.invoke('browserview/list');
      } catch (e) {
        return { ok: false, error: String(e) };
      }
    }
  },
  // 面板切换 API（用于侧边栏通知主窗口）
  switchPanel: async (panelId) => {
    try {
      return await ipcRenderer.invoke('ui/switch-panel', panelId);
    } catch (e) {
      return { ok: false, error: String(e) };
    }
  },
  closePanel: async () => {
    try {
      return await ipcRenderer.invoke('ui/close-panel');
    } catch (e) {
      return { ok: false, error: String(e) };
    }
  },
  // 监听面板状态变化（用于主窗口接收侧边栏的状态更新）
  onPanelStateChange: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (event, panelId) => callback(panelId);
    ipcRenderer.on('ui/panel-state-changed', handler);
    return () => ipcRenderer.removeListener('ui/panel-state-changed', handler);
  },
  // 设置框架层级（用于控制 BrowserView 的层级）
  onMediaControlAction: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (event, action) => callback(action);
    ipcRenderer.on('media/control-action', handler);
    return () => ipcRenderer.removeListener('media/control-action', handler);
  },
  setFrameLevel: async (top) => {
    try {
      return await ipcRenderer.invoke('browserview/set-frame-level', { top });
    } catch (e) {
      return { ok: false, error: String(e) };
    }
  },
  // Mica Electron API
  mica: {
    getInfo: async () => {
      try {
        return await ipcRenderer.invoke('mica/get-info');
      } catch (e) {
        return { ok: false, error: String(e) };
      }
    },
    setMicaEffect: async () => {
      try {
        return await ipcRenderer.invoke('mica/set-mica-effect');
      } catch (e) {
        return { ok: false, error: String(e) };
      }
    },
    setAcrylic: async () => {
      try {
        return await ipcRenderer.invoke('mica/set-acrylic');
      } catch (e) {
        return { ok: false, error: String(e) };
      }
    },
    setLightTheme: async () => {
      try {
        return await ipcRenderer.invoke('mica/set-light-theme');
      } catch (e) {
        return { ok: false, error: String(e) };
      }
    },
    setDarkTheme: async () => {
      try {
        return await ipcRenderer.invoke('mica/set-dark-theme');
      } catch (e) {
        return { ok: false, error: String(e) };
      }
    },
    setAutoTheme: async () => {
      try {
        return await ipcRenderer.invoke('mica/set-auto-theme');
      } catch (e) {
        return { ok: false, error: String(e) };
      }
    },
    setBackgroundColor: async (color) => {
      try {
        return await ipcRenderer.invoke('mica/set-background-color', color);
      } catch (e) {
        return { ok: false, error: String(e) };
      }
    },
    setRoundedCorner: async () => {
      try {
        return await ipcRenderer.invoke('mica/set-rounded-corner');
      } catch (e) {
        return { ok: false, error: String(e) };
      }
    }
  },
  // 获取设备地理位置（使用操作系统原生 API）
  getGeolocation: async () => {
    try {
      return await ipcRenderer.invoke('system/get-geolocation');
    } catch (e) {
      console.warn('[preload] 获取原生地理位置失败:', e);
      return { country: null, city: null, latitude: null, longitude: null };
    }
  },
  // 视频录制相关 API
  recording: {
    getAvailableEncoders: async () => {
      try {
        return await ipcRenderer.invoke('recording/available-encoders');
      } catch (e) {
        console.error('[preload] 获取可用编码器失败:', e);
        return { ok: false, error: String(e) };
      }
    },
    startRecording: async (displayId, options) => {
      try {
        return await ipcRenderer.invoke('recording/start', displayId, options);
      } catch (e) {
        console.error('[preload] 开始录制失败:', e);
        return { ok: false, error: String(e) };
      }
    },
    startParallelRecording: async (displayId, options) => {
      try {
        return await ipcRenderer.invoke('recording/start-parallel', displayId, options);
      } catch (e) {
        console.error('[preload] 开始并行录制失败:', e);
        return { ok: false, error: String(e) };
      }
    },
    stopRecording: async () => {
      try {
        return await ipcRenderer.invoke('recording/stop');
      } catch (e) {
        console.error('[preload] 停止录制失败:', e);
        return { ok: false, error: String(e) };
      }
    },
    stopParallelRecording: async () => {
      try {
        return await ipcRenderer.invoke('recording/stop-parallel');
      } catch (e) {
        console.error('[preload] 停止并行录制失败:', e);
        return { ok: false, error: String(e) };
      }
    },
    getRecordingStatus: async () => {
      try {
        return await ipcRenderer.invoke('recording/status');
      } catch (e) {
        console.error('[preload] 获取录制状态失败:', e);
        return { ok: false, error: String(e) };
      }
    },
    getParallelRecordingStatus: async () => {
      try {
        return await ipcRenderer.invoke('recording/status-parallel');
      } catch (e) {
        console.error('[preload] 获取并行录制状态失败:', e);
        return { ok: false, error: String(e) };
      }
    },
    onRecordingProgress: (callback) => {
      if (typeof callback !== 'function') return () => {};
      const handler = (event, progress) => callback(progress);
      ipcRenderer.on('recording-progress', handler);
      return () => ipcRenderer.removeListener('recording-progress', handler);
    },
    openOutputFolder: async () => {
      try {
        return await ipcRenderer.invoke('recording/open-output-folder');
      } catch (e) {
        console.error('[preload] 打开视频输出文件夹失败:', e);
        return { ok: false, error: String(e) };
      }
    },
    addAudioEvent: async (payload) => {
      try {
        return await ipcRenderer.invoke('recording/add-audio-event', payload || {});
      } catch (e) {
        console.error('[preload] 上报录制音频事件失败:', e);
        return { ok: false, error: String(e) };
      }
    }
  }
});
