import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  BoxSelect,
  Download,
  MapPin,
  Pause,
  Play,
  Route,
  ShieldAlert,
  Trash2,
  Upload,
} from 'lucide-react';
import { computePoisBbox, estimateDownloadStats, formatBytes } from '../geo/tileMath';
import { saveExportFile } from '../storage/blobAdapter';
import {
  exportOfflineRegionArchive,
  importOfflineRegionArchive,
} from '../storage/tileDownloader';
import { useAppStore } from '../store/useAppStore';

const RESTRICTED_MAX_ZOOM = 15;
const RESTRICTED_MAX_TILES = 400;

export function OfflinePanel() {
  const layers = useAppStore((s) => s.layers);
  const pois = useAppStore((s) => s.pois);
  const activeTripId = useAppStore((s) => s.activeTripId);
  const trips = useAppStore((s) => s.trips);
  const settings = useAppStore((s) => s.settings);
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
  const addImportedOfflineRegion = useAppStore((s) => s.addImportedOfflineRegion);
  const openConfirm = useAppStore((s) => s.openConfirm);
  const closePanel = useAppStore((s) => s.closePanel);
  const showToast = useAppStore((s) => s.showToast);

  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [regionName, setRegionName] = useState('');
  const [bufferKm, setBufferKm] = useState(1.5);
  const [minZoom, setMinZoom] = useState(11);
  const [maxZoom, setMaxZoom] = useState(14);
  const [selectedLayerIds, setSelectedLayerIds] = useState<string[]>(() =>
    layers.filter((l) => l.visible).map((l) => l.id)
  );

  const activeTrip = trips.find((t) => t.id === activeTripId);
  const tripPois = pois.filter((p) => p.tripId === activeTripId);

  const effectiveLayerIds = selectedLayerIds.filter((id) => layers.some((l) => l.id === id));
  const selectedLayers = layers.filter((l) => effectiveLayerIds.includes(l.id));
  const hasRestricted = selectedLayers.some((l) => l.downloadPolicy === 'restricted');

  const estimate = useMemo(() => {
    if (!pendingBbox || effectiveLayerIds.length === 0) return null;
    const avgKbs = selectedLayers.map((l) => l.avgTileKb ?? 20);
    return estimateDownloadStats(pendingBbox, minZoom, maxZoom, avgKbs);
  }, [pendingBbox, effectiveLayerIds.length, selectedLayers, minZoom, maxZoom]);

  const exceedsCompliance =
    hasRestricted &&
    (maxZoom > RESTRICTED_MAX_ZOOM || (estimate ? estimate.totalTiles > RESTRICTED_MAX_TILES : false));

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
    if (exceedsCompliance) {
      showToast(
        `OSM/Esri 合规限制：最大层级 ≤ Z${RESTRICTED_MAX_ZOOM} 且单次 ≤ ${RESTRICTED_MAX_TILES} 张瓦片`,
        'error'
      );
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

  const handleExportArchive = async (regionId: string) => {
    const region = offlineRegions.find((r) => r.id === regionId);
    if (!region) return;
    try {
      const { filename, data, tileCount } = await exportOfflineRegionArchive(region, layers, settings);
      const { savedPath } = await saveExportFile(filename, data, 'application/zip', settings, true);
      showToast(`已归档 ${tileCount} 张瓦片至：${savedPath}`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '导出瓦片包失败', 'error');
    }
  };

  const handleImportArchive = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const saved = await importOfflineRegionArchive(bytes, settings);
      addImportedOfflineRegion(saved);
      showToast(`成功导入离线包「${saved.name}」（${saved.downloadedCount} 张瓦片）`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '导入瓦片包失败', 'error');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="h-full overflow-y-auto thin-scroll px-3 py-3 space-y-4">
      {/* 新建离线下载区域 */}
      <section className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold text-slate-800">新建离线瓦片包</h3>
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className="text-[11px] font-medium text-sky-700 hover:underline inline-flex items-center gap-1"
          >
            <Upload className="w-3 h-3" />
            导入归档
          </button>
          <input
            ref={importInputRef}
            type="file"
            accept=".zip"
            onChange={(e) => void handleImportArchive(e)}
            className="hidden"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              const next = !drawBoxMode;
              setDrawBoxMode(next);
              if (next) {
                closePanel();
                showToast('请在地图上按住拖拽框选下载区域', 'info');
              }
            }}
            className={`flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold border transition ${
              drawBoxMode
                ? 'bg-sky-600 text-white border-sky-600'
                : 'bg-white text-slate-700 border-slate-200 hover:border-sky-400'
            }`}
          >
            <BoxSelect className="w-3.5 h-3.5" />
            <span>{drawBoxMode ? '框选中...' : '地图拉框'}</span>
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

        <input
          type="text"
          value={regionName}
          onChange={(e) => setRegionName(e.target.value)}
          placeholder="离线包名称（可选）"
          className="w-full text-xs border border-slate-200 bg-white text-slate-900 placeholder:text-slate-500 rounded-xl px-3 py-1.5 outline-none"
        />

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

        {hasRestricted && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 px-2.5 py-2 text-[10px] text-amber-900 flex items-start gap-1.5">
            <ShieldAlert className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
            <span>
              已选受条款限制源（OSM/Esri），单包限 ≤ Z{RESTRICTED_MAX_ZOOM} 且 ≤ {RESTRICTED_MAX_TILES} 张瓦片。大范围离线建议改用<b>天地图 WMTS</b> 或自有瓦片源。
            </span>
          </div>
        )}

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

        {estimate ? (
          <div
            className={`rounded-xl px-3 py-2 text-[11px] flex items-start gap-2 ${
              exceedsCompliance
                ? 'bg-rose-50 border border-rose-200 text-rose-900'
                : estimate.warnLarge
                ? 'bg-amber-50 border border-amber-200 text-amber-900'
                : 'bg-sky-50 border border-sky-200 text-sky-900'
            }`}
          >
            {(exceedsCompliance || estimate.warnLarge) && (
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <div>
              预计 <b>{estimate.totalTiles.toLocaleString()}</b> 张瓦片（每层{' '}
              {estimate.tilesPerLayer.toLocaleString()} 张），约{' '}
              <b>{formatBytes(estimate.estimatedBytes)}</b>
              {exceedsCompliance && '（超出 OSM/Esri 合规上限，请降低级别或切换天地图）'}
              {!exceedsCompliance && estimate.warnLarge && '（体积较大）'}
            </div>
          </div>
        ) : (
          <p className="text-[11px] text-slate-400">
            离线放大超出已下载级别时，应用会自动用上一级已缓存瓦片平滑顶替（Overzoom），不会出现灰格子。
          </p>
        )}

        <div className="flex gap-2">
          <button
            type="button"
            disabled={!pendingBbox || effectiveLayerIds.length === 0 || exceedsCompliance}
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

                  <div className="flex items-center justify-end gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => fitToBbox(r.bboxWgs84)}
                      className="px-2 py-1 rounded-lg text-[11px] text-slate-600 bg-slate-100 hover:bg-slate-200 inline-flex items-center gap-1"
                    >
                      <MapPin className="w-3 h-3" />
                      定位
                    </button>
                    {r.status === 'completed' && (
                      <button
                        type="button"
                        onClick={() => void handleExportArchive(r.id)}
                        className="px-2 py-1 rounded-lg text-[11px] text-sky-700 bg-sky-50 hover:bg-sky-100 inline-flex items-center gap-1"
                      >
                        <Archive className="w-3 h-3" />
                        归档
                      </button>
                    )}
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
                      onClick={() =>
                        openConfirm({
                          title: `删除离线包「${r.name}」？`,
                          description: `将清理该区域未与其他包共享的离线瓦片（释放约 ${formatBytes(r.sizeBytes)}）。`,
                          confirmLabel: '确认删除',
                          danger: true,
                          onConfirm: () => removeOfflineRegion(r.id),
                        })
                      }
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
