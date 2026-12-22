import { Bike, Bus, Car, Footprints, Loader2, Navigation, X } from 'lucide-react';
import { formatDistance, formatDuration } from '../geo/distance';
import { useAppStore } from '../store/useAppStore';
import type { RouteMode } from '../types/models';

const MODES: Array<{ value: RouteMode; label: string; Icon: typeof Footprints }> = [
  { value: 'driving', label: '驾车', Icon: Car },
  { value: 'transit', label: '公交地铁', Icon: Bus },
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
    <div className="fixed z-40 bottom-3 left-3 right-3 md:left-1/2 md:-translate-x-1/2 md:w-[440px] bg-white/98 backdrop-blur-md rounded-2xl shadow-2xl border border-slate-200 overflow-hidden safe-bottom">
      <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[10px] text-slate-400">到这去</p>
          <h3 className="text-sm font-bold text-slate-900 truncate">{preview.destName}</h3>
        </div>
        <button
          type="button"
          onClick={closeSingleRoutePreview}
          className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-3 space-y-2.5">
        {/* 4 种出行方式 */}
        <div className="grid grid-cols-4 gap-1.5">
          {MODES.map(({ value, label, Icon }) => {
            const active = preview.mode === value;
            return (
              <button
                key={value}
                type="button"
                onClick={() => void switchSingleRouteMode(value)}
                className={`py-1.5 rounded-xl text-[11px] font-medium flex flex-col items-center gap-0.5 border transition ${
                  active
                    ? 'bg-sky-600 text-white border-sky-600'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {preview.loading && (
          <div className="py-5 flex items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin text-sky-600" />
            <span>正在规划最优方案...</span>
          </div>
        )}

        {preview.error && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 flex items-center justify-between gap-2">
            <span>{preview.error}</span>
            {preview.error.includes('Key') && (
              <button
                type="button"
                onClick={() => {
                  closeSingleRoutePreview();
                  openTab('settings');
                }}
                className="shrink-0 px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[11px]"
              >
                去填写
              </button>
            )}
          </div>
        )}

        {!preview.loading && preview.options.length > 0 && (
          <>
            <div className="space-y-1.5 max-h-40 overflow-y-auto thin-scroll">
              {preview.options.map((opt) => {
                const selected = opt.id === preview.selectedOptionId;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => selectSingleRouteOption(opt.id)}
                    className={`w-full text-left rounded-xl border p-2.5 transition ${
                      selected
                        ? 'border-sky-500 bg-sky-50/80'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 truncate">
                        {opt.label}
                      </span>
                      <span className="text-xs font-bold text-sky-700 shrink-0">
                        {formatDuration(opt.durationS)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {formatDistance(opt.distanceM)}
                      {opt.costYuan !== undefined ? ` · 约 ¥${opt.costYuan}` : ''}
                      {opt.walkingDistanceM !== undefined
                        ? ` · 步行 ${formatDistance(opt.walkingDistanceM)}`
                        : ''}
                    </p>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={startNavigationFromPreview}
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <Navigation className="w-4 h-4" />
              开始应用内导航（无语音，不跳第三方）
            </button>
          </>
        )}
      </div>
    </div>
  );
}
