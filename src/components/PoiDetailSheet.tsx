import { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Camera as CapCamera, CameraResultType, CameraSource } from '@capacitor/camera';
import {
  Camera,
  CheckCircle2,
  Circle,
  Clock,
  Copy,
  MapPin,
  Navigation,
  Phone,
  Star,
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
  const navigationSession = useAppStore((s) => s.navigationSession);

  const setSelectedPoiId = useAppStore((s) => s.setSelectedPoiId);
  const togglePoiVisited = useAppStore((s) => s.togglePoiVisited);
  const updatePoi = useAppStore((s) => s.updatePoi);
  const deletePoiWithUndo = useAppStore((s) => s.deletePoiWithUndo);
  const addPoiPhoto = useAppStore((s) => s.addPoiPhoto);
  const removePoiPhoto = useAppStore((s) => s.removePoiPhoto);
  const openSingleRoutePreview = useAppStore((s) => s.openSingleRoutePreview);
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

  if (!poi || navigationSession) return null;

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

  const handleCopyCoord = async () => {
    const txt = formatCoord(poi.lonWgs84, poi.latWgs84, 6);
    try {
      await navigator.clipboard.writeText(txt);
      showToast(`已复制 WGS-84：${txt}`, 'success');
    } catch {
      showToast('复制失败', 'error');
    }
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
        // cancelled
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
    <div className="fixed z-40 bottom-3 left-3 right-3 md:left-1/2 md:-translate-x-1/2 md:w-[420px] max-h-[calc(100dvh-100px)] flex flex-col bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-200 overflow-hidden safe-bottom">
      <div className="px-4 py-3 border-b border-slate-100 bg-white flex items-start justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-bold text-white ${
                poi.visited ? 'bg-emerald-500' : 'bg-orange-500'
              }`}
            >
              {poi.visited ? '已打卡' : `第 ${poi.orderIndex + 1} 站`}
            </span>
            <h3 className="text-sm font-bold text-slate-900 truncate">{poi.name}</h3>
            {poi.rating && (
              <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded">
                <Star className="w-2.5 h-2.5 fill-amber-500" />
                {poi.rating}
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-500 mt-1 flex items-center gap-1 truncate">
            <MapPin className="w-3 h-3 shrink-0" />
            <span>{poi.address || poi.category || '无详细地址'}</span>
          </p>
        </div>
        <button
          type="button"
          onClick={() => setSelectedPoiId(null)}
          aria-label="关闭详情"
          className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 space-y-3 flex-1 min-h-0 overflow-y-auto thin-scroll bg-white text-slate-900">
        {/* 主操作：到这去 / 打卡 / 删除（可撤销） */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              void openSingleRoutePreview({
                id: poi.id,
                name: poi.name,
                coord: { lon: poi.lonWgs84, lat: poi.latWgs84 },
              })
            }
            className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold transition"
          >
            <Navigation className="w-4 h-4" />
            <span>到这去</span>
          </button>
          <button
            type="button"
            onClick={() => void togglePoiVisited(poi.id)}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-semibold transition ${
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
            <span>{poi.visited ? '已打卡' : '立即打卡'}</span>
          </button>
          <button
            type="button"
            onClick={() => void deletePoiWithUndo(poi.id)}
            className="p-2.5 rounded-xl border border-slate-200 text-slate-400 hover:text-rose-600 hover:border-rose-200"
            title="删除此点（可撤销）"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>

        {/* 坐标 + 电话 + 营业时间 */}
        <div className="rounded-xl bg-slate-50 px-3 py-2 space-y-1 text-[11px] text-slate-600">
          <div className="flex items-center justify-between gap-2">
            <span>WGS-84：{formatCoord(poi.lonWgs84, poi.latWgs84, 5)}</span>
            <div className="flex items-center gap-2 shrink-0">
              {distFromGps !== null && (
                <span className="font-semibold text-sky-700">距我 {formatDistance(distFromGps)}</span>
              )}
              <button
                type="button"
                onClick={() => void handleCopyCoord()}
                className="inline-flex items-center gap-0.5 text-sky-600 hover:underline"
              >
                <Copy className="w-3 h-3" />
                复制
              </button>
            </div>
          </div>
          {poi.businessHours && (
            <div className="flex items-center gap-1.5 text-slate-500">
              <Clock className="w-3 h-3 shrink-0" />
              <span>营业时间：{poi.businessHours}</span>
            </div>
          )}
          {poi.tel && (
            <div className="flex items-center gap-1.5 text-slate-500">
              <Phone className="w-3 h-3 shrink-0" />
              <a href={`tel:${poi.tel.split('/')[0].trim()}`} className="text-sky-700 hover:underline">
                {poi.tel}
              </a>
            </div>
          )}
        </div>

        {/* 在线实景图（如有） */}
        {poi.remotePhotos && poi.remotePhotos.length > 0 && (
          <div className="flex gap-2 overflow-x-auto thin-scroll pb-0.5">
            {poi.remotePhotos.map((url, idx) => (
              <img
                key={idx}
                src={url}
                alt={poi.name}
                className="w-24 h-16 object-cover rounded-lg shrink-0 bg-slate-100"
              />
            ))}
          </div>
        )}

        {/* 所属行程 + 停留时长 / 闭馆时间 */}
        <div className="grid grid-cols-3 gap-2 text-[11px]">
          <label className="space-y-0.5">
            <span className="text-slate-500">所属行程</span>
            <select
              value={poi.tripId}
              onChange={(e) => void updatePoi(poi.id, { tripId: e.target.value })}
              className="w-full text-[11px] text-slate-900 border border-slate-200 rounded-lg px-1.5 py-1 bg-white outline-none"
            >
              {trips.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-0.5">
            <span className="text-slate-500">停留(分钟)</span>
            <input
              type="number"
              min={0}
              max={600}
              step={15}
              value={poi.stayMinutes ?? 60}
              onChange={(e) => void updatePoi(poi.id, { stayMinutes: Number(e.target.value) || 0 })}
              className="w-full text-[11px] text-slate-900 bg-white border border-slate-200 rounded-lg px-2 py-1 outline-none"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-slate-500">闭馆时间</span>
            <input
              type="time"
              value={poi.closeTime ?? ''}
              onChange={(e) => void updatePoi(poi.id, { closeTime: e.target.value || undefined })}
              className="w-full text-[11px] text-slate-900 bg-white border border-slate-200 rounded-lg px-1.5 py-1 outline-none"
            />
          </label>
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
            className="w-full text-xs text-slate-900 bg-white border border-slate-200 rounded-xl p-2.5 outline-none focus:border-slate-500 resize-none"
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
                <div key={item.ref} className="relative rounded-lg overflow-hidden aspect-square bg-slate-100">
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
