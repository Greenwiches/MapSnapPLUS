import { useAppStore } from '../store/useAppStore';

/**
 * 复古博物测绘图廓微框（pointer-events-none，不挡任何地图交互）
 * - 四角柔和黄铜准星角标
 * - 左下角比例尺上方一枚小巧圆润经纬坐标铭牌
 */
export function CartographicFrame() {
  const mapCenter = useAppStore((s) => s.mapCenterWgs84);
  const layers = useAppStore((s) => s.layers);
  const navigationSession = useAppStore((s) => s.navigationSession);
  const panelOpen = useAppStore((s) => s.panelOpen);
  const selectedPoiId = useAppStore((s) => s.selectedPoiId);
  const singleRoutePreview = useAppStore((s) => s.singleRoutePreview);

  if (navigationSession) return null;

  const activeBase = layers.find((l) => l.role === 'base' && l.visible);
  const datum = activeBase?.datum ?? 'WGS84';
  const lonStr = `${Math.abs(mapCenter.lon).toFixed(4)}°${mapCenter.lon >= 0 ? 'E' : 'W'}`;
  const latStr = `${Math.abs(mapCenter.lat).toFixed(4)}°${mapCenter.lat >= 0 ? 'N' : 'S'}`;

  const showPlate = !panelOpen && !selectedPoiId && !singleRoutePreview;

  return (
    <div className="fixed inset-0 pointer-events-none z-10 overflow-hidden" aria-hidden="true">
      {/* 四角复古细微黄铜图廓角标 */}
      <div className="absolute top-2 left-2 w-4 h-4 border-t-[1.5px] border-l-[1.5px] border-[#b88028]/55 rounded-tl-lg" />
      <div className="absolute top-2 right-2 w-4 h-4 border-t-[1.5px] border-r-[1.5px] border-[#b88028]/55 rounded-tr-lg" />
      <div className="absolute bottom-2 left-2 w-4 h-4 border-b-[1.5px] border-l-[1.5px] border-[#b88028]/55 rounded-bl-lg" />
      <div className="absolute bottom-2 right-2 w-4 h-4 border-b-[1.5px] border-r-[1.5px] border-[#b88028]/55 rounded-br-lg" />

      {/* 极细暖色内图廓线 */}
      <div className="absolute inset-2 rounded-[22px] border border-[#f6f2e9]/25" />

      {/* 左下角圆润羊皮纸经纬坐标铭牌（桌面位于比例尺上方） */}
      {showPlate && (
        <div className="hidden md:flex fixed left-[14px] bottom-[54px] items-center gap-2 px-2.5 py-1 rounded-full bg-[#f6f2e9]/88 backdrop-blur-md border border-[#1c2420]/10 shadow-sm text-[10px] text-[#1c2420] font-instrument">
          <span className="w-1.5 h-1.5 rounded-full bg-[#b88028]" />
          <span>{latStr} · {lonStr}</span>
          <span className="text-[#5f6862] border-l border-[#1c2420]/15 pl-1.5">{datum}</span>
        </div>
      )}
    </div>
  );
}
