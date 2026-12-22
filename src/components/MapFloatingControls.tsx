import { useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { Compass, LocateFixed, Maximize2, Minus, Plus } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';

export function MapFloatingControls() {
  const watchIdRef = useRef<string | number | null>(null);
  const watchKindRef = useRef<'native' | 'web' | null>(null);

  const isTrackingGps = useAppStore((s) => s.isTrackingGps);
  const gpsPosition = useAppStore((s) => s.gpsPosition);
  const mapZoom = useAppStore((s) => s.mapZoom);
  const mapRotationRad = useAppStore((s) => s.mapRotationRad);
  const fitToActivePois = useAppStore((s) => s.fitToActivePois);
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
    // 已在持续定位时：再次点击先平滑居中当前位置，不再重复注册监听器
    if (isTrackingGps && gpsPosition && watchIdRef.current !== null) {
      flyTo(gpsPosition.lonWgs84, gpsPosition.latWgs84, Math.max(15, mapZoom));
      return;
    }

    try {
      if (Capacitor.isNativePlatform()) {
        await Geolocation.requestPermissions();
        const pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: true });
        const gps = {
          lonWgs84: pos.coords.longitude,
          latWgs84: pos.coords.latitude,
          accuracyM: pos.coords.accuracy,
          headingDeg: pos.coords.heading ?? undefined,
          timestamp: pos.timestamp,
        };
        setGpsPosition(gps);
        setIsTrackingGps(true);
        flyTo(gps.lonWgs84, gps.latWgs84, 15);
        showToast('已定位并开启持续跟随', 'success');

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
            });
          }
        );
        return;
      }

      if (!navigator.geolocation) {
        showToast('当前环境不支持 GPS 定位', 'error');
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
          };
          setGpsPosition(gps);
          setIsTrackingGps(true);
          flyTo(gps.lonWgs84, gps.latWgs84, 15);
          showToast('已获取当前位置并开启跟随', 'success');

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
              });
            },
            () => {
              // 静默忽略后续单次定位波动
            },
            { enableHighAccuracy: true, maximumAge: 5000 }
          );
        },
        () => {
          showToast('未能获取定位，请检查浏览器或系统定位权限', 'error');
        },
        { enableHighAccuracy: true, timeout: 10000 }
      );
    } catch {
      showToast('定位权限被拒绝或暂不可用', 'error');
    }
  };

  const btnCls = (active = false) =>
    `w-10 h-10 rounded-xl shadow-md border flex items-center justify-center transition ${
      active
        ? 'bg-slate-900 text-white border-slate-900'
        : 'bg-white/95 backdrop-blur-md text-slate-700 border-slate-200/80 hover:bg-slate-50'
    }`;

  const rotationDeg = (mapRotationRad * 180) / Math.PI;
  const showCompass = Math.abs(rotationDeg) > 1;

  return (
    <div className="flex flex-col items-center gap-2 z-20">
      {showCompass && (
        <button
          type="button"
          onClick={resetNorth}
          title="复位正北"
          className={btnCls(false)}
        >
          <Compass
            className="w-5 h-5 text-rose-500 transition-transform"
            style={{ transform: `rotate(${rotationDeg}deg)` }}
          />
        </button>
      )}

      <div className="flex flex-col bg-white/95 backdrop-blur-md rounded-xl shadow-md border border-slate-200/80 overflow-hidden">
        <button
          type="button"
          onClick={() => zoomBy(1)}
          title="放大"
          className="w-10 h-9 flex items-center justify-center text-slate-700 hover:bg-slate-100 border-b border-slate-200/70"
        >
          <Plus className="w-4 h-4" />
        </button>
        <div className="w-10 py-1 text-center text-[10px] font-bold text-slate-500 bg-slate-50/70 border-b border-slate-200/70">
          Z{Math.round(mapZoom)}
        </div>
        <button
          type="button"
          onClick={() => zoomBy(-1)}
          title="缩小"
          className="w-10 h-9 flex items-center justify-center text-slate-700 hover:bg-slate-100"
        >
          <Minus className="w-4 h-4" />
        </button>
      </div>

      <button
        type="button"
        onClick={fitToActivePois}
        title="缩放至当前行程全部点位"
        className={btnCls(false)}
      >
        <Maximize2 className="w-4 h-4" />
      </button>

      <button
        type="button"
        onClick={() => void handleLocate()}
        title="GPS 定位当前位置"
        className={btnCls(isTrackingGps)}
      >
        <LocateFixed className="w-4 h-4" />
      </button>
    </div>
  );
}
