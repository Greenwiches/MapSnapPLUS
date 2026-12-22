import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BoxSelect,
  Download,
  MapPin,
  Pause,
  Play,
  Route,
  Trash2,
} from 'lucide-react';
import { computePoisBbox, estimateDownloadStats, formatBytes } from '../geo/tileMath';
import { useAppStore } from '../store/useAppStore';

export function OfflinePanel() {
  const layers = useAppStore((s) => s.layers);
  const pois = useAppStore((s) => s.pois);
  const activeTripId = useAppStore((s) => s.activeTripId);
  const trips = useAppStore((s) => s.trips);
  const offlineRegions = useAppStore((s) => s.offlineRegions);
  const drawBoxMode = useAppStore((s) => s.drawBoxMode);
  const pendingBbox = useAppStore((s) => s.pendingBbox);

  const setDrawBoxMode = useAppStore((s) => s.setDrawBoxMode);
  const setPendingBbox = useAppStore((s) => s.setPendingBbox);
  const fitToBbox = useAppStore((s) => s.fitToBbox);
  const createAndStartOfflineRegion = useAppStore((s) => s.createAndStartOfflineRegion);
  const pauseOfflineRegion = useAppStore((s) => s.pauseOfflineRegion);
  const resumeOfflineRegion = useAppStore((s) => s.resumeOfflineRegion);
  const removeOfflineRegion = useAppStore((s) => s.removeOfflineRegion);
  const showToast = useAppStore((s) => s.showToast);

  const [regionName, setRegionName] = useState('');
  const [bufferKm, setBufferKm] = useState(1.5);
  const [minZoom, setMinZoom] = useState(11);
  const [maxZoom, setMaxZoom] = useState(15);
  const [selectedLayerIds, setSelectedLayerIds] = useState<string[]>(() =>
    layers.filter((l) => l.visible).map((l) => l.id)
  );

  const activeTrip = trips.find((t) => t.id === activeTripId);
  const tripPois = pois.filter((p) => p.tripId === activeTripId);

  const effectiveLayerIds = selectedLayerIds.filter((id) => layers.some((l) => l.id === id));

  const estimate = useMemo(() => {
    if (!pendingBbox || effectiveLayerIds.length === 0) return null;
    const avgKbs = effectiveLayerIds.map(
      (id) => layers.find((l) => l.id === id)?.avgTileKb ?? 20
    );
    return estimateDownloadStats(pendingBbox, minZoom, maxZoom, avgKbs);
  }, [pendingBbox, effectiveLayerIds, layers, minZoom, maxZoom]);

  const toggleLayer = (id: string) => {
    setSelectedLayerIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleUseTripBbox = () => {
    const bbox = computePoisBbox(tripPois, bufferKm);
    if (!bbox) {
      showToast('当前行程没有目标点，请先添加点位或直接拉框选择', 'error');
      return;
    }
    setDrawBoxMode(false);
    setPendingBbox(bbox);
    fitToBbox(bbox);
    if (!regionName) {
      setRegionName(`${activeTrip?.name ?? '行程'}离线包`);
    }
    showToast(`已生成沿行程外扩 ${bufferKm} km 的下载范围`, 'success');
  };

  const handleStartDownload = async () => {
    if (!pendingBbox) {
      showToast('请先选择下载区域（地图拉框或沿行程生成）', 'error');
      return;
    }
    if (effectiveLayerIds.length === 0) {
      showToast('请至少勾选一个底图或注记图层', 'error');
      return;
    }
    await createAndStartOfflineRegion({
      name: regionName || `${activeTrip?.name ?? '区域'} Z${minZoom}-${maxZoom}`,
      layerIds: effectiveLayerIds,
      bboxWgs84: pendingBbox,
      minZoom,
      maxZoom,
    });
    setRegionName('');
  };

  return (
    <div className="h-full overflow-y-auto thin-scroll px-3 py-3 space-y-4">
      {/* 新建离线下载区域 */}
      <section className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 space-y-3">
        <h3 className="text-xs font-bold text-slate-800">新建离线瓦片包</h3>

        {/* 范围选取方式 */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              const next = !drawBoxMode;
              setDrawBoxMode(next);
              if (next) showToast('请在地图上按住拖拽框选下载区域', 'info');
            }}
            className={`flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold border transition ${
              drawBoxMode
                ? 'bg-sky-600 text-white border-sky-600'
                : 'bg-white text-slate-700 border-slate-200 hover:border-sky-400'
            }`}
          >
            <BoxSelect className="w-3.5 h-3.5" />
            <span>{drawBoxMode ? '拖拽框选中...' : '地图拉框'}</span>
          </button>
          <button
            type="button"
            onClick={handleUseTripBbox}
            className="flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold border bg-white text-slate-700 border-slate-200 hover:border-orange-400"
          >
            <Route className="w-3.5 h-3.5 text-orange-500" />
            <span>沿行程生成</span>
          </button>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-slate-600">
          <span className="shrink-0">行程缓冲外扩</span>
          <input
            type="range"
            min={0.5}
            max={5}
            step={0.5}
            value={bufferKm}
            onChange={(e) => setBufferKm(Number(e.target.value))}
            className="flex-1 accent-orange-500"
          />
          <span className="w-12 text-right font-semibold">{bufferKm} km</span>
        </div>

        {/* 名称 */}
        <input
          type="text"
          value={regionName}
          onChange={(e) => setRegionName(e.target.value)}
          placeholder="离线包名称（可选）"
          className="w-full text-xs border border-slate-200 bg-white rounded-xl px-3 py-1.5 outline-none"
        />

        {/* 图层多选 */}
        <div className="space-y-1">
          <span className="text-[11px] font-medium text-slate-500">选择打包图层</span>
          <div className="flex flex-wrap gap-1.5">
            {layers.map((l) => {
              const checked = effectiveLayerIds.includes(l.id);
              return (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => toggleLayer(l.id)}
                  className={`px-2 py-1 rounded-lg text-[11px] border transition ${
                    checked
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  {l.name}
                </button>
              );
            })}
          </div>
        </div>

        {/* 缩放级别 */}
        <div className="grid grid-cols-2 gap-3 text-[11px]">
          <label className="space-y-1">
            <span className="text-slate-600">
              最小级别：<b>Z{minZoom}</b>
            </span>
            <input
              type="range"
              min={5}
              max={16}
              value={minZoom}
              onChange={(e) => {
                const v = Number(e.target.value);
                setMinZoom(v);
                if (v > maxZoom) setMaxZoom(v);
              }}
              className="w-full accent-slate-900"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-600">
              最大级别：<b>Z{maxZoom}</b>
            </span>
            <input
              type="range"
              min={8}
              max={18}
              value={maxZoom}
              onChange={(e) => {
                const v = Number(e.target.value);
                setMaxZoom(v);
                if (v < minZoom) setMinZoom(v);
              }}
              className="w-full accent-slate-900"
            />
          </label>
        </div>

        {/* 体积估算提示 */}
        {estimate ? (
          <div
            className={`rounded-xl px-3 py-2 text-[11px] flex items-start gap-2 ${
              estimate.warnLarge
                ? 'bg-amber-50 border border-amber-200 text-amber-900'
                : 'bg-sky-50 border border-sky-200 text-sky-900'
            }`}
          >
            {estimate.warnLarge && <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />}
            <div>
              预计 <b>{estimate.totalTiles.toLocaleString()}</b> 张瓦片（每层 {estimate.tilesPerLayer.toLocaleString()} 张），
              约占用 <b>{formatBytes(estimate.estimatedBytes)}</b>
              {estimate.warnLarge && '，体积较大，建议降低最大级别或缩小选区'}
            </div>
          </div>
        ) : (
          <p className="text-[11px] text-slate-400">
            提示：先点击“地图拉框”或“沿行程生成”即可预览瓦片数量与预计空间占用。
          </p>
        )}

        <div className="flex gap-2">
          <button
            type="button"
            disabled={!pendingBbox || effectiveLayerIds.length === 0}
            onClick={() => void handleStartDownload()}
            className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            开始下载离线包
          </button>
          {pendingBbox && (
            <button
              type="button"
              onClick={() => setPendingBbox(null)}
              className="px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-600"
            >
              清框
            </button>
          )}
        </div>
      </section>

      {/* 已下载 / 进行中离线包列表 */}
      <section className="space-y-2">
        <h3 className="text-xs font-bold text-slate-700">
          离线瓦片包列表 ({offlineRegions.length})
        </h3>

        {offlineRegions.length === 0 ? (
          <p className="text-xs text-slate-400 py-4 text-center">暂无离线包记录</p>
        ) : (
          <div className="space-y-2">
            {offlineRegions.map((r) => {
              const pct =
                r.tileCount > 0
                  ? Math.min(100, Math.round((r.downloadedCount / r.tileCount) * 100))
                  : 0;
              return (
                <div
                  key={r.id}
                  className="rounded-xl border border-slate-200 bg-white p-3 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-800 truncate">{r.name}</p>
                      <p className="text-[11px] text-slate-500">
                        Z{r.minZoom}–Z{r.maxZoom} · {r.downloadedCount}/{r.tileCount} 张 ·{' '}
                        {formatBytes(r.sizeBytes)}
                        {r.failedCount > 0 ? ` · 失败 ${r.failedCount}` : ''}
                      </p>
                    </div>
                    <span
                      className={`text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0 ${
                        r.status === 'completed'
                          ? 'bg-emerald-100 text-emerald-700'
                          : r.status === 'downloading'
                          ? 'bg-sky-100 text-sky-700'
                          : r.status === 'error'
                          ? 'bg-rose-100 text-rose-700'
                          : 'bg-amber-100 text-amber-700'
                      }`}
                    >
                      {r.status === 'completed'
                        ? '已完成'
                        : r.status === 'downloading'
                        ? '下载中'
                        : r.status === 'error'
                        ? '异常'
                        : '已暂停'}
                    </span>
                  </div>

                  <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        r.status === 'completed' ? 'bg-emerald-500' : 'bg-sky-500'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => fitToBbox(r.bboxWgs84)}
                      className="px-2 py-1 rounded-lg text-[11px] text-slate-600 bg-slate-100 hover:bg-slate-200 inline-flex items-center gap-1"
                    >
                      <MapPin className="w-3 h-3" />
                      定位
                    </button>
                    {r.status === 'downloading' ? (
                      <button
                        type="button"
                        onClick={() => pauseOfflineRegion(r.id)}
                        className="px-2 py-1 rounded-lg text-[11px] text-amber-700 bg-amber-50 hover:bg-amber-100 inline-flex items-center gap-1"
                      >
                        <Pause className="w-3 h-3" />
                        暂停
                      </button>
                    ) : r.status !== 'completed' ? (
                      <button
                        type="button"
                        onClick={() => void resumeOfflineRegion(r.id)}
                        className="px-2 py-1 rounded-lg text-[11px] text-sky-700 bg-sky-50 hover:bg-sky-100 inline-flex items-center gap-1"
                      >
                        <Play className="w-3 h-3" />
                        续传
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => void removeOfflineRegion(r.id)}
                      className="px-2 py-1 rounded-lg text-[11px] text-rose-600 bg-rose-50 hover:bg-rose-100 inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3 h-3" />
                      删除
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
