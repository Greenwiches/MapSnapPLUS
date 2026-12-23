import { lazy, Suspense, useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Network } from '@capacitor/network';
import {
  ChevronDown,
  ChevronUp,
  Compass,
  Download,
  Eraser,
  FileOutput,
  Layers,
  Settings,
  Sparkles,
  X,
} from 'lucide-react';
import { CartographicFrame } from './components/CartographicFrame';
import { ConfirmDialog } from './components/ConfirmDialog';
import { GeorefOverlayToolbar } from './components/GeorefOverlayToolbar';
import { LayerPanel } from './components/LayerPanel';
import { LocationPermissionModal } from './components/LocationPermissionModal';
import { ManualPinModal } from './components/ManualPinModal';
import { MapCanvas } from './components/MapCanvas';
import { MapFloatingControls } from './components/MapFloatingControls';
import { NavigationHud } from './components/NavigationHud';
import { OfflinePanel } from './components/OfflinePanel';
import { OnboardingModal } from './components/OnboardingModal';
import { PoiDetailSheet } from './components/PoiDetailSheet';
import { RoutePreviewCard } from './components/RoutePreviewCard';
import { TopSearchBar } from './components/TopSearchBar';
import { TripPanel } from './components/TripPanel';
import { UpdatePromptModal } from './components/UpdatePromptModal';
import { useAppStore } from './store/useAppStore';
import type { ActiveTab } from './types/models';

const ExportPanel = lazy(() => import('./components/ExportPanel'));
const SettingsPanel = lazy(() => import('./components/SettingsPanel'));
const ShareCardModal = lazy(() => import('./components/ShareCardModal'));

const TABS: Array<{ id: ActiveTab; label: string; eyebrow: string; Icon: typeof Compass }> = [
  { id: 'trip', label: '行程', eyebrow: 'TRIP PLAN', Icon: Compass },
  { id: 'layers', label: '图层', eyebrow: 'MAP LAYERS', Icon: Layers },
  { id: 'offline', label: '离线', eyebrow: 'OFFLINE MAPS', Icon: Download },
  { id: 'export', label: '导出', eyebrow: 'EXPORT & BACKUP', Icon: FileOutput },
  { id: 'settings', label: '设置', eyebrow: 'SETTINGS', Icon: Settings },
];

export function App() {
  const initialized = useAppStore((s) => s.initialized);
  const init = useAppStore((s) => s.init);
  const setIsOnline = useAppStore((s) => s.setIsOnline);

  const panelOpen = useAppStore((s) => s.panelOpen);
  const activeTab = useAppStore((s) => s.activeTab);
  const openTab = useAppStore((s) => s.openTab);
  const closePanel = useAppStore((s) => s.closePanel);
  const toast = useAppStore((s) => s.toast);
  const clearToast = useAppStore((s) => s.clearToast);
  const drawBoxMode = useAppStore((s) => s.drawBoxMode);
  const navigationSession = useAppStore((s) => s.navigationSession);
  const singleRoutePreview = useAppStore((s) => s.singleRoutePreview);
  const selectedPoiId = useAppStore((s) => s.selectedPoiId);
  const previewCandidate = useAppStore((s) => s.previewCandidate);
  const searchedPois = useAppStore((s) => s.searchedPois);
  const pinnedAois = useAppStore((s) => s.pinnedAois);
  const clearSearchedPoisAndAois = useAppStore((s) => s.clearSearchedPoisAndAois);
  const georefDraft = useAppStore((s) => s.georefDraft);
  const pickRoutePointMode = useAppStore((s) => s.pickRoutePointMode);
  const setPickRoutePointMode = useAppStore((s) => s.setPickRoutePointMode);
  const requestLocationQuietly = useAppStore((s) => s.requestLocationQuietly);
  const checkAppUpdate = useAppStore((s) => s.checkAppUpdate);
  const shareModalOpen = useAppStore((s) => s.shareModalOpen);

  const [panelCollapsed, setPanelCollapsed] = useState(false);

  const pois = useAppStore((s) => s.pois);
  const mapZoom = useAppStore((s) => s.mapZoom);
  const settings = useAppStore((s) => s.settings);
  const zoomBy = useAppStore((s) => s.zoomBy);

  useEffect(() => {
    void init();
  }, [init]);

  // 引导完成后弹出位置权限授权引导；并在后台静默检查一次 GitHub Release 更新
  useEffect(() => {
    if (initialized && settings.onboardingCompleted) {
      void requestLocationQuietly();
      const t = window.setTimeout(() => {
        void checkAppUpdate(false);
      }, 2800);
      return () => window.clearTimeout(t);
    }
  }, [initialized, settings.onboardingCompleted, requestLocationQuietly, checkAppUpdate]);

  useEffect(() => {
    if (panelOpen) setPanelCollapsed(false);
  }, [panelOpen, activeTab]);

  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      const p = Network.getStatus().then((st) => setIsOnline(st.connected));
      let listenerRemove: (() => Promise<void>) | null = null;
      void Network.addListener('networkStatusChange', (st) => {
        setIsOnline(st.connected);
      }).then((h) => {
        listenerRemove = () => h.remove();
      });
      void p;
      return () => {
        if (listenerRemove) void listenerRemove();
      };
    }

    const onUp = () => setIsOnline(true);
    const onDown = () => setIsOnline(false);
    window.addEventListener('online', onUp);
    window.addEventListener('offline', onDown);
    return () => {
      window.removeEventListener('online', onUp);
      window.removeEventListener('offline', onDown);
    };
  }, [setIsOnline]);

  const renderPanel = () => {
    switch (activeTab) {
      case 'layers':
        return <LayerPanel />;
      case 'offline':
        return <OfflinePanel />;
      case 'export':
        return (
          <Suspense
            fallback={<div className="p-5 text-xs text-[#5f6862]">加载导入导出...</div>}
          >
            <ExportPanel />
          </Suspense>
        );
      case 'settings':
        return (
          <Suspense
            fallback={<div className="p-5 text-xs text-[#5f6862]">加载设置...</div>}
          >
            <SettingsPanel />
          </Suspense>
        );
      default:
        return <TripPanel />;
    }
  };

  const tabMeta = TABS.find((t) => t.id === activeTab) ?? TABS[0];
  const showZoomHint =
    !navigationSession &&
    !panelOpen &&
    !selectedPoiId &&
    !previewCandidate &&
    !singleRoutePreview &&
    !georefDraft &&
    pois.length > 0 &&
    mapZoom < settings.poiRevealZoom - 0.5;

  const hasPinnedTemp = searchedPois.length > 0 || Object.keys(pinnedAois).length > 0;

  const hideBottomDock = Boolean(
    navigationSession || selectedPoiId || previewCandidate || singleRoutePreview || georefDraft
  );

  return (
    <div className="w-full h-full relative overflow-hidden bg-[#eae3d2]">
      {/* 100% 全屏主地图画布 */}
      <MapCanvas />

      {/* 复古博物测绘图廓微框 & 经纬坐标铭牌 */}
      <CartographicFrame />

      {/* 顶部悬浮圆润搜索舱 */}
      {!navigationSession && (
        <div className="fixed top-3.5 left-3.5 right-3.5 md:max-w-[468px] z-30 safe-top pointer-events-none">
          <div className="pointer-events-auto">
            <TopSearchBar />
          </div>
        </div>
      )}

      {/* 框选下载模式提示胶囊 */}
      {drawBoxMode && (
        <div className="fixed top-[78px] left-1/2 -translate-x-1/2 z-30 bg-[#b88028] text-[#f6f2e9] text-xs font-semibold px-4 py-2 rounded-full shadow-lg">
          在地图上按住并拖拽，框选要永久下载的离线区域
        </div>
      )}

      {/* 路线地图选点提示胶囊 */}
      {pickRoutePointMode && (
        <button
          type="button"
          onClick={() => setPickRoutePointMode(null)}
          className="fixed top-[78px] left-1/2 -translate-x-1/2 z-30 bg-[#1e5641] text-[#f6f2e9] text-xs font-semibold px-4 py-2 rounded-full shadow-lg"
        >
          点击地图选择{pickRoutePointMode === 'origin' ? '起点' : '终点'}（点击此处取消）
        </button>
      )}

      {/* 右侧圆润药丸仪器控制柱 */}
      <div className="fixed right-3.5 top-[78px] md:top-3.5 z-20 safe-top">
        <MapFloatingControls />
      </div>

      {/* 低缩放提示：放大显示已收藏地点（移动端抬高以避开比例尺） */}
      {showZoomHint && (
        <button
          type="button"
          onClick={() => zoomBy(Math.ceil(settings.poiRevealZoom - mapZoom))}
          className="fixed bottom-[122px] md:bottom-[88px] left-1/2 -translate-x-1/2 z-20 atlas-press bg-[#1c2420]/90 hover:bg-[#1c2420] backdrop-blur-md text-[#f6f2e9] text-xs font-medium px-4 py-2 rounded-full shadow-lg inline-flex items-center gap-2 whitespace-nowrap"
        >
          <Sparkles className="w-3.5 h-3.5 text-[#d95d39]" />
          <span>
            放大至 <span className="font-instrument">Z{settings.poiRevealZoom}</span> 显示{' '}
            <span className="font-instrument">{pois.length}</span> 个收藏地点
          </span>
        </button>
      )}

      {/* 保留的临时搜索点与 AOI 范围清除按钮 */}
      {hasPinnedTemp && !navigationSession && !georefDraft && (
        <button
          type="button"
          onClick={clearSearchedPoisAndAois}
          className="fixed left-3.5 top-[78px] z-20 atlas-press atlas-glass px-3 py-1.5 rounded-full text-[11px] font-semibold text-[#1c2420] inline-flex items-center gap-1.5"
        >
          <Eraser className="w-3.5 h-3.5 text-[#ea6a24]" />
          <span>
            清除搜索与范围
            {searchedPois.length > 0 ? ` (${searchedPois.length})` : ''}
          </span>
        </button>
      )}

      {/* 按需展开的圆润羊皮纸工作台（支持点击收起为底部小尾巴，露出完整地图） */}
      {panelOpen && !navigationSession && !georefDraft && (
        <aside
          className={`fixed z-35 left-0 right-0 md:left-3.5 md:right-auto md:w-[376px] atlas-surface flex flex-col overflow-hidden safe-bottom transition-all duration-200 ${
            panelCollapsed
              ? 'bottom-3.5 left-3.5 right-3.5 md:bottom-auto md:top-[76px] h-[54px] rounded-[24px]'
              : 'bottom-0 h-[62vh] md:bottom-auto md:top-[76px] md:h-[calc(100dvh-166px)] rounded-t-[28px] md:rounded-[28px]'
          }`}
        >
          <div
            onClick={() => panelCollapsed && setPanelCollapsed(false)}
            className={`px-5 pt-2 pb-2.5 border-b border-[#1c2420]/8 flex items-center justify-between shrink-0 ${
              panelCollapsed ? 'cursor-pointer h-full py-0 border-b-0' : ''
            }`}
          >
            <div className="min-w-0">
              {!panelCollapsed && (
                <p className="text-[9px] font-instrument tracking-[0.18em] text-[#b88028] font-semibold uppercase">
                  {tabMeta.eyebrow}
                </p>
              )}
              <h2 className="text-base font-bold font-editorial text-[#1c2420] leading-tight truncate">
                {tabMeta.label}
                {panelCollapsed && (
                  <span className="ml-2 text-[11px] font-sans font-normal text-[#5f6862]">
                    点击展开面板
                  </span>
                )}
              </h2>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setPanelCollapsed((v) => !v);
                }}
                aria-label={panelCollapsed ? '展开面板' : '收起面板'}
                title={panelCollapsed ? '展开面板' : '收起以查看地图'}
                className="atlas-press w-8 h-8 rounded-full bg-[#eae3d2] hover:bg-[#e0d7c3] text-[#1c2420] flex items-center justify-center"
              >
                {panelCollapsed ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  closePanel();
                }}
                aria-label="关闭面板"
                className="atlas-press w-8 h-8 rounded-full bg-[#eae3d2] hover:bg-[#e0d7c3] text-[#1c2420] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
          {!panelCollapsed && (
            <div className="flex-1 min-h-0 overflow-hidden bg-[#f6f2e9]">
              {initialized ? renderPanel() : null}
            </div>
          )}
        </aside>
      )}

      {/* 苹果圆润浮动胶囊 Dock */}
      {!hideBottomDock && (
        <nav className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 atlas-glass rounded-full p-1.5 flex items-center gap-0.5 whitespace-nowrap safe-bottom">
          {TABS.map(({ id, label, Icon }) => {
            const active = panelOpen && activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => (active ? closePanel() : openTab(id))}
                className={`atlas-press shrink-0 min-w-[58px] px-3 py-1.5 rounded-full flex flex-col items-center gap-0.5 text-[10px] font-semibold whitespace-nowrap ${
                  active
                    ? 'bg-[#1e5641] text-[#f6f2e9] shadow-sm'
                    : 'text-[#5f6862] hover:bg-[#eae3d2]/80 hover:text-[#1c2420]'
                }`}
              >
                <Icon className="w-4 h-4" strokeWidth={active ? 2.2 : 1.8} />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>
      )}

      {/* POI 详情卡 / 路线规划卡 / 配准工具条 / 导航 HUD / 手动添加标点 / 新手引导 / 位置授权 / 更新弹窗 / 确认弹窗 */}
      <PoiDetailSheet />
      <RoutePreviewCard />
      <GeorefOverlayToolbar />
      <NavigationHud />
      <ManualPinModal />
      {initialized && <OnboardingModal />}
      <LocationPermissionModal />
      <UpdatePromptModal />
      <ConfirmDialog />
      {shareModalOpen && (
        <Suspense fallback={null}>
          <ShareCardModal />
        </Suspense>
      )}

      {/* 松烟深墨圆胶囊 Toast（支持撤销） */}
      {toast && (
        <div
          className={`fixed z-50 left-1/2 -translate-x-1/2 top-[76px] px-4 py-2 rounded-full shadow-xl text-xs font-medium text-[#f6f2e9] max-w-[92vw] flex items-center gap-2.5 ${
            toast.tone === 'error'
              ? 'bg-[#b43c2a]'
              : toast.tone === 'success'
              ? 'bg-[#1e5641]'
              : 'bg-[#1c2420]'
          }`}
        >
          <span className="truncate">{toast.text}</span>
          {toast.actionLabel && toast.onAction && (
            <button
              type="button"
              onClick={() => {
                const fn = toast.onAction!;
                clearToast();
                fn();
              }}
              className="shrink-0 underline font-bold text-[#f3c677] hover:text-white"
            >
              {toast.actionLabel}
            </button>
          )}
          <button
            type="button"
            onClick={clearToast}
            className="shrink-0 opacity-70 hover:opacity-100"
            aria-label="关闭提示"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
