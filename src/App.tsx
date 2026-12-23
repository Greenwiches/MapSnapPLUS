import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Network } from '@capacitor/network';
import {
  ChevronUp,
  Compass,
  Download,
  FileOutput,
  Layers,
  Settings,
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

const TABS: Array<{ id: ActiveTab; label: string; Icon: typeof Compass }> = [
  { id: 'trip', label: '行程', Icon: Compass },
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
  const panelCollapsed = useAppStore((s) => s.panelCollapsed);
  const setPanelCollapsed = useAppStore((s) => s.setPanelCollapsed);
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
  const georefDraft = useAppStore((s) => s.georefDraft);
  const pickRoutePointMode = useAppStore((s) => s.pickRoutePointMode);
  const setPickRoutePointMode = useAppStore((s) => s.setPickRoutePointMode);
  const requestLocationQuietly = useAppStore((s) => s.requestLocationQuietly);
  const checkAppUpdate = useAppStore((s) => s.checkAppUpdate);
  const shareModalOpen = useAppStore((s) => s.shareModalOpen);
  const settings = useAppStore((s) => s.settings);

  // 工作台抽屉按住抓手上下丝滑拖拽收起/展开
  const [asideDragY, setAsideDragY] = useState(0);
  const asideStartYRef = useRef<number | null>(null);
  const asidePtrIdRef = useRef<number | null>(null);
  const asideMovedRef = useRef(false);

  const handleAsidePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('button, input, select, textarea, a')) return;
    asideStartYRef.current = e.clientY;
    asidePtrIdRef.current = e.pointerId;
    asideMovedRef.current = false;
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handleAsidePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (asideStartYRef.current === null || asidePtrIdRef.current !== e.pointerId) return;
    const dy = e.clientY - asideStartYRef.current;
    if (Math.abs(dy) > 4) asideMovedRef.current = true;
    if (!panelCollapsed) {
      setAsideDragY(dy > 0 ? Math.min(260, dy) : Math.max(-24, dy * 0.25));
    } else {
      setAsideDragY(dy < 0 ? Math.max(-180, dy) : Math.min(20, dy * 0.25));
    }
  };

  const handleAsidePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (asideStartYRef.current === null || asidePtrIdRef.current !== e.pointerId) return;
    const dy = e.clientY - asideStartYRef.current;
    asideStartYRef.current = null;
    asidePtrIdRef.current = null;
    setAsideDragY(0);
    if (!panelCollapsed && dy > 44) {
      setPanelCollapsed(true);
    } else if (panelCollapsed && dy < -32) {
      setPanelCollapsed(false);
    }
  };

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

  const hideBottomDock = Boolean(
    navigationSession || selectedPoiId || previewCandidate || singleRoutePreview || georefDraft
  );

  return (
    <div className="w-full h-full relative overflow-hidden bg-[#eae3d2]">
      {/* 100% 全屏主地图画布 */}
      <MapCanvas />

      {/* 经纬坐标铭牌（仅桌面端左下角显示，无白色边框） */}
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
          className="fixed top-[78px] left-1/2 -translate-x-1/2 z-30 bg-[#1a73e8] text-white text-xs font-semibold px-4 py-2 rounded-full shadow-lg"
        >
          点击地图选择{pickRoutePointMode === 'origin' ? '起点' : '终点'}（点击取消）
        </button>
      )}

      {/* 右侧圆润药丸仪器控制柱（含无文字圆形橡皮擦按钮，导航态下移避开顶部指引条） */}
      <div
        className={`fixed right-3.5 z-20 safe-top ${
          navigationSession ? 'top-[108px]' : 'top-[78px] md:top-3.5'
        }`}
      >
        <MapFloatingControls />
      </div>

      {/* 按需展开的圆润羊皮纸工作台（支持按住顶部抓手丝滑下拉收起成小尾巴，无英文眉题） */}
      {panelOpen && !navigationSession && !georefDraft && (
        <aside
          style={{
            transform: asideDragY !== 0 ? `translateY(${asideDragY}px)` : undefined,
            transition:
              asideDragY !== 0 ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
          className={`fixed z-35 left-0 right-0 md:left-3.5 md:right-auto md:w-[376px] atlas-surface flex flex-col overflow-hidden safe-bottom ${
            panelCollapsed
              ? 'bottom-3.5 left-3.5 right-3.5 md:bottom-auto md:top-[76px] h-[54px] rounded-[24px]'
              : 'bottom-0 h-[64vh] md:bottom-auto md:top-[76px] md:h-[calc(100dvh-166px)] rounded-t-[28px] md:rounded-[28px]'
          }`}
        >
          <div
            onPointerDown={handleAsidePointerDown}
            onPointerMove={handleAsidePointerMove}
            onPointerUp={handleAsidePointerEnd}
            onPointerCancel={handleAsidePointerEnd}
            onClick={() => {
              if (panelCollapsed && !asideMovedRef.current) {
                setPanelCollapsed(false);
              }
            }}
            className={`px-5 border-b border-[#1c2420]/8 flex flex-col justify-center shrink-0 touch-none select-none ${
              panelCollapsed
                ? 'cursor-pointer h-full border-b-0'
                : 'pt-2 pb-2.5 cursor-grab active:cursor-grabbing'
            }`}
          >
            <div className="flex justify-center pb-1">
              <span className="w-10 h-1 rounded-full bg-[#1c2420]/22" />
            </div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold font-editorial text-[#1c2420] leading-tight truncate">
                {tabMeta.label}
              </h2>
              <div className="flex items-center gap-1.5 shrink-0">
                {panelCollapsed && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setPanelCollapsed(false);
                    }}
                    aria-label="展开面板"
                    className="atlas-press w-7 h-7 rounded-full bg-[#eae3d2] hover:bg-[#e0d7c3] text-[#1c2420] flex items-center justify-center"
                  >
                    <ChevronUp className="w-4 h-4" />
                  </button>
                )}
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

      {/* 详情卡 / 路线规划卡 / 配准工具条 / 导航 HUD / 手动添加标点 / 新手引导 / 位置授权 / 更新弹窗 / 确认弹窗 */}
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
