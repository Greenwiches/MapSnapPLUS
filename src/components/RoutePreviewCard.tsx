import { Bike, Bus, Car, Footprints, Loader2, Navigation, X } from 'lucide-react';
import { formatDistance, formatDuration } from '../geo/distance';
import { useAppStore } from '../store/useAppStore';
import type { RouteMode } from '../types/models';

const MODES: Array<{ value: RouteMode; label: string; Icon: typeof Footprints }> = [
  { value: 'driving', label: '驾车', Icon: Car },
  { value: 'transit', label: '公交', Icon: Bus },
  { value: 'walking', label: '步行', Icon: Footprints },
  { value: 'bicycling', label: '骑行', Icon: Bike },
];

export function RoutePreviewCard() {
  const preview = useAppStore((s) => s.singleRoutePreview);
  const switchSingleRouteMode = useAppStore((s) => s.switchSingleRouteMode);
  const selectSingleRouteOption = useAppStore((s) => s.selectSingleRouteOption);
  const startNavigationFromPreview = useAppStore((s) => s.startNavigationFromPreview);
  const closeSingleRoutePreview = useAppStore((s) => s.closeSingleRoutePreview);
  const openTab = useAppStore((s) => s.openTab);

  if (!preview) return null;

  return (
    <div className="fixed z-40 bottom-3.5 left-3.5 right-3.5 md:left-1/2 md:-translate-x-1/2 md:w-[452px] atlas-surface rounded-[28px] overflow-hidden safe-bottom">
      <div className="px-5 pt-4 pb-2.5 border-b border-[#1c2420]/8 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[9px] font-instrument tracking-[0.18em] text-[#b88028] font-semibold uppercase">
            ROUTE OPTIONS · 可点击地图路线切换
          </p>
          <h3 className="text-base font-bold font-editorial text-[#1c2420] truncate">
            前往 {preview.destName}
          </h3>
        </div>
        <button
          type="button"
          onClick={closeSingleRoutePreview}
          aria-label="关闭路线预览"
          className="atlas-press w-8 h-8 rounded-full bg-[#eae3d2] hover:bg-[#e0d7c3] text-[#1c2420] flex items-center justify-center shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 space-y-3 bg-[#f6f2e9]">
        {/* iOS 分段出行方式选择器 */}
        <div className="atlas-segmented grid grid-cols-4 gap-1">
          {MODES.map(({ value, label, Icon }) => {
            const active = preview.mode === value;
            return (
              <button
                key={value}
                type="button"
                onClick={() => void switchSingleRouteMode(value)}
                className={`atlas-press py-1.5 rounded-[13px] text-[11px] font-semibold flex items-center justify-center gap-1 ${
                  active
                    ? 'bg-[#f6f2e9] text-[#1e5641] shadow-sm'
                    : 'text-[#5f6862] hover:text-[#1c2420]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {preview.loading && (
          <div className="py-5 flex items-center justify-center gap-2 text-xs text-[#5f6862]">
            <Loader2 className="w-4 h-4 animate-spin text-[#1e5641]" />
            <span>正在测算多条路线方案…</span>
          </div>
        )}

        {preview.error && (
          <div className="rounded-2xl bg-[#b88028]/14 p-3 text-xs text-[#6d460d] flex items-center justify-between gap-2">
            <span>{preview.error}</span>
            {preview.error.includes('Key') && (
              <button
                type="button"
                onClick={() => {
                  closeSingleRoutePreview();
                  openTab('settings');
                }}
                className="atlas-press shrink-0 px-3 py-1.5 rounded-full bg-[#1e5641] text-[#f6f2e9] text-[11px] font-semibold"
              >
                去填写
              </button>
            )}
          </div>
        )}

        {!preview.loading && preview.options.length > 0 && (
          <>
            <div className="grid grid-flow-col auto-cols-[minmax(138px,1fr)] gap-2 overflow-x-auto thin-scroll pb-0.5">
              {preview.options.map((opt) => {
                const selected = opt.id === preview.selectedOptionId;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => selectSingleRouteOption(opt.id)}
                    className={`atlas-press text-left rounded-2xl p-3 border transition ${
                      selected
                        ? 'bg-[#1e5641] text-[#f6f2e9] border-[#1e5641] shadow-sm'
                        : 'bg-[#eae3d2] text-[#1c2420] border-transparent hover:bg-[#e0d7c3]'
                    }`}
                  >
                    <div className="text-[10px] font-semibold opacity-80 truncate">{opt.label}</div>
                    <div className="text-base font-bold font-instrument mt-0.5">
                      {formatDuration(opt.durationS)}
                    </div>
                    <p className="text-[10.5px] font-instrument opacity-80 mt-0.5 truncate">
                      {formatDistance(opt.distanceM)}
                      {opt.costYuan !== undefined ? ` · ¥${opt.costYuan}` : ''}
                    </p>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={startNavigationFromPreview}
              className="atlas-press w-full py-3 rounded-2xl bg-[#d95d39] hover:bg-[#be4b2a] text-[#f6f2e9] text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm"
            >
              <Navigation className="w-4 h-4" />
              沿当前主选路线出发（应用内指引）
            </button>
          </>
        )}
      </div>
    </div>
  );
}
