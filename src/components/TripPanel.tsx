import { useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bike,
  Bus,
  Car,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Clock,
  Footprints,
  Loader2,
  Navigation,
  Plus,
  Route,
  Share2,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import {
  bearingDeg,
  bearingToCardinalZh,
  formatDistance,
  formatDuration,
  haversineDistanceM,
  totalPathDistanceM,
} from '../geo/distance';
import { isRouteStale } from '../geo/routeState';
import { computeTripTimeline } from '../geo/timeline';
import { useAppStore } from '../store/useAppStore';
import type { RouteMode } from '../types/models';

const MODE_OPTIONS: Array<{ value: RouteMode; label: string; Icon: typeof Footprints }> = [
  { value: 'walking', label: '步行', Icon: Footprints },
  { value: 'bicycling', label: '骑行', Icon: Bike },
  { value: 'transit', label: '公交', Icon: Bus },
  { value: 'driving', label: '驾车', Icon: Car },
];

export function TripPanel() {
  const [newTripName, setNewTripName] = useState('');
  const [showAddTrip, setShowAddTrip] = useState(false);
  const [showSteps, setShowSteps] = useState(true);
  const [useGpsStart, setUseGpsStart] = useState(false);
  const [draggedId, setDraggedId] = useState<string | null>(null);

  const trips = useAppStore((s) => s.trips);
  const activeTripId = useAppStore((s) => s.activeTripId);
  const pois = useAppStore((s) => s.pois);
  const cachedRoutes = useAppStore((s) => s.cachedRoutes);
  const routeMode = useAppStore((s) => s.routeMode);
  const isPlanningRoute = useAppStore((s) => s.isPlanningRoute);
  const gpsPosition = useAppStore((s) => s.gpsPosition);
  const selectedPoiId = useAppStore((s) => s.selectedPoiId);

  const setActiveTripId = useAppStore((s) => s.setActiveTripId);
  const createTrip = useAppStore((s) => s.createTrip);
  const updateTrip = useAppStore((s) => s.updateTrip);
  const deleteTrip = useAppStore((s) => s.deleteTrip);
  const openConfirm = useAppStore((s) => s.openConfirm);
  const setSelectedPoiId = useAppStore((s) => s.setSelectedPoiId);
  const flyTo = useAppStore((s) => s.flyTo);
  const togglePoiVisited = useAppStore((s) => s.togglePoiVisited);
  const movePoiOrder = useAppStore((s) => s.movePoiOrder);
  const reorderPoisInTrip = useAppStore((s) => s.reorderPoisInTrip);
  const optimizeActiveTripOrder = useAppStore((s) => s.optimizeActiveTripOrder);
  const setRouteMode = useAppStore((s) => s.setRouteMode);
  const planActiveTripRoute = useAppStore((s) => s.planActiveTripRoute);
  const selectActiveTripRouteOption = useAppStore((s) => s.selectActiveTripRouteOption);
  const openTripRouteInspector = useAppStore((s) => s.openTripRouteInspector);
  const clearActiveTripRoute = useAppStore((s) => s.clearActiveTripRoute);
  const startNavigationForActiveTrip = useAppStore((s) => s.startNavigationForActiveTrip);
  const setShareModalOpen = useAppStore((s) => s.setShareModalOpen);
  const loadDemoTripData = useAppStore((s) => s.loadDemoTripData);

  const activeTrip = trips.find((t) => t.id === activeTripId);
  const tripPois = pois
    .filter((p) => p.tripId === activeTripId)
    .sort((a, b) => a.orderIndex - b.orderIndex || a.createdAt - b.createdAt);

  const activeRoute = cachedRoutes.find((r) => r.id === `route_${activeTripId}_${routeMode}`);
  const routeStale = isRouteStale(activeRoute, tripPois);
  const straightTotalM = totalPathDistanceM(
    tripPois.map((p) => ({ lon: p.lonWgs84, lat: p.latWgs84 }))
  );
  const visitedCount = tripPois.filter((p) => p.visited).length;
  const timeline = computeTripTimeline(tripPois, activeRoute, activeTrip?.startTime ?? '09:00');
  const alternatives = activeRoute?.alternatives ?? [];
  const selectedOptId = activeRoute?.selectedOptionId ?? alternatives[0]?.id;

  const handleCreateTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTripName.trim()) return;
    await createTrip(newTripName);
    setNewTripName('');
    setShowAddTrip(false);
  };

  const handleDeleteTrip = () => {
    if (!activeTrip) return;
    openConfirm({
      title: `删除行程「${activeTrip.name}」？`,
      description: `将同时删除该行程下的 ${tripPois.length} 个收藏地点、照片与缓存路线，且无法撤销。`,
      confirmLabel: '确认删除',
      danger: true,
      onConfirm: () => deleteTrip(activeTrip.id),
    });
  };

  const handleDropOn = async (targetId: string) => {
    if (!draggedId || draggedId === targetId) return;
    const ids = tripPois.map((p) => p.id);
    const from = ids.indexOf(draggedId);
    const to = ids.indexOf(targetId);
    if (from < 0 || to < 0) return;
    const next = [...ids];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    setDraggedId(null);
    await reorderPoisInTrip(activeTripId, next);
  };

  const poiNameById = new Map(pois.map((p) => [p.id, p.name]));

  return (
    <div className="flex flex-col h-full min-h-0 bg-[#f6f2e9]">
      {/* 行程切换栏 */}
      <div className="px-4 pt-3 pb-2.5 border-b border-[#1c2420]/8 space-y-2.5">
        <div className="flex items-center gap-1.5 overflow-x-auto thin-scroll pb-0.5">
          {trips.map((t) => {
            const active = t.id === activeTripId;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTripId(t.id)}
                className={`atlas-press shrink-0 px-3 py-1 rounded-full text-xs font-semibold ${
                  active
                    ? 'bg-[#1e5641] text-[#f6f2e9]'
                    : 'bg-[#eae3d2] text-[#5f6862] hover:bg-[#e0d7c3] hover:text-[#1c2420]'
                }`}
              >
                {t.name}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setShowAddTrip((v) => !v)}
            className="atlas-press shrink-0 w-7 h-7 rounded-full bg-[#eae3d2] hover:bg-[#e0d7c3] text-[#1c2420] flex items-center justify-center"
            title="新建行程"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          {tripPois.length > 0 && (
            <button
              type="button"
              onClick={() => setShareModalOpen(true)}
              className="atlas-press shrink-0 w-7 h-7 rounded-full bg-[#1e5641]/12 hover:bg-[#1e5641]/20 text-[#1e5641] flex items-center justify-center ml-auto"
              title="生成行程分享卡片"
            >
              <Share2 className="w-3.5 h-3.5" />
            </button>
          )}
          {trips.length > 1 && (
            <button
              type="button"
              onClick={handleDeleteTrip}
              className="atlas-press shrink-0 w-7 h-7 rounded-full text-[#5f6862] hover:text-[#b43c2a] hover:bg-[#e8d5d0] flex items-center justify-center"
              title="删除当前行程"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {showAddTrip && (
          <form onSubmit={handleCreateTrip} className="flex gap-2">
            <input
              type="text"
              value={newTripName}
              onChange={(e) => setNewTripName(e.target.value)}
              placeholder="输入新行程名，如：周末广州游"
              className="flex-1 text-xs bg-[#eae3d2] text-[#1c2420] placeholder:text-[#7c837c] rounded-xl px-3 py-2 outline-none"
              autoFocus
            />
            <button
              type="submit"
              className="atlas-press px-3.5 py-1.5 rounded-xl bg-[#1e5641] text-[#f6f2e9] text-xs font-semibold"
            >
              新建
            </button>
          </form>
        )}

        <div className="flex items-center justify-between text-[11px] text-[#5f6862]">
          <div className="flex items-center gap-2.5">
            <span>
              共 <b className="font-instrument text-[#1c2420]">{tripPois.length}</b> 站
            </span>
            <span>
              已打卡 <b className="font-instrument text-[#2a7b5c]">{visitedCount}</b>
            </span>
            {tripPois.length >= 2 && (
              <span>
                总跨度{' '}
                <b className="font-instrument text-[#1c2420]">
                  {formatDistance(straightTotalM)}
                </b>
              </span>
            )}
          </div>
          <label className="inline-flex items-center gap-1 text-[11px] text-[#5f6862]">
            <Clock className="w-3 h-3 text-[#b88028]" />
            <input
              type="time"
              value={activeTrip?.startTime ?? '09:00'}
              onChange={(e) =>
                activeTrip && void updateTrip(activeTrip.id, { startTime: e.target.value })
              }
              className="text-[11px] font-instrument font-semibold text-[#1c2420] bg-[#eae3d2] rounded-lg px-1.5 py-0.5 outline-none"
            />
          </label>
        </div>
      </div>

      {/* 目标点列表 */}
      <div className="flex-1 overflow-y-auto thin-scroll px-3.5 py-3 space-y-2">
        {tripPois.length === 0 ? (
          <div className="rounded-[24px] bg-[#eae3d2]/75 p-5 text-center space-y-3 my-2">
            <p className="text-sm font-bold font-editorial text-[#1c2420]">
              当前行程还没有地点
            </p>
            <p className="text-xs text-[#5f6862] leading-relaxed">
              搜索地点即可永久收藏，放大地图至 Z13+ 自动显示；长按地图空白处也可手动添加标点。
            </p>
            <button
              type="button"
              onClick={() => void loadDemoTripData()}
              className="atlas-press inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#d95d39] hover:bg-[#be4b2a] text-[#f6f2e9] text-xs font-semibold shadow-sm"
            >
              <Sparkles className="w-3.5 h-3.5" />
              载入广州示例与 3 条演示路线
            </button>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between px-1">
              <span className="text-[10.5px] text-[#5f6862]">
                全部收藏 <span className="font-instrument">{pois.length}</span> 处 · 拖拽调序
              </span>
              <button
                type="button"
                onClick={() => void optimizeActiveTripOrder()}
                className="atlas-press inline-flex items-center gap-1 text-[11px] font-semibold text-[#d95d39] bg-[#d95d39]/12 hover:bg-[#d95d39]/20 px-2.5 py-1 rounded-full"
              >
                <Wand2 className="w-3 h-3" />
                顺路重排
              </button>
            </div>

            {tripPois.map((poi, idx) => {
              const prev = idx > 0 ? tripPois[idx - 1] : null;
              const stop = timeline[idx];
              const distFromPrev = prev
                ? haversineDistanceM(
                    { lon: prev.lonWgs84, lat: prev.latWgs84 },
                    { lon: poi.lonWgs84, lat: poi.latWgs84 }
                  )
                : null;
              const distFromGps = gpsPosition
                ? haversineDistanceM(
                    { lon: gpsPosition.lonWgs84, lat: gpsPosition.latWgs84 },
                    { lon: poi.lonWgs84, lat: poi.latWgs84 }
                  )
                : null;
              const dirZh = prev
                ? bearingToCardinalZh(
                    bearingDeg(
                      { lon: prev.lonWgs84, lat: prev.latWgs84 },
                      { lon: poi.lonWgs84, lat: poi.latWgs84 }
                    )
                  )
                : '';
              const isSelected = poi.id === selectedPoiId;

              return (
                <div
                  key={poi.id}
                  draggable
                  onDragStart={() => setDraggedId(poi.id)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => void handleDropOn(poi.id)}
                  className={`rounded-2xl px-3 py-2.5 flex items-center gap-2.5 transition cursor-grab active:cursor-grabbing ${
                    isSelected
                      ? 'bg-[#eae3d2] ring-1.5 ring-[#d95d39]'
                      : stop?.closeWarning
                      ? 'bg-[#e8d5d0]/60'
                      : 'bg-[#eae3d2]/55 hover:bg-[#eae3d2]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => void togglePoiVisited(poi.id)}
                    title={poi.visited ? '取消已打卡标记' : '标记为已到'}
                    className={`shrink-0 ${
                      poi.visited ? 'text-[#2a7b5c]' : 'text-[#9aa09a] hover:text-[#d95d39]'
                    }`}
                  >
                    {poi.visited ? (
                      <CheckCircle2 className="w-5 h-5" />
                    ) : (
                      <Circle className="w-5 h-5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPoiId(poi.id);
                      flyTo(poi.lonWgs84, poi.latWgs84, 15);
                    }}
                    className="flex-1 text-left min-w-0"
                  >
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`inline-flex items-center justify-center w-4 h-4 rounded-full text-[10px] font-instrument font-bold text-[#f6f2e9] shrink-0 ${
                          poi.visited ? 'bg-[#2a7b5c]' : 'bg-[#d95d39]'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <span
                        className={`text-[13.5px] font-bold font-editorial truncate ${
                          poi.visited ? 'text-[#5f6862] line-through' : 'text-[#1c2420]'
                        }`}
                      >
                        {poi.name}
                      </span>
                      {stop && (
                        <span
                          className={`ml-auto text-[10px] font-instrument font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                            stop.closeWarning
                              ? 'bg-[#b43c2a]/15 text-[#b43c2a]'
                              : 'bg-[#f6f2e9] text-[#5f6862]'
                          }`}
                        >
                          {stop.arriveTime}
                        </span>
                      )}
                    </div>
                    <p className="text-[10.5px] text-[#5f6862] truncate mt-0.5 pl-5.5">
                      {distFromPrev !== null
                        ? `${dirZh} · ${formatDistance(distFromPrev)}`
                        : poi.category || '起程点'}
                      {distFromGps !== null ? ` · 距我 ${formatDistance(distFromGps)}` : ''}
                      {stop ? ` · 停${stop.stayMinutes}分` : ''}
                    </p>
                    {stop?.closeWarning && (
                      <p className="text-[10px] text-[#b43c2a] font-semibold pl-5.5 mt-0.5 flex items-center gap-0.5">
                        <AlertTriangle className="w-3 h-3" />
                        抵达或晚于闭馆 ({poi.closeTime})
                      </p>
                    )}
                  </button>

                  <div className="flex flex-col gap-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => void movePoiOrder(poi.id, 'up')}
                      className="p-0.5 text-[#7c837c] hover:text-[#1c2420] disabled:opacity-25"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === tripPois.length - 1}
                      onClick={() => void movePoiOrder(poi.id, 'down')}
                      className="p-0.5 text-[#7c837c] hover:text-[#1c2420] disabled:opacity-25"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </>
        )}
      </div>

      {/* 底部多方案切换 + 路线规划控制区 */}
      <div className="border-t border-[#1c2420]/8 bg-[#f0eadc] px-3.5 py-3 space-y-2.5">
        {routeStale && (
          <div className="rounded-2xl bg-[#b88028]/16 px-3 py-2 text-[11px] text-[#6d460d] flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 font-medium">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              站点顺序已变，当前路线已过期
            </span>
            <button
              type="button"
              onClick={() => void planActiveTripRoute(useGpsStart && Boolean(gpsPosition))}
              className="shrink-0 font-bold underline"
            >
              重算
            </button>
          </div>
        )}

        {gpsPosition && tripPois.length >= 1 && (
          <div className="flex items-center justify-between text-[11px] text-[#5f6862] px-0.5">
            <span>规划起点：</span>
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => setUseGpsStart(false)}
                className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${
                  !useGpsStart ? 'bg-[#1e5641] text-[#f6f2e9]' : 'bg-[#e3dac6] text-[#5f6862]'
                }`}
              >
                第 1 站出发
              </button>
              <button
                type="button"
                onClick={() => setUseGpsStart(true)}
                className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${
                  useGpsStart ? 'bg-[#1e5641] text-[#f6f2e9]' : 'bg-[#e3dac6] text-[#5f6862]'
                }`}
              >
                {gpsPosition.isCached ? '上次位置' : '当前位置'}
              </button>
            </div>
          </div>
        )}

        <div className="atlas-segmented grid grid-cols-4 gap-1 bg-[#e3dac6]">
          {MODE_OPTIONS.map(({ value, label, Icon }) => {
            const active = routeMode === value;
            return (
              <button
                key={value}
                type="button"
                onClick={() => setRouteMode(value)}
                className={`atlas-press flex items-center justify-center gap-1 py-1.5 rounded-[13px] text-[11px] font-semibold ${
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

        {/* 多方案等宽胶囊切换（与地图点击双向联动，展示主要道路摘要） */}
        {alternatives.length > 1 && !routeStale && (
          <div
            className={`grid gap-1.5 ${
              alternatives.length === 2 ? 'grid-cols-2' : 'grid-cols-3'
            }`}
          >
            {alternatives.map((opt, idx) => {
              const sel = opt.id === selectedOptId;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => void selectActiveTripRouteOption(opt.id)}
                  className={`atlas-press min-w-0 px-2 py-1.5 rounded-2xl text-left border ${
                    sel
                      ? 'bg-[#1e5641] text-[#f6f2e9] border-[#1e5641]'
                      : 'bg-[#f6f2e9] text-[#1c2420] border-[#1c2420]/10 hover:bg-[#eae3d2]'
                  }`}
                >
                  <div className="text-[10px] font-semibold opacity-85 truncate">
                    方案{idx + 1}
                    {idx === 0 ? ' · 推荐' : ''}
                  </div>
                  <div className="text-[10.5px] font-instrument font-bold whitespace-nowrap truncate mt-0.5">
                    {formatDuration(opt.durationS)} · {(opt.distanceM / 1000).toFixed(1)} km
                  </div>
                  {(opt.viaSummary || opt.transitSummary) && (
                    <div className="text-[9.5px] opacity-75 truncate mt-0.5">
                      {opt.viaSummary || opt.transitSummary}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        )}

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={isPlanningRoute || tripPois.length === 0}
            onClick={() => void planActiveTripRoute(useGpsStart && Boolean(gpsPosition))}
            className="atlas-press flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-2xl bg-[#1e5641] hover:bg-[#164232] text-[#f6f2e9] text-xs font-semibold disabled:opacity-45"
          >
            {isPlanningRoute ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Route className="w-3.5 h-3.5" />
            )}
            <span>{isPlanningRoute ? '规划中…' : '规划多条路线'}</span>
          </button>

          {activeRoute && !routeStale && (
            <button
              type="button"
              onClick={startNavigationForActiveTrip}
              className="atlas-press px-3.5 py-2.5 rounded-2xl bg-[#d95d39] hover:bg-[#be4b2a] text-[#f6f2e9] text-xs font-semibold inline-flex items-center gap-1"
            >
              <Navigation className="w-3.5 h-3.5" />
              出发
            </button>
          )}

          {activeRoute && (
            <button
              type="button"
              onClick={() => void clearActiveTripRoute()}
              className="atlas-press px-2.5 py-2.5 rounded-2xl bg-[#e3dac6] text-[#5f6862] hover:text-[#b43c2a] text-xs font-medium"
              title="清除缓存路线"
            >
              清
            </button>
          )}
        </div>

        {activeRoute && (() => {
          const totalSteps = activeRoute.segments.reduce((s, seg) => s + seg.steps.length, 0);
          return (
            <div className="rounded-2xl bg-[#f6f2e9] px-3 py-2 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowSteps((v) => !v)}
                  className="flex-1 min-w-0 flex items-center gap-1.5 text-left"
                >
                  <span className="text-xs font-semibold font-instrument text-[#1c2420] truncate">
                    {formatDistance(activeRoute.totalDistanceM)} ·{' '}
                    {formatDuration(activeRoute.totalDurationS)}
                  </span>
                  <span
                    className={`shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                      routeStale
                        ? 'bg-[#b88028]/18 text-[#6d460d]'
                        : 'bg-[#2a7b5c]/14 text-[#1e5641]'
                    }`}
                  >
                    {routeStale ? '过期' : '已离线缓存'}
                  </span>
                  {showSteps ? (
                    <ChevronUp className="w-3.5 h-3.5 text-[#5f6862] shrink-0" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-[#5f6862] shrink-0" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void openTripRouteInspector(selectedOptId)}
                  className="shrink-0 text-[10.5px] font-semibold text-[#1e5641] hover:underline"
                >
                  大图详情
                </button>
              </div>

              {showSteps && (
                <div className="max-h-44 overflow-y-auto thin-scroll space-y-2 pt-1.5 border-t border-[#1c2420]/8">
                  <div className="text-[10.5px] font-medium text-[#5f6862]">
                    具体路线步骤（共 <span className="font-instrument">{totalSteps}</span> 步，点击可定位）
                  </div>
                  {totalSteps === 0 ? (
                    <p className="text-[11px] text-[#5f6862] py-1">
                      当前路线暂无细分路口步骤，请重新规划获取完整指引。
                    </p>
                  ) : (
                    activeRoute.segments.map((seg, sIdx) => (
                      <div key={sIdx} className="space-y-1">
                        <div className="text-[11px] font-bold text-[#1e5641]">
                          段 {sIdx + 1}：
                          {seg.fromPoiId === '__gps_origin__'
                            ? '当前/上次位置'
                            : poiNameById.get(seg.fromPoiId) ?? '起点'}{' '}
                          → {poiNameById.get(seg.toPoiId) ?? '终点'}（
                          {formatDistance(seg.distanceM)}）
                        </div>
                        <ol className="space-y-1">
                          {seg.steps.map((st, idx) => (
                            <li key={idx}>
                              <button
                                type="button"
                                onClick={() => {
                                  if (st.endCoordWgs84) {
                                    flyTo(st.endCoordWgs84[0], st.endCoordWgs84[1], 16);
                                  }
                                }}
                                className="w-full text-left flex items-start gap-2 text-[11px] text-[#1c2420] hover:bg-[#eae3d2]/70 rounded-lg px-1.5 py-1"
                              >
                                <span className="w-4 h-4 rounded-full bg-[#1e5641]/14 text-[#1e5641] font-instrument text-[9.5px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                                  {idx + 1}
                                </span>
                                <span className="flex-1 leading-snug">
                                  {st.instruction}
                                  {st.road && st.road !== '无名道路' && (
                                    <span className="ml-1 text-[10px] text-[#5f6862] bg-[#eae3d2] px-1.5 py-0.2 rounded">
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
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          );
        })()}
      </div>
    </div>
  );
}
