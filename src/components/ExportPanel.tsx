import { useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  ArchiveRestore,
  DatabaseBackup,
  FileInput,
  FileOutput,
  FolderOpen,
  Share2,
} from 'lucide-react';
import { generateExportArtifact } from '../geo/exporters';
import { materializeImportedPois, parseImportedGeoFile } from '../geo/importers';
import { exportFullBackupZip, restoreFullBackupZip } from '../storage/backup';
import { getStorageDisplayLabel, saveExportFile } from '../storage/blobAdapter';
import { useAppStore } from '../store/useAppStore';
import type { ExportFormat } from '../types/models';

const FORMAT_OPTIONS: Array<{ value: ExportFormat; title: string; desc: string }> = [
  {
    value: 'shapefile',
    title: 'Shapefile (.zip)',
    desc: '含 .shp/.shx/.dbf/.prj(WGS-84)/.cpg(UTF-8)，拖入 ArcGIS Pro 零乱码',
  },
  {
    value: 'geojson',
    title: 'GeoJSON (.geojson)',
    desc: '标准 RFC 7946 WGS-84，同时包含点位与路线折线及全量属性',
  },
  {
    value: 'kml',
    title: 'KML (.kml)',
    desc: '适配 ArcGIS Online、Google Earth 等三维/网页地球',
  },
  {
    value: 'csv',
    title: 'CSV (.csv)',
    desc: 'UTF-8 BOM 编码，含 WGS-84 与原始 GCJ-02 坐标，Excel 直接打开',
  },
];

export default function ExportPanel() {
  const trips = useAppStore((s) => s.trips);
  const activeTripId = useAppStore((s) => s.activeTripId);
  const pois = useAppStore((s) => s.pois);
  const cachedRoutes = useAppStore((s) => s.cachedRoutes);
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const addImportedPois = useAppStore((s) => s.addImportedPois);
  const reloadFromDb = useAppStore((s) => s.reloadFromDb);
  const openConfirm = useAppStore((s) => s.openConfirm);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const showToast = useAppStore((s) => s.showToast);

  const [scope, setScope] = useState<'active' | 'all'>('active');
  const [format, setFormat] = useState<ExportFormat>('shapefile');
  const [exporting, setExporting] = useState(false);
  const [assumeGcj02, setAssumeGcj02] = useState(false);

  const geoInputRef = useRef<HTMLInputElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);

  const activeTrip = trips.find((t) => t.id === activeTripId);
  const targetPois = (scope === 'active' ? pois.filter((p) => p.tripId === activeTripId) : pois).sort(
    (a, b) => a.orderIndex - b.orderIndex || a.createdAt - b.createdAt
  );
  const targetRoutes = settings.exportIncludeRoutes
    ? scope === 'active'
      ? cachedRoutes.filter((r) => r.tripId === activeTripId)
      : cachedRoutes
    : [];

  const handleExport = async (shareAfter: boolean) => {
    if (targetPois.length === 0) {
      showToast('没有可导出的目标点，请先保存或载入点位', 'error');
      return;
    }
    setExporting(true);
    try {
      const label = scope === 'active' ? activeTrip?.name ?? '今日出行' : '全部点位';
      const artifact = await generateExportArtifact(format, targetPois, targetRoutes, trips, label);
      const { savedPath } = await saveExportFile(
        artifact.filename,
        artifact.data,
        artifact.mimeType,
        settings,
        shareAfter
      );
      showToast(`已导出至：${savedPath}`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '导出失败', 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleImportGeo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseImportedGeoFile(file.name, text, assumeGcj02);
      if (parsed.pois.length === 0) {
        showToast('文件中未解析到任何有效点要素', 'error');
        return;
      }
      const startOrder = pois.filter((p) => p.tripId === activeTripId).length;
      const newPois = materializeImportedPois(parsed.pois, activeTripId, startOrder);
      await addImportedPois(newPois);
      const warnNote = parsed.warnings.length ? `（${parsed.warnings[0]}）` : '';
      showToast(`已导入 ${newPois.length} 个点位至「${activeTrip?.name ?? '当前行程'}」${warnNote}`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '导入失败', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleFullBackup = async () => {
    try {
      const { filename, data } = await exportFullBackupZip(settings, false);
      const { savedPath } = await saveExportFile(filename, data, 'application/zip', settings, true);
      showToast(`全量备份已保存（已脱敏 API Key）：${savedPath}`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '备份失败', 'error');
    }
  };

  const handleRestoreBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const bytes = new Uint8Array(await file.arrayBuffer());
    e.target.value = '';
    openConfirm({
      title: '恢复全量备份？',
      description: '将使用备份包覆盖并合并当前所有行程、永久 POI、缓存路线与现场照片（已有 API Key 会保留）。',
      confirmLabel: '立即恢复（合并）',
      onConfirm: async () => {
        try {
          const res = await restoreFullBackupZip(bytes, 'merge', settings);
          await reloadFromDb();
          showToast(
            `已恢复 ${res.tripCount} 个行程、${res.poiCount} 个点位、${res.photoCount} 张照片`,
            'success'
          );
        } catch (err) {
          showToast(err instanceof Error ? err.message : '恢复失败', 'error');
        }
      },
    });
  };

  return (
    <div className="h-full overflow-y-auto thin-scroll px-4 py-3.5 space-y-5 bg-[#f6f2e9]">
      {/* 1. 导出至 ArcGIS */}
      <section className="space-y-2.5">
        <h3 className="text-xs font-bold text-[#1c2420]">导出至 ArcGIS（统一 WGS-84）</h3>
        <div className="atlas-segmented grid grid-cols-2 gap-1">
          <button
            type="button"
            onClick={() => setScope('active')}
            className={`atlas-press py-2 px-3 rounded-[13px] text-xs font-semibold ${
              scope === 'active'
                ? 'bg-[#f6f2e9] text-[#1c2420] shadow-sm'
                : 'text-[#5f6862] hover:text-[#1c2420]'
            }`}
          >
            当前行程 ({pois.filter((p) => p.tripId === activeTripId).length})
          </button>
          <button
            type="button"
            onClick={() => setScope('all')}
            className={`atlas-press py-2 px-3 rounded-[13px] text-xs font-semibold ${
              scope === 'all'
                ? 'bg-[#f6f2e9] text-[#1c2420] shadow-sm'
                : 'text-[#5f6862] hover:text-[#1c2420]'
            }`}
          >
            全部收藏 ({pois.length})
          </button>
        </div>

        <label className="flex items-center gap-2 text-xs text-[#1c2420] cursor-pointer px-1">
          <input
            type="checkbox"
            checked={settings.exportIncludeRoutes}
            onChange={(e) => void updateSettings({ exportIncludeRoutes: e.target.checked })}
            className="accent-[#1e5641]"
          />
          <span>
            同时导出缓存路线折线 (
            <span className="font-instrument">{targetRoutes.length}</span> 条)
          </span>
        </label>

        <div className="space-y-1.5">
          {FORMAT_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setFormat(opt.value)}
              className={`atlas-press w-full text-left rounded-2xl p-3 transition ${
                format === opt.value
                  ? 'bg-[#1e5641] text-[#f6f2e9]'
                  : 'bg-[#eae3d2]/75 text-[#1c2420] hover:bg-[#eae3d2]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold">{opt.title}</div>
                <span
                  className={`w-3.5 h-3.5 rounded-full border-2 shrink-0 ${
                    format === opt.value
                      ? 'border-[#f6f2e9] bg-[#d95d39]'
                      : 'border-[#8c928c]'
                  }`}
                />
              </div>
              <div
                className={`text-[11px] mt-1 leading-relaxed ${
                  format === opt.value ? 'text-[#f6f2e9]/80' : 'text-[#5f6862]'
                }`}
              >
                {opt.desc}
              </div>
            </button>
          ))}
        </div>

        <div className="rounded-2xl bg-[#eae3d2]/75 px-3.5 py-2.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[10px] text-[#5f6862] tracking-wide">当前文件存放位置</div>
            <div className="text-xs font-semibold text-[#1c2420] truncate flex items-center gap-1.5 mt-0.5">
              <FolderOpen className="w-3.5 h-3.5 text-[#1e5641] shrink-0" />
              <span className="truncate font-instrument">{getStorageDisplayLabel(settings)}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className="atlas-press shrink-0 text-[11px] font-semibold text-[#1e5641] bg-[#1e5641]/12 hover:bg-[#1e5641]/20 px-2.5 py-1 rounded-full"
          >
            修改路径
          </button>
        </div>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            disabled={exporting || targetPois.length === 0}
            onClick={() => void handleExport(false)}
            className="atlas-press w-full flex items-center justify-center gap-1.5 py-3 rounded-full bg-[#1e5641] hover:bg-[#164232] text-[#f6f2e9] text-xs font-semibold disabled:opacity-45"
          >
            <FileOutput className="w-4 h-4" />
            <span>{exporting ? '正在生成文件...' : `导出 ${targetPois.length} 个点位`}</span>
          </button>
          {Capacitor.isNativePlatform() && (
            <button
              type="button"
              disabled={exporting || targetPois.length === 0}
              onClick={() => void handleExport(true)}
              className="atlas-press w-full flex items-center justify-center gap-1.5 py-2.5 rounded-full bg-[#eae3d2] hover:bg-[#e0d7c3] text-[#1c2420] text-xs font-semibold disabled:opacity-45"
            >
              <Share2 className="w-4 h-4" />
              <span>导出并系统分享</span>
            </button>
          )}
        </div>
      </section>

      {/* 2. 从 ArcGIS / 外部文件反向导入 */}
      <section className="space-y-2.5 pt-4 border-t border-[#1c2420]/10">
        <h3 className="text-xs font-bold text-[#1c2420]">反向导入点位（GeoJSON / KML / CSV）</h3>
        <label className="flex items-center gap-2 text-[11px] text-[#5f6862] cursor-pointer">
          <input
            type="checkbox"
            checked={assumeGcj02}
            onChange={(e) => setAssumeGcj02(e.target.checked)}
            className="accent-[#d95d39]"
          />
          <span>源文件为高德火星坐标 (GCJ-02)，导入时自动纠偏转 WGS-84</span>
        </label>
        <button
          type="button"
          onClick={() => geoInputRef.current?.click()}
          className="atlas-press w-full flex items-center justify-center gap-1.5 py-2.5 rounded-2xl border border-dashed border-[#1c2420]/25 bg-[#eae3d2]/45 hover:bg-[#eae3d2] text-[#1c2420] text-xs font-semibold"
        >
          <FileInput className="w-4 h-4 text-[#d95d39]" />
          选择 GeoJSON / KML / CSV 导入到当前行程
        </button>
        <input
          ref={geoInputRef}
          type="file"
          accept=".geojson,.json,.kml,.csv"
          onChange={(e) => void handleImportGeo(e)}
          className="hidden"
        />
      </section>

      {/* 3. 全量备份与恢复 */}
      <section className="space-y-2.5 pt-4 border-t border-[#1c2420]/10">
        <h3 className="text-xs font-bold text-[#1c2420]">全量数据备份与恢复（防清缓存丢失）</h3>
        <p className="text-[11px] text-[#5f6862] leading-relaxed">
          将所有行程、永久 POI、缓存路线、自定义图层与现场照片打包为{' '}
          <code className="font-instrument text-[#1e5641]">.mapsnap.zip</code>（默认脱敏 API Key）。
        </p>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void handleFullBackup()}
            className="atlas-press flex items-center justify-center gap-1.5 py-2.5 rounded-full bg-[#1c2420] hover:bg-[#2c3832] text-[#f6f2e9] text-xs font-semibold"
          >
            <DatabaseBackup className="w-3.5 h-3.5" />
            <span>全量备份</span>
          </button>
          <button
            type="button"
            onClick={() => backupInputRef.current?.click()}
            className="atlas-press flex items-center justify-center gap-1.5 py-2.5 rounded-full bg-[#eae3d2] hover:bg-[#e0d7c3] text-[#1c2420] text-xs font-semibold"
          >
            <ArchiveRestore className="w-3.5 h-3.5" />
            <span>恢复备份</span>
          </button>
          <input
            ref={backupInputRef}
            type="file"
            accept=".zip"
            onChange={(e) => void handleRestoreBackupFile(e)}
            className="hidden"
          />
        </div>
      </section>
    </div>
  );
}
