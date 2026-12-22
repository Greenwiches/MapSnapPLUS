import { useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import {
  Download,
  FileOutput,
  Layers,
  LocateFixed,
  Maximize2,
  Settings,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';

export function MapFloatingControls() {
  const watchIdRef = useRef<string | number | null>(null);

  const activeTab = useAppStore((s) => s.activeTab);
  const isTrackingGps = useAppStore((s) => s.isTrackingGps);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const fitToActivePois = useAppStore((s) => s.fitToActivePois);
  const setGpsPosition = useAppStore((s) => s.setGpsPosition);
  const setIsTrackingGps = useAppStore((s) => s.setIsTrackingGps);
  const flyTo = useAppStore((s) => s.flyTo);
  const showToast = useAppStore((s) => s.showToast);

  const handleLocate = async () => {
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
        showToast('已定位至当前 GPS 位置', 'success');

        if (watchIdRef.current === null) {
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
        }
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
          showToast('已获取当前位置（WGS-84）', 'success');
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

  return (
    <div className="flex flex-col gap-2 z-20">
      <button
        type="button"
        onClick={() => setActiveTab('layers')}
        title="底图与注记图层"
        className={btnCls(activeTab === 'layers')}
      >
        <Layers className="w-4 h-4" />
      </button>
      <button
        type="button"
        onClick={() => setActiveTab('offline')}
        title="离线瓦片下载"
        className={btnCls(activeTab === 'offline')}
      >
        <Download className="w-4 h-4" />
      </button>
      <button
        type="button"
        onClick={() => setActiveTab('export')}
        title="导出至 ArcGIS"
        className={btnCls(activeTab === 'export')}
      >
        <FileOutput className="w-4 h-4" />
      </button>
      <button
        type="button"
        onClick={() => setActiveTab('settings')}
        title="API Key 与存储设置"
        className={btnCls(activeTab === 'settings')}
      >
        <Settings className="w-4 h-4" />
      </button>
      <div className="h-px bg-slate-300/60 mx-1" />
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
