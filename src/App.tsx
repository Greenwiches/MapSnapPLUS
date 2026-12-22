import { useEffect } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Download,
  FileOutput,
  Layers,
  Map as MapIcon,
  Settings,
} from 'lucide-react';
import { ExportPanel } from './components/ExportPanel';
import { LayerPanel } from './components/LayerPanel';
import { ManualPinModal } from './components/ManualPinModal';
import { MapCanvas } from './components/MapCanvas';
import { MapFloatingControls } from './components/MapFloatingControls';
import { OfflinePanel } from './components/OfflinePanel';
import { PoiDetailSheet } from './components/PoiDetailSheet';
import { SettingsPanel } from './components/SettingsPanel';
import { TopSearchBar } from './components/TopSearchBar';
import { TripPanel } from './components/TripPanel';
import { useAppStore } from './store/useAppStore';
import type { ActiveTab } from './types/models';

const TABS: Array<{ id: ActiveTab; label: string; Icon: typeof MapIcon }> = [
  { id: 'trip', label: '行程', Icon: MapIcon },
  { id: 'layers', label: '图层', Icon: Layers },
  { id: 'offline', label: '离线', Icon: Download },
  { id: 'export', label: '导出', Icon: FileOutput },
  { id: 'settings', label: '设置', Icon: Settings },
];

export function App() {
  const initialized = useAppStore((s) => s.initialized);
  const init = useAppStore((s) => s.init);
  const activeTab = useAppStore((s) => s.activeTab);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const drawerExpanded = useAppStore((s) => s.drawerExpanded);
  const setDrawerExpanded = useAppStore((s) => s.setDrawerExpanded);
  const toast = useAppStore((s) => s.toast);
  const clearToast = useAppStore((s) => s.clearToast);
  const drawBoxMode = useAppStore((s) => s.drawBoxMode);

  useEffect(() => {
    void init();
  }, [init]);

  const renderPanel = () => {
    switch (activeTab) {
      case 'layers':
        return <LayerPanel />;
      case 'offline':
        return <OfflinePanel />;
      case 'export':
        return <ExportPanel />;
      case 'settings':
        return <SettingsPanel />;
      default:
        return <TripPanel />;
    }
  };

  const mobileHeightCls =
    drawerExpanded === 'collapsed'
      ? 'h-[62px]'
      : drawerExpanded === 'full'
      ? 'h-[82vh]'
      : 'h-[42vh]';

  const cycleDrawer = () => {
    if (drawerExpanded === 'collapsed') setDrawerExpanded('half');
    else if (drawerExpanded === 'half') setDrawerExpanded('full');
    else setDrawerExpanded('collapsed');
  };

  return (
    <div className="w-full h-full flex flex-col md:flex-row relative overflow-hidden bg-slate-200">
      {/* 桌面/平板左侧固定工作台 (≥768px) */}
      <aside className="hidden md:flex md:flex-col md:w-[360px] md:shrink-0 h-full bg-white border-r border-slate-200 shadow-xl z-20">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-900 text-white flex items-center justify-between">
          <div>
            <h1 className="text-sm font-bold tracking-tight">MapSnapPLUS</h1>
            <p className="text-[10px] text-slate-300">离线/在线双模 · WGS-84 / ArcGIS 就绪</p>
          </div>
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/15 text-slate-100 font-medium">
            v1.0
          </span>
        </div>

        {/* 标签栏 */}
        <nav className="grid grid-cols-5 border-b border-slate-200 bg-slate-50">
          {TABS.map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`py-2.5 flex flex-col items-center gap-0.5 text-[11px] font-medium border-b-2 transition ${
                  active
                    ? 'border-slate-900 text-slate-900 bg-white'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        <div className="flex-1 min-h-0 overflow-hidden">
          {initialized ? renderPanel() : null}
        </div>
      </aside>

      {/* 主地图区域 */}
      <main className="flex-1 relative w-full h-full min-w-0 min-h-0">
        <MapCanvas />

        {/* 顶部悬浮搜索条 */}
        <div className="fixed md:absolute top-3 left-3 right-3 md:max-w-[520px] z-30 safe-top pointer-events-none">
          <div className="pointer-events-auto">
            <TopSearchBar />
          </div>
        </div>

        {/* 框选下载模式提示条 */}
        {drawBoxMode && (
          <div className="fixed md:absolute top-20 left-1/2 -translate-x-1/2 z-30 bg-sky-600 text-white text-xs font-semibold px-4 py-1.5 rounded-full shadow-lg">
            请在地图上按住并拖拽框选离线下载区域
          </div>
        )}

        {/* 右侧浮动工具组 */}
        <div className="fixed md:absolute right-3 top-20 md:top-3 z-20 safe-top">
          <MapFloatingControls />
        </div>

        {/* 手机竖屏底部三段式抽屉 (<768px) */}
        <section
          className={`md:hidden fixed left-0 right-0 bottom-0 z-25 bg-white rounded-t-3xl shadow-2xl border-t border-slate-200 flex flex-col transition-all duration-200 safe-bottom ${mobileHeightCls}`}
        >
          <div className="flex items-center justify-between px-3 pt-1.5 pb-1 border-b border-slate-100 shrink-0">
            <div className="grid grid-cols-5 flex-1">
              {TABS.map(({ id, label, Icon }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setActiveTab(id);
                      if (drawerExpanded === 'collapsed') setDrawerExpanded('half');
                    }}
                    className={`py-1.5 flex flex-col items-center gap-0.5 text-[10px] font-medium rounded-xl ${
                      active ? 'text-slate-900 bg-slate-100 font-bold' : 'text-slate-500'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={cycleDrawer}
              className="ml-1 p-2 rounded-xl text-slate-500 hover:bg-slate-100 shrink-0"
              aria-label="展开或收起面板"
            >
              {drawerExpanded === 'full' ? (
                <ChevronDown className="w-4 h-4" />
              ) : (
                <ChevronUp className="w-4 h-4" />
              )}
            </button>
          </div>

          {drawerExpanded !== 'collapsed' && (
            <div className="flex-1 min-h-0 overflow-hidden">
              {initialized ? renderPanel() : null}
            </div>
          )}
        </section>

        {/* POI 详情打卡浮层 & 手动扎针弹窗 */}
        <PoiDetailSheet />
        <ManualPinModal />

        {/* Toast 消息提示 */}
        {toast && (
          <button
            type="button"
            onClick={clearToast}
            className={`fixed z-50 left-1/2 -translate-x-1/2 top-16 md:top-16 px-4 py-2 rounded-full shadow-xl text-xs font-semibold text-white max-w-[90vw] truncate ${
              toast.tone === 'error'
                ? 'bg-rose-600'
                : toast.tone === 'success'
                ? 'bg-emerald-600'
                : 'bg-slate-900'
            }`}
          >
            {toast.text}
          </button>
        )}
      </main>
    </div>
  );
}
