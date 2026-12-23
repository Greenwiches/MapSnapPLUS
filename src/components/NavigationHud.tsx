import { useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import {
  AlertTriangle,
  ArrowUp,
  CheckCircle2,
  Compass,
  Play,
  RefreshCw,
  Square,
  X,
} from 'lucide-react';
import { formatDistance, formatDuration } from '../geo/distance';
import {
  flattenRouteGeometry,
  isArrivedAtTarget,
  isOffRoute,
  projectPositionOnRoute,
} from '../geo/navigation';
import { simplifyRouteSteps } from '../geo/routeSteps';
import { useAppStore } from '../store/useAppStore';
import { DraggableSheet } from './DraggableSheet';

export function NavigationHud() {
  const nav = useAppStore((s) => s.navigationSession);
  const navSheetCollapsed = useAppStore((s) => s.navSheetCollapsed);
  const setNavSheetCollapsed = useAppStore((s) => s.setNavSheetCollapsed);
  const gpsPosition = useAppStore((s) => s.gpsPosition);
  const pois = useAppStore((s) => s.pois);
  const setGpsPosition = useAppStore((s) => s.setGpsPosition);
  const flyTo = useAppStore((s) => s.flyTo);
  const switchNavigationOption = useAppStore((s) => s.switchNavigationOption);
  const updateNavigationSession = useAppStore((s) => s.updateNavigationSession);
  const recalculateNavigationRoute = useAppStore((s) => s.recalculateNavigationRoute);
  const stopNavigation = useAppStore((s) => s.stopNavigation);
  const togglePoiVisited = useAppStore((s) => s.togglePoiVisited);
  const showToast = useAppStore((s) => s.showToast);

  const [dismissedArrive, setDismissedArrive] = useState(false);
  const simIdxRef = useRef(0);
  const followGpsRef = useRef(nav?.followGps ?? true);

  useEffect(() => {
    followGpsRef.current = nav?.followGps ?? true;
  }, [nav?.followGps]);

  useEffect(() => {
    if (!nav) return;
    let wakeLock: WakeLockSentinel | null = null;
    if (typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
      navigator.wakeLock
        .request('screen')
        .then((wl) => {
          wakeLock = wl;
        })
        .catch(() => {});
    }
    return () => {
      void wakeLock?.release();
    };
  }, [nav?.startedAt]);

  useEffect(() => {
    if (!nav || nav.simulating) return;
    let capWatchId: string | null = null;
    let webWatchId: number | null = null;

    if (Capacitor.isNativePlatform()) {
      void Geolocation.watchPosition({ enableHighAccuracy: true }, (update) => {
        if (!update) return;
        setGpsPosition({
          lonWgs84: update.coords.longitude,
          latWgs84: update.coords.latitude,
          accuracyM: update.coords.accuracy,
          headingDeg: update.coords.heading ?? undefined,
          timestamp: update.timestamp,
        });
      }).then((id) => {
        capWatchId = id;
      });
    } else if (navigator.geolocation) {
      webWatchId = navigator.geolocation.watchPosition(
        (pos) => {
          setGpsPosition({
            lonWgs84: pos.coords.longitude,
            latWgs84: pos.coords.latitude,
            accuracyM: pos.coords.accuracy,
            headingDeg: pos.coords.heading ?? undefined,
            timestamp: pos.timestamp,
          });
        },
        () => {},
        { enableHighAccuracy: true, maximumAge: 3000 }
      );
    }

    return () => {
      if (capWatchId) void Geolocation.clearWatch({ id: capWatchId });
      if (webWatchId !== null) navigator.geolocation.clearWatch(webWatchId);
    };
  }, [nav?.startedAt, nav?.simulating, setGpsPosition]);

  useEffect(() => {
    if (!nav || !nav.simulating) return;
    const { points } = flattenRouteGeometry(nav.route);
    if (points.length < 2) return;
    simIdxRef.current = 0;
    const timer = window.setInterval(() => {
      const idx = simIdxRef.current;
      if (idx >= points.length) {
        updateNavigationSession({ simulating: false });
        return;
      }
      const p = points[idx];
      setGpsPosition({
        lonWgs84: p.lon,
        latWgs84: p.lat,
        accuracyM: 8,
        timestamp: Date.now(),
      });
      if (followGpsRef.current) {
        flyTo(p.lon, p.lat, 16);
      }
      const stepStride = Math.max(1, Math.floor(points.length / 24));
      simIdxRef.current = Math.min(points.length, idx + stepStride);
      if (idx === points.length - 1) {
        simIdxRef.current = points.length;
      }
    }, 900);
    return () => window.clearInterval(timer);
  }, [nav?.simulating, nav?.route, setGpsPosition, flyTo, updateNavigationSession]);

  useEffect(() => {
    if (nav?.followGps && gpsPosition && !nav.simulating) {
      flyTo(gpsPosition.lonWgs84, gpsPosition.latWgs84);
    }
  }, [gpsPosition?.timestamp]);

  const projection = useMemo(() => {
    if (!nav) return null;
    const { points } = flattenRouteGeometry(nav.route);
    const startFallback = points[0] ?? nav.destCoord;
    const pos = gpsPosition
      ? { lon: gpsPosition.lonWgs84, lat: gpsPosition.latWgs84 }
      : startFallback;
    return projectPositionOnRoute(pos, nav.route);
  }, [nav, gpsPosition]);

  const simplifiedSteps = useMemo(() => {
    if (!nav) return [];
    const raw = nav.route.segments.flatMap((seg) => seg.steps);
    return simplifyRouteSteps(raw, nav.route.mode);
  }, [nav]);

  if (!nav || !projection) return null;

  const offRoute = gpsPosition ? isOffRoute(projection.distanceToRouteM, 50) : false;
  const arrived = gpsPosition
    ? isArrivedAtTarget(
        { lon: gpsPosition.lonWgs84, lat: gpsPosition.latWgs84 },
        nav.destCoord,
        80
      )
    : false;
  const destPoi = nav.destPoiId ? pois.find((p) => p.id === nav.destPoiId) : undefined;
  const etaDate = new Date(projection.etaTimestamp);
  const etaStr = `${String(etaDate.getHours()).padStart(2, '0')}:${String(
    etaDate.getMinutes()
  ).padStart(2, '0')}`;
  const headlineInstruction =
    (nav.route.mode === 'transit' ? simplifiedSteps[0]?.instruction : undefined) ??
    projection.nextStep?.instruction ??
    simplifiedSteps[0]?.instruction ??
    `前往 ${nav.destName}`;
  const navOptions = nav.options ?? [];

  return (
    <>
      {/* 顶部简洁指引条 */}
      <div className="fixed top-3.5 left-3.5 right-3.5 md:left-1/2 md:-translate-x-1/2 md:w-[468px] z-40 safe-top space-y-2">
        <div className="rounded-[24px] bg-[#1c2420] text-[#f6f2e9] shadow-2xl px-4 py-3 flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#1a73e8] flex items-center justify-center shrink-0">
            <ArrowUp className="w-6 h-6 text-[#ffffff]" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-[11px] font-instrument text-[#93c5fd] font-semibold">
              前方 {formatDistance(projection.distanceToNextStepM)}
            </div>
            <div className="text-sm font-bold leading-snug line-clamp-2 font-editorial">
              {headlineInstruction}
            </div>
          </div>
          <button
            type="button"
            onClick={stopNavigation}
            className="atlas-press w-9 h-9 rounded-full bg-white/12 hover:bg-white/22 text-[#f6f2e9] flex items-center justify-center shrink-0"
            title="退出导航"
            aria-label="退出导航"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {offRoute && (
          <div className="rounded-2xl bg-[#b88028] text-[#f6f2e9] px-3.5 py-2 shadow-lg flex items-center justify-between gap-2 text-xs font-semibold">
            <span className="flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              偏离路线约 <span className="font-instrument">{Math.round(projection.distanceToRouteM)} m</span>
            </span>
            <button
              type="button"
              onClick={() => void recalculateNavigationRoute()}
              className="atlas-press px-3 py-1 rounded-full bg-[#f6f2e9] text-[#6d460d] text-[11px] font-bold inline-flex items-center gap-1"
            >
              <RefreshCw className="w-3 h-3" />
              重算
            </button>
          </div>
        )}

        {arrived && !dismissedArrive && (
          <div className="rounded-2xl bg-[#1a73e8] text-[#ffffff] px-3.5 py-2.5 shadow-lg flex items-center justify-between gap-2 text-xs font-semibold">
            <span className="flex items-center gap-1.5 truncate">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              已抵达「{nav.destName}」
            </span>
            <div className="flex gap-1.5 shrink-0">
              {destPoi && !destPoi.visited && (
                <button
                  type="button"
                  onClick={() => {
                    void togglePoiVisited(destPoi.id);
                    setDismissedArrive(true);
                  }}
                  className="atlas-press px-3 py-1 rounded-full bg-white text-[#1a73e8] text-[11px] font-bold"
                >
                  标记已到
                </button>
              )}
              <button
                type="button"
                onClick={() => setDismissedArrive(true)}
                className="px-2 py-1 rounded-full bg-white/15 text-white text-[11px]"
              >
                关闭
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 底部融合导航 + 路线详情卡片（可随时下拉收起成小尾巴，随时拉出看完整路线与方案） */}
      <DraggableSheet
        collapsed={navSheetCollapsed}
        onCollapsedChange={setNavSheetCollapsed}
        className="fixed bottom-3.5 left-3.5 right-3.5 md:left-1/2 md:-translate-x-1/2 md:w-[468px] max-h-[58dvh] flex flex-col z-40 safe-bottom"
        peekContent={
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <div className="text-sm font-bold font-instrument text-[#1c2420] truncate">
                {formatDuration(projection.remainingDurationS)}
                <span className="text-xs font-medium text-[#5f6862] ml-2">
                  剩 {formatDistance(projection.remainingM)} · {etaStr}到
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  updateNavigationSession({ followGps: !nav.followGps });
                }}
                className={`atlas-press w-7 h-7 rounded-full flex items-center justify-center ${
                  nav.followGps
                    ? 'bg-[#1a73e8] text-white'
                    : 'bg-[#eae3d2] text-[#5f6862]'
                }`}
                title="切换视角跟随"
              >
                <Compass className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  stopNavigation();
                }}
                className="atlas-press w-7 h-7 rounded-full bg-[#eae3d2] text-[#1c2420] flex items-center justify-center"
                title="退出导航"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        }
        header={
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[15px] font-bold font-instrument text-[#1c2420] truncate">
                {formatDuration(projection.remainingDurationS)}
                <span className="text-xs font-medium text-[#5f6862] ml-2">
                  剩 {formatDistance(projection.remainingM)}
                </span>
              </div>
              <div className="text-[11px] text-[#5f6862] truncate">
                预计 <span className="font-instrument font-semibold">{etaStr}</span> 抵达 ·{' '}
                {nav.destName}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setDismissedArrive(false);
                  updateNavigationSession({ simulating: !nav.simulating });
                  if (!nav.simulating) showToast('已开启沿线模拟行进', 'info');
                }}
                className={`atlas-press px-3 py-1.5 rounded-full text-[11px] font-semibold flex items-center gap-1 ${
                  nav.simulating
                    ? 'bg-[#d95d39] text-[#f6f2e9]'
                    : 'bg-[#eae3d2] text-[#1c2420] hover:bg-[#e0d7c3]'
                }`}
              >
                {nav.simulating ? <Square className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                <span>{nav.simulating ? '停止' : '模拟'}</span>
              </button>
              <button
                type="button"
                onClick={() => updateNavigationSession({ followGps: !nav.followGps })}
                className={`atlas-press w-8 h-8 rounded-full flex items-center justify-center ${
                  nav.followGps
                    ? 'bg-[#1a73e8] text-white'
                    : 'bg-[#eae3d2] text-[#5f6862]'
                }`}
                title="切换视角跟随"
              >
                <Compass className="w-4 h-4" />
              </button>
            </div>
          </div>
        }
      >
        <div className="p-4 space-y-3">
          {/* 多方案快捷切换（融合自大图详情） */}
          {navOptions.length > 1 && (
            <div
              className={`grid gap-2 ${
                navOptions.length === 2 ? 'grid-cols-2' : 'grid-cols-3'
              }`}
            >
              {navOptions.map((opt, idx) => {
                const selected = opt.id === (nav.selectedOptionId ?? nav.route.selectedOptionId);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => void switchNavigationOption(opt.id)}
                    className={`atlas-press text-left rounded-2xl p-2.5 border transition min-w-0 ${
                      selected
                        ? 'bg-[#1a73e8] text-white border-[#1a73e8] shadow-sm'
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
                    </p>
                  </button>
                );
              })}
            </div>
          )}

          {/* 精简路线步骤 */}
          <div className="rounded-2xl bg-[#eae3d2]/75 px-3.5 py-2.5 space-y-1.5">
            <div className="text-xs font-semibold text-[#1c2420]">路线</div>
            <div className="max-h-44 overflow-y-auto thin-scroll space-y-1 pt-1 border-t border-[#1c2420]/8">
              {nav.originName && (
                <div className="flex items-center gap-2 text-[11px] font-semibold text-[#1a73e8] px-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#1a73e8] shrink-0" />
                  <span className="truncate">{nav.originName}</span>
                </div>
              )}
              {simplifiedSteps.length === 0 ? (
                <p className="text-[11px] text-[#5f6862] px-1.5 py-1">
                  沿地图高亮路线直达即可。
                </p>
              ) : (
                <ol className="space-y-1">
                  {simplifiedSteps.map((st, idx) => (
                    <li key={idx}>
                      <button
                        type="button"
                        onClick={() => {
                          if (st.endCoordWgs84) {
                            flyTo(st.endCoordWgs84[0], st.endCoordWgs84[1], 16);
                          }
                        }}
                        className={`w-full text-left flex items-start gap-2 text-[11px] rounded-lg px-1.5 py-1 ${
                          idx === 0
                            ? 'bg-[#1a73e8]/10 text-[#1c2420] font-semibold'
                            : 'text-[#1c2420] hover:bg-[#f6f2e9]/75'
                        }`}
                      >
                        <span className="w-4 h-4 rounded-full bg-[#1a73e8]/16 text-[#1a73e8] font-instrument text-[9.5px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                          {idx + 1}
                        </span>
                        <span className="flex-1 leading-snug">
                          {st.instruction}
                        </span>
                        <span className="font-instrument text-[10px] text-[#5f6862] shrink-0 text-right leading-tight">
                          {formatDistance(st.distanceM)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ol>
              )}
              <div className="flex items-center gap-2 text-[11px] font-semibold text-[#d95d39] px-1.5 pt-0.5">
                <span className="w-2 h-2 rounded-full bg-[#d95d39] shrink-0" />
                <span className="truncate">{nav.destName}</span>
              </div>
            </div>
          </div>
        </div>
      </DraggableSheet>
    </>
  );
}
