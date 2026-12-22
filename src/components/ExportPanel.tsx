import { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { FileOutput, FolderOpen, Share2 } from 'lucide-react';
import { generateExportArtifact } from '../geo/exporters';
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

export function ExportPanel() {
  const trips = useAppStore((s) => s.trips);
  const activeTripId = useAppStore((s) => s.activeTripId);
  const pois = useAppStore((s) => s.pois);
  const cachedRoutes = useAppStore((s) => s.cachedRoutes);
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const showToast = useAppStore((s) => s.showToast);

  const [scope, setScope] = useState<'active' | 'all'>('active');
  const [format, setFormat] = useState<ExportFormat>('shapefile');
  const [exporting, setExporting] = useState(false);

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

  return (
    <div className="h-full overflow-y-auto thin-scroll px-3 py-3 space-y-4">
      {/* 导出范围 */}
      <section className="space-y-2">
        <h3 className="text-xs font-bold text-slate-700">导出范围（统一输出 WGS-84）</h3>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setScope('active')}
            className={`py-2 px-3 rounded-xl border text-xs font-semibold transition ${
              scope === 'active'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200'
            }`}
          >
            当前行程 ({pois.filter((p) => p.tripId === activeTripId).length})
          </button>
          <button
            type="button"
            onClick={() => setScope('all')}
            className={`py-2 px-3 rounded-xl border text-xs font-semibold transition ${
              scope === 'all'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200'
            }`}
          >
            全部保存点 ({pois.length})
          </button>
        </div>

        <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer pt-1">
          <input
            type="checkbox"
            checked={settings.exportIncludeRoutes}
            onChange={(e) => void updateSettings({ exportIncludeRoutes: e.target.checked })}
            className="accent-sky-600"
          />
          <span>同时导出已缓存的规划路线折线 ({targetRoutes.length} 条)</span>
        </label>
      </section>

      {/* 格式选择 */}
      <section className="space-y-2">
        <h3 className="text-xs font-bold text-slate-700">ArcGIS 兼容格式</h3>
        <div className="space-y-1.5">
          {FORMAT_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setFormat(opt.value)}
              className={`w-full text-left rounded-xl border p-2.5 transition ${
                format === opt.value
                  ? 'border-sky-500 bg-sky-50/70'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="text-xs font-bold text-slate-900">{opt.title}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">{opt.desc}</div>
            </button>
          ))}
        </div>
      </section>

      {/* 当前目标目录 */}
      <section className="rounded-xl bg-slate-50 border border-slate-200 p-3 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[10px] text-slate-400">当前文件存放位置</div>
          <div className="text-xs font-medium text-slate-700 truncate flex items-center gap-1 mt-0.5">
            <FolderOpen className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span className="truncate">{getStorageDisplayLabel(settings)}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setActiveTab('settings')}
          className="shrink-0 text-[11px] font-semibold text-sky-700 hover:underline"
        >
          修改路径
        </button>
      </section>

      {/* 导出按钮 */}
      <div className="flex flex-col gap-2">
        <button
          type="button"
          disabled={exporting || targetPois.length === 0}
          onClick={() => void handleExport(false)}
          className="w-full flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold transition disabled:opacity-45"
        >
          <FileOutput className="w-4 h-4" />
          <span>{exporting ? '正在生成文件...' : `导出 ${targetPois.length} 个点位`}</span>
        </button>
        {Capacitor.isNativePlatform() && (
          <button
            type="button"
            disabled={exporting || targetPois.length === 0}
            onClick={() => void handleExport(true)}
            className="w-full flex items-center justify-center gap-1.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 disabled:opacity-45"
          >
            <Share2 className="w-4 h-4" />
            <span>导出并调用系统分享</span>
          </button>
        )}
      </div>

      <p className="text-[11px] text-slate-400 leading-relaxed">
        字段说明：名称、分类、行程、行程序号、打卡状态（T/F）、打卡时间、地址、现场备注、照片文件名、WGS-84 经纬度及数据来源。
      </p>
    </div>
  );
}
