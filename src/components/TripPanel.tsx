import { useRef, useState } from 'react';
import {
  AlertTriangle,
  Bike,
  Bus,
  Car,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Clock,
  Footprints,
  GripVertical,
  Loader2,
  Minus,
  Navigation,
  Plus,
  Route,
  Share2,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import { formatDistance, formatDuration, totalPathDistanceM } from '../geo/distance';
import { isRouteStale } from '../geo/routeState';
import { simplifyRouteSteps } from '../geo/routeSteps';
import { computeTripTimeline } from '../geo/timeline';
import { useAppStore } from '../store/useAppStore';
import type { RouteMode } from '../types/models';

const MODE_OPTIONS: Array<{ value: RouteMode; label: string; Icon: typeof Footprints }> = [
  { value: 'walking', label: '步行', Icon: Footprints },
  { value: 'bicycling', label: '骑行', Icon: Bike },
  { value: 'transit', label: '公交', Icon: Bus },
  { value: 'driving', label: '驾车', Icon: Car },
];

const STAY_PRESETS = [15, 30, 60, 90, 120];

export function TripPanel() {
  const [newTripName, setNewTripName] = useState('');
  const [showAddTrip, setShowAddTrip] = useState(false);
  const [showSteps, setShowSteps] = useState(true);
  const [useGpsStart, setUseGpsStart] = useState(false);
  const [editingStayPoiId, setEditingStayPoiId] = useState<string | null>(null);

  // 长按拖动排序状态
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const longPressTimerRef = useRef<number | null>(null);
  const dragStartYRef = useRef(0);
  const dragStartIdxRef = useRef(-1);
  const activePointerIdRef = useRef<number | null>(null);
  const dragActiveRef = useRef(false);
  const suppressClickRef = useRef(false);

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
  const updatePoi = useAppStore((s) => s.updatePoi);
  const deleteTrip = useAppStore((s) => s.deleteTrip);
  const openConfirm = useAppStore((s) => s.openConfirm);
  const setSelectedPoiId = useAppStore((s) => s.setSelectedPoiId);
  const flyTo = useAppStore((s) => s.flyTo);
  const togglePoiVisited = useAppStore((s) => s.togglePoiVisited);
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

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const startCardPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    poiId: string,
    idx: number,
    immediate = false
  ) => {
    const target = e.target as HTMLElement;
    if (!immediate && target.closest('button, input, select, textarea')) return;

    clearLongPress();
    activePointerIdRef.current = e.pointerId;
    dragStartYRef.current = e.clientY;
    dragStartIdxRef.current = idx;
    dragActiveRef.current = false;
    suppressClickRef.current = false;

    const activate = () => {
      dragActiveRef.current = true;
      suppressClickRef.current = true;
      setDraggingId(poiId);
      setHoverIndex(idx);
      setDragOffsetY(0);
      setEditingStayPoiId(null);
      try {
        navigator.vibrate?.(15);
      } catch {
        // ignore
      }
      e.currentTarget.setPointerCapture?.(e.pointerId);
    };

    if (immediate) {
      activate();
    } else {
      longPressTimerRef.current = window.setTimeout(activate, 220);
    }
  };

  const handleCardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    const dy = e.clientY - dragStartYRef.current;

    if (!dragActiveRef.current) {
      // 未进入长按拖拽前，轻微移动即取消长按，保证普通滚动顺滑
      if (Math.abs(dy) > 8) {
        clearLongPress();
        activePointerIdRef.current = null;
      }
      return;
    }

    e.preventDefault();
    setDragOffsetY(dy);

    // 计算当前指针悬停的目标索引
    let targetIdx = dragStartIdxRef.current;
    for (let i = 0; i < tripPois.length; i++) {
      const el = itemRefs.current[tripPois[i].id];
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      const midY = rect.top + rect.height / 2;
      if (e.clientY > midY) {
        targetIdx = i;
      }
    }
    if (tripPois[0]) {
      const firstEl = itemRefs.current[tripPois[0].id];
      if (firstEl && e.clientY < firstEl.getBoundingClientRect().top + firstEl.getBoundingClientRect().height / 2) {
        targetIdx = 0;
      }
    }
    setHoverIndex(targetIdx);
  };

  const finishCardPointer = async (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    clearLongPress();
    const wasDragging = dragActiveRef.current;
    const fromIdx = dragStartIdxRef.current;
    const toIdx = hoverIndex;

    dragActiveRef.current = false;
    activePointerIdRef.current = null;
    setDraggingId(null);
    setDragOffsetY(0);
    setHoverIndex(null);

    if (wasDragging && fromIdx >= 0 && toIdx !== null && toIdx !== fromIdx) {
      const ids = tripPois.map((p) => p.id);
      const [moved] = ids.splice(fromIdx, 1);
      ids.splice(toIdx, 0, moved);
      await reorderPoisInTrip(activeTripId, ids);
    }
  };

  const poiNameById = new Map(pois.map((p) => [p.id, p.name]));

  return (
    <div className="flex flex-col h-full min-h-0 bg-[#f6f2e9]">
      {/* 行程切换栏（大尺寸更易点按） */}
      <div className="px-4 pt-3 pb-2.5 border-b border-[#1c2420]/8 space-y-2.5">
        <div className="flex items-center gap-2 overflow-x-auto thin-scroll pb-0.5">
          {trips.map((t) => {
            const active = t.id === activeTripId;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTripId(t.id)}
                className={`atlas-press shrink-0 px-4 py-2 rounded-full text-[13px] font-semibold ${
                  active
                    ? 'bg-[#1e5641] text-[#f6f2e9] shadow-sm'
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
            className="atlas-press shrink-0 w-9 h-9 rounded-full bg-[#eae3d2] hover:bg-[#e0d7c3] text-[#1c2420] flex items-center justify-center"
            title="新建行程"
          >
            <Plus className="w-4 h-4" />
          </button>
          {tripPois.length > 0 && (
            <button
              type="button"
              onClick={() => setShareModalOpen(true)}
              className="atlas-press shrink-0 w-9 h-9 rounded-full bg-[#1e5641]/12 hover:bg-[#1e5641]/20 text-[#1e5641] flex items-center justify-center ml-auto"
              title="生成行程分享卡片"
            >
              <Share2 className="w-4 h-4" />
            </button>
          )}
          {trips.length > 1 && (
            <button
              type="button"
              onClick={handleDeleteTrip}
              className="atlas-press shrink-0 w-9 h-9 rounded-full text-[#5f6862] hover:text-[#b43c2a] hover:bg-[#e8d5d0] flex items-center justify-center"
              title="删除当前行程"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>

        {showAddTrip && (
          <form onSubmit={handleCreateTrip} className="flex gap-2">
            <input
              type="text"
              value={newTripName}
              onChange={(e) => setNewTripName(e.target.value)}
              placeholder="输入新行程名，如：明天行程"
              className="flex-1 text-xs bg-[#eae3d2] text-[#1c2420] placeholder:text-[#7c837c] rounded-xl px-3 py-2.5 outline-none"
              autoFocus
            />
            <button
              type="submit"
              className="atlas-press px-4 py-2 rounded-xl bg-[#1e5641] text-[#f6f2e9] text-xs font-semibold"
            >
              新建
            </button>
          </form>
        )}

        <div className="flex items-center justify-between text-xs text-[#5f6862]">
          <div className="flex items-center gap-3">
            <span>
              <b className="font-instrument text-[#1c2420]">{tripPois.length}</b> 站
            </span>
            <span>
              已到 <b className="font-instrument text-[#2a7b5c]">{visitedCount}</b>
            </span>
            {tripPois.length >= 2 && (
              <span className="font-instrument text-[#1c2420] font-semibold">
                {formatDistance(straightTotalM)}
              </span>
            )}
          </div>
          <label className="inline-flex items-center gap-1.5 text-xs text-[#5f6862]">
            <Clock className="w-3.5 h-3.5 text-[#b88028]" />
            <input
              type="time"
              value={activeTrip?.startTime ?? '09:00'}
              onChange={(e) =>
                activeTrip && void updateTrip(activeTrip.id, { startTime: e.target.value })
              }
              className="text-xs font-instrument font-semibold text-[#1c2420] bg-[#eae3d2] rounded-xl px-2 py-1 outline-none"
            />
          </label>
        </div>
      </div>

      {/* 目标点列表（长按拖动丝滑排序 + 大尺寸停留时间调节） */}
      <div ref={listRef} className="flex-1 overflow-y-auto thin-scroll px-3.5 py-3 space-y-2">
        {tripPois.length === 0 ? (
          <div className="rounded-[24px] bg-[#eae3d2]/75 p-5 text-center space-y-3 my-2">
            <p className="text-sm font-bold font-editorial text-[#1c2420]">
              当前行程还没有地点
            </p>
            <button
              type="button"
              onClick={() => void loadDemoTripData()}
              className="atlas-press inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-[#d95d39] hover:bg-[#be4b2a] text-[#f6f2e9] text-xs font-semibold shadow-sm"
            >
              <Sparkles className="w-3.5 h-3.5" />
              载入广州示例与 3 条演示路线
            </button>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-end px-1">
              <button
                type="button"
                onClick={() => void optimizeActiveTripOrder()}
                className="atlas-press inline-flex items-center gap-1 text-xs font-semibold text-[#d95d39] bg-[#d95d39]/12 hover:bg-[#d95d39]/20 px-3 py-1.5 rounded-full"
              >
                <Wand2 className="w-3.5 h-3.5" />
                顺路重排
              </button>
            </div>

            {tripPois.map((poi, idx) => {
              const stop = timeline[idx];
              const isSelected = poi.id === selectedPoiId;
              const isDragging = draggingId === poi.id;
              const isDropTarget =
                draggingId !== null && hoverIndex === idx && draggingId !== poi.id;
              const stayMin = poi.stayMinutes ?? 60;
              const isEditingStay = editingStayPoiId === poi.id;

              return (
                <div
                  key={poi.id}
                  ref={(el) => {
                    itemRefs.current[poi.id] = el;
                  }}
                  onPointerDown={(e) => startCardPointerDown(e, poi.id, idx, false)}
                  onPointerMove={handleCardPointerMove}
                  onPointerUp={(e) => void finishCardPointer(e)}
                  onPointerCancel={(e) => void finishCardPointer(e)}
                  style={
                    isDragging
                      ? {
                          transform: `translateY(${dragOffsetY}px) scale(1.02)`,
                          zIndex: 20,
                          position: 'relative',
                        }
                      : undefined
                  }
                  className={`rounded-2xl px-3 py-2.5 select-none transition-shadow ${
                    isDragging
                      ? 'bg-[#eae3d2] shadow-2xl ring-2 ring-[#1a73e8] touch-none'
                      : isDropTarget
                      ? 'bg-[#1a73e8]/10 ring-1.5 ring-[#1a73e8]/60'
                      : isSelected
                      ? 'bg-[#eae3d2] ring-1.5 ring-[#d95d39]'
                      : stop?.closeWarning
                      ? 'bg-[#e8d5d0]/60'
                      : 'bg-[#eae3d2]/55 hover:bg-[#eae3d2]'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <div
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        startCardPointerDown(e, poi.id, idx, true);
                      }}
                      className="text-[#9aa09a] hover:text-[#1c2420] cursor-grab active:cursor-grabbing p-0.5 touch-none shrink-0"
                      title="拖动调序"
                    >
                      <GripVertical className="w-4 h-4" />
                    </div>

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
                        if (suppressClickRef.current) {
                          suppressClickRef.current = false;
                          return;
                        }
                        setSelectedPoiId(poi.id);
                        flyTo(poi.lonWgs84, poi.latWgs84, 15);
                      }}
                      className="flex-1 text-left min-w-0 flex items-center gap-2 py-0.5"
                    >
                      <span
                        className={`inline-flex items-center justify-center w-5 h-5 rounded-full text-[10.5px] font-instrument font-bold text-[#f6f2e9] shrink-0 ${
                          poi.visited ? 'bg-[#2a7b5c]' : 'bg-[#d95d39]'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <span
                        className={`text-[14px] font-bold font-editorial truncate ${
                          poi.visited ? 'text-[#5f6862] line-through' : 'text-[#1c2420]'
                        }`}
                      >
                        {poi.name}
                      </span>
                    </button>

                    {/* 大尺寸行程停留时间胶囊 */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingStayPoiId(isEditingStay ? null : poi.id);
                      }}
                      className={`atlas-press shrink-0 px-3 py-1.5 rounded-full text-xs font-instrument font-semibold whitespace-nowrap ${
                        isEditingStay
                          ? 'bg-[#1a73e8] text-white'
                          : stop?.closeWarning
                          ? 'bg-[#b43c2a]/18 text-[#b43c2a]'
                          : 'bg-[#f6f2e9] text-[#1c2420] hover:bg-white'
                      }`}
                    >
                      {stop ? `${stop.arriveTime} · ` : ''}
                      {stayMin}分
                    </button>
                  </div>

                  {stop?.closeWarning && (
                    <p className="text-[11px] text-[#b43c2a] font-semibold pl-12 mt-1 flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      闭馆时间 {poi.closeTime}
                    </p>
                  )}

                  {/* 原地展开的大号停留时长调节器 */}
                  {isEditingStay && (
                    <div className="mt-2.5 pt-2.5 border-t border-[#1c2420]/10 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#5f6862]">停留时间</span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              void updatePoi(poi.id, { stayMinutes: Math.max(0, stayMin - 15) })
                            }
                            className="atlas-press w-9 h-9 rounded-full bg-[#f6f2e9] hover:bg-white text-[#1c2420] flex items-center justify-center shadow-sm"
                            aria-label="减少15分钟"
                          >
                            <Minus className="w-4 h-4" />
                          </button>
                          <span className="min-w-[68px] text-center text-sm font-instrument font-bold text-[#1c2420]">
                            {stayMin} 分钟
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void updatePoi(poi.id, { stayMinutes: Math.min(600, stayMin + 15) })
                            }
                            className="atlas-press w-9 h-9 rounded-full bg-[#f6f2e9] hover:bg-white text-[#1c2420] flex items-center justify-center shadow-sm"
                            aria-label="增加15分钟"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-5 gap-1.5">
                        {STAY_PRESETS.map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => void updatePoi(poi.id, { stayMinutes: m })}
                            className={`atlas-press py-2 rounded-xl text-xs font-instrument font-semibold ${
                              stayMin === m
                                ? 'bg-[#1a73e8] text-white'
                                : 'bg-[#f6f2e9] text-[#1c2420] hover:bg-white'
                            }`}
                          >
                            {m}分
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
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
              站点顺序已变，路线已过期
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
            <span>起点</span>
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => setUseGpsStart(false)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                  !useGpsStart ? 'bg-[#1a73e8] text-white' : 'bg-[#e3dac6] text-[#5f6862]'
                }`}
              >
                第 1 站
              </button>
              <button
                type="button"
                onClick={() => setUseGpsStart(true)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                  useGpsStart ? 'bg-[#1a73e8] text-white' : 'bg-[#e3dac6] text-[#5f6862]'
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
                    ? 'bg-[#f6f2e9] text-[#1a73e8] shadow-sm'
                    : 'text-[#5f6862] hover:text-[#1c2420]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {/* 多方案等宽胶囊切换（简洁无「经xx路」小字） */}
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
                  className={`atlas-press min-w-0 px-2 py-2 rounded-2xl text-left border ${
                    sel
                      ? 'bg-[#1a73e8] text-white border-[#1a73e8]'
                      : 'bg-[#f6f2e9] text-[#1c2420] border-[#1c2420]/10 hover:bg-[#eae3d2]'
                  }`}
                >
                  <div className="text-[10.5px] font-semibold opacity-85 truncate">
                    方案{idx + 1}
                    {idx === 0 ? ' · 推荐' : ''}
                  </div>
                  <div className="text-[11px] font-instrument font-bold whitespace-nowrap truncate mt-0.5">
                    {formatDuration(opt.durationS)} · {(opt.distanceM / 1000).toFixed(1)} km
                  </div>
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
            className="atlas-press flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-2xl bg-[#1a73e8] hover:bg-[#1557b0] text-white text-xs font-semibold disabled:opacity-45"
          >
            {isPlanningRoute ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Route className="w-3.5 h-3.5" />
            )}
            <span>{isPlanningRoute ? '规划中…' : '规划路线'}</span>
          </button>

          {activeRoute && !routeStale && (
            <button
              type="button"
              onClick={startNavigationForActiveTrip}
              className="atlas-press px-4 py-2.5 rounded-2xl bg-[#d95d39] hover:bg-[#be4b2a] text-[#f6f2e9] text-xs font-semibold inline-flex items-center gap-1"
            >
              <Navigation className="w-3.5 h-3.5" />
              出发
            </button>
          )}

          {activeRoute && (
            <button
              type="button"
              onClick={() => void clearActiveTripRoute()}
              className="atlas-press px-3 py-2.5 rounded-2xl bg-[#e3dac6] text-[#5f6862] hover:text-[#b43c2a] text-xs font-medium"
              title="清除缓存路线"
            >
              清
            </button>
          )}
        </div>

        {activeRoute && (
          <div className="rounded-2xl bg-[#f6f2e9] px-3 py-2 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowSteps((v) => !v)}
                className="flex-1 min-w-0 flex items-center gap-1.5 text-left"
              >
                <span className="text-xs font-semibold text-[#1c2420] truncate">
                  路线
                </span>
                <span className="text-[11px] font-instrument text-[#5f6862] truncate">
                  {formatDistance(activeRoute.totalDistanceM)} ·{' '}
                  {formatDuration(activeRoute.totalDurationS)}
                </span>
                {showSteps ? (
                  <ChevronUp className="w-3.5 h-3.5 text-[#5f6862] shrink-0" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-[#5f6862] shrink-0" />
                )}
              </button>
              <button
                type="button"
                onClick={() => void openTripRouteInspector(selectedOptId, 'trip')}
                className="shrink-0 text-[11px] font-semibold text-[#1a73e8] hover:underline"
              >
                大图详情
              </button>
            </div>

            {showSteps && (
              <div className="max-h-44 overflow-y-auto thin-scroll space-y-2 pt-1.5 border-t border-[#1c2420]/8">
                {activeRoute.segments.map((seg, sIdx) => {
                  const steps = simplifyRouteSteps(seg.steps, activeRoute.mode);
                  return (
                    <div key={sIdx} className="space-y-1">
                      {activeRoute.segments.length > 1 && (
                        <div className="text-[11px] font-bold text-[#1a73e8]">
                          {seg.fromPoiId === '__gps_origin__'
                            ? '当前/上次位置'
                            : poiNameById.get(seg.fromPoiId) ?? '起点'}{' '}
                          → {poiNameById.get(seg.toPoiId) ?? '终点'}
                        </div>
                      )}
                      {steps.length === 0 ? (
                        <p className="text-[11px] text-[#5f6862] py-0.5">
                          沿高亮路线前行即可。
                        </p>
                      ) : (
                        <ol className="space-y-1">
                          {steps.map((st, idx) => (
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
                                <span className="w-4 h-4 rounded-full bg-[#1a73e8]/15 text-[#1a73e8] font-instrument text-[9.5px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                                  {idx + 1}
                                </span>
                                <span className="flex-1 leading-snug">{st.instruction}</span>
                                <span className="font-instrument text-[10px] text-[#5f6862] shrink-0 text-right leading-tight">
                                  {formatDistance(st.distanceM)}
                                </span>
                              </button>
                            </li>
                          ))}
                        </ol>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
