import { useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { Compass, Eraser, LocateFixed, Maximize2, Minus, Plus } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';

export function MapFloatingControls() {
  const watchIdRef = useRef<string | number | null>(null);
  const watchKindRef = useRef<'native' | 'web' | null>(null);

  const isTrackingGps = useAppStore((s) => s.isTrackingGps);
  const gpsPosition = useAppStore((s) => s.gpsPosition);
  const mapZoom = useAppStore((s) => s.mapZoom);
  const mapRotationRad = useAppStore((s) => s.mapRotationRad);
  const searchedPois = useAppStore((s) => s.searchedPois);
  const pinnedAois = useAppStore((s) => s.pinnedAois);
  const singleRoutePreview = useAppStore((s) => s.singleRoutePreview);
  const navigationSession = useAppStore((s) => s.navigationSession);
  const cachedRoutes = useAppStore((s) => s.cachedRoutes);
  const activeTripId = useAppStore((s) => s.activeTripId);
  const routeMode = useAppStore((s) => s.routeMode);

  const fitToActivePois = useAppStore((s) => s.fitToActivePois);
  const collapseAllSheets = useAppStore((s) => s.collapseAllSheets);
  const clearAllMapOverlaysAndRoutes = useAppStore((s) => s.clearAllMapOverlaysAndRoutes);
  const setGpsPosition = useAppStore((s) => s.setGpsPosition);
  const setIsTrackingGps = useAppStore((s) => s.setIsTrackingGps);
  const flyTo = useAppStore((s) => s.flyTo);
  const zoomBy = useAppStore((s) => s.zoomBy);
  const resetNorth = useAppStore((s) => s.resetNorth);
  const showToast = useAppStore((s) => s.showToast);

  const stopWatch = () => {
    if (watchIdRef.current === null) return;
    if (watchKindRef.current === 'native' && typeof watchIdRef.current === 'string') {
      void Geolocation.clearWatch({ id: watchIdRef.current });
    } else if (watchKindRef.current === 'web' && typeof watchIdRef.current === 'number') {
      navigator.geolocation?.clearWatch(watchIdRef.current);
    }
    watchIdRef.current = null;
    watchKindRef.current = null;
  };

  useEffect(() => {
    return () => {
      stopWatch();
    };
  }, []);

  const handleLocate = async () => {
    if (isTrackingGps && gpsPosition && !gpsPosition.isCached && watchIdRef.current !== null) {
      flyTo(gpsPosition.lonWgs84, gpsPosition.latWgs84, Math.max(15, mapZoom));
      return;
    }

    const fallbackToSavedLocation = (reason: string) => {
      const saved = useAppStore.getState().settings.lastKnownLocation;
      if (saved) {
        const cached = { ...saved, isCached: true };
        setGpsPosition(cached);
        flyTo(cached.lonWgs84, cached.latWgs84, Math.max(14, mapZoom));
        const timeStr = new Date(saved.timestamp).toLocaleString('zh-CN', {
          month: 'numeric',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        });
        showToast(`${reason}，已显示上次保存的位置（${timeStr}）`, 'info');
      } else {
        showToast(`${reason}，请检查系统定位权限或开启位置服务`, 'error');
      }
    };

    try {
      if (Capacitor.isNativePlatform()) {
        await Geolocation.requestPermissions();
        const pos = await Geolocation.getCurrentPosition({
          enableHighAccuracy: true,
          timeout: 8000,
        });
        const gps = {
          lonWgs84: pos.coords.longitude,
          latWgs84: pos.coords.latitude,
          accuracyM: pos.coords.accuracy,
          headingDeg: pos.coords.heading ?? undefined,
          timestamp: pos.timestamp,
          isCached: false,
        };
        setGpsPosition(gps);
        setIsTrackingGps(true);
        flyTo(gps.lonWgs84, gps.latWgs84, 15);
        showToast('已定位并保存当前位置', 'success');

        stopWatch();
        watchKindRef.current = 'native';
        watchIdRef.current = await Geolocation.watchPosition(
          { enableHighAccuracy: true },
          (update) => {
            if (!update) return;
            setGpsPosition({
              lonWgs84: update.coords.longitude,
              latWgs84: update.coords.latitude,
              accuracyM: update.coords.accuracy,
              headingDeg: update.coords.heading ?? undefined,
              timestamp: update.timestamp,
              isCached: false,
            });
          }
        );
        return;
      }

      if (!navigator.geolocation) {
        fallbackToSavedLocation('当前环境不支持实时定位');
        return;
      }

      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const gps = {
            lonWgs84: pos.coords.longitude,
            latWgs84: pos.coords.latitude,
            accuracyM: pos.coords.accuracy,
            headingDeg: pos.coords.heading ?? undefined,
            timestamp: pos.timestamp,
            isCached: false,
          };
          setGpsPosition(gps);
          setIsTrackingGps(true);
          flyTo(gps.lonWgs84, gps.latWgs84, 15);
          showToast('已获取当前位置并自动保存', 'success');

          stopWatch();
          watchKindRef.current = 'web';
          watchIdRef.current = navigator.geolocation.watchPosition(
            (update) => {
              setGpsPosition({
                lonWgs84: update.coords.longitude,
                latWgs84: update.coords.latitude,
                accuracyM: update.coords.accuracy,
                headingDeg: update.coords.heading ?? undefined,
                timestamp: update.timestamp,
                isCached: false,
              });
            },
            () => {},
            { enableHighAccuracy: true, maximumAge: 5000 }
          );
        },
        () => {
          fallbackToSavedLocation('暂未获取到实时定位');
        },
        { enableHighAccuracy: true, timeout: 10000 }
      );
    } catch {
      fallbackToSavedLocation('定位权限未开启或服务不可用');
    }
  };

  const rotationDeg = (mapRotationRad * 180) / Math.PI;
  const showCompass = Math.abs(rotationDeg) > 1;
  const hasActiveTripRoute = cachedRoutes.some(
    (r) => r.id === `route_${activeTripId}_${routeMode}`
  );
  const canErase =
    searchedPois.length > 0 ||
    Object.keys(pinnedAois).length > 0 ||
    Boolean(singleRoutePreview) ||
    Boolean(navigationSession) ||
    hasActiveTripRoute;

  return (
    <div className="flex flex-col items-center gap-2.5 z-20">
      {canErase && (
        <button
          type="button"
          onClick={() => void clearAllMapOverlaysAndRoutes()}
          title="清除路线、导航与临时搜索标记"
          aria-label="清除路线与临时标记"
          className="atlas-press atlas-glass w-10 h-10 rounded-full flex items-center justify-center text-[#ea6a24] hover:bg-[#eae3d2]"
        >
          <Eraser className="w-4 h-4" />
        </button>
      )}

      {showCompass && (
        <button
          type="button"
          onClick={resetNorth}
          title="复位正北"
          className="atlas-press atlas-glass w-10 h-10 rounded-full flex items-center justify-center text-[#d95d39]"
        >
          <Compass
            className="w-5 h-5 transition-transform"
            style={{ transform: `rotate(${rotationDeg}deg)` }}
          />
        </button>
      )}

      {/* 圆润药丸缩放仪器柱 */}
      <div className="atlas-glass rounded-full flex flex-col items-center overflow-hidden p-0.5">
        <button
          type="button"
          onClick={() => zoomBy(1)}
          title="放大"
          className="atlas-press w-9 h-9 rounded-full flex items-center justify-center text-[#1c2420] hover:bg-[#eae3d2]"
        >
          <Plus className="w-4 h-4" />
        </button>
        <div className="w-9 py-1 text-center text-[10px] font-instrument font-bold text-[#5f6862]">
          Z{Math.round(mapZoom)}
        </div>
        <button
          type="button"
          onClick={() => zoomBy(-1)}
          title="缩小"
          className="atlas-press w-9 h-9 rounded-full flex items-center justify-center text-[#1c2420] hover:bg-[#eae3d2]"
        >
          <Minus className="w-4 h-4" />
        </button>
      </div>

      <button
        type="button"
        onClick={() => {
          collapseAllSheets();
          fitToActivePois();
        }}
        title="缩放至当前行程全部点位"
        className="atlas-press atlas-glass w-10 h-10 rounded-full flex items-center justify-center text-[#1c2420] hover:bg-[#eae3d2]"
      >
        <Maximize2 className="w-4 h-4" />
      </button>

      <button
        type="button"
        onClick={() => void handleLocate()}
        title="GPS 定位当前位置"
        className={`atlas-press w-10 h-10 rounded-full flex items-center justify-center shadow-md border ${
          isTrackingGps
            ? 'bg-[#1e5641] text-[#f6f2e9] border-[#1e5641]'
            : 'atlas-glass text-[#1c2420] hover:bg-[#eae3d2]'
        }`}
      >
        <LocateFixed className="w-4 h-4" />
      </button>
    </div>
  );
}
