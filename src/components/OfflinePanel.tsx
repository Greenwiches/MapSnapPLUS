import { useEffect, useMemo, useRef, useState } from 'react';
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
  analyzeRegionCoverage,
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

  const [coverage, setCoverage] = useState<{
    totalTiles: number;
    alreadyPermanentCount: number;
    needDownloadCount: number;
    truncated: boolean;
  } | null>(null);

  useEffect(() => {
    if (!pendingBbox || effectiveLayerIds.length === 0) {
      setCoverage(null);
      return;
    }
    let cancelled = false;
    void analyzeRegionCoverage(
      pendingBbox,
      minZoom,
      maxZoom,
      effectiveLayerIds,
      layers,
      settings
    ).then((res) => {
      if (!cancelled) setCoverage(res);
    });
    return () => {
      cancelled = true;
    };
  }, [pendingBbox, minZoom, maxZoom, effectiveLayerIds.join(','), layers, settings, offlineRegions.length]);

  const exceedsCompliance =
    hasRestricted &&
    (maxZoom > RESTRICTED_MAX_ZOOM ||
      (estimate ? estimate.totalTiles > RESTRICTED_MAX_TILES : false));

  const toggleLayer = (id: string) => {
    setSelectedLayerIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleUseTripBbox = () => {
    const bbox = computePoisBbox(tripPois, bufferKm);
    if (!bbox) {
      showToast('当前行程暂无地点，请先收藏地点或使用地图拉框', 'error');
      return;
    }
    setDrawBoxMode(false);
    setPendingBbox(bbox);
    fitToBbox(bbox);
    if (!regionName) {
      setRegionName(`${activeTrip?.name ?? '行程'}离线包`);
    }
    showToast(`已生成外扩 ${bufferKm} km 的下载范围`, 'success');
  };

  const handleStartDownload = async () => {
    if (!pendingBbox) {
      showToast('请先圈选下载范围', 'error');
      return;
    }
    if (effectiveLayerIds.length === 0) {
      showToast('请至少勾选一个图层', 'error');
      return;
    }
    if (exceedsCompliance) {
      showToast(
        `OSM/Esri 合规上限：≤ Z${RESTRICTED_MAX_ZOOM} 且 ≤ ${RESTRICTED_MAX_TILES} 张`,
        'error'
      );
      return;
    }
    await createAndStartOfflineRegion({
      name: regionName || `${activeTrip?.name ?? '离线地图'} Z${minZoom}-${maxZoom}`,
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
      const { filename, data, tileCount } = await exportOfflineRegionArchive(
        region,
        layers,
        settings
      );
      const { savedPath } = await saveExportFile(filename, data, 'application/zip', settings, true);
      showToast(`已归档 ${tileCount} 张瓦片：${savedPath}`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '导出失败', 'error');
    }
  };

  const handleImportArchive = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const saved = await importOfflineRegionArchive(bytes, settings);
      addImportedOfflineRegion(saved);
      showToast(`导入离线包「${saved.name}」（${saved.downloadedCount} 张）`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '导入失败', 'error');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="h-full overflow-y-auto thin-scroll px-4 py-3.5 space-y-4 bg-[#f6f2e9]">
      <section className="rounded-[24px] bg-[#eae3d2] p-3.5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold text-[#1c2420]">下载新离线地图（终身保留）</h3>
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className="text-[11px] font-semibold text-[#1e5641] hover:underline inline-flex items-center gap-1"
          >
            <Upload className="w-3 h-3" />
            导入离线包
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
                showToast('在图上按住并拖拽圈定离线范围', 'info');
              }
            }}
            className={`atlas-press flex items-center justify-center gap-1.5 py-2 rounded-2xl text-xs font-semibold ${
              drawBoxMode
                ? 'bg-[#b88028] text-[#f6f2e9]'
                : 'bg-[#f6f2e9] text-[#1c2420] hover:bg-white'
            }`}
          >
            <BoxSelect className="w-3.5 h-3.5" />
            <span>{drawBoxMode ? '框选中…' : '地图拉框'}</span>
          </button>
          <button
            type="button"
            onClick={handleUseTripBbox}
            className="atlas-press flex items-center justify-center gap-1.5 py-2 rounded-2xl text-xs font-semibold bg-[#f6f2e9] text-[#1c2420] hover:bg-white"
          >
            <Route className="w-3.5 h-3.5 text-[#d95d39]" />
            <span>按行程生成</span>
          </button>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-[#5f6862]">
          <span className="shrink-0">缓冲外扩</span>
          <input
            type="range"
            min={0.5}
            max={5}
            step={0.5}
            value={bufferKm}
            onChange={(e) => setBufferKm(Number(e.target.value))}
            className="flex-1 accent-[#d95d39]"
          />
          <span className="w-12 text-right font-instrument font-bold text-[#1c2420]">
            {bufferKm} km
          </span>
        </div>

        <input
          type="text"
          value={regionName}
          onChange={(e) => setRegionName(e.target.value)}
          placeholder="离线地图名称（可选）"
          className="w-full text-xs bg-[#f6f2e9] text-[#1c2420] placeholder:text-[#7c837c] rounded-xl px-3 py-2 outline-none"
        />

        <div className="space-y-1.5">
          <span className="text-[11px] font-medium text-[#5f6862]">选择下载图层</span>
          <div className="flex flex-wrap gap-1.5">
            {layers.map((l) => {
              const checked = effectiveLayerIds.includes(l.id);
              return (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => toggleLayer(l.id)}
                  className={`atlas-press px-2.5 py-1 rounded-full text-[11px] font-medium ${
                    checked
                      ? 'bg-[#1e5641] text-[#f6f2e9]'
                      : 'bg-[#f6f2e9] text-[#5f6862] hover:text-[#1c2420]'
                  }`}
                >
                  {l.name}
                </button>
              );
            })}
          </div>
        </div>

        {hasRestricted && (
          <div className="rounded-2xl bg-[#b88028]/14 px-3 py-2 text-[10.5px] text-[#6d460d] flex items-start gap-1.5">
            <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>
              OSM/Esri 受条款限制，单包限 ≤ Z{RESTRICTED_MAX_ZOOM} 且 ≤ {RESTRICTED_MAX_TILES} 张。大范围建议改用<b>天地图 WMTS</b>。
            </span>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 text-[11px]">
          <label className="space-y-1">
            <span className="text-[#5f6862]">
              最小级：<b className="font-instrument text-[#1c2420]">Z{minZoom}</b>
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
              className="w-full accent-[#1e5641]"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[#5f6862]">
              最大级：<b className="font-instrument text-[#1c2420]">Z{maxZoom}</b>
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
              className="w-full accent-[#1e5641]"
            />
          </label>
        </div>

        {estimate ? (
          <div
            className={`rounded-2xl px-3 py-2 text-[11px] flex items-start gap-2 ${
              exceedsCompliance
                ? 'bg-[#b43c2a]/12 text-[#8d2c1e]'
                : estimate.warnLarge
                ? 'bg-[#b88028]/16 text-[#6d460d]'
                : 'bg-[#f6f2e9] text-[#1c2420]'
            }`}
          >
            {(exceedsCompliance || estimate.warnLarge) && (
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <div>
              预计共 <b className="font-instrument">{estimate.totalTiles.toLocaleString()}</b> 张，约{' '}
              <b className="font-instrument">{formatBytes(estimate.estimatedBytes)}</b>
              {exceedsCompliance && '（超出 OSM/Esri 合规上限）'}
              {coverage && coverage.alreadyPermanentCount > 0 && (
                <div className="mt-0.5 text-[10.5px] text-[#1e5641]">
                  其中 <b className="font-instrument">{coverage.alreadyPermanentCount}</b> 张已永久下载将自动跳过
                  {coverage.truncated ? '（仅统计前部分）' : `，本次仅需下载 ${coverage.needDownloadCount} 张`}
                </div>
              )}
            </div>
          </div>
        ) : (
          <p className="text-[11px] text-[#5f6862]">
            离线下载的瓦片独立永久保存，清理浏览缓存不会删除；重复下载重叠区域会自动跳过已有瓦片。
          </p>
        )}

        <div className="flex gap-2">
          <button
            type="button"
            disabled={!pendingBbox || effectiveLayerIds.length === 0 || exceedsCompliance}
            onClick={() => void handleStartDownload()}
            className="atlas-press flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-2xl bg-[#1e5641] hover:bg-[#164232] text-[#f6f2e9] text-xs font-semibold disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            {coverage && !coverage.truncated && coverage.needDownloadCount === 0 && coverage.totalTiles > 0
              ? '该区域已全部下载（跳过重复下载）'
              : '开始永久下载'}
          </button>
          {pendingBbox && (
            <button
              type="button"
              onClick={() => setPendingBbox(null)}
              className="atlas-press px-3 py-2 rounded-2xl bg-[#f6f2e9] text-xs text-[#5f6862] font-medium"
            >
              清框
            </button>
          )}
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="text-xs font-bold text-[#1c2420]">
          已下载离线地图 ({offlineRegions.length})
        </h3>
        {offlineRegions.length === 0 ? (
          <p className="text-xs text-[#5f6862] py-4 text-center">暂无已下载的离线地图</p>
        ) : (
          <div className="space-y-2">
            {offlineRegions.map((r) => {
              const pct =
                r.tileCount > 0
                  ? Math.min(100, Math.round((r.downloadedCount / r.tileCount) * 100))
                  : 0;
              return (
                <div key={r.id} className="rounded-2xl bg-[#eae3d2]/75 p-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#1c2420] truncate">{r.name}</p>
                      <p className="text-[10.5px] font-instrument text-[#5f6862]">
                        Z{r.minZoom}–Z{r.maxZoom} · {r.downloadedCount}/{r.tileCount} ·{' '}
                        {formatBytes(r.sizeBytes)}
                        {(r.skippedCount ?? 0) > 0 ? ` · 跳过 ${r.skippedCount}` : ''}
                      </p>
                    </div>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                        r.status === 'completed'
                          ? 'bg-[#2a7b5c]/16 text-[#1e5641]'
                          : r.status === 'downloading'
                          ? 'bg-[#1e5641]/14 text-[#1e5641]'
                          : r.status === 'error'
                          ? 'bg-[#b43c2a]/15 text-[#b43c2a]'
                          : 'bg-[#b88028]/16 text-[#6d460d]'
                      }`}
                    >
                      {r.status === 'completed'
                        ? '已永久保存'
                        : r.status === 'downloading'
                        ? '下载中'
                        : r.status === 'error'
                        ? '异常'
                        : '已暂停'}
                    </span>
                  </div>

                  <div className="w-full h-1.5 rounded-full bg-[#f6f2e9] overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        r.status === 'completed' ? 'bg-[#2a7b5c]' : 'bg-[#1e5641]'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-end gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => fitToBbox(r.bboxWgs84)}
                      className="atlas-press px-2.5 py-1 rounded-full text-[11px] text-[#1c2420] bg-[#f6f2e9] inline-flex items-center gap-1"
                    >
                      <MapPin className="w-3 h-3" />
                      定位
                    </button>
                    {r.status === 'completed' && (
                      <button
                        type="button"
                        onClick={() => void handleExportArchive(r.id)}
                        className="atlas-press px-2.5 py-1 rounded-full text-[11px] text-[#1e5641] bg-[#1e5641]/12 inline-flex items-center gap-1"
                      >
                        <Archive className="w-3 h-3" />
                        归档
                      </button>
                    )}
                    {r.status === 'downloading' ? (
                      <button
                        type="button"
                        onClick={() => pauseOfflineRegion(r.id)}
                        className="atlas-press px-2.5 py-1 rounded-full text-[11px] text-[#6d460d] bg-[#b88028]/18 inline-flex items-center gap-1"
                      >
                        <Pause className="w-3 h-3" />
                        暂停
                      </button>
                    ) : r.status !== 'completed' ? (
                      <button
                        type="button"
                        onClick={() => void resumeOfflineRegion(r.id)}
                        className="atlas-press px-2.5 py-1 rounded-full text-[11px] text-[#1e5641] bg-[#1e5641]/12 inline-flex items-center gap-1"
                      >
                        <Play className="w-3 h-3" />
                        续传
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() =>
                        openConfirm({
                          title: `移除离线包「${r.name}」？`,
                          description: `将清理未与其他离线区域共享的离线瓦片（约 ${formatBytes(r.sizeBytes)}）。`,
                          confirmLabel: '确认移除',
                          danger: true,
                          onConfirm: () => removeOfflineRegion(r.id),
                        })
                      }
                      className="atlas-press px-2.5 py-1 rounded-full text-[11px] text-[#b43c2a] bg-[#b43c2a]/12 inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3 h-3" />
                      移除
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
