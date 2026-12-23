import { Check, Hand, Map as MapIcon, RotateCcw, RotateCw, X, ZoomIn, ZoomOut } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';

export function GeorefOverlayToolbar() {
  const draft = useAppStore((s) => s.georefDraft);
  const dragMode = useAppStore((s) => s.georefDragMode);
  const setGeorefDragMode = useAppStore((s) => s.setGeorefDragMode);
  const updateGeorefDraft = useAppStore((s) => s.updateGeorefDraft);
  const confirmGeorefOverlay = useAppStore((s) => s.confirmGeorefOverlay);
  const cancelGeorefOverlay = useAppStore((s) => s.cancelGeorefOverlay);

  if (!draft) return null;

  const scaleBy = (factor: number) => {
    updateGeorefDraft({
      widthMeters: Math.max(50, Math.min(200000, draft.widthMeters * factor)),
      heightMeters: Math.max(50, Math.min(200000, draft.heightMeters * factor)),
    });
  };

  const rotateBy = (delta: number) => {
    let next = draft.rotationDeg + delta;
    if (next > 180) next -= 360;
    if (next < -180) next += 360;
    updateGeorefDraft({ rotationDeg: Math.round(next * 10) / 10 });
  };

  return (
    <div className="fixed z-40 bottom-3.5 left-3.5 right-3.5 md:left-1/2 md:-translate-x-1/2 md:w-[468px] atlas-surface rounded-[28px] p-4 space-y-3 safe-bottom">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[10px] font-semibold text-[#b88028]">
            手动地理配准 · 确认后自动生成 World File (.pgw/.jgw) 与 .prj
          </div>
          <h3 className="text-sm font-bold font-editorial text-[#1c2420] truncate">
            {draft.name}
          </h3>
        </div>
        <button
          type="button"
          onClick={cancelGeorefOverlay}
          aria-label="取消配准"
          className="atlas-press w-8 h-8 rounded-full bg-[#eae3d2] text-[#1c2420] flex items-center justify-center shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* 拖动图片 / 拖动底图 模式切换 */}
      <div className="atlas-segmented grid grid-cols-2 gap-1">
        <button
          type="button"
          onClick={() => setGeorefDragMode('image')}
          className={`atlas-press py-1.5 rounded-[13px] text-xs font-semibold flex items-center justify-center gap-1.5 ${
            dragMode === 'image' ? 'bg-[#1e5641] text-[#f6f2e9]' : 'text-[#5f6862]'
          }`}
        >
          <Hand className="w-3.5 h-3.5" />
          拖动图片位置
        </button>
        <button
          type="button"
          onClick={() => setGeorefDragMode('map')}
          className={`atlas-press py-1.5 rounded-[13px] text-xs font-semibold flex items-center justify-center gap-1.5 ${
            dragMode === 'map' ? 'bg-[#1e5641] text-[#f6f2e9]' : 'text-[#5f6862]'
          }`}
        >
          <MapIcon className="w-3.5 h-3.5" />
          拖动浏览底图
        </button>
      </div>

      {/* 缩放与旋转微调 */}
      <div className="grid grid-cols-2 gap-2.5 text-[11px]">
        <div className="rounded-2xl bg-[#eae3d2] p-2.5 space-y-1.5">
          <div className="flex items-center justify-between text-[#5f6862]">
            <span>大小缩放</span>
            <span className="font-instrument font-bold text-[#1c2420]">
              {draft.widthMeters >= 1000
                ? `${(draft.widthMeters / 1000).toFixed(2)} km`
                : `${Math.round(draft.widthMeters)} m`}
            </span>
          </div>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => scaleBy(0.85)}
              className="atlas-press flex-1 py-1.5 rounded-xl bg-[#f6f2e9] text-[#1c2420] flex items-center justify-center gap-1 font-semibold"
            >
              <ZoomOut className="w-3.5 h-3.5" />
              缩小
            </button>
            <button
              type="button"
              onClick={() => scaleBy(1.18)}
              className="atlas-press flex-1 py-1.5 rounded-xl bg-[#f6f2e9] text-[#1c2420] flex items-center justify-center gap-1 font-semibold"
            >
              <ZoomIn className="w-3.5 h-3.5" />
              放大
            </button>
          </div>
        </div>

        <div className="rounded-2xl bg-[#eae3d2] p-2.5 space-y-1.5">
          <div className="flex items-center justify-between text-[#5f6862]">
            <span>旋转角度</span>
            <span className="font-instrument font-bold text-[#1c2420]">
              {draft.rotationDeg.toFixed(1)}°
            </span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => rotateBy(-2)}
              className="atlas-press px-2 py-1.5 rounded-xl bg-[#f6f2e9] text-[#1c2420]"
              title="逆时针旋转 2°"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <input
              type="range"
              min={-180}
              max={180}
              step={0.5}
              value={draft.rotationDeg}
              onChange={(e) => updateGeorefDraft({ rotationDeg: Number(e.target.value) })}
              className="flex-1 min-w-0 accent-[#1e5641]"
            />
            <button
              type="button"
              onClick={() => rotateBy(2)}
              className="atlas-press px-2 py-1.5 rounded-xl bg-[#f6f2e9] text-[#1c2420]"
              title="顺时针旋转 2°"
            >
              <RotateCw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* 透明度对齐底图 */}
      <div className="flex items-center gap-2 text-[11px] text-[#5f6862]">
        <span className="shrink-0">透明度</span>
        <input
          type="range"
          min={0.15}
          max={1}
          step={0.05}
          value={draft.opacity}
          onChange={(e) => updateGeorefDraft({ opacity: Number(e.target.value) })}
          className="flex-1 accent-[#d95d39]"
        />
        <span className="w-9 text-right font-instrument font-bold text-[#1c2420]">
          {Math.round(draft.opacity * 100)}%
        </span>
      </div>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={cancelGeorefOverlay}
          className="atlas-press px-4 py-2.5 rounded-full bg-[#eae3d2] text-xs font-semibold text-[#1c2420]"
        >
          取消
        </button>
        <button
          type="button"
          onClick={() => void confirmGeorefOverlay()}
          className="atlas-press flex-1 py-2.5 rounded-full bg-[#d95d39] hover:bg-[#be4b2a] text-[#f6f2e9] text-xs font-bold inline-flex items-center justify-center gap-1.5"
        >
          <Check className="w-4 h-4" />
          确认配准并生成坐标文件
        </button>
      </div>
    </div>
  );
}
