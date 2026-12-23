import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Cloud,
  CloudOff,
  History,
  Loader2,
  MapPin,
  ParkingCircle,
  Search,
  Sparkles,
  Star,
  TrainFront,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import { formatDistance, haversineDistanceM } from '../geo/distance';
import { findMatchingSavedPoi } from '../geo/poiMatch';
import { fetchAmapInputTips, searchAmapAround, searchAmapPoi } from '../services/amap';
import { useAppStore } from '../store/useAppStore';
import type { InputTipCandidate, SearchPoiCandidate } from '../types/models';

const QUICK_CATEGORIES = [
  { keyword: '美食', label: '美食', Icon: Utensils },
  { keyword: '停车场', label: '停车场', Icon: ParkingCircle },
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

  const localMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return pois
      .filter((p) =>
        `${p.name} ${p.address} ${p.category} ${p.note}`.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [query, pois]);

  // 若在线搜索结果已匹配到某个本地收藏 POI，从顶部“已收藏”栏去重隐藏，杜绝出现两条同名结果
  const onlineMatchedSavedIds = useMemo(() => {
    const ids = new Set<string>();
    for (const r of results) {
      const m = findMatchingSavedPoi(r, pois);
      if (m) ids.add(m.id);
    }
    return ids;
  }, [results, pois]);

  const dedupedLocalMatches = useMemo(
    () => localMatches.filter((p) => !onlineMatchedSavedIds.has(p.id)),
    [localMatches, onlineMatchedSavedIds]
  );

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
      setError(localMatches.length > 0 ? null : '仅离线模式：已收藏地点中未找到匹配项');
      return;
    }

    setSearching(true);
    setError(null);
    setTips([]);
    try {
      const list = await searchAmapPoi(q, settings.amapWebKey);
      setResults(list);
      if (list.length === 0) {
        setError('未搜索到相关地点，可更换关键词或长按地图添加标点');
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
      setError('仅离线模式无法搜索周边，请切换至“自动”');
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
      if (list.length === 0) setError(`周边 2 km 内未找到「${keyword}」`);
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
    const matched = findMatchingSavedPoi(c, pois);
    if (matched) {
      setSelectedPoiId(matched.id);
      flyTo(matched.lonWgs84, matched.latWgs84, Math.max(15, useAppStore.getState().mapZoom));
    } else {
      setPreviewCandidate(c);
      flyTo(c.lonWgs84, c.latWgs84, 16);
    }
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
          className="flex-1 flex items-center gap-2 atlas-glass rounded-full pl-3.5 pr-1.5 py-1.5"
        >
          <Search className="w-4 h-4 text-[#5f6862] shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpenDropdown(true);
            }}
            onFocus={() => setOpenDropdown(true)}
            placeholder={isOfflineMode ? '离线搜索已收藏地点…' : '搜索地点、美食或已收藏'}
            className="flex-1 bg-transparent text-[13.5px] text-[#1c2420] placeholder:text-[#7c837c] outline-none min-w-0"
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
              className="atlas-press p-1 rounded-full text-[#7c837c] hover:text-[#1c2420]"
              aria-label="清空搜索"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="submit"
            disabled={searching}
            className="atlas-press shrink-0 bg-[#1e5641] hover:bg-[#164232] text-[#f6f2e9] text-xs font-semibold px-3.5 py-1.5 rounded-full disabled:opacity-50"
          >
            {searching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : '搜索'}
          </button>
        </form>

        <button
          type="button"
          onClick={handleToggleMode}
          title="切换模式：自动（优先读本地离线地图） / 仅离线"
          className={`atlas-press shrink-0 flex items-center gap-1.5 px-3.5 py-2.5 rounded-full text-xs font-semibold shadow-md border ${
            isOfflineMode
              ? 'bg-[#b88028] text-[#f6f2e9] border-[#b88028]'
              : 'atlas-glass text-[#1c2420]'
          }`}
        >
          {isOfflineMode ? (
            <CloudOff className="w-3.5 h-3.5" />
          ) : (
            <Cloud className="w-3.5 h-3.5 text-[#1e5641]" />
          )}
          <span>{isOfflineMode ? '离线' : '自动'}</span>
          {!isOfflineMode && (
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isOnline ? 'bg-[#2a7b5c]' : 'bg-[#d95d39]'
              }`}
              title={isOnline ? '当前在线' : '设备已断网'}
            />
          )}
        </button>
      </div>

      {openDropdown && (
        <div className="mt-2.5 atlas-surface rounded-[24px] max-h-[62vh] overflow-y-auto thin-scroll">
          <div className="flex items-center justify-between px-4 py-2 border-b border-[#1c2420]/8">
            <span className="text-[11px] font-medium text-[#5f6862]">
              {query.trim() ? '搜索结果' : '周边快捷搜索与历史'}
            </span>
            <button
              type="button"
              onClick={() => setOpenDropdown(false)}
              className="text-[#5f6862] hover:text-[#1c2420] text-[11px] font-medium"
            >
              收起
            </button>
          </div>

          {!query.trim() && (
            <div className="p-3.5 space-y-3.5">
              <div className="grid grid-cols-4 gap-2">
                {QUICK_CATEGORIES.map(({ keyword, label, Icon }) => (
                  <button
                    key={keyword}
                    type="button"
                    onClick={() => void runAroundSearch(keyword)}
                    className="atlas-press flex flex-col items-center gap-1 py-2.5 rounded-2xl bg-[#eae3d2] hover:bg-[#e0d7c3] text-[#1c2420] text-[11px] font-semibold"
                  >
                    <Icon className="w-4 h-4 text-[#1e5641]" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>

              {settings.searchHistory.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-[#5f6862] flex items-center gap-1">
                      <History className="w-3 h-3" />
                      搜索历史
                    </span>
                    <button
                      type="button"
                      onClick={() => void clearSearchHistory()}
                      className="text-[10px] text-[#5f6862] hover:text-[#d95d39] inline-flex items-center gap-0.5"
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
                        className="atlas-press px-3 py-1 rounded-full bg-[#eae3d2] hover:bg-[#e0d7c3] text-xs text-[#1c2420]"
                      >
                        {h}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {dedupedLocalMatches.length > 0 && (
            <div className="border-b border-[#1c2420]/8">
              <div className="px-4 py-1.5 bg-[#1e5641]/10 text-[10.5px] font-semibold text-[#1e5641]">
                已收藏地点（离线可用 · {dedupedLocalMatches.length}）
              </div>
              {dedupedLocalMatches.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleSelectLocal(p.id, p.lonWgs84, p.latWgs84)}
                  className="w-full px-4 py-2.5 flex items-center gap-2.5 hover:bg-[#eae3d2]/60 border-b border-[#1c2420]/6 last:border-b-0 text-left"
                >
                  <Star className="w-3.5 h-3.5 text-[#d95d39] fill-[#d95d39] shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="text-[13px] font-bold font-editorial text-[#1c2420] truncate">
                      {p.name}
                    </div>
                    <div className="text-[10.5px] text-[#5f6862] truncate">
                      {p.address || p.category}
                    </div>
                  </div>
                  <span className="text-[10.5px] text-[#1e5641] font-semibold shrink-0">查看</span>
                </button>
              ))}
            </div>
          )}

          {tips.length > 0 && results.length === 0 && (
            <div className="border-b border-[#1c2420]/8">
              <div className="px-4 py-1 bg-[#eae3d2]/60 text-[10.5px] font-medium text-[#5f6862]">
                输入联想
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
                const matched = candidate ? findMatchingSavedPoi(candidate, pois) : undefined;
                return (
                  <div
                    key={t.id}
                    className="px-4 py-2.5 flex items-center gap-2 hover:bg-[#eae3d2]/55 border-b border-[#1c2420]/6 last:border-b-0"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        matched
                          ? handleSelectLocal(matched.id, matched.lonWgs84, matched.latWgs84)
                          : candidate
                          ? handlePreview(candidate)
                          : void runSearch(t.name)
                      }
                      className="flex items-center gap-2 flex-1 min-w-0 text-left"
                    >
                      <Search className="w-3.5 h-3.5 text-[#5f6862] shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-[#1c2420] truncate">{t.name}</div>
                        <div className="text-[10px] text-[#5f6862] truncate">
                          {t.district} {t.address}
                        </div>
                      </div>
                    </button>
                    {candidate &&
                      (matched ? (
                        <button
                          type="button"
                          onClick={() =>
                            handleSelectLocal(matched.id, matched.lonWgs84, matched.latWgs84)
                          }
                          className="atlas-press shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#2a7b5c]/15 text-[#1e5641] text-[11px] font-semibold"
                        >
                          <Check className="w-3 h-3" />
                          已收藏
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleSave(candidate)}
                          className="atlas-press shrink-0 inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#d95d39] hover:bg-[#be4b2a] text-[#f6f2e9] text-[11px] font-semibold"
                        >
                          <Star className="w-3 h-3 fill-[#f6f2e9]" />
                          收藏
                        </button>
                      ))}
                  </div>
                );
              })}
            </div>
          )}

          {error && (
            <div className="p-3.5 text-xs text-[#7c4d10] bg-[#b88028]/12 flex flex-col gap-2">
              <p>{error}</p>
              {!settings.amapWebKey.trim() && !isOfflineMode && (
                <button
                  type="button"
                  onClick={() => {
                    setOpenDropdown(false);
                    openTab('settings');
                  }}
                  className="atlas-press self-start inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#1e5641] text-[#f6f2e9] text-[11px] font-semibold"
                >
                  <Sparkles className="w-3 h-3" />
                  前往填写高德 Key
                </button>
              )}
            </div>
          )}

          {results.map((c) => {
            const matched = findMatchingSavedPoi(c, pois);
            const dist = haversineDistanceM(mapCenterWgs84, {
              lon: c.lonWgs84,
              lat: c.latWgs84,
            });
            return (
              <div
                key={c.id}
                className="flex items-center gap-2.5 px-4 py-2.5 border-b border-[#1c2420]/6 last:border-b-0 hover:bg-[#eae3d2]/55"
              >
                <button
                  type="button"
                  onClick={() => handlePreview(c)}
                  className="flex-1 text-left min-w-0"
                >
                  <div className="flex items-center gap-1.5">
                    <MapPin
                      className={`w-3.5 h-3.5 shrink-0 ${
                        matched ? 'text-[#d95d39]' : 'text-[#1e5641]'
                      }`}
                    />
                    <span className="text-[13.5px] font-bold font-editorial text-[#1c2420] truncate">
                      {c.name}
                    </span>
                    {c.rating && (
                      <span className="text-[10px] text-[#b88028] font-instrument font-bold shrink-0">
                        {c.rating}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[#5f6862] truncate mt-0.5 pl-5">
                    {c.address || c.category} ·{' '}
                    <span className="font-instrument">{formatDistance(dist)}</span>
                  </p>
                </button>
                {matched ? (
                  <button
                    type="button"
                    onClick={() =>
                      handleSelectLocal(matched.id, matched.lonWgs84, matched.latWgs84)
                    }
                    className="atlas-press shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#2a7b5c]/15 text-[#1e5641] text-[11px] font-semibold"
                  >
                    <Check className="w-3.5 h-3.5" />
                    已收藏
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleSave(c)}
                    className="atlas-press shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#d95d39] hover:bg-[#be4b2a] text-[#f6f2e9] text-[11px] font-semibold"
                  >
                    <Star className="w-3.5 h-3.5 fill-[#f6f2e9]" />
                    收藏
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
