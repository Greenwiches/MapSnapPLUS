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
    <div className="h-full overflow-y-auto thin-scroll px-4 py-3.5 space-y-5 bg-[#f6f2e9]">
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-[#1c2420]">底图图幅（单选）</h3>
          {!settings.tiandituToken.trim() ? (
            <button
              type="button"
              onClick={() => openTab('settings')}
              className="atlas-press text-[10px] font-semibold text-[#6d460d] bg-[#b88028]/16 hover:bg-[#b88028]/24 px-2.5 py-0.5 rounded-full"
            >
              填天地图 Token 解锁中文注记
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void activateTiandituDefault()}
              className="atlas-press text-[10px] font-semibold text-[#1e5641] bg-[#1e5641]/14 hover:bg-[#1e5641]/22 px-2.5 py-0.5 rounded-full"
            >
              切天地图中文
            </button>
          )}
        </div>
        <div className="space-y-1.5">
          {baseLayers.map((l) => (
            <div
              key={l.id}
              className={`rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2 transition ${
                l.visible
                  ? 'bg-[#1e5641] text-[#f6f2e9]'
                  : 'bg-[#eae3d2]/75 text-[#1c2420] hover:bg-[#eae3d2]'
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
                      l.visible ? 'border-[#f6f2e9] bg-[#d95d39]' : 'border-[#8c928c]'
                    }`}
                  />
                  <span className="text-[13px] font-semibold truncate">{l.name}</span>
                  <span
                    className={`text-[9.5px] font-instrument uppercase shrink-0 ml-auto ${
                      l.visible ? 'text-[#f6f2e9]/75' : 'text-[#5f6862]'
                    }`}
                  >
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
                  className="opacity-70 hover:opacity-100 p-1"
                  title="删除自定义图层"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="text-xs font-bold text-[#1c2420]">注记叠加层（可多选）</h3>
        <div className="space-y-2">
          {overlayLayers.map((l) => (
            <div key={l.id} className="rounded-2xl bg-[#eae3d2]/75 px-3.5 py-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => void toggleOverlayLayer(l.id)}
                  className="flex items-center gap-2 flex-1 text-left min-w-0"
                >
                  {l.visible ? (
                    <Eye className="w-4 h-4 text-[#1e5641] shrink-0" />
                  ) : (
                    <EyeOff className="w-4 h-4 text-[#7c837c] shrink-0" />
                  )}
                  <span className="text-xs font-semibold text-[#1c2420] truncate">{l.name}</span>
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
                    className="text-[#7c837c] hover:text-[#b43c2a] p-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              {l.visible && (
                <div className="flex items-center gap-2 pl-6">
                  <span className="text-[10px] text-[#5f6862] shrink-0">透明度</span>
                  <input
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={l.opacity}
                    onChange={(e) => void setLayerOpacity(l.id, Number(e.target.value))}
                    className="flex-1 accent-[#1e5641] h-1"
                  />
                  <span className="text-[10px] font-instrument text-[#1c2420] w-8 text-right">
                    {Math.round(l.opacity * 100)}%
                  </span>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-2.5 pt-1">
        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="atlas-press w-full flex items-center justify-center gap-1.5 py-2.5 rounded-2xl border border-dashed border-[#1c2420]/25 text-xs font-semibold text-[#1c2420] hover:bg-[#eae3d2]/60"
        >
          <Plus className="w-4 h-4" />
          <span>{showAdd ? '收起表单' : '挂载自定义 XYZ / WMTS 图源'}</span>
        </button>

        {showAdd && (
          <form
            onSubmit={handleAddLayer}
            className="rounded-[22px] bg-[#eae3d2] p-3.5 space-y-2.5"
          >
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-[#5f6862]">
                可选：OGC WMTS Capabilities 地址自动解析
              </label>
              <div className="flex gap-1.5">
                <input
                  type="url"
                  value={capUrl}
                  onChange={(e) => setCapUrl(e.target.value)}
                  placeholder="https://.../wmts?REQUEST=GetCapabilities"
                  className="flex-1 text-xs bg-[#f6f2e9] text-[#1c2420] rounded-xl px-2.5 py-1.5 outline-none"
                />
                <button
                  type="button"
                  disabled={parsing}
                  onClick={() => void handleParseCap()}
                  className="atlas-press shrink-0 px-3 py-1.5 rounded-xl bg-[#1c2420] text-[#f6f2e9] text-xs font-semibold disabled:opacity-50"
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
                      className="w-full text-left text-[11px] bg-[#f6f2e9] rounded-xl px-2.5 py-1.5 hover:ring-1 hover:ring-[#1e5641]"
                    >
                      <b>{pl.title}</b> ({pl.tileMatrixSet})
                      {!pl.compatible3857 && (
                        <span className="ml-1 text-[#b88028] font-semibold">[非3857]</span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-[11px] text-[#5f6862]">图源名称</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="如：本地测绘影像"
                  className="w-full text-xs bg-[#f6f2e9] text-[#1c2420] rounded-xl px-2.5 py-1.5 outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-[#5f6862]">类型 / 基准</label>
                <div className="flex gap-1">
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as 'base' | 'overlay')}
                    className="flex-1 text-xs bg-[#f6f2e9] text-[#1c2420] rounded-xl px-1.5 py-1.5"
                  >
                    <option value="base">底图</option>
                    <option value="overlay">注记</option>
                  </select>
                  <select
                    value={datum}
                    onChange={(e) => setDatum(e.target.value as DatumType)}
                    className="flex-1 text-xs bg-[#f6f2e9] text-[#1c2420] rounded-xl px-1.5 py-1.5"
                  >
                    <option value="WGS84">WGS84</option>
                    <option value="GCJ02">GCJ02</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] text-[#5f6862]">
                瓦片 URL 模板（支持 {'{z}'}/{'{x}'}/{'{y}'} 及 {'{tk}'}）
              </label>
              <input
                type="text"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://example.com/tiles/{z}/{x}/{y}.png"
                className="w-full text-xs font-instrument bg-[#f6f2e9] text-[#1c2420] rounded-xl px-2.5 py-1.5 outline-none"
              />
            </div>

            <div className="flex items-center justify-between">
              <select
                value={protocol}
                onChange={(e) => setProtocol(e.target.value as 'xyz' | 'wmts')}
                className="text-xs bg-[#f6f2e9] text-[#1c2420] rounded-xl px-2.5 py-1.5"
              >
                <option value="xyz">XYZ</option>
                <option value="wmts">WMTS</option>
              </select>
              <button
                type="submit"
                className="atlas-press px-4 py-1.5 rounded-full bg-[#1e5641] text-[#f6f2e9] text-xs font-semibold"
              >
                保存图源
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
