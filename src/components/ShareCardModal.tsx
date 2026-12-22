import { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';
import { formatDistance, formatDuration, totalPathDistanceM } from '../geo/distance';
import { computeTripTimeline } from '../geo/timeline';
import { saveExportFile } from '../storage/blobAdapter';
import { getActiveTripPoisSorted, useAppStore } from '../store/useAppStore';
import { activeMapControllerRef } from './MapCanvas';

function truncateCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let clipped = text;
  while (clipped.length > 0 && ctx.measureText(`${clipped}…`).width > maxWidth) {
    clipped = clipped.slice(0, -1);
  }
  return `${clipped}…`;
}

export default function ShareCardModal() {
  const open = useAppStore((s) => s.shareModalOpen);
  const setShareModalOpen = useAppStore((s) => s.setShareModalOpen);
  const trips = useAppStore((s) => s.trips);
  const activeTripId = useAppStore((s) => s.activeTripId);
  const pois = useAppStore((s) => s.pois);
  const cachedRoutes = useAppStore((s) => s.cachedRoutes);
  const routeMode = useAppStore((s) => s.routeMode);
  const settings = useAppStore((s) => s.settings);
  const showToast = useAppStore((s) => s.showToast);

  const [imgUrl, setImgUrl] = useState<string | null>(null);
  const [pngBytes, setPngBytes] = useState<Uint8Array | null>(null);

  const activeTrip = trips.find((t) => t.id === activeTripId);
  const tripPois = getActiveTripPoisSorted(pois, activeTripId);
  const route = cachedRoutes.find((r) => r.id === `route_${activeTripId}_${routeMode}`);
  const timeline = computeTripTimeline(tripPois, route, activeTrip?.startTime ?? '09:00');
  const tripSignature = tripPois
    .map((p) => `${p.id}:${p.name}:${p.visited ? 1 : 0}:${p.stayMinutes ?? 60}`)
    .join('|');

  useEffect(() => {
    if (!open || !activeTrip) return;
    const W = 720;
    const rowH = 54;
    const H = 560 + Math.min(8, tripPois.length) * rowH;

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const drawPoster = (mapImg?: HTMLImageElement) => {
      // 背景
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, W, H);

      // 顶部标题栏
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, W, 118);
      ctx.fillStyle = '#f97316';
      ctx.font = 'bold 14px sans-serif';
      ctx.fillText('MapSnapPLUS · 出行行程卡片', 36, 40);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 30px sans-serif';
      ctx.fillText(activeTrip.name, 36, 84);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '14px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(new Date().toLocaleDateString('zh-CN'), W - 36, 84);
      ctx.textAlign = 'left';

      // 地图快照区域（若第三方瓦片触发 CORS 污染，优雅降级绘制 WGS-84 轨迹示意）
      const mapX = 36;
      const mapY = 142;
      const mapW = W - 72;
      const mapH = 300;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(mapX, mapY, mapW, mapH, 18);
      ctx.clip();
      if (mapImg) {
        const scale = Math.max(mapW / mapImg.width, mapH / mapImg.height);
        const dw = mapImg.width * scale;
        const dh = mapImg.height * scale;
        ctx.drawImage(mapImg, mapX + (mapW - dw) / 2, mapY + (mapH - dh) / 2, dw, dh);
      } else {
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(mapX, mapY, mapW, mapH);
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1;
        for (let gx = mapX; gx < mapX + mapW; gx += 40) {
          ctx.beginPath();
          ctx.moveTo(gx, mapY);
          ctx.lineTo(gx, mapY + mapH);
          ctx.stroke();
        }
        for (let gy = mapY; gy < mapY + mapH; gy += 40) {
          ctx.beginPath();
          ctx.moveTo(mapX, gy);
          ctx.lineTo(mapX + mapW, gy);
          ctx.stroke();
        }
        if (tripPois.length > 0) {
          const lons = tripPois.map((p) => p.lonWgs84);
          const lats = tripPois.map((p) => p.latWgs84);
          const minLon = Math.min(...lons);
          const maxLon = Math.max(...lons);
          const minLat = Math.min(...lats);
          const maxLat = Math.max(...lats);
          const spanLon = Math.max(0.005, maxLon - minLon);
          const spanLat = Math.max(0.005, maxLat - minLat);
          const toXY = (lon: number, lat: number) => [
            mapX + 44 + ((lon - minLon) / spanLon) * (mapW - 88),
            mapY + mapH - 44 - ((lat - minLat) / spanLat) * (mapH - 88),
          ];
          ctx.strokeStyle = '#0284c7';
          ctx.lineWidth = 4;
          ctx.beginPath();
          tripPois.forEach((p, idx) => {
            const [px, py] = toXY(p.lonWgs84, p.latWgs84);
            if (idx === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          });
          ctx.stroke();
          tripPois.forEach((p, idx) => {
            const [px, py] = toXY(p.lonWgs84, p.latWgs84);
            ctx.fillStyle = p.visited ? '#10b981' : '#f97316';
            ctx.beginPath();
            ctx.arc(px, py, 13, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.font = 'bold 12px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(String(idx + 1), px, py + 4);
          });
          ctx.textAlign = 'left';
        }
      }
      ctx.restore();

      // 统计条
      const totalDistM = route
        ? route.totalDistanceM
        : totalPathDistanceM(tripPois.map((p) => ({ lon: p.lonWgs84, lat: p.latWgs84 })));
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(36, 460, W - 72, 62, 14);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText(`共 ${tripPois.length} 站`, 60, 497);
      ctx.fillText(`总程 ${formatDistance(totalDistM)}`, 230, 497);
      ctx.fillText(
        route ? `耗时 ${formatDuration(route.totalDurationS)}` : `出发 ${activeTrip.startTime ?? '09:00'}`,
        450,
        497
      );

      // 站点列表
      let y = 556;
      tripPois.slice(0, 8).forEach((p, idx) => {
        const stop = timeline[idx];
        ctx.fillStyle = p.visited ? '#10b981' : '#f97316';
        ctx.beginPath();
        ctx.arc(54, y - 4, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(String(idx + 1), 54, y);
        ctx.textAlign = 'left';

        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 16px sans-serif';
        ctx.fillText(truncateCanvasText(ctx, p.name, 350), 80, y);

        ctx.fillStyle = '#64748b';
        ctx.font = '12px sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(
          stop ? `${stop.arriveTime} 抵达 · 停留 ${stop.stayMinutes}m` : '',
          W - 36,
          y
        );
        ctx.textAlign = 'left';
        y += rowH;
      });

      const dataUrl = canvas.toDataURL('image/png');
      setImgUrl(dataUrl);
      canvas.toBlob((blob) => {
        if (!blob) return;
        void blob.arrayBuffer().then((buf) => setPngBytes(new Uint8Array(buf)));
      }, 'image/png');
    };

    const snap = activeMapControllerRef.current?.captureSnapshotDataUrl();
    if (snap) {
      const img = new Image();
      img.onload = () => drawPoster(img);
      img.onerror = () => drawPoster();
      img.src = snap;
    } else {
      drawPoster();
    }
  }, [open, activeTrip?.id, activeTrip?.name, activeTrip?.startTime, tripSignature, route?.updatedAt]);

  if (!open) return null;

  const handleDownload = async () => {
    if (!pngBytes || !activeTrip) return;
    const safeName = activeTrip.name.replace(/[\\/:*?"<>|\s]+/g, '_') || 'trip';
    const { savedPath } = await saveExportFile(
      `MapSnapCard_${safeName}.png`,
      pngBytes,
      'image/png',
      settings,
      true
    );
    showToast(`行程卡片已保存：${savedPath}`, 'success');
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between shrink-0">
          <h3 className="text-sm font-bold text-slate-900">行程分享卡片</h3>
          <button
            type="button"
            onClick={() => setShareModalOpen(false)}
            className="p-1 rounded-lg text-slate-400 hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto thin-scroll flex-1 bg-slate-100 flex justify-center">
          {imgUrl ? (
            <img src={imgUrl} alt="行程分享卡片预览" className="w-full rounded-xl shadow-md" />
          ) : (
            <p className="text-xs text-slate-400 py-8">正在生成卡片...</p>
          )}
        </div>

        <div className="px-4 py-3 border-t border-slate-100 bg-white flex justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShareModalOpen(false)}
            className="px-3.5 py-2 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-100"
          >
            关闭
          </button>
          <button
            type="button"
            disabled={!pngBytes}
            onClick={() => void handleDownload()}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white inline-flex items-center gap-1.5 disabled:opacity-45"
          >
            <Download className="w-3.5 h-3.5" />
            保存/分享图片
          </button>
        </div>
      </div>
    </div>
  );
}
