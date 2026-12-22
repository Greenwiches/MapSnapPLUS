import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Cloud,
  CloudOff,
  History,
  Loader2,
  MapPin,
  Search,
  Sparkles,
  Star,
  Trash2,
  Utensils,
  ParkingCircle,
  TrainFront,
  X,
} from 'lucide-react';
import { formatDistance, haversineDistanceM } from '../geo/distance';
import { fetchAmapInputTips, searchAmapAround, searchAmapPoi } from '../services/amap';
import { useAppStore } from '../store/useAppStore';
import type { InputTipCandidate, SearchPoiCandidate } from '../types/models';

const QUICK_CATEGORIES = [
  { keyword: '美食', label: '美食', Icon: Utensils },
  { keyword: '停车场', label: '停车', Icon: ParkingCircle },
  { keyword: '地铁站', label: '地铁站', Icon: TrainFront },
  { keyword: '卫生间', label: '卫生间', Icon: MapPin },
];

export function TopSearchBar() {
  const [query, setQuery] = useState('');
  const [tips, setTips] = useState<InputTipCandidate[]>([]);
  const [results, setResults] = useState<SearchPoiCandidate[]>([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [openDropdown, setOpenDropdown] = useState(false);
  const tipTimerRef = useRef<number | null>(null);
  const tipReqSeqRef = useRef(0);

  const settings = useAppStore((s) => s.settings);
  const isOnline = useAppStore((s) => s.isOnline);
  const pois = useAppStore((s) => s.pois);
  const mapCenterWgs84 = useAppStore((s) => s.mapCenterWgs84);
  const gpsPosition = useAppStore((s) => s.gpsPosition);

  const setNetworkMode = useAppStore((s) => s.setNetworkMode);
  const addSearchHistory = useAppStore((s) => s.addSearchHistory);
  const clearSearchHistory = useAppStore((s) => s.clearSearchHistory);
  const addPoiFromCandidate = useAppStore((s) => s.addPoiFromCandidate);
  const setPreviewCandidate = useAppStore((s) => s.setPreviewCandidate);
  const setSelectedPoiId = useAppStore((s) => s.setSelectedPoiId);
  const flyTo = useAppStore((s) => s.flyTo);
  const openTab = useAppStore((s) => s.openTab);

  // 本地永久收藏即时匹配（断网 100% 可用）
  const localMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return pois
      .filter((p) =>
        `${p.name} ${p.address} ${p.category} ${p.note}`.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [query, pois]);

  // 300ms 防抖输入联想（仅在自动联网且有 Key 时触发，含竞态序号保护）
  useEffect(() => {
    if (tipTimerRef.current) window.clearTimeout(tipTimerRef.current);
    const seq = ++tipReqSeqRef.current;
    const q = query.trim();
    if (!q || settings.networkMode === 'offline' || !isOnline || !settings.amapWebKey.trim()) {
      setTips([]);
      return;
    }
    tipTimerRef.current = window.setTimeout(() => {
      void fetchAmapInputTips(q, settings.amapWebKey, mapCenterWgs84).then((list) => {
        if (tipReqSeqRef.current === seq) {
          setTips(list);
        }
      });
    }, 300);
    return () => {
      if (tipTimerRef.current) window.clearTimeout(tipTimerRef.current);
    };
  }, [query, settings.networkMode, settings.amapWebKey, isOnline, mapCenterWgs84]);

  const runSearch = async (keyword: string) => {
    const q = keyword.trim();
    if (!q) return;
    tipReqSeqRef.current++;
    setQuery(q);
    setOpenDropdown(true);
    void addSearchHistory(q);

    if (settings.networkMode === 'offline') {
      setResults([]);
      setError(
        localMatches.length > 0
          ? null
          : '仅离线模式：未在本地永久收藏中找到匹配地点'
      );
      return;
    }

    setSearching(true);
    setError(null);
    setTips([]);
    try {
      const list = await searchAmapPoi(q, settings.amapWebKey);
      setResults(list);
      if (list.length === 0) {
        setError('高德未找到匹配地点，可换个关键词或长按地图手动扎针');
      }
    } catch (err) {
      setResults([]);
      setError(err instanceof Error ? err.message : '搜索失败');
    } finally {
      setSearching(false);
    }
  };

  const runAroundSearch = async (keyword: string) => {
    setQuery(keyword);
    setOpenDropdown(true);
    setTips([]);
    if (settings.networkMode === 'offline') {
      setError('仅离线模式无法搜索周边，请切回“自动”');
      return;
    }
    setSearching(true);
    setError(null);
    const center = gpsPosition
      ? { lon: gpsPosition.lonWgs84, lat: gpsPosition.latWgs84 }
      : mapCenterWgs84;
    try {
      const list = await searchAmapAround(center, keyword, settings.amapWebKey);
      setResults(list);
      if (list.length === 0) setError(`周边 2 km 未找到「${keyword}」`);
    } catch (err) {
      setResults([]);
      setError(err instanceof Error ? err.message : '周边搜索失败');
    } finally {
      setSearching(false);
    }
  };

  const handleToggleMode = () => {
    void setNetworkMode(settings.networkMode === 'offline' ? 'auto' : 'offline');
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
    setTips([]);
  };

  const handleSelectLocal = (poiId: string, lon: number, lat: number) => {
    setSelectedPoiId(poiId);
    flyTo(lon, lat, Math.max(15, useAppStore.getState().mapZoom));
    setOpenDropdown(false);
  };

  const isOfflineMode = settings.networkMode === 'offline';

  return (
    <div className="relative z-30 w-full">
      <div className="flex items-center gap-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runSearch(query);
          }}
          className="flex-1 flex items-center gap-2 bg-white/95 backdrop-blur-md rounded-2xl shadow-lg border border-slate-200/80 px-3 py-2"
        >
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpenDropdown(true);
            }}
            onFocus={() => setOpenDropdown(true)}
            placeholder={
              isOfflineMode ? '离线搜索我的永久收藏...' : '搜地点 / 我的收藏 / 周边'
            }
            className="flex-1 bg-transparent text-sm text-slate-800 placeholder:text-slate-400 outline-none min-w-0"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                tipReqSeqRef.current++;
                setQuery('');
                setResults([]);
                setTips([]);
                setError(null);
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

        {/* 简化为两档清晰胶囊：自动 / 仅离线 + 在线状态指示灯 */}
        <button
          type="button"
          onClick={handleToggleMode}
          title="切换模式：自动（优先读离线缓存，无网自动降级） / 仅离线"
          className={`shrink-0 flex items-center gap-1.5 px-3 py-2.5 rounded-2xl shadow-lg border text-xs font-semibold transition ${
            isOfflineMode
              ? 'bg-amber-500 text-white border-amber-500'
              : 'bg-white/95 text-slate-800 border-slate-200/80'
          }`}
        >
          {isOfflineMode ? (
            <CloudOff className="w-3.5 h-3.5" />
          ) : (
            <Cloud className="w-3.5 h-3.5 text-emerald-600" />
          )}
          <span>{isOfflineMode ? '仅离线' : '自动'}</span>
          {!isOfflineMode && (
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isOnline ? 'bg-emerald-500' : 'bg-amber-500'
              }`}
              title={isOnline ? '当前网络在线' : '当前设备已断网'}
            />
          )}
        </button>
      </div>

      {openDropdown && (
        <div className="mt-2 bg-white rounded-2xl shadow-xl border border-slate-200 max-h-[62vh] overflow-y-auto thin-scroll">
          <div className="flex items-center justify-between px-3 py-1.5 border-b border-slate-100">
            <span className="text-[11px] font-medium text-slate-400">
              {query.trim() ? '搜索结果' : '快捷周边与历史'}
            </span>
            <button
              type="button"
              onClick={() => setOpenDropdown(false)}
              className="text-slate-400 hover:text-slate-700 text-[11px]"
            >
              收起
            </button>
          </div>

          {/* 空白输入：周边分类芯片 + 搜索历史 */}
          {!query.trim() && (
            <div className="p-3 space-y-3">
              <div className="grid grid-cols-4 gap-1.5">
                {QUICK_CATEGORIES.map(({ keyword, label, Icon }) => (
                  <button
                    key={keyword}
                    type="button"
                    onClick={() => void runAroundSearch(keyword)}
                    className="flex flex-col items-center gap-1 py-2 rounded-xl bg-slate-50 hover:bg-sky-50 border border-slate-200/80 text-slate-700 text-[11px] font-medium"
                  >
                    <Icon className="w-4 h-4 text-sky-600" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>

              {settings.searchHistory.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-slate-500 flex items-center gap-1">
                      <History className="w-3 h-3" />
                      最近搜索
                    </span>
                    <button
                      type="button"
                      onClick={() => void clearSearchHistory()}
                      className="text-[10px] text-slate-400 hover:text-rose-600 inline-flex items-center gap-0.5"
                    >
                      <Trash2 className="w-3 h-3" />
                      清空
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {settings.searchHistory.map((h) => (
                      <button
                        key={h}
                        type="button"
                        onClick={() => void runSearch(h)}
                        className="px-2.5 py-1 rounded-full bg-slate-100 hover:bg-slate-200 text-xs text-slate-700"
                      >
                        {h}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 1) 本地永久收藏命中（始终置顶，断网可用） */}
          {localMatches.length > 0 && (
            <div className="border-b border-slate-100">
              <div className="px-3 py-1 bg-emerald-50/70 text-[10px] font-semibold text-emerald-700">
                我的永久收藏（离线可用 · {localMatches.length}）
              </div>
              {localMatches.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleSelectLocal(p.id, p.lonWgs84, p.latWgs84)}
                  className="w-full px-3 py-2 flex items-center gap-2 hover:bg-slate-50 border-b border-slate-100 last:border-b-0 text-left"
                >
                  <Star className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-semibold text-slate-900 truncate">{p.name}</div>
                    <div className="text-[10px] text-slate-500 truncate">
                      {p.address || p.category}
                    </div>
                  </div>
                  <span className="text-[10px] text-emerald-700 font-medium shrink-0">定位</span>
                </button>
              ))}
            </div>
          )}

          {/* 2) 高德输入联想建议（带精确坐标时零请求直接预览或收藏） */}
          {tips.length > 0 && results.length === 0 && (
            <div className="border-b border-slate-100">
              <div className="px-3 py-1 bg-slate-50 text-[10px] font-medium text-slate-400">
                联想建议
              </div>
              {tips.map((t) => {
                const candidate: SearchPoiCandidate | null =
                  t.location && t.rawGcj02
                    ? {
                        id: t.id,
                        name: t.name,
                        category: '地点',
                        address: `${t.district} ${t.address}`.trim(),
                        cityName: t.district,
                        lonWgs84: t.location.lon,
                        latWgs84: t.location.lat,
                        rawGcj02: t.rawGcj02,
                      }
                    : null;
                return (
                  <div
                    key={t.id}
                    className="px-3 py-2 flex items-center gap-2 hover:bg-slate-50 border-b border-slate-100 last:border-b-0"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        candidate ? handlePreview(candidate) : void runSearch(t.name)
                      }
                      className="flex items-center gap-2 flex-1 min-w-0 text-left"
                    >
                      <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-medium text-slate-800 truncate">{t.name}</div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {t.district} {t.address}
                        </div>
                      </div>
                    </button>
                    {candidate && (
                      <button
                        type="button"
                        onClick={() => void handleSave(candidate)}
                        className="shrink-0 inline-flex items-center gap-0.5 px-2 py-1 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-[10px] font-medium"
                      >
                        <BookmarkPlus className="w-3 h-3" />
                        收藏
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* 错误提示 */}
          {error && (
            <div className="p-3 text-xs text-amber-800 bg-amber-50/70 flex flex-col gap-2">
              <p>{error}</p>
              {!settings.amapWebKey.trim() && !isOfflineMode && (
                <button
                  type="button"
                  onClick={() => {
                    setOpenDropdown(false);
                    openTab('settings');
                  }}
                  className="self-start inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-medium"
                >
                  <Sparkles className="w-3 h-3" />
                  去填写高德 Key
                </button>
              )}
            </div>
          )}

          {/* 3) 高德在线搜索结果 */}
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
                    {c.rating && (
                      <span className="text-[10px] text-amber-600 font-semibold shrink-0">
                        {c.rating}分
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 truncate mt-0.5 pl-5">
                    {c.address || c.category} · {formatDistance(dist)}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => void handleSave(c)}
                  className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-medium transition"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  收藏
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
