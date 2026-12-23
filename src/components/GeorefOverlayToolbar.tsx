import { useEffect, useState } from 'react';
import { Check, Hand, Map as MapIcon, RotateCcw, RotateCw, X, ZoomIn, ZoomOut } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';

export function GeorefOverlayToolbar() {
  const draft = useAppStore((s) => s.georefDraft);
  const dragMode = useAppStore((s) => s.georefDragMode);
  const setGeorefDragMode = useAppStore((s) => s.setGeorefDragMode);
  const updateGeorefDraft = useAppStore((s) => s.updateGeorefDraft);
  const confirmGeorefOverlay = useAppStore((s) => s.confirmGeorefOverlay);
  const cancelGeorefOverlay = useAppStore((s) => s.cancelGeorefOverlay);

  const [nameInput, setNameInput] = useState('');
  const [storageMode, setStorageMode] = useState<'copy_to_app' | 'reference_only'>('copy_to_app');

  useEffect(() => {
    if (!draft) return;
    setNameInput(draft.name ?? '');
    setStorageMode(draft.storageMode ?? 'copy_to_app');
  }, [draft?.id]);

  if (!draft) return null;

  const isLocalFile = draft.kind === 'local_image' || draft.kind === 'local_geotiff';

  const scaleBy = (factor: number) => {
    updateGeorefDraft({
      widthMeters: Math.max(20, Math.min(300000, draft.widthMeters * factor)),
      heightMeters: Math.max(20, Math.min(300000, draft.heightMeters * factor)),
    });
  };

  const rotateBy = (delta: number) => {
    let next = draft.rotationDeg + delta;
    if (next > 180) next -= 360;
    if (next < -180) next += 360;
    updateGeorefDraft({ rotationDeg: Math.round(next * 10) / 10 });
  };

  const handleConfirm = () => {
    void confirmGeorefOverlay({
      name: nameInput.trim() || '自定义影像',
      storageMode,
    });
  };

  return (
    <div className="fixed z-40 bottom-3.5 left-3.5 right-3.5 md:left-1/2 md:-translate-x-1/2 md:w-[468px] atlas-surface rounded-[28px] p-4 space-y-2.5 safe-bottom">
      <div className="flex items-center justify-between gap-2">
        <input
          type="text"
          value={nameInput}
          onChange={(e) => setNameInput(e.target.value)}
          placeholder="输入图层名称（如：校园手绘导览图）"
          className="flex-1 min-w-0 text-sm font-bold text-[#1c2420] placeholder:text-[#8c928c] bg-[#eae3d2] rounded-xl px-3 py-1.5 outline-none focus:ring-2 focus:ring-[#1a73e8]/30"
        />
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
            dragMode === 'image' ? 'bg-[#1a73e8] text-white' : 'text-[#5f6862]'
          }`}
        >
          <Hand className="w-3.5 h-3.5" />
          拖动/双指调图
        </button>
        <button
          type="button"
          onClick={() => setGeorefDragMode('map')}
          className={`atlas-press py-1.5 rounded-[13px] text-xs font-semibold flex items-center justify-center gap-1.5 ${
            dragMode === 'map' ? 'bg-[#1a73e8] text-white' : 'text-[#5f6862]'
          }`}
        >
          <MapIcon className="w-3.5 h-3.5" />
          浏览底图
        </button>
      </div>

      {/* 缩放与旋转微调 */}
      <div className="grid grid-cols-2 gap-2 text-[11px]">
        <div className="rounded-2xl bg-[#eae3d2] p-2 flex gap-1.5">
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

        <div className="rounded-2xl bg-[#eae3d2] p-2 flex items-center gap-1">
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
            className="flex-1 min-w-0 accent-[#1a73e8]"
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

      {/* 本地图片存储方式二选一（无论选哪项，World File 和 .prj 都存入软件文件夹） */}
      {isLocalFile && (
        <div className="grid grid-cols-2 gap-1.5 text-[11px]">
          <button
            type="button"
            onClick={() => setStorageMode('copy_to_app')}
            className={`atlas-press py-2 px-2 rounded-xl font-semibold border ${
              storageMode === 'copy_to_app'
                ? 'bg-[#1e5641] text-[#f6f2e9] border-[#1e5641]'
                : 'bg-[#eae3d2] text-[#1c2420] border-transparent'
            }`}
          >
            复制原图至软件目录
          </button>
          <button
            type="button"
            onClick={() => setStorageMode('reference_only')}
            className={`atlas-press py-2 px-2 rounded-xl font-semibold border ${
              storageMode === 'reference_only'
                ? 'bg-[#1e5641] text-[#f6f2e9] border-[#1e5641]'
                : 'bg-[#eae3d2] text-[#1c2420] border-transparent'
            }`}
          >
            沿用原图（仅存坐标）
          </button>
        </div>
      )}

      {/* 透明度对齐底图（确认后会自动恢复 100% 不透明） */}
      <div className="flex items-center gap-2 text-[11px] text-[#5f6862]">
        <span className="shrink-0">对齐透明度</span>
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
          onClick={handleConfirm}
          className="atlas-press flex-1 py-2.5 rounded-full bg-[#d95d39] hover:bg-[#be4b2a] text-[#f6f2e9] text-xs font-bold inline-flex items-center justify-center gap-1.5"
        >
          <Check className="w-4 h-4" />
          确认配准
        </button>
      </div>
    </div>
  );
}
