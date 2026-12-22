import { useState } from 'react';
import {
  BookmarkPlus,
  Cloud,
  CloudOff,
  Loader2,
  MapPin,
  Search,
  Sparkles,
  Wifi,
  X,
} from 'lucide-react';
import { formatDistance, haversineDistanceM } from '../geo/distance';
import { searchAmapPoi } from '../services/amap';
import { useAppStore } from '../store/useAppStore';
import type { NetworkMode, SearchPoiCandidate } from '../types/models';

const MODE_ORDER: NetworkMode[] = ['hybrid', 'offline', 'online'];

export function TopSearchBar() {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchPoiCandidate[]>([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [openDropdown, setOpenDropdown] = useState(false);

  const settings = useAppStore((s) => s.settings);
  const mapCenterWgs84 = useAppStore((s) => s.mapCenterWgs84);
  const setNetworkMode = useAppStore((s) => s.setNetworkMode);
  const addPoiFromCandidate = useAppStore((s) => s.addPoiFromCandidate);
  const setPreviewCandidate = useAppStore((s) => s.setPreviewCandidate);
  const flyTo = useAppStore((s) => s.flyTo);
  const setActiveTab = useAppStore((s) => s.setActiveTab);

  const handleSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const q = query.trim();
    if (!q) return;
    if (settings.networkMode === 'offline') {
      setError('当前为纯离线模式，请点击右侧胶囊切至“混合”或“在线”搜索 POI');
      setOpenDropdown(true);
      return;
    }
    setSearching(true);
    setError(null);
    setOpenDropdown(true);
    try {
      const list = await searchAmapPoi(q, settings.amapWebKey);
      setResults(list);
      if (list.length === 0) {
        setError('未找到匹配的 POI，可尝试更换关键词或长按地图手动扎针');
      }
    } catch (err) {
      setResults([]);
      setError(err instanceof Error ? err.message : '搜索失败');
    } finally {
      setSearching(false);
    }
  };

  const handleCycleMode = () => {
    const idx = MODE_ORDER.indexOf(settings.networkMode);
    const next = MODE_ORDER[(idx + 1) % MODE_ORDER.length];
    void setNetworkMode(next);
  };

  const handlePreview = (c: SearchPoiCandidate) => {
    setPreviewCandidate(c);
    flyTo(c.lonWgs84, c.latWgs84, 16);
    setOpenDropdown(false);
  };

  const handleSave = async (c: SearchPoiCandidate) => {
    await addPoiFromCandidate(c);
    setOpenDropdown(false);
    setQuery('');
    setResults([]);
  };

  const modeMeta =
    settings.networkMode === 'offline'
      ? { label: '离线', cls: 'bg-amber-500 text-white border-amber-500', Icon: CloudOff }
      : settings.networkMode === 'online'
      ? { label: '在线', cls: 'bg-sky-600 text-white border-sky-600', Icon: Wifi }
      : { label: '混合', cls: 'bg-emerald-600 text-white border-emerald-600', Icon: Cloud };

  return (
    <div className="relative z-30 w-full">
      <div className="flex items-center gap-2">
        <form
          onSubmit={handleSearch}
          className="flex-1 flex items-center gap-2 bg-white/95 backdrop-blur-md rounded-2xl shadow-lg border border-slate-200/80 px-3 py-2"
        >
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => {
              if (results.length > 0 || error) setOpenDropdown(true);
            }}
            placeholder="搜索高德 POI（如：星海音乐厅）"
            className="flex-1 bg-transparent text-sm text-slate-800 placeholder:text-slate-400 outline-none min-w-0"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setResults([]);
                setError(null);
                setOpenDropdown(false);
                setPreviewCandidate(null);
              }}
              className="p-0.5 text-slate-400 hover:text-slate-700"
              aria-label="清空搜索"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <button
            type="submit"
            disabled={searching}
            className="shrink-0 bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium px-2.5 py-1.5 rounded-xl transition disabled:opacity-50"
          >
            {searching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : '搜索'}
          </button>
        </form>

        <button
          type="button"
          onClick={handleCycleMode}
          title="切换网络模式：混合 → 纯离线 → 纯在线"
          className={`shrink-0 flex items-center gap-1.5 px-3 py-2.5 rounded-2xl shadow-lg border text-xs font-semibold transition ${modeMeta.cls}`}
        >
          <modeMeta.Icon className="w-3.5 h-3.5" />
          <span>{modeMeta.label}</span>
        </button>
      </div>

      {openDropdown && (
        <div className="mt-2 bg-white/98 backdrop-blur-md rounded-2xl shadow-xl border border-slate-200 max-h-72 overflow-y-auto thin-scroll">
          <div className="flex items-center justify-between px-3 py-2 border-b border-slate-100">
            <span className="text-[11px] font-medium text-slate-500">
              {error ? '提示' : `找到 ${results.length} 个候选地点（点击保存即可永久落图）`}
            </span>
            <button
              type="button"
              onClick={() => setOpenDropdown(false)}
              className="text-slate-400 hover:text-slate-700 text-xs"
            >
              收起
            </button>
          </div>

          {error && (
            <div className="p-3 text-xs text-amber-800 bg-amber-50/70 flex flex-col gap-2">
              <p>{error}</p>
              {!settings.amapWebKey.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    setOpenDropdown(false);
                    setActiveTab('settings');
                  }}
                  className="self-start inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-medium"
                >
                  <Sparkles className="w-3 h-3" />
                  前往设置填写高德 Key
                </button>
              )}
            </div>
          )}

          {results.map((c) => {
            const dist = haversineDistanceM(mapCenterWgs84, {
              lon: c.lonWgs84,
              lat: c.latWgs84,
            });
            return (
              <div
                key={c.id}
                className="flex items-center gap-2 px-3 py-2.5 border-b border-slate-100 last:border-b-0 hover:bg-slate-50"
              >
                <button
                  type="button"
                  onClick={() => handlePreview(c)}
                  className="flex-1 text-left min-w-0"
                >
                  <div className="flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                    <span className="text-sm font-medium text-slate-900 truncate">{c.name}</span>
                  </div>
                  <p className="text-[11px] text-slate-500 truncate mt-0.5 pl-5">
                    {c.address || c.category} · 距视野中心 {formatDistance(dist)}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => void handleSave(c)}
                  className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-medium transition"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  保存
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
