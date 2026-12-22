import { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Camera as CapCamera, CameraResultType, CameraSource } from '@capacitor/camera';
import {
  Camera,
  CheckCircle2,
  Circle,
  MapPin,
  Navigation,
  Trash2,
  X,
} from 'lucide-react';
import { formatCoord } from '../geo/crs';
import { formatDistance, haversineDistanceM } from '../geo/distance';
import { getPhotoBlob } from '../storage/blobAdapter';
import { useAppStore } from '../store/useAppStore';

export function PoiDetailSheet() {
  const selectedPoiId = useAppStore((s) => s.selectedPoiId);
  const pois = useAppStore((s) => s.pois);
  const trips = useAppStore((s) => s.trips);
  const settings = useAppStore((s) => s.settings);
  const gpsPosition = useAppStore((s) => s.gpsPosition);

  const setSelectedPoiId = useAppStore((s) => s.setSelectedPoiId);
  const togglePoiVisited = useAppStore((s) => s.togglePoiVisited);
  const updatePoi = useAppStore((s) => s.updatePoi);
  const deletePoi = useAppStore((s) => s.deletePoi);
  const addPoiPhoto = useAppStore((s) => s.addPoiPhoto);
  const removePoiPhoto = useAppStore((s) => s.removePoiPhoto);
  const flyTo = useAppStore((s) => s.flyTo);
  const showToast = useAppStore((s) => s.showToast);

  const poi = pois.find((p) => p.id === selectedPoiId);
  const [noteDraft, setNoteDraft] = useState('');
  const [photoUrls, setPhotoUrls] = useState<Array<{ ref: string; url: string }>>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setNoteDraft(poi?.note ?? '');
  }, [poi?.id, poi?.note]);

  useEffect(() => {
    if (!poi || poi.photoRefs.length === 0) {
      setPhotoUrls([]);
      return;
    }
    let cancelled = false;
    const created: string[] = [];
    Promise.all(
      poi.photoRefs.map(async (ref) => {
        const blob = await getPhotoBlob(ref, settings);
        if (!blob) return null;
        const url = URL.createObjectURL(blob);
        created.push(url);
        return { ref, url };
      })
    ).then((items) => {
      if (!cancelled) {
        setPhotoUrls(items.filter((x): x is { ref: string; url: string } => x !== null));
      }
    });
    return () => {
      cancelled = true;
      created.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [poi?.id, poi?.photoRefs.join(','), settings]);

  if (!poi) return null;

  const distFromGps = gpsPosition
    ? haversineDistanceM(
        { lon: gpsPosition.lonWgs84, lat: gpsPosition.latWgs84 },
        { lon: poi.lonWgs84, lat: poi.latWgs84 }
      )
    : null;

  const handleSaveNote = async () => {
    if (noteDraft === poi.note) return;
    await updatePoi(poi.id, { note: noteDraft });
    showToast('笔记已保存', 'success');
  };

  const handleAddPhoto = async () => {
    if (Capacitor.isNativePlatform()) {
      try {
        const photo = await CapCamera.getPhoto({
          quality: 75,
          resultType: CameraResultType.Base64,
          source: CameraSource.Prompt,
          promptLabelHeader: '添加现场照片',
          promptLabelPhoto: '从相册选择',
          promptLabelPicture: '拍照记录',
        });
        if (!photo.base64String) return;
        const bin = atob(photo.base64String);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const blob = new Blob([bytes], { type: `image/${photo.format || 'jpeg'}` });
        await addPoiPhoto(poi.id, blob, photo.format || 'jpg');
      } catch {
        // 用户取消拍照忽略
      }
      return;
    }
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
    await addPoiPhoto(poi.id, file, ext);
    e.target.value = '';
  };

  return (
    <div className="fixed z-40 bottom-3 left-3 right-3 md:left-[376px] md:right-auto md:w-[360px] max-h-[calc(100dvh-92px)] flex flex-col bg-white/98 backdrop-blur-md rounded-2xl shadow-2xl border border-slate-200 overflow-hidden safe-bottom">
      <div className="px-4 py-3 border-b border-slate-100 flex items-start justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-bold text-white ${
                poi.visited ? 'bg-emerald-500' : 'bg-orange-500'
              }`}
            >
              {poi.visited ? '已打卡' : `第 ${poi.orderIndex + 1} 站`}
            </span>
            <h3 className="text-sm font-bold text-slate-900 truncate">{poi.name}</h3>
          </div>
          <p className="text-[11px] text-slate-500 mt-1 flex items-center gap-1 truncate">
            <MapPin className="w-3 h-3 shrink-0" />
            <span>{poi.address || poi.category || '无详细地址'}</span>
          </p>
        </div>
        <button
          type="button"
          onClick={() => setSelectedPoiId(null)}
          className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 space-y-3 flex-1 min-h-0 overflow-y-auto thin-scroll">
        {/* 坐标与距离 */}
        <div className="flex items-center justify-between text-[11px] bg-slate-50 rounded-xl px-3 py-2 text-slate-600">
          <span>WGS-84：{formatCoord(poi.lonWgs84, poi.latWgs84, 5)}</span>
          {distFromGps !== null && (
            <span className="font-semibold text-sky-700">距我 {formatDistance(distFromGps)}</span>
          )}
        </div>

        {/* 操作按钮 */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void togglePoiVisited(poi.id)}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold transition ${
              poi.visited
                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                : 'bg-orange-500 text-white hover:bg-orange-600'
            }`}
          >
            {poi.visited ? (
              <CheckCircle2 className="w-4 h-4" />
            ) : (
              <Circle className="w-4 h-4" />
            )}
            <span>{poi.visited ? '已完成打卡' : '立即打卡'}</span>
          </button>
          <button
            type="button"
            onClick={() => flyTo(poi.lonWgs84, poi.latWgs84, 17)}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs text-slate-700 flex items-center gap-1"
          >
            <Navigation className="w-3.5 h-3.5" />
            定位
          </button>
          <button
            type="button"
            onClick={() => void deletePoi(poi.id)}
            className="p-2 rounded-xl border border-slate-200 text-slate-400 hover:text-rose-600 hover:border-rose-200"
            title="删除此点"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>

        {poi.visitedAt && (
          <p className="text-[11px] text-emerald-700">
            打卡时间：{new Date(poi.visitedAt).toLocaleString('zh-CN')}
          </p>
        )}

        {/* 所属行程切换 */}
        <div className="flex items-center gap-2 text-xs">
          <span className="text-slate-500 shrink-0">所属行程：</span>
          <select
            value={poi.tripId}
            onChange={(e) => void updatePoi(poi.id, { tripId: e.target.value })}
            className="flex-1 text-xs border border-slate-200 rounded-lg px-2 py-1 bg-white outline-none"
          >
            {trips.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>

        {/* 文字笔记 */}
        <div className="space-y-1">
          <label className="text-[11px] font-medium text-slate-500">现场笔记（导出 ArcGIS 会写入属性表）</label>
          <textarea
            rows={2}
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            onBlur={() => void handleSaveNote()}
            placeholder="记录开放时间、机位、停车位置或现场观察..."
            className="w-full text-xs border border-slate-200 rounded-xl p-2.5 outline-none focus:border-slate-500 resize-none"
          />
        </div>

        {/* 现场照片 */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-slate-500">
              现场照片 ({poi.photoRefs.length})
            </span>
            <button
              type="button"
              onClick={() => void handleAddPhoto()}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 hover:text-sky-800 bg-sky-50 px-2 py-1 rounded-lg"
            >
              <Camera className="w-3.5 h-3.5" />
              拍照/添加
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => void handleFileChange(e)}
              className="hidden"
            />
          </div>
          {photoUrls.length > 0 && (
            <div className="grid grid-cols-3 gap-2">
              {photoUrls.map((item) => (
                <div key={item.ref} className="relative group rounded-lg overflow-hidden aspect-square bg-slate-100">
                  <img src={item.url} alt="现场照片" className="w-full h-full object-cover" />
                  <button
                    type="button"
                    onClick={() => void removePoiPhoto(poi.id, item.ref)}
                    className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/60 text-white flex items-center justify-center opacity-90"
                    title="移除照片"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
