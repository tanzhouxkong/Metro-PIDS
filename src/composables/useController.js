import { usePidsState } from './usePidsState.js'
import { useSettings } from './useSettings.js'
import { cloneDisplayState } from '../utils/displayStateSerializer.js'
import { applyThroughOperation } from '../utils/throughOperation.js'
import { applyEffectiveDoorToStation } from '../utils/displayStationCalculator.js'
import { getStationPage, clearStationPage, toStationToken } from './useDisplayAudioSwitch.js'
import { lineHasStationAudio } from '../utils/stationAudioAvailability.js'

export function useController() {
    const { state, bcPost } = usePidsState();
    const { settings } = useSettings();
    const cleanLineName = (n) => (n ? String(n).replace(/<[^>]+>([^<]*)<\/>/g, '$1').trim() : '');

    const persistLinePathInfo = () => {
        if (typeof localStorage === 'undefined') return;
        try {
            const map = {};
            if (state.lineNameToFilePath && typeof state.lineNameToFilePath === 'object') {
                Object.entries(state.lineNameToFilePath).forEach(([k, v]) => {
                    if (!v || typeof v !== 'string') return;
                    map[k] = v;
                    const clean = cleanLineName(k);
                    if (clean && clean !== k && !map[clean]) map[clean] = v;
                });
            }
            const payload = { currentFilePath: state.currentFilePath || null, map };
            localStorage.setItem('pids_line_path_map_v1', JSON.stringify(payload));
        } catch (e) {
            console.warn('[useController] Failed to persist line path info', e);
        }
    };

    function sync() {
        if (!state.store || !state.store.list) return;
        state.store.list[state.store.cur] = state.appData;
        const persistedStore = {
            ...state.store,
            rt: cloneDisplayState(state.rt)
        };
        localStorage.setItem('pids_global_store_v1', JSON.stringify(persistedStore));
        persistLinePathInfo();
        
        // 直接使用当前线路数据（贯通线路已在控制面板中合并完成）
        let appDataToSend = cloneDisplayState(state.appData);
        let rtToSend = cloneDisplayState(state.rt);
        // 站点音频播放结束驱动的显示端切页指令（显示器4 / 显示器2 各自独立，互不干扰）。
        // - r.page4：显示器4（component，DisplayHost 透传到 rtState.page）
        // - r.page2：显示器2（legacy，JinanDisplay 直接读 r.page2）
        // - r.page ：兼容字段（取两者中非空的一个）
        // 空字符串表示“无指令 / 清除指令”，显示端据此回到自身的 state/时长逻辑。
        // 与开关严格互斥：开关关闭时既不产生指令，也会清掉可能残留的旧指令。
        if (rtToSend && typeof rtToSend === 'object') {
            const displaySettings = (settings && typeof settings === 'object' && settings.display && typeof settings.display === 'object')
                ? settings.display
                : {};
            const pageToken = toStationToken(rtToSend.idx, rtToSend.state);
            let page4 = '';
            let page2 = '';
            if (displaySettings.display4AudioSwitch === true) {
                page4 = getStationPage('display-4', pageToken) || '';
            } else {
                clearStationPage('display-4', { silent: true });
            }
            if (displaySettings.display2AudioSwitch === true) {
                page2 = getStationPage('display-2', pageToken) || '';
            } else {
                clearStationPage('display-2', { silent: true });
            }
            rtToSend.page4 = page4;
            rtToSend.page2 = page2;
            rtToSend.page = page4 || page2;
        }
        if (appDataToSend && typeof appDataToSend === 'object') {
            appDataToSend.meta = appDataToSend.meta && typeof appDataToSend.meta === 'object' ? appDataToSend.meta : {};
            appDataToSend.meta._lineFilePath = state.currentFilePath || '';
            if (Array.isArray(appDataToSend.stations)) {
                const currentIdx = typeof rtToSend?.idx === 'number' ? rtToSend.idx : -1;
                if (currentIdx >= 0 && currentIdx < appDataToSend.stations.length) {
                    const beforeStation = appDataToSend.stations[currentIdx]
                    appDataToSend.stations[currentIdx] = applyEffectiveDoorToStation(appDataToSend.stations[currentIdx], {
                        meta: appDataToSend.meta,
                        rtState: rtToSend,
                        stations: appDataToSend.stations
                    });
                    try {
                        const isDebug =
                            typeof window !== 'undefined' &&
                            !!window.localStorage &&
                            window.localStorage.getItem('metro_pids_debug_turnback_door') === '1'
                        if (isDebug) {
                            const afterStation = appDataToSend.stations[currentIdx]
                            console.warn('[turnback-door][controller.sync]', {
                                idx: currentIdx,
                                stationName: afterStation?.name || beforeStation?.name || '',
                                dirType: appDataToSend?.meta?.dirType || '',
                                turnback: afterStation?.turnback ?? beforeStation?.turnback,
                                baseDoor: beforeStation?.door || '',
                                sentEffectiveDoor: afterStation?._effectiveDoor || ''
                            })
                        }
                    } catch (e) {}
                }
            }
            // 将当前车厢号一并广播给显示端 3，作为额外容错通道
            const d3 = settings?.display?.displays?.['display-3'];
            let activeCarFromSettings = null;
            if (d3 && d3.activeCarNo != null) {
                activeCarFromSettings = d3.activeCarNo;
            }

            // 兜底：再尝试从 shared localStorage 读取（由 SlidePanel.saveDisplayEdit 写入）
            let activeCarFromLocalStorage = null;
            try {
                if (typeof window !== 'undefined' && window.localStorage) {
                    const raw = window.localStorage.getItem('metro_pids_display3_active_car_no');
                    if (raw != null && raw !== '') {
                        const n = Number(raw);
                        if (Number.isFinite(n) && n > 0) {
                            activeCarFromLocalStorage = Math.floor(n);
                        }
                    }
                }
            } catch (e) {
                console.warn('[Display-3][Controller.sync] 读取本地当前车厢失败', e);
            }

            const finalActiveCar =
                activeCarFromSettings != null ? activeCarFromSettings : activeCarFromLocalStorage;

            if (finalActiveCar != null) {
                appDataToSend.meta.display3ActiveCarNo = finalActiveCar;
            }
        }
        
        const payload = {
            t: 'SYNC',
            d: appDataToSend,
            r: rtToSend,
            settings: {
                display: {
                    // 显示器2：UI版本（classic/modern）
                    display2UiVariant: settings?.display?.display2UiVariant === 'modern' ? 'modern' : 'classic',
                    // 显示器2：下一站/到站白屏相关配置
                    display2NextStationDuration: settings?.display?.display2NextStationDuration ?? 10000,
                    // 显示器2：到站白屏显示时长（毫秒）
                    display2ArrivalDuration: settings?.display?.display2ArrivalDuration ?? 10000,
                    // 显示器2：音频结束驱动切页开关（开启时忽略上面两个时长）
                    display2AudioSwitch: settings?.display?.display2AudioSwitch === true,
                    // 显示器4：下一站/停靠站页显示时长（毫秒）
                    display4NextStationDuration: settings?.display?.display4NextStationDuration ?? 10000,
                    display4ArrivalDuration: settings?.display?.display4ArrivalDuration ?? 10000,
                    // 显示器4：音频结束驱动切页开关（开启时忽略时长）
                    display4AudioSwitch: settings?.display?.display4AudioSwitch === true,
                    // 当前线路是否有站点音频：没有音频时联动不生效，显示端自动回退到白屏时长
                    audioAvailable: lineHasStationAudio(appDataToSend),
                    display2FooterLED: settings?.display?.display2FooterLED || '',
                    display2FooterWatermark: settings?.display?.display2FooterWatermark !== false,
                    // 显示器1/3：布局模式
                    display1LayoutMode: settings?.display?.displays?.['display-1']?.layoutMode ?? 'linear',
                    display3LayoutMode: settings?.display?.displays?.['display-3']?.layoutMode ?? 'c-type',
                    // 显示器1/3：屏幕虚拟位置（left / center / right）
                    display1VirtualPosition: settings?.display?.displays?.['display-1']?.virtualPosition ?? 'center',
                    display3VirtualPosition: settings?.display?.displays?.['display-3']?.virtualPosition ?? 'center',
                    // 显示器1：壁纸（到站/结束页）
                    display1WallpaperDataUrl: settings?.display?.displays?.['display-1']?.wallpaperDataUrl ?? '',
                    display1WallpaperOpacity: settings?.display?.displays?.['display-1']?.wallpaperOpacity ?? 0.35,
                    // 显示器1：壁纸（到站/结束页）
                    display1WallpaperDataUrl: settings?.display?.displays?.['display-1']?.wallpaperDataUrl ?? '',
                    display1WallpaperOpacity: settings?.display?.displays?.['display-1']?.wallpaperOpacity ?? 0.35,
                    // 显示器1：壁纸（到站/结束页）
                    display1WallpaperDataUrl: settings?.display?.displays?.['display-1']?.wallpaperDataUrl ?? '',
                    display1WallpaperOpacity: settings?.display?.displays?.['display-1']?.wallpaperOpacity ?? 0.35,
                    // 显示器3：出站页面显示时长（毫秒）
                    display3DepartDuration: settings?.display?.display3DepartDuration ?? 8000,
                    display3TrainFormation: settings?.display?.displays?.['display-3']?.trainFormation ?? '6',
                    // activeCarNo：优先从 settings.display.displays['display-3'] 读取，其次从 shared localStorage 兜底
                    display3ActiveCarNo: (() => {
                        const fromSettings = settings?.display?.displays?.['display-3']?.activeCarNo ?? null;
                        if (fromSettings != null) return fromSettings;
                        try {
                            if (typeof window !== 'undefined' && window.localStorage) {
                                const raw = window.localStorage.getItem('metro_pids_display3_active_car_no');
                                if (raw != null && raw !== '') {
                                    const n = Number(raw);
                                    if (Number.isFinite(n) && n > 0) {
                                        return Math.floor(n);
                                    }
                                }
                            }
                        } catch (e) {
                            console.warn('[Display-3][Controller.sync] 读取本地 display3ActiveCarNo 作为 settings 兜底失败', e);
                        }
                        return null;
                    })()
                }
            }
        };

        // 广播同步消息到各显示端
        bcPost(payload);
        // 若控制端曾打开展示弹窗，作为后备通过 postMessage 同步
        try {
            if (typeof window !== 'undefined' && window.__metro_pids_display_popup && !window.__metro_pids_display_popup.closed && window.__metro_pids_display_popup_ready === true) {
                try { window.__metro_pids_display_popup.postMessage(payload, '*'); } catch (e) {}
            }
        } catch (e) {}
        
        // 更新系统任务栏图标进度条
        updateProgressBar();
    }
    
    // 更新系统任务栏图标进度条
    function updateProgressBar() {
        try {
            if (typeof window === 'undefined' || !window.electronAPI || !window.electronAPI.setProgressBar) return;
            if (!state.appData || !state.appData.stations || !Array.isArray(state.appData.stations)) {
                // 如果没有站点数据，隐藏进度条
                window.electronAPI.setProgressBar(-1);
                return;
            }
            
            const stations = state.appData.stations;
            const totalStations = stations.length;
            if (totalStations === 0) {
                window.electronAPI.setProgressBar(-1);
                return;
            }
            
            // 获取当前站点索引
            const currentIdx = typeof state.rt.idx === 'number' ? state.rt.idx : 0;
            
            // 计算进度百分比 (当前站点索引 / 总站点数)
            // 使用 (currentIdx + 1) / totalStations 让进度更直观（当前站点已完成）
            const progress = Math.min(1, Math.max(0, (currentIdx + 1) / totalStations));
            
            window.electronAPI.setProgressBar(progress);
        } catch (e) {
            console.warn('Failed to update progress bar:', e);
        }
    }

    function getStep() {
        if (!state.appData) return 1;
        const meta = state.appData.meta;
        if (meta.mode === 'loop' && meta.dirType === 'inner') return -1;
        if (meta.mode === 'linear' && meta.dirType === 'down') return -1;
        return 1;
    }

    function isSkippedByService(st, idx, len, meta) {
        if (!st) return true;
        if (st.skip) return true;
        const mode = (meta && meta.serviceMode) || 'normal';
        const expressKeep = st.expressStop !== undefined ? !!st.expressStop : false; // 默认不保留停靠，需要明确设置
        const isEnd = idx === 0 || idx === len - 1;
        if (mode === 'direct') {
            return !isEnd;
        }
        if (mode === 'express') {
            if (isEnd) return false;
            // 大站车模式下：只有明确设置 expressStop 为 true 的站点才停靠
            return !expressKeep;
        }
        return false;
    }

    function getNextValidStControl(currentIdx, step) {
        if (!state.appData) return currentIdx;
        const stations = state.appData.stations || [];
        const len = stations.length;
        const dir = step > 0 ? 1 : -1;
        let nextIdx = currentIdx;

        // 计算短交路可运行区间
        const sIdx = (state.appData.meta.startIdx !== undefined && state.appData.meta.startIdx !== -1) ? parseInt(state.appData.meta.startIdx) : 0;
        const eIdx = (state.appData.meta.termIdx !== undefined && state.appData.meta.termIdx !== -1) ? parseInt(state.appData.meta.termIdx) : len - 1;
        const minIdx = Math.min(sIdx, eIdx);
        const maxIdx = Math.max(sIdx, eIdx);
        const hasShortTurn = (state.appData.meta.startIdx !== undefined && state.appData.meta.startIdx !== -1) ||
            (state.appData.meta.termIdx !== undefined && state.appData.meta.termIdx !== -1);

        for (let i = 0; i < len; i++) {
            nextIdx += dir;

            if (state.appData.meta.mode === 'loop') {
                // 环线 + 短交路：与直线一致，不绕环，限制在运营区内，避免到达站/左右键卡出运营区域
                if (hasShortTurn) {
                    if (nextIdx > maxIdx) nextIdx = maxIdx;
                    if (nextIdx < minIdx) nextIdx = minIdx;
                } else {
                    if (nextIdx >= len) nextIdx = 0;
                    if (nextIdx < 0) nextIdx = len - 1;
                }
            } else {
                if (nextIdx > maxIdx) return maxIdx;
                if (nextIdx < minIdx) return minIdx;
            }

            // 遵守站台上下行限制：仅允许方向匹配的站点（缺省或 both 视为允许）
            const candidate = stations[nextIdx];
            const dirType = state.appData && state.appData.meta ? state.appData.meta.dirType : null;
            if (candidate) {
                if (candidate.dock && candidate.dock !== 'both') {
                    if (candidate.dock === 'up' && !(dirType === 'up' || dirType === 'outer')) {
                        // 方向不符，跳过该候选
                    } else if (candidate.dock === 'down' && !(dirType === 'down' || dirType === 'inner')) {
                        // 方向不符，跳过该候选
                    } else if (!isSkippedByService(candidate, nextIdx, len, state.appData.meta)) {
                        return nextIdx;
                    }
                } else {
                    if (!isSkippedByService(candidate, nextIdx, len, state.appData.meta)) return nextIdx;
                }
            }

            if (state.appData.meta.mode !== 'loop') {
                if (nextIdx === minIdx || nextIdx === maxIdx) return nextIdx;
            }
        }
        return nextIdx;
    }

    function move(delta) {
        const nextIdx = getNextValidStControl(state.rt.idx, delta);
        if (nextIdx === state.rt.idx) return;
        state.rt.idx = nextIdx;
        state.rt.state = 0;
        sync();
    }

    function isAtTerminalControl() {
        if (!state.appData || !Array.isArray(state.appData.stations) || state.appData.stations.length === 0) return false;
        const meta = state.appData.meta || {};
        const stations = state.appData.stations;
        if (meta.mode === 'loop') return false;
        const currentIdx = state.rt && typeof state.rt.idx === 'number' ? state.rt.idx : -1;
        if (currentIdx < 0) return false;
        const len = stations.length;
        const sIdx = (meta.startIdx !== undefined && meta.startIdx !== -1) ? parseInt(meta.startIdx, 10) : 0;
        const eIdx = (meta.termIdx !== undefined && meta.termIdx !== -1) ? parseInt(meta.termIdx, 10) : len - 1;
        const minIdx = Math.min(sIdx, eIdx);
        const maxIdx = Math.max(sIdx, eIdx);
        const step = getStep();
        const terminalIdx = step > 0 ? maxIdx : minIdx;
        return currentIdx === terminalIdx;
    }

    function jumpTo(idx) {
        state.rt.idx = idx;
        state.rt.state = 0;
        sync();
    }

    function setArr() {
        if (state.rt.state === 1) move(getStep());
        state.rt.state = 0;
        sync();
    }

    function setDep() {
        state.rt.state = 1;
        sync();
    }

    function next() {
        if (isAtTerminalControl()) return false;
        state.rt.state === 0 ? setDep() : setArr();
        return true;
    }

    return {
        sync,
        move,
        jumpTo,
        setArr,
        setDep,
        next,
        getStep
    }
}
