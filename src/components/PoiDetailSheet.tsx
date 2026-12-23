import { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Camera as CapCamera, CameraResultType, CameraSource } from '@capacitor/camera';
import {
  Camera,
  CheckCircle2,
  Circle,
  Clock,
  Copy,
  DoorOpen,
  Loader2,
  MapPin,
  Maximize2,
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
import { DraggableSheet } from './DraggableSheet';
import { activeMapControllerRef } from './MapCanvas';

export function PoiDetailSheet() {
  const selectedPoiId = useAppStore((s) => s.selectedPoiId);
  const previewCandidate = useAppStore((s) => s.previewCandidate);
  const activePoiEnrichment = useAppStore((s) => s.activePoiEnrichment);
  const loadingPoiEnrichment = useAppStore((s) => s.loadingPoiEnrichment);
  const pois = useAppStore((s) => s.pois);
  const trips = useAppStore((s) => s.trips);
  const settings = useAppStore((s) => s.settings);
  const gpsPosition = useAppStore((s) => s.gpsPosition);
  const navigationSession = useAppStore((s) => s.navigationSession);

  const setSelectedPoiId = useAppStore((s) => s.setSelectedPoiId);
  const setPreviewCandidate = useAppStore((s) => s.setPreviewCandidate);
  const addPoiFromCandidate = useAppStore((s) => s.addPoiFromCandidate);
  const selectRelatedGate = useAppStore((s) => s.selectRelatedGate);
  const togglePoiVisited = useAppStore((s) => s.togglePoiVisited);
  const updatePoi = useAppStore((s) => s.updatePoi);
  const deletePoiWithUndo = useAppStore((s) => s.deletePoiWithUndo);
  const addPoiPhoto = useAppStore((s) => s.addPoiPhoto);
  const removePoiPhoto = useAppStore((s) => s.removePoiPhoto);
  const openSingleRoutePreview = useAppStore((s) => s.openSingleRoutePreview);
  const showToast = useAppStore((s) => s.showToast);

  const poi = selectedPoiId ? pois.find((p) => p.id === selectedPoiId) : undefined;
  const candidate = !poi ? previewCandidate : null;

  const [noteDraft, setNoteDraft] = useState('');
  const [sheetCollapsed, setSheetCollapsed] = useState(false);
  const [photoUrls, setPhotoUrls] = useState<Array<{ ref: string; url: string }>>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setSheetCollapsed(false);
  }, [poi?.id, candidate?.id]);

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

  if ((!poi && !candidate) || navigationSession) return null;

  const activeName = poi ? poi.name : candidate!.name;
  const activeAddress = poi
    ? poi.address || poi.category || '无详细地址'
    : candidate!.address || candidate!.category || '无详细地址';
  const activeLon = poi ? poi.lonWgs84 : candidate!.lonWgs84;
  const activeLat = poi ? poi.latWgs84 : candidate!.latWgs84;
  const activeRating = poi ? poi.rating : candidate!.rating;
  const activeHours = poi ? poi.businessHours : candidate!.businessHours;
  const activeTel = poi ? poi.tel : candidate!.tel;
  const activeRemotePhotos = poi ? poi.remotePhotos : candidate!.remotePhotos;

  const distFromGps = gpsPosition
    ? haversineDistanceM(
        { lon: gpsPosition.lonWgs84, lat: gpsPosition.latWgs84 },
        { lon: activeLon, lat: activeLat }
      )
    : null;

  const handleClose = () => {
    setSelectedPoiId(null);
    setPreviewCandidate(null);
  };

  const handleSaveNote = async () => {
    if (!poi || noteDraft === poi.note) return;
    await updatePoi(poi.id, { note: noteDraft });
    showToast('备注已保存', 'success');
  };

  const handleCopyCoord = async () => {
    const txt = formatCoord(activeLon, activeLat, 6);
    try {
      await navigator.clipboard.writeText(txt);
      showToast(`已复制 WGS-84：${txt}`, 'success');
    } catch {
      showToast('复制失败', 'error');
    }
  };

  const handleAddPhoto = async () => {
    if (!poi) return;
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
    if (!poi) return;
    const file = e.target.files?.[0];
    if (!file) return;
    const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
    await addPoiPhoto(poi.id, file, ext);
    e.target.value = '';
  };

  const gates = activePoiEnrichment?.gates ?? [];
  const aoi = activePoiEnrichment?.aoi;

  return (
    <DraggableSheet
      collapsed={sheetCollapsed}
      onCollapsedChange={setSheetCollapsed}
      className="fixed z-40 bottom-3.5 left-3.5 right-3.5 md:left-1/2 md:-translate-x-1/2 md:w-[444px] max-h-[calc(100dvh-100px)] flex flex-col safe-bottom"
      peekContent={
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                poi ? (poi.visited ? 'bg-[#2a7b5c]' : 'bg-[#d95d39]') : 'bg-[#1e5641]'
              }`}
            />
            <span className="text-sm font-bold font-editorial text-[#1c2420] truncate">
              {activeName}
            </span>
          </div>
          {poi ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void openSingleRoutePreview({
                  id: poi.id,
                  name: poi.name,
                  coord: { lon: poi.lonWgs84, lat: poi.latWgs84 },
                });
              }}
              className="atlas-press shrink-0 px-3 py-1 rounded-full bg-[#1e5641] text-[#f6f2e9] text-[11px] font-semibold inline-flex items-center gap-1"
            >
              <Navigation className="w-3 h-3" />
              到这去
            </button>
          ) : (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (candidate) void addPoiFromCandidate(candidate);
              }}
              className="atlas-press shrink-0 px-3 py-1 rounded-full bg-[#d95d39] text-[#f6f2e9] text-[11px] font-semibold inline-flex items-center gap-1"
            >
              <Star className="w-3 h-3 fill-[#f6f2e9]" />
              收藏
            </button>
          )}
        </div>
      }
      header={
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              {poi && (
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wide text-[#f6f2e9] ${
                    poi.visited ? 'bg-[#2a7b5c]' : 'bg-[#d95d39]'
                  }`}
                >
                  {poi.visited ? '已打卡' : `第 ${poi.orderIndex + 1} 站`}
                </span>
              )}
              <h3 className="text-[17px] font-bold font-editorial text-[#1c2420] truncate">
                {activeName}
              </h3>
              {activeRating && (
                <span className="inline-flex items-center gap-0.5 text-[10px] font-instrument font-bold text-[#b88028] bg-[#b88028]/14 px-2 py-0.5 rounded-full">
                  <Star className="w-2.5 h-2.5 fill-[#b88028]" />
                  {activeRating}
                </span>
              )}
            </div>
            <p className="text-[11.5px] text-[#5f6862] mt-1 flex items-center gap-1 truncate">
              <MapPin className="w-3.5 h-3.5 shrink-0 text-[#b88028]" />
              <span>{activeAddress}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="关闭详情"
            className="atlas-press w-8 h-8 rounded-full bg-[#eae3d2] hover:bg-[#e0d7c3] text-[#1c2420] flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      }
    >
      <div className="p-4 space-y-3.5 text-[#1c2420]">
        {/* 主操作栏 */}
        {poi ? (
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
              className="atlas-press flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-2xl bg-[#1e5641] hover:bg-[#164232] text-[#f6f2e9] text-xs font-semibold"
            >
              <Navigation className="w-4 h-4" />
              <span>到这去</span>
            </button>
            <button
              type="button"
              onClick={() => void togglePoiVisited(poi.id)}
              className={`atlas-press flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-2xl text-xs font-semibold ${
                poi.visited
                  ? 'bg-[#2a7b5c]/16 text-[#1e5641] hover:bg-[#2a7b5c]/24'
                  : 'bg-[#d95d39] text-[#f6f2e9] hover:bg-[#be4b2a]'
              }`}
            >
              {poi.visited ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                <Circle className="w-4 h-4" />
              )}
              <span>{poi.visited ? '已打卡' : '标记已到'}</span>
            </button>
            <button
              type="button"
              onClick={() => void deletePoiWithUndo(poi.id)}
              className="atlas-press w-10 h-10 rounded-2xl bg-[#eae3d2] hover:bg-[#e8d5d0] text-[#5f6862] hover:text-[#b43c2a] flex items-center justify-center shrink-0"
              title="删除此地点（4秒内可撤销）"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => candidate && void addPoiFromCandidate(candidate)}
              className="atlas-press flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-2xl bg-[#d95d39] hover:bg-[#be4b2a] text-[#f6f2e9] text-xs font-bold shadow-sm"
            >
              <Star className="w-4 h-4 fill-[#f6f2e9]" />
              <span>收藏到地图</span>
            </button>
            <button
              type="button"
              onClick={() =>
                candidate &&
                void openSingleRoutePreview({
                  id: candidate.id,
                  name: candidate.name,
                  coord: { lon: candidate.lonWgs84, lat: candidate.latWgs84 },
                })
              }
              className="atlas-press flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-2xl bg-[#1e5641] hover:bg-[#164232] text-[#f6f2e9] text-xs font-semibold"
            >
              <Navigation className="w-4 h-4" />
              <span>到这去</span>
            </button>
          </div>
        )}

        {/* 坐标信息块 */}
        <div className="rounded-2xl bg-[#eae3d2] px-3.5 py-2.5 space-y-1.5 text-[11px] text-[#1c2420]">
          <div className="flex items-center justify-between gap-2">
            <span className="font-instrument">
              WGS-84 · {formatCoord(activeLon, activeLat, 5)}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              {distFromGps !== null && (
                <span className="font-instrument font-semibold text-[#1e5641]">
                  {gpsPosition?.isCached ? '距上次 ' : '距当前 '}
                  {formatDistance(distFromGps)}
                </span>
              )}
              <button
                type="button"
                onClick={() => void handleCopyCoord()}
                className="inline-flex items-center gap-0.5 text-[#1e5641] font-semibold hover:underline"
              >
                <Copy className="w-3 h-3" />
                复制
              </button>
            </div>
          </div>
          {activeHours && (
            <div className="flex items-center gap-1.5 text-[#5f6862]">
              <Clock className="w-3 h-3 shrink-0" />
              <span>营业时间：{activeHours}</span>
            </div>
          )}
          {activeTel && (
            <div className="flex items-center gap-1.5 text-[#5f6862]">
              <Phone className="w-3 h-3 shrink-0" />
              <a
                href={`tel:${activeTel.split('/')[0].trim()}`}
                className="text-[#1e5641] hover:underline font-instrument"
              >
                {activeTel}
              </a>
            </div>
          )}
        </div>

        {/* AOI 区域边界提示与查看全貌 */}
        {aoi && (
          <div className="rounded-2xl bg-[#ea6a24]/10 border border-[#ea6a24]/30 px-3.5 py-2 flex items-center justify-between gap-2">
            <div className="text-[11px] text-[#a3420f] min-w-0 truncate">
              已在地图高亮 <b>{aoi.name}</b> 范围轮廓
            </div>
            <button
              type="button"
              onClick={() => activeMapControllerRef.current?.fitToAoi(aoi)}
              className="atlas-press shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#ea6a24] text-[#f6f2e9] text-[10.5px] font-semibold"
            >
              <Maximize2 className="w-3 h-3" />
              查看全貌
            </button>
          </div>
        )}

        {/* 关联其他门 / 出入口 */}
        {(loadingPoiEnrichment || gates.length > 0) && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-semibold text-[#5f6862]">
              <span className="inline-flex items-center gap-1">
                <DoorOpen className="w-3.5 h-3.5 text-[#b88028]" />
                {activePoiEnrichment?.subjectName
                  ? `${activePoiEnrichment.subjectName} · 其他出入口/门`
                  : '周边关联出入口'}
                {gates.length > 0 ? ` (${gates.length})` : ''}
              </span>
              {loadingPoiEnrichment && (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1e5641]" />
              )}
            </div>
            {gates.length > 0 && (
              <div className="flex gap-1.5 overflow-x-auto thin-scroll pb-0.5">
                {gates.map((gate) => {
                  const gDist = haversineDistanceM(
                    { lon: activeLon, lat: activeLat },
                    { lon: gate.lonWgs84, lat: gate.latWgs84 }
                  );
                  return (
                    <div
                      key={gate.id}
                      className="shrink-0 flex items-center gap-1 bg-[#eae3d2] hover:bg-[#e0d7c3] rounded-full pl-2.5 pr-1 py-1"
                    >
                      <button
                        type="button"
                        onClick={() => selectRelatedGate(gate)}
                        className="text-[11px] font-semibold text-[#1c2420] whitespace-nowrap"
                      >
                        {gate.shortLabel}{' '}
                        <span className="font-instrument text-[10px] text-[#5f6862]">
                          {formatDistance(gDist)}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void openSingleRoutePreview({
                            id: gate.id,
                            name: gate.name,
                            coord: { lon: gate.lonWgs84, lat: gate.latWgs84 },
                          })
                        }
                        title={`导航到 ${gate.name}`}
                        className="atlas-press w-6 h-6 rounded-full bg-[#1e5641] text-[#f6f2e9] flex items-center justify-center"
                      >
                        <Navigation className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeRemotePhotos && activeRemotePhotos.length > 0 && (
          <div className="flex gap-2 overflow-x-auto thin-scroll pb-0.5">
            {activeRemotePhotos.map((url, idx) => (
              <img
                key={idx}
                src={url}
                alt={activeName}
                className="w-24 h-16 object-cover rounded-2xl shrink-0 bg-[#eae3d2]"
              />
            ))}
          </div>
        )}

        {/* 以下编辑项仅对已收藏 POI 展示 */}
        {poi && (
          <>
            <div className="grid grid-cols-3 gap-2 text-[11px]">
              <label className="space-y-1">
                <span className="text-[#5f6862] font-medium">所属行程</span>
                <select
                  value={poi.tripId}
                  onChange={(e) => void updatePoi(poi.id, { tripId: e.target.value })}
                  className="w-full text-[11px] text-[#1c2420] bg-[#eae3d2] rounded-xl px-2 py-1.5 outline-none"
                >
                  {trips.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[#5f6862] font-medium">停留(分钟)</span>
                <input
                  type="number"
                  min={0}
                  max={600}
                  step={15}
                  value={poi.stayMinutes ?? 60}
                  onChange={(e) =>
                    void updatePoi(poi.id, { stayMinutes: Number(e.target.value) || 0 })
                  }
                  className="w-full text-[11px] font-instrument text-[#1c2420] bg-[#eae3d2] rounded-xl px-2.5 py-1.5 outline-none"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#5f6862] font-medium">闭馆时间</span>
                <input
                  type="time"
                  value={poi.closeTime ?? ''}
                  onChange={(e) =>
                    void updatePoi(poi.id, { closeTime: e.target.value || undefined })
                  }
                  className="w-full text-[11px] font-instrument text-[#1c2420] bg-[#eae3d2] rounded-xl px-2 py-1.5 outline-none"
                />
              </label>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-medium text-[#5f6862]">
                备注（导出 ArcGIS 时写入属性表）
              </label>
              <textarea
                rows={2}
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                onBlur={() => void handleSaveNote()}
                placeholder="记录开放时间、机位或现场笔记…"
                className="w-full text-xs text-[#1c2420] placeholder:text-[#7c837c] bg-[#eae3d2] rounded-2xl p-3 outline-none focus:ring-2 focus:ring-[#1e5641]/30 resize-none"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-[#5f6862]">
                  现场照片 ({poi.photoRefs.length})
                </span>
                <button
                  type="button"
                  onClick={() => void handleAddPhoto()}
                  className="atlas-press inline-flex items-center gap-1 text-[11px] font-semibold text-[#1e5641] bg-[#1e5641]/12 hover:bg-[#1e5641]/18 px-3 py-1 rounded-full"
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
                    <div
                      key={item.ref}
                      className="relative rounded-2xl overflow-hidden aspect-square bg-[#eae3d2]"
                    >
                      <img src={item.url} alt="现场照片" className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => void removePoiPhoto(poi.id, item.ref)}
                        className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-[#1c2420]/70 text-[#f6f2e9] flex items-center justify-center"
                        title="删除照片"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </DraggableSheet>
  );
}
