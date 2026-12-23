import { useAppStore } from '../store/useAppStore';

/**
 * 经纬坐标铭牌（仅桌面端左下角显示，移动端无边框保持干净全屏）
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
  if (!showPlate) return null;

  return (
    <div
      className="hidden md:flex fixed left-[14px] bottom-[54px] z-10 pointer-events-none items-center gap-2 px-2.5 py-1 rounded-full bg-[#f6f2e9]/88 backdrop-blur-md border border-[#1c2420]/10 shadow-sm text-[10px] text-[#1c2420] font-instrument"
      aria-hidden="true"
    >
      <span className="w-1.5 h-1.5 rounded-full bg-[#1a73e8]" />
      <span>{latStr} · {lonStr}</span>
      <span className="text-[#5f6862] border-l border-[#1c2420]/15 pl-1.5">{datum}</span>
    </div>
  );
}
