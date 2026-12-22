import { lazy, Suspense, useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { Network } from '@capacitor/network';
import {
  Download,
  FileOutput,
  Layers,
  Map as MapIcon,
  Settings,
  Sparkles,
  X,
} from 'lucide-react';
import { ConfirmDialog } from './components/ConfirmDialog';
import { LayerPanel } from './components/LayerPanel';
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
import { useAppStore } from './store/useAppStore';
import type { ActiveTab } from './types/models';

const ExportPanel = lazy(() => import('./components/ExportPanel'));
const SettingsPanel = lazy(() => import('./components/SettingsPanel'));
const ShareCardModal = lazy(() => import('./components/ShareCardModal'));

const TABS: Array<{ id: ActiveTab; label: string; Icon: typeof MapIcon }> = [
  { id: 'trip', label: '收藏', Icon: MapIcon },
  { id: 'layers', label: '图层', Icon: Layers },
  { id: 'offline', label: '离线', Icon: Download },
  { id: 'export', label: '导出', Icon: FileOutput },
  { id: 'settings', label: '设置', Icon: Settings },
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
  const shareModalOpen = useAppStore((s) => s.shareModalOpen);

  const pois = useAppStore((s) => s.pois);
  const mapZoom = useAppStore((s) => s.mapZoom);
  const settings = useAppStore((s) => s.settings);
  const zoomBy = useAppStore((s) => s.zoomBy);

  useEffect(() => {
    void init();
  }, [init]);

  // 实时监听设备网络状态（Capacitor Native / Web 双端）
  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      let handlePromise = Network.getStatus().then((st) => setIsOnline(st.connected));
      let listenerRemove: (() => Promise<void>) | null = null;
      void Network.addListener('networkStatusChange', (st) => {
        setIsOnline(st.connected);
      }).then((h) => {
        listenerRemove = () => h.remove();
      });
      void handlePromise;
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
          <Suspense fallback={<div className="p-4 text-xs text-slate-400">加载导出模块...</div>}>
            <ExportPanel />
          </Suspense>
        );
      case 'settings':
        return (
          <Suspense fallback={<div className="p-4 text-xs text-slate-400">加载设置模块...</div>}>
            <SettingsPanel />
          </Suspense>
        );
      default:
        return <TripPanel />;
    }
  };

  const tabTitle = TABS.find((t) => t.id === activeTab)?.label ?? '收藏';
  const showZoomHint =
    !navigationSession &&
    !panelOpen &&
    !selectedPoiId &&
    !singleRoutePreview &&
    pois.length > 0 &&
    mapZoom < settings.poiRevealZoom - 0.5;

  const hideBottomDock = Boolean(navigationSession || selectedPoiId || singleRoutePreview);

  return (
    <div className="w-full h-full relative overflow-hidden bg-slate-200">
      {/* 100% 全屏主地图画布 */}
      <MapCanvas />

      {/* 顶部悬浮搜索栏（导航模式下隐藏） */}
      {!navigationSession && (
        <div className="fixed top-3 left-3 right-3 md:max-w-[460px] z-30 safe-top pointer-events-none">
          <div className="pointer-events-auto">
            <TopSearchBar />
          </div>
        </div>
      )}

      {/* 框选下载模式提示条 */}
      {drawBoxMode && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-30 bg-sky-600 text-white text-xs font-semibold px-4 py-1.5 rounded-full shadow-lg">
          请在地图上按住并拖拽框选离线下载区域
        </div>
      )}

      {/* 右侧浮动专业地图控件（缩放 / Z层级 / 指北针 / 视野适配 / 定位） */}
      <div className="fixed right-3 top-20 md:top-3 z-20 safe-top">
        <MapFloatingControls />
      </div>

      {/* 低缩放提示：放大显示全部永久收藏点 */}
      {showZoomHint && (
        <button
          type="button"
          onClick={() => zoomBy(Math.ceil(settings.poiRevealZoom - mapZoom))}
          className="fixed bottom-20 left-1/2 -translate-x-1/2 z-20 bg-slate-900/88 hover:bg-slate-900 backdrop-blur-md text-white text-xs font-medium px-3.5 py-2 rounded-full shadow-lg inline-flex items-center gap-1.5 transition"
        >
          <Sparkles className="w-3.5 h-3.5 text-orange-400" />
          <span>
            放大至 Z{settings.poiRevealZoom} 查看 {pois.length} 个永久收藏点
          </span>
        </button>
      )}

      {/* 按需滑出悬浮面板（桌面左侧悬浮卡片 / 手机底部半屏抽屉，默认收起） */}
      {panelOpen && !navigationSession && (
        <aside className="fixed z-35 bottom-0 left-0 right-0 h-[56vh] md:bottom-auto md:top-[68px] md:left-3 md:right-auto md:w-[372px] md:h-[calc(100dvh-180px)] bg-white rounded-t-3xl md:rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden safe-bottom">
          <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between shrink-0 bg-slate-50/70">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-slate-900">{tabTitle}</span>
              <span className="text-[10px] text-slate-400">MapSnapPLUS v2</span>
            </div>
            <button
              type="button"
              onClick={closePanel}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 hover:text-slate-900"
              aria-label="关闭面板"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex-1 min-h-0 overflow-hidden">
            {initialized ? renderPanel() : null}
          </div>
        </aside>
      )}

      {/* 底部居中悬浮轻导航栏 Dock */}
      {!hideBottomDock && (
        <nav className="fixed bottom-3 left-1/2 -translate-x-1/2 z-30 bg-white border border-slate-200/90 shadow-xl rounded-2xl px-1.5 py-1 flex items-center gap-0.5 whitespace-nowrap safe-bottom">
          {TABS.map(({ id, label, Icon }) => {
            const active = panelOpen && activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => (active ? closePanel() : openTab(id))}
                className={`shrink-0 min-w-[54px] px-2.5 py-1.5 rounded-xl flex flex-col items-center gap-0.5 text-[10px] font-medium whitespace-nowrap transition ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>
      )}

      {/* POI 详情卡 / 单点到这去预览 / 导航 HUD / 手动扎针 / 新手引导 / 确认弹窗 */}
      <PoiDetailSheet />
      <RoutePreviewCard />
      <NavigationHud />
      <ManualPinModal />
      {initialized && <OnboardingModal />}
      <ConfirmDialog />
      {shareModalOpen && (
        <Suspense fallback={null}>
          <ShareCardModal />
        </Suspense>
      )}

      {/* Toast 消息提示（支持“撤销”按钮，置于搜索栏下方避免遮挡） */}
      {toast && (
        <div
          className={`fixed z-50 left-1/2 -translate-x-1/2 top-[68px] md:top-[68px] px-4 py-2 rounded-full shadow-xl text-xs font-semibold text-white max-w-[92vw] flex items-center gap-2.5 ${
            toast.tone === 'error'
              ? 'bg-rose-600'
              : toast.tone === 'success'
              ? 'bg-emerald-600'
              : 'bg-slate-900'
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
              className="shrink-0 underline font-bold text-amber-300 hover:text-white"
            >
              {toast.actionLabel}
            </button>
          )}
          <button
            type="button"
            onClick={clearToast}
            className="shrink-0 opacity-75 hover:opacity-100"
            aria-label="关闭提示"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
