import { useState } from 'react';
import { Eye, EyeOff, Loader2, Plus, Trash2 } from 'lucide-react';
import { parseWmtsCapabilities, type ParsedWmtsLayer } from '../services/wmts';
import { useAppStore } from '../store/useAppStore';
import type { DatumType } from '../types/models';

export function LayerPanel() {
  const layers = useAppStore((s) => s.layers);
  const settings = useAppStore((s) => s.settings);
  const selectBaseLayer = useAppStore((s) => s.selectBaseLayer);
  const toggleOverlayLayer = useAppStore((s) => s.toggleOverlayLayer);
  const setLayerOpacity = useAppStore((s) => s.setLayerOpacity);
  const addCustomLayer = useAppStore((s) => s.addCustomLayer);
  const deleteCustomLayer = useAppStore((s) => s.deleteCustomLayer);
  const activateTiandituDefault = useAppStore((s) => s.activateTiandituDefault);
  const openTab = useAppStore((s) => s.openTab);
  const openConfirm = useAppStore((s) => s.openConfirm);
  const showToast = useAppStore((s) => s.showToast);

  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [role, setRole] = useState<'base' | 'overlay'>('base');
  const [protocol, setProtocol] = useState<'xyz' | 'wmts'>('xyz');
  const [url, setUrl] = useState('');
  const [datum, setDatum] = useState<DatumType>('WGS84');
  const [capUrl, setCapUrl] = useState('');
  const [parsing, setParsing] = useState(false);
  const [parsedLayers, setParsedLayers] = useState<ParsedWmtsLayer[]>([]);

  const baseLayers = layers
    .filter((l) => l.role === 'base')
    .sort((a, b) => Number(b.visible) - Number(a.visible) || Number(b.builtin) - Number(a.builtin));
  const overlayLayers = layers
    .filter((l) => l.role === 'overlay')
    .sort((a, b) => Number(b.builtin) - Number(a.builtin));

  const handleParseCap = async () => {
    if (!capUrl.trim()) return;
    setParsing(true);
    try {
      const list = await parseWmtsCapabilities(capUrl.trim());
      setParsedLayers(list);
      showToast(`解析成功，发现 ${list.length} 个 WMTS 图层`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '解析 Capabilities 失败', 'error');
    } finally {
      setParsing(false);
    }
  };

  const handleAddLayer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) {
      showToast('请输入有效的瓦片 URL 模板', 'error');
      return;
    }
    await addCustomLayer({
      name: name.trim() || '自定义图层',
      role,
      protocol,
      url: url.trim(),
      datum,
      visible: role === 'overlay',
      opacity: role === 'overlay' ? 0.9 : 1,
      tileExt: 'png',
      avgTileKb: role === 'overlay' ? 8 : 20,
      maxZoom: 18,
    });
    setName('');
    setUrl('');
    setParsedLayers([]);
    setShowAdd(false);
  };

  return (
    <div className="h-full overflow-y-auto thin-scroll px-3 py-3 space-y-4">
      {/* 底图单选 */}
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold text-slate-700">底图选择（单选）</h3>
          {!settings.tiandituToken.trim() ? (
            <button
              type="button"
              onClick={() => openTab('settings')}
              className="text-[10px] font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 px-2 py-0.5 rounded"
            >
              填天地图 Token 解锁中文注记
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void activateTiandituDefault()}
              className="text-[10px] font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-2 py-0.5 rounded"
            >
              一键切天地图中文
            </button>
          )}
        </div>
        <div className="space-y-1.5">
          {baseLayers.map((l) => (
            <div
              key={l.id}
              className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 transition ${
                l.visible
                  ? 'border-sky-500 bg-sky-50/70'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <button
                type="button"
                onClick={() => void selectBaseLayer(l.id)}
                className="flex-1 text-left min-w-0"
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`w-3.5 h-3.5 rounded-full border-2 shrink-0 ${
                      l.visible ? 'border-sky-600 bg-sky-600' : 'border-slate-300'
                    }`}
                  />
                  <span className="text-xs font-semibold text-slate-800 truncate">{l.name}</span>
                  <span className="text-[10px] text-slate-400 uppercase shrink-0">
                    {l.protocol} · {l.datum}
                  </span>
                </div>
              </button>
              {!l.builtin && (
                <button
                  type="button"
                  onClick={() =>
                    openConfirm({
                      title: `删除自定义底图「${l.name}」？`,
                      description: l.visible
                        ? '该底图正在显示中，删除后将自动回退至内置默认底图。'
                        : '删除后如需使用需重新添加 URL。',
                      confirmLabel: '确认删除',
                      danger: true,
                      onConfirm: () => deleteCustomLayer(l.id),
                    })
                  }
                  className="text-slate-400 hover:text-rose-600 p-1"
                  title="删除自定义图层"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* 注记叠加层 */}
      <section className="space-y-2">
        <h3 className="text-xs font-bold text-slate-700">注记与叠加层（可多选）</h3>
        <div className="space-y-2">
          {overlayLayers.map((l) => (
            <div
              key={l.id}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => void toggleOverlayLayer(l.id)}
                  className="flex items-center gap-2 flex-1 text-left min-w-0"
                >
                  {l.visible ? (
                    <Eye className="w-4 h-4 text-sky-600 shrink-0" />
                  ) : (
                    <EyeOff className="w-4 h-4 text-slate-400 shrink-0" />
                  )}
                  <span className="text-xs font-medium text-slate-800 truncate">{l.name}</span>
                </button>
                {!l.builtin && (
                  <button
                    type="button"
                    onClick={() =>
                      openConfirm({
                        title: `删除自定义注记「${l.name}」？`,
                        description: '删除后如需使用需重新添加 URL。',
                        confirmLabel: '确认删除',
                        danger: true,
                        onConfirm: () => deleteCustomLayer(l.id),
                      })
                    }
                    className="text-slate-400 hover:text-rose-600 p-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              {l.visible && (
                <div className="flex items-center gap-2 pl-6">
                  <span className="text-[10px] text-slate-500 shrink-0">透明度</span>
                  <input
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={l.opacity}
                    onChange={(e) => void setLayerOpacity(l.id, Number(e.target.value))}
                    className="flex-1 accent-sky-600 h-1"
                  />
                  <span className="text-[10px] text-slate-600 w-8 text-right">
                    {Math.round(l.opacity * 100)}%
                  </span>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* 添加自定义 WMTS / XYZ */}
      <section className="space-y-2 pt-1 border-t border-slate-100">
        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="w-full flex items-center justify-center gap-1.5 py-2 rounded-xl border border-dashed border-slate-300 text-xs font-semibold text-slate-700 hover:border-slate-500 hover:bg-slate-50"
        >
          <Plus className="w-4 h-4" />
          <span>{showAdd ? '收起自定义图层表单' : '添加自定义 XYZ / WMTS 图层'}</span>
        </button>

        {showAdd && (
          <form
            onSubmit={handleAddLayer}
            className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2.5"
          >
            {/* Capabilities 自动解析 */}
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-slate-600">
                可选：粘贴 OGC WMTS Capabilities 地址自动解析
              </label>
              <div className="flex gap-1.5">
                <input
                  type="url"
                  value={capUrl}
                  onChange={(e) => setCapUrl(e.target.value)}
                  placeholder="https://.../wmts?REQUEST=GetCapabilities"
                  className="flex-1 text-xs border border-slate-200 bg-white rounded-lg px-2 py-1.5 outline-none"
                />
                <button
                  type="button"
                  disabled={parsing}
                  onClick={() => void handleParseCap()}
                  className="shrink-0 px-2.5 py-1.5 rounded-lg bg-slate-800 text-white text-xs font-medium disabled:opacity-50"
                >
                  {parsing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : '解析'}
                </button>
              </div>
              {parsedLayers.length > 0 && (
                <div className="max-h-24 overflow-y-auto thin-scroll space-y-1 pt-1">
                  {parsedLayers.map((pl) => (
                    <button
                      key={pl.identifier}
                      type="button"
                      onClick={() => {
                        setName(pl.title);
                        setProtocol('wmts');
                        setUrl(pl.kvpTemplateUrl);
                        if (!pl.compatible3857) {
                          showToast(
                            `警告：矩阵集 ${pl.tileMatrixSet} 非 EPSG:3857，叠加时可能错位或加载失败`,
                            'error'
                          );
                        }
                      }}
                      className="w-full text-left text-[11px] bg-white border border-slate-200 rounded-lg px-2 py-1 hover:border-sky-500"
                    >
                      <b>{pl.title}</b> ({pl.tileMatrixSet})
                      {!pl.compatible3857 && (
                        <span className="ml-1 text-amber-600 font-semibold">[非3857]</span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-[11px] text-slate-600">图层名称</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="如：本地测绘影像"
                  className="w-full text-xs border border-slate-200 bg-white rounded-lg px-2 py-1.5 outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-slate-600">类型 / 基准</label>
                <div className="flex gap-1">
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as 'base' | 'overlay')}
                    className="flex-1 text-xs border border-slate-200 bg-white rounded-lg px-1.5 py-1.5"
                  >
                    <option value="base">底图</option>
                    <option value="overlay">注记</option>
                  </select>
                  <select
                    value={datum}
                    onChange={(e) => setDatum(e.target.value as DatumType)}
                    className="flex-1 text-xs border border-slate-200 bg-white rounded-lg px-1.5 py-1.5"
                  >
                    <option value="WGS84">WGS84</option>
                    <option value="GCJ02">GCJ02</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] text-slate-600">
                瓦片 URL 模板（支持 {'{z}'}/{'{x}'}/{'{y}'} 及 {'{tk}'}）
              </label>
              <input
                type="text"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://example.com/tiles/{z}/{x}/{y}.png"
                className="w-full text-xs border border-slate-200 bg-white rounded-lg px-2 py-1.5 outline-none"
              />
            </div>

            <div className="flex items-center justify-between">
              <select
                value={protocol}
                onChange={(e) => setProtocol(e.target.value as 'xyz' | 'wmts')}
                className="text-xs border border-slate-200 bg-white rounded-lg px-2 py-1"
              >
                <option value="xyz">XYZ</option>
                <option value="wmts">WMTS</option>
              </select>
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold"
              >
                保存图层
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
