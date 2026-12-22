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
import { useAppStore } from '../store/useAppStore';

export function NavigationHud() {
  const nav = useAppStore((s) => s.navigationSession);
  const gpsPosition = useAppStore((s) => s.gpsPosition);
  const pois = useAppStore((s) => s.pois);
  const setGpsPosition = useAppStore((s) => s.setGpsPosition);
  const flyTo = useAppStore((s) => s.flyTo);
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

  // 申请屏幕常亮（Wake Lock API）
  useEffect(() => {
    if (!nav) return;
    let wakeLock: WakeLockSentinel | null = null;
    if (typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
      navigator.wakeLock
        .request('screen')
        .then((wl) => {
          wakeLock = wl;
        })
        .catch(() => {
          // 浏览器环境限制时静默忽略
        });
    }
    return () => {
      void wakeLock?.release();
    };
  }, [nav?.startedAt]);

  // 持续 GPS 监听（非模拟态）
  useEffect(() => {
    if (!nav || nav.simulating) return;
    let capWatchId: string | null = null;
    let webWatchId: number | null = null;

    if (Capacitor.isNativePlatform()) {
      void Geolocation.watchPosition({ enableHighAccuracy: true }, (update) => {
        if (!update) return;
        const pos = {
          lonWgs84: update.coords.longitude,
          latWgs84: update.coords.latitude,
          accuracyM: update.coords.accuracy,
          headingDeg: update.coords.heading ?? undefined,
          timestamp: update.timestamp,
        };
        setGpsPosition(pos);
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
        () => {
          // 权限拒绝时不阻断，允许用户点“模拟行进”预览
        },
        { enableHighAccuracy: true, maximumAge: 3000 }
      );
    }

    return () => {
      if (capWatchId) void Geolocation.clearWatch({ id: capWatchId });
      if (webWatchId !== null) navigator.geolocation.clearWatch(webWatchId);
    };
  }, [nav?.startedAt, nav?.simulating, setGpsPosition]);

  // 模拟行进（便于室内测试与演示导航 HUD）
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

  // 跟随视角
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

  return (
    <>
      {/* 顶部转向指引黑金条 */}
      <div className="fixed top-3 left-3 right-3 md:left-1/2 md:-translate-x-1/2 md:w-[460px] z-40 safe-top space-y-2">
        <div className="rounded-2xl bg-slate-900/96 backdrop-blur-md text-white shadow-2xl border border-slate-700 px-4 py-3 flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-emerald-500 flex items-center justify-center shrink-0">
            <ArrowUp className="w-6 h-6 text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-[11px] text-emerald-300 font-semibold">
              前方 {formatDistance(projection.distanceToNextStepM)}
            </div>
            <div className="text-sm font-bold leading-snug line-clamp-2">
              {projection.nextStep?.instruction ?? `前往 ${nav.destName}`}
            </div>
          </div>
          <button
            type="button"
            onClick={stopNavigation}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white shrink-0"
            title="退出导航"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 偏航提示条 */}
        {offRoute && (
          <div className="rounded-xl bg-amber-500 text-white px-3 py-2 shadow-lg flex items-center justify-between gap-2 text-xs font-semibold">
            <span className="flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              已偏离路线约 {Math.round(projection.distanceToRouteM)} m
            </span>
            <button
              type="button"
              onClick={() => void recalculateNavigationRoute()}
              className="px-2.5 py-1 rounded-lg bg-white text-amber-700 text-[11px] font-bold inline-flex items-center gap-1"
            >
              <RefreshCw className="w-3 h-3" />
              重算路线
            </button>
          </div>
        )}

        {/* 到达打卡提醒 */}
        {arrived && !dismissedArrive && (
          <div className="rounded-xl bg-emerald-600 text-white px-3 py-2.5 shadow-lg flex items-center justify-between gap-2 text-xs font-semibold">
            <span className="flex items-center gap-1.5 truncate">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              已抵达「{nav.destName}」附近
            </span>
            <div className="flex gap-1.5 shrink-0">
              {destPoi && !destPoi.visited && (
                <button
                  type="button"
                  onClick={() => {
                    void togglePoiVisited(destPoi.id);
                    setDismissedArrive(true);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-white text-emerald-700 text-[11px] font-bold"
                >
                  立即打卡
                </button>
              )}
              <button
                type="button"
                onClick={() => setDismissedArrive(true)}
                className="px-2 py-1 rounded-lg bg-emerald-700/70 text-white text-[11px]"
              >
                知道了
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 底部导航状态栏 */}
      <div className="fixed bottom-3 left-3 right-3 md:left-1/2 md:-translate-x-1/2 md:w-[460px] z-40 safe-bottom">
        <div className="rounded-2xl bg-white/98 backdrop-blur-md shadow-2xl border border-slate-200 px-4 py-3 flex items-center justify-between gap-2">
          <div>
            <div className="text-base font-bold text-slate-900">
              {formatDuration(projection.remainingDurationS)}
              <span className="text-xs font-medium text-slate-500 ml-2">
                剩余 {formatDistance(projection.remainingM)}
              </span>
            </div>
            <div className="text-[11px] text-slate-500">
              预计 {etaStr} 抵达 · {nav.destName}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setDismissedArrive(false);
                updateNavigationSession({ simulating: !nav.simulating });
                if (!nav.simulating) showToast('已开启模拟行进预览导航效果', 'info');
              }}
              className={`px-2.5 py-2 rounded-xl text-[11px] font-semibold flex items-center gap-1 border ${
                nav.simulating
                  ? 'bg-orange-500 text-white border-orange-500'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
              title="模拟沿路线行进"
            >
              {nav.simulating ? <Square className="w-3 h-3" /> : <Play className="w-3 h-3" />}
              <span>{nav.simulating ? '停止' : '模拟'}</span>
            </button>
            <button
              type="button"
              onClick={() => updateNavigationSession({ followGps: !nav.followGps })}
              className={`p-2 rounded-xl border ${
                nav.followGps
                  ? 'bg-sky-600 text-white border-sky-600'
                  : 'bg-slate-50 text-slate-600 border-slate-200'
              }`}
              title="切换视角跟随"
            >
              <Compass className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
