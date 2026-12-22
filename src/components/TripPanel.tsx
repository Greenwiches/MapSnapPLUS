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
  const [showSteps, setShowSteps] = useState(false);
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
      description: `将同时删除该行程下的 ${tripPois.length} 个永久收藏点、现场照片及缓存路线，且无法撤销。`,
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
    <div className="flex flex-col h-full min-h-0">
      {/* 行程分组切换栏 */}
      <div className="px-3 pt-2 pb-2 border-b border-slate-100 space-y-2">
        <div className="flex items-center gap-1.5 overflow-x-auto thin-scroll pb-0.5">
          {trips.map((t) => {
            const active = t.id === activeTripId;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTripId(t.id)}
                className={`shrink-0 px-2.5 py-1 rounded-full text-xs font-medium transition border ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-100 text-slate-600 border-transparent hover:bg-slate-200'
                }`}
              >
                {t.name}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setShowAddTrip((v) => !v)}
            className="shrink-0 p-1 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600"
            title="新建行程分组"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          {tripPois.length > 0 && (
            <button
              type="button"
              onClick={() => setShareModalOpen(true)}
              className="shrink-0 p-1 rounded-full bg-sky-50 hover:bg-sky-100 text-sky-700 ml-auto"
              title="生成行程分享卡片"
            >
              <Share2 className="w-3.5 h-3.5" />
            </button>
          )}
          {trips.length > 1 && (
            <button
              type="button"
              onClick={handleDeleteTrip}
              className="shrink-0 p-1 rounded-full text-slate-400 hover:text-rose-600 hover:bg-rose-50"
              title="删除当前行程"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {showAddTrip && (
          <form onSubmit={handleCreateTrip} className="flex gap-1.5">
            <input
              type="text"
              value={newTripName}
              onChange={(e) => setNewTripName(e.target.value)}
              placeholder="输入新行程名，如：周末珠江线"
              className="flex-1 text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 outline-none focus:border-slate-500"
              autoFocus
            />
            <button
              type="submit"
              className="px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium"
            >
              创建
            </button>
          </form>
        )}

        {/* 概览 + 出发时间 */}
        <div className="flex items-center justify-between text-[11px] text-slate-500">
          <div className="flex items-center gap-2">
            <span>
              共 <b className="text-slate-800">{tripPois.length}</b> 点
            </span>
            <span>
              打卡 <b className="text-emerald-600">{visitedCount}</b>
            </span>
            {tripPois.length >= 2 && (
              <span>
                直线 <b className="text-slate-800">{formatDistance(straightTotalM)}</b>
              </span>
            )}
          </div>
          <label className="inline-flex items-center gap-1 text-[11px] text-slate-600">
            <Clock className="w-3 h-3 text-slate-400" />
            <span>出发</span>
            <input
              type="time"
              value={activeTrip?.startTime ?? '09:00'}
              onChange={(e) =>
                activeTrip && void updateTrip(activeTrip.id, { startTime: e.target.value })
              }
              className="text-[11px] font-semibold text-slate-800 border border-slate-200 rounded px-1 py-0.5 bg-white"
            />
          </label>
        </div>
      </div>

      {/* 目标点时间轴列表 */}
      <div className="flex-1 overflow-y-auto thin-scroll px-3 py-2 space-y-2">
        {tripPois.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-4 text-center space-y-2.5 my-2">
            <p className="text-sm font-medium text-slate-700">当前行程还没有目标点</p>
            <p className="text-xs text-slate-500 leading-relaxed">
              搜索高德 POI 即可永久收藏；地图放大至 Z13+ 自动高亮浮现。也可以<b>长按地图空白处</b>手动扎针。
            </p>
            <button
              type="button"
              onClick={() => void loadDemoTripData()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-medium shadow-sm transition"
            >
              <Sparkles className="w-3.5 h-3.5" />
              载入广州一日游示例点位
            </button>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-slate-400">全部收藏共 {pois.length} 点 · 可拖拽排序</span>
              <button
                type="button"
                onClick={() => void optimizeActiveTripOrder()}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-orange-600 hover:text-orange-700 bg-orange-50 px-2 py-1 rounded-lg"
              >
                <Wand2 className="w-3 h-3" />
                一键顺路排序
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
                  className={`rounded-xl border p-2.5 flex items-center gap-2 transition cursor-grab active:cursor-grabbing ${
                    isSelected
                      ? 'border-orange-400 bg-orange-50/70 shadow-sm'
                      : stop?.closeWarning
                      ? 'border-rose-300 bg-rose-50/40'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => void togglePoiVisited(poi.id)}
                    title={poi.visited ? '标记为未打卡' : '标记为已打卡'}
                    className={`shrink-0 ${
                      poi.visited ? 'text-emerald-500' : 'text-slate-300 hover:text-orange-500'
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
                        className={`inline-flex items-center justify-center w-4 h-4 rounded-full text-[10px] font-bold text-white shrink-0 ${
                          poi.visited ? 'bg-emerald-500' : 'bg-orange-500'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <span
                        className={`text-sm font-medium truncate ${
                          poi.visited ? 'text-slate-500 line-through' : 'text-slate-900'
                        }`}
                      >
                        {poi.name}
                      </span>
                      {stop && (
                        <span
                          className={`ml-auto text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0 ${
                            stop.closeWarning
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {stop.arriveTime}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 truncate mt-0.5 pl-5.5">
                      {distFromPrev !== null
                        ? `距上站 ${dirZh} ${formatDistance(distFromPrev)}`
                        : poi.category || '起点'}
                      {distFromGps !== null ? ` · 距我 ${formatDistance(distFromGps)}` : ''}
                      {stop ? ` · 停${stop.stayMinutes}m` : ''}
                    </p>
                    {stop?.closeWarning && (
                      <p className="text-[10px] text-rose-600 font-medium pl-5.5 mt-0.5 flex items-center gap-0.5">
                        <AlertTriangle className="w-3 h-3" />
                        预计抵达晚于闭馆时间 ({poi.closeTime})
                      </p>
                    )}
                  </button>

                  <div className="flex flex-col gap-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => void movePoiOrder(poi.id, 'up')}
                      className="p-0.5 text-slate-400 hover:text-slate-800 disabled:opacity-25"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === tripPois.length - 1}
                      onClick={() => void movePoiOrder(poi.id, 'down')}
                      className="p-0.5 text-slate-400 hover:text-slate-800 disabled:opacity-25"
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

      {/* 底部路径规划与导航区 */}
      <div className="border-t border-slate-200 bg-slate-50/90 px-3 py-2.5 space-y-2">
        {routeStale && (
          <div className="rounded-xl bg-amber-50 border border-amber-300 px-2.5 py-1.5 text-[11px] text-amber-900 flex items-center justify-between gap-2">
            <span className="flex items-center gap-1 font-medium">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              点位或顺序已变，当前路线已过期
            </span>
            <button
              type="button"
              onClick={() => void planActiveTripRoute(Boolean(gpsPosition))}
              className="shrink-0 font-bold text-amber-800 underline"
            >
              重算
            </button>
          </div>
        )}

        <div className="grid grid-cols-4 gap-1">
          {MODE_OPTIONS.map(({ value, label, Icon }) => {
            const active = routeMode === value;
            return (
              <button
                key={value}
                type="button"
                onClick={() => setRouteMode(value)}
                className={`flex items-center justify-center gap-1 py-1.5 rounded-lg text-[11px] font-medium border transition ${
                  active
                    ? 'bg-sky-600 text-white border-sky-600'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={isPlanningRoute || tripPois.length === 0}
            onClick={() => void planActiveTripRoute(Boolean(gpsPosition))}
            className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition disabled:opacity-45"
          >
            {isPlanningRoute ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Route className="w-3.5 h-3.5" />
            )}
            <span>{isPlanningRoute ? '规划中...' : '规划行程路线'}</span>
          </button>

          {activeRoute && !routeStale && (
            <button
              type="button"
              onClick={startNavigationForActiveTrip}
              className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1"
            >
              <Navigation className="w-3.5 h-3.5" />
              导航
            </button>
          )}

          {activeRoute && (
            <button
              type="button"
              onClick={() => void clearActiveTripRoute()}
              className="px-2 py-2 rounded-xl border border-slate-300 bg-white text-slate-500 hover:text-rose-600 text-xs"
              title="清除缓存路线"
            >
              清
            </button>
          )}
        </div>

        {activeRoute && (
          <div
            className={`rounded-xl border p-2 space-y-1.5 ${
              routeStale ? 'bg-slate-100 border-slate-300' : 'bg-sky-50 border-sky-200'
            }`}
          >
            <button
              type="button"
              onClick={() => setShowSteps((v) => !v)}
              className="w-full flex items-center justify-between text-left"
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <span>
                  {formatDistance(activeRoute.totalDistanceM)} ·{' '}
                  {formatDuration(activeRoute.totalDurationS)}
                </span>
                <span
                  className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${
                    routeStale
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-emerald-100 text-emerald-700'
                  }`}
                >
                  {routeStale ? '已过期' : '离线已缓存'}
                </span>
              </div>
              {showSteps ? (
                <ChevronDown className="w-4 h-4 text-slate-500" />
              ) : (
                <ChevronUp className="w-4 h-4 text-slate-500" />
              )}
            </button>

            {showSteps && (
              <div className="max-h-36 overflow-y-auto thin-scroll space-y-2 pt-1 border-t border-slate-200/70">
                {activeRoute.segments.map((seg, sIdx) => (
                  <div key={sIdx} className="space-y-1">
                    <div className="text-[11px] font-semibold text-sky-800">
                      段 {sIdx + 1}：
                      {seg.fromPoiId === '__gps_origin__'
                        ? '当前位置'
                        : poiNameById.get(seg.fromPoiId) ?? '起点'}{' '}
                      → {poiNameById.get(seg.toPoiId) ?? '终点'}（{formatDistance(seg.distanceM)}）
                    </div>
                    <ol className="space-y-0.5 pl-3 list-decimal text-[11px] text-slate-600">
                      {seg.steps.map((st, idx) => (
                        <li key={idx}>
                          {st.instruction}{' '}
                          <span className="text-slate-400">({formatDistance(st.distanceM)})</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
