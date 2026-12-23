import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Bike,
  Bus,
  Car,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Footprints,
  Loader2,
  LocateFixed,
  MapPin,
  Navigation,
  Search,
  X,
} from 'lucide-react';
import { formatDistance, formatDuration } from '../geo/distance';
import { searchAmapPoi } from '../services/amap';
import { getActiveTripPoisSorted, useAppStore } from '../store/useAppStore';
import type { RouteEndpoint, RouteMode, SearchPoiCandidate } from '../types/models';
import { DraggableSheet } from './DraggableSheet';

const MODES: Array<{ value: RouteMode; label: string; Icon: typeof Footprints }> = [
  { value: 'driving', label: '驾车', Icon: Car },
  { value: 'transit', label: '公交', Icon: Bus },
  { value: 'walking', label: '步行', Icon: Footprints },
  { value: 'bicycling', label: '骑行', Icon: Bike },
];

export function RoutePreviewCard() {
  const preview = useAppStore((s) => s.singleRoutePreview);
  const pois = useAppStore((s) => s.pois);
  const activeTripId = useAppStore((s) => s.activeTripId);
  const gpsPosition = useAppStore((s) => s.gpsPosition);
  const settings = useAppStore((s) => s.settings);
  const switchSingleRouteMode = useAppStore((s) => s.switchSingleRouteMode);
  const selectSingleRouteOption = useAppStore((s) => s.selectSingleRouteOption);
  const updatePreviewOrigin = useAppStore((s) => s.updatePreviewOrigin);
  const updatePreviewDestination = useAppStore((s) => s.updatePreviewDestination);
  const swapPreviewEndpoints = useAppStore((s) => s.swapPreviewEndpoints);
  const setPickRoutePointMode = useAppStore((s) => s.setPickRoutePointMode);
  const startNavigationFromPreview = useAppStore((s) => s.startNavigationFromPreview);
  const startNavigationForActiveTrip = useAppStore((s) => s.startNavigationForActiveTrip);
  const closeSingleRoutePreview = useAppStore((s) => s.closeSingleRoutePreview);
  const flyTo = useAppStore((s) => s.flyTo);
  const openTab = useAppStore((s) => s.openTab);
  const showToast = useAppStore((s) => s.showToast);

  const [editing, setEditing] = useState<null | 'origin' | 'destination'>(null);
  const [searchText, setSearchText] = useState('');
  const [searchResults, setSearchResults] = useState<SearchPoiCandidate[]>([]);
  const [searching, setSearching] = useState(false);
  const [showSteps, setShowSteps] = useState(true);
  const [sheetCollapsed, setSheetCollapsed] = useState(false);

  useEffect(() => {
    setSheetCollapsed(false);
  }, [preview?.destPoiId, preview?.sourceKind]);

  const tripPois = useMemo(
    () => getActiveTripPoisSorted(pois, activeTripId),
    [pois, activeTripId]
  );

  if (!preview) return null;

  const isTripView = preview.sourceKind === 'trip_view';
  const selectedOpt =
    preview.options.find((o) => o.id === preview.selectedOptionId) ?? preview.options[0];
  const allSteps =
    selectedOpt?.segments.flatMap((seg, sIdx) =>
      seg.steps.map((st, idx) => ({ ...st, key: `${sIdx}_${idx}` }))
    ) ?? [];

  const destIdx = tripPois.findIndex((p) => p.id === preview.destination.id);
  const prevTripPoi = destIdx > 0 ? tripPois[destIdx - 1] : undefined;

  const applyEndpoint = async (ep: RouteEndpoint) => {
    const slot = editing;
    setEditing(null);
    setSearchText('');
    setSearchResults([]);
    if (slot === 'origin') {
      await updatePreviewOrigin(ep);
    } else if (slot === 'destination') {
      await updatePreviewDestination(ep);
    }
  };

  const handleSearchEndpoint = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchText.trim();
    if (!q) return;
    setSearching(true);
    try {
      const list = await searchAmapPoi(q, settings.amapWebKey, { pageSize: 8 });
      setSearchResults(list);
      if (list.length === 0) showToast('未找到匹配地点', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '搜索失败', 'error');
    } finally {
      setSearching(false);
    }
  };

  const handleStartNavigation = () => {
    if (isTripView) {
      closeSingleRoutePreview();
      startNavigationForActiveTrip();
      return;
    }
    startNavigationFromPreview();
  };

  return (
    <DraggableSheet
      collapsed={sheetCollapsed}
      onCollapsedChange={setSheetCollapsed}
      className="fixed z-40 bottom-3.5 left-3.5 right-3.5 md:left-1/2 md:-translate-x-1/2 md:w-[464px] max-h-[calc(100dvh-96px)] flex flex-col safe-bottom"
      peekContent={
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="min-w-0">
            <div className="text-xs font-bold font-instrument text-[#1c2420] truncate">
              {selectedOpt
                ? `${formatDuration(selectedOpt.durationS)} · ${formatDistance(selectedOpt.distanceM)}`
                : isTripView
                ? preview.destName
                : `前往 ${preview.destination.name}`}
            </div>
            {(selectedOpt?.viaSummary || selectedOpt?.transitSummary) && (
              <div className="text-[10px] text-[#5f6862] truncate">
                {selectedOpt.viaSummary || selectedOpt.transitSummary}
              </div>
            )}
          </div>
          {selectedOpt && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleStartNavigation();
              }}
              className="atlas-press shrink-0 px-3 py-1.5 rounded-full bg-[#d95d39] text-[#f6f2e9] text-[11px] font-bold inline-flex items-center gap-1"
            >
              <Navigation className="w-3 h-3" />
              出发
            </button>
          )}
        </div>
      }
      header={
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[10px] font-medium text-[#b88028]">
              {isTripView ? '行程路线详情 · 点击地图或下方卡片切换方案' : '路线规划 · 可修改起点和终点'}
            </p>
            <h3 className="text-[15.5px] font-bold font-editorial text-[#1c2420] truncate">
              {isTripView ? preview.destName : `前往 ${preview.destination.name}`}
            </h3>
          </div>
          <button
            type="button"
            onClick={closeSingleRoutePreview}
            aria-label="关闭路线详情"
            className="atlas-press w-8 h-8 rounded-full bg-[#eae3d2] hover:bg-[#e0d7c3] text-[#1c2420] flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      }
    >
      <div className="p-4 space-y-3">
        {/* 起终点编辑栏 */}
        {!isTripView && (
          <div className="rounded-2xl bg-[#eae3d2]/85 p-2 flex items-center gap-2">
            <div className="flex-1 min-w-0 space-y-1.5">
              <button
                type="button"
                onClick={() => setEditing(editing === 'origin' ? null : 'origin')}
                className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-left text-xs transition ${
                  editing === 'origin' ? 'bg-[#f6f2e9] ring-1.5 ring-[#1e5641]' : 'bg-[#f6f2e9]/75 hover:bg-[#f6f2e9]'
                }`}
              >
                <span className="w-2.5 h-2.5 rounded-full bg-[#1e5641] shrink-0" />
                <span className="text-[#5f6862] shrink-0">起点</span>
                <span className="font-semibold text-[#1c2420] truncate flex-1">
                  {preview.origin.name}
                </span>
                <span className="text-[10px] text-[#1e5641] shrink-0">修改</span>
              </button>
              <button
                type="button"
                onClick={() => setEditing(editing === 'destination' ? null : 'destination')}
                className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-left text-xs transition ${
                  editing === 'destination' ? 'bg-[#f6f2e9] ring-1.5 ring-[#d95d39]' : 'bg-[#f6f2e9]/75 hover:bg-[#f6f2e9]'
                }`}
              >
                <span className="w-2.5 h-2.5 rounded-full bg-[#d95d39] shrink-0" />
                <span className="text-[#5f6862] shrink-0">终点</span>
                <span className="font-semibold text-[#1c2420] truncate flex-1">
                  {preview.destination.name}
                </span>
                <span className="text-[10px] text-[#d95d39] shrink-0">修改</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => void swapPreviewEndpoints()}
              title="互换起点与终点"
              className="atlas-press w-9 h-9 rounded-full bg-[#f6f2e9] hover:bg-white text-[#1c2420] flex items-center justify-center shrink-0 shadow-sm"
            >
              <ArrowUpDown className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* 起终点快捷选择抽屉 */}
        {editing && (
          <div className="rounded-2xl bg-[#eae3d2] p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-[#1c2420]">
                选择{editing === 'origin' ? '起点' : '终点'}
              </span>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="text-[11px] text-[#5f6862] hover:text-[#1c2420]"
              >
                收起
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {gpsPosition && (
                <button
                  type="button"
                  onClick={() =>
                    void applyEndpoint({
                      id: '__gps_origin__',
                      name: gpsPosition.isCached ? '上次保存位置' : '当前位置',
                      coord: { lon: gpsPosition.lonWgs84, lat: gpsPosition.latWgs84 },
                      kind: gpsPosition.isCached ? 'last_known_gps' : 'gps',
                    })
                  }
                  className="atlas-press inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-[#1e5641] text-[#f6f2e9] text-[11px] font-semibold"
                >
                  <LocateFixed className="w-3 h-3" />
                  {gpsPosition.isCached ? '上次位置' : '当前位置'}
                </button>
              )}
              {editing === 'origin' && prevTripPoi && (
                <button
                  type="button"
                  onClick={() =>
                    void applyEndpoint({
                      id: prevTripPoi.id,
                      name: prevTripPoi.name,
                      coord: { lon: prevTripPoi.lonWgs84, lat: prevTripPoi.latWgs84 },
                      kind: 'previous_poi',
                    })
                  }
                  className="atlas-press inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-[#f6f2e9] text-[#1c2420] text-[11px] font-semibold"
                >
                  上一站：{prevTripPoi.name}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const targetSlot = editing;
                  setEditing(null);
                  setPickRoutePointMode(targetSlot);
                  showToast(
                    `请在地图上点击选择${targetSlot === 'origin' ? '起点' : '终点'}`,
                    'info'
                  );
                }}
                className="atlas-press inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-[#b88028]/18 text-[#6d460d] text-[11px] font-semibold"
              >
                <Crosshair className="w-3 h-3" />
                地图选点
              </button>
            </div>

            <form onSubmit={handleSearchEndpoint} className="flex gap-1.5">
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="搜索地点设为起/终点"
                className="flex-1 text-xs bg-[#f6f2e9] text-[#1c2420] rounded-xl px-3 py-1.5 outline-none"
              />
              <button
                type="submit"
                disabled={searching}
                className="atlas-press px-3 py-1.5 rounded-xl bg-[#1c2420] text-[#f6f2e9] text-xs font-semibold inline-flex items-center gap-1"
              >
                {searching ? <Loader2 className="w-3 h-3 animate-spin" /> : <Search className="w-3 h-3" />}
                搜索
              </button>
            </form>

            {searchResults.length > 0 && (
              <div className="max-h-28 overflow-y-auto thin-scroll space-y-1">
                {searchResults.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() =>
                      void applyEndpoint({
                        id: c.id,
                        name: c.name,
                        coord: { lon: c.lonWgs84, lat: c.latWgs84 },
                        kind: 'search',
                      })
                    }
                    className="w-full text-left px-2.5 py-1.5 rounded-xl bg-[#f6f2e9] hover:ring-1 hover:ring-[#1e5641] text-[11px] flex items-center gap-1.5"
                  >
                    <MapPin className="w-3 h-3 text-[#1e5641] shrink-0" />
                    <span className="font-semibold text-[#1c2420] truncate">{c.name}</span>
                  </button>
                ))}
              </div>
            )}

            {pois.length > 0 && (
              <div className="max-h-28 overflow-y-auto thin-scroll flex flex-wrap gap-1">
                {pois.slice(0, 12).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() =>
                      void applyEndpoint({
                        id: p.id,
                        name: p.name,
                        coord: { lon: p.lonWgs84, lat: p.latWgs84 },
                        kind: 'poi',
                      })
                    }
                    className="atlas-press px-2.5 py-1 rounded-full bg-[#f6f2e9] text-[11px] text-[#1c2420] hover:bg-white max-w-[160px] truncate"
                  >
                    {p.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 出行方式分段选择器 */}
        <div className="atlas-segmented grid grid-cols-4 gap-1">
          {MODES.map(({ value, label, Icon }) => {
            const active = preview.mode === value;
            return (
              <button
                key={value}
                type="button"
                onClick={() => void switchSingleRouteMode(value)}
                className={`atlas-press py-1.5 rounded-[13px] text-[11px] font-semibold flex items-center justify-center gap-1 ${
                  active
                    ? 'bg-[#f6f2e9] text-[#1e5641] shadow-sm'
                    : 'text-[#5f6862] hover:text-[#1c2420]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {preview.loading && (
          <div className="py-5 flex items-center justify-center gap-2 text-xs text-[#5f6862]">
            <Loader2 className="w-4 h-4 animate-spin text-[#1e5641]" />
            <span>正在规划多条可选路线…</span>
          </div>
        )}

        {preview.error && (
          <div className="rounded-2xl bg-[#b88028]/14 p-3 text-xs text-[#6d460d] flex items-center justify-between gap-2">
            <span>{preview.error}</span>
            {preview.error.includes('Key') && (
              <button
                type="button"
                onClick={() => {
                  closeSingleRoutePreview();
                  openTab('settings');
                }}
                className="atlas-press shrink-0 px-3 py-1.5 rounded-full bg-[#1e5641] text-[#f6f2e9] text-[11px] font-semibold"
              >
                去填写
              </button>
            )}
          </div>
        )}

        {!preview.loading && preview.options.length > 0 && (
          <>
            {/* 多方案对比卡片 */}
            <div
              className={`grid gap-2 ${
                preview.options.length === 1
                  ? 'grid-cols-1'
                  : preview.options.length === 2
                  ? 'grid-cols-2'
                  : 'grid-cols-3'
              }`}
            >
              {preview.options.map((opt, idx) => {
                const selected = opt.id === preview.selectedOptionId;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => selectSingleRouteOption(opt.id)}
                    className={`atlas-press text-left rounded-2xl p-2.5 border transition min-w-0 ${
                      selected
                        ? 'bg-[#1e5641] text-[#f6f2e9] border-[#1e5641] shadow-sm'
                        : 'bg-[#eae3d2] text-[#1c2420] border-transparent hover:bg-[#e0d7c3]'
                    }`}
                  >
                    <div className="text-[10px] font-semibold opacity-85 truncate">
                      {opt.label || `方案 ${idx + 1}`}
                    </div>
                    <div className="text-sm font-bold font-instrument mt-0.5 truncate">
                      {formatDuration(opt.durationS)}
                    </div>
                    <p className="text-[10px] font-instrument opacity-80 mt-0.5 truncate">
                      {formatDistance(opt.distanceM)}
                      {opt.costYuan !== undefined ? ` · ¥${opt.costYuan}` : ''}
                      {opt.walkingDistanceM !== undefined && opt.walkingDistanceM > 0
                        ? ` · 步行${formatDistance(opt.walkingDistanceM)}`
                        : ''}
                    </p>
                    {(opt.viaSummary || opt.transitSummary) && (
                      <div className="text-[9.5px] opacity-75 truncate mt-0.5">
                        {opt.viaSummary || opt.transitSummary}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            {/* 具体分步路线说明（默认展开，含起终点节点、主要道路、距离与耗时） */}
            <div className="rounded-2xl bg-[#eae3d2]/75 px-3.5 py-2.5 space-y-1.5">
              <button
                type="button"
                onClick={() => setShowSteps((v) => !v)}
                className="w-full flex items-center justify-between text-xs font-semibold text-[#1c2420]"
              >
                <span>
                  具体路线步骤（共 <span className="font-instrument">{allSteps.length}</span> 步，点击定位）
                </span>
                {showSteps ? (
                  <ChevronUp className="w-4 h-4 text-[#5f6862]" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-[#5f6862]" />
                )}
              </button>
              {showSteps && (
                <div className="max-h-52 overflow-y-auto thin-scroll space-y-1.5 pt-1.5 border-t border-[#1c2420]/8">
                  <div className="flex items-center gap-2 text-[11px] font-semibold text-[#1e5641] px-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#1e5641] shrink-0" />
                    <span className="truncate">起点：{preview.origin.name}</span>
                  </div>

                  {allSteps.length === 0 ? (
                    <p className="text-[11px] text-[#5f6862] px-1.5 py-1">
                      当前路线距离较近或无细分转向步骤，沿地图高亮路线直达即可。
                    </p>
                  ) : (
                    <ol className="space-y-1">
                      {allSteps.map((st, idx) => (
                        <li key={st.key}>
                          <button
                            type="button"
                            onClick={() => {
                              if (st.endCoordWgs84) {
                                flyTo(st.endCoordWgs84[0], st.endCoordWgs84[1], 16);
                              }
                            }}
                            className="w-full text-left flex items-start gap-2 text-[11px] text-[#1c2420] hover:bg-[#f6f2e9]/75 rounded-lg px-1.5 py-1"
                          >
                            <span className="w-4 h-4 rounded-full bg-[#1e5641]/14 text-[#1e5641] font-instrument text-[9.5px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                              {idx + 1}
                            </span>
                            <span className="flex-1 leading-snug">
                              {st.instruction}
                              {st.road && st.road !== '无名道路' && (
                                <span className="ml-1 text-[10px] text-[#5f6862] bg-[#f6f2e9] px-1.5 rounded">
                                  {st.road}
                                </span>
                              )}
                            </span>
                            <span className="font-instrument text-[10px] text-[#5f6862] shrink-0 text-right leading-tight">
                              {formatDistance(st.distanceM)}
                              {st.durationS >= 60 && (
                                <div className="text-[9.5px] text-[#8c928c]">
                                  约{Math.round(st.durationS / 60)}分
                                </div>
                              )}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ol>
                  )}

                  <div className="flex items-center gap-2 text-[11px] font-semibold text-[#d95d39] px-1.5 pt-0.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#d95d39] shrink-0" />
                    <span className="truncate">终点：{preview.destination.name}</span>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleStartNavigation}
              className="atlas-press w-full py-3 rounded-2xl bg-[#d95d39] hover:bg-[#be4b2a] text-[#f6f2e9] text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm"
            >
              <Navigation className="w-4 h-4" />
              开始导航（应用内指引）
            </button>
          </>
        )}
      </div>
    </DraggableSheet>
  );
}
