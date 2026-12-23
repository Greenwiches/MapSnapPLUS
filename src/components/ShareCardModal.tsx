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
      const serifFont = '"Songti SC", "STSong", "Noto Serif SC", Georgia, serif';
      const monoFont = '"JetBrains Mono", "SF Mono", Consolas, monospace';

      // 暖羊皮纸底色与内框图廓
      ctx.fillStyle = '#f6f2e9';
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(28, 36, 32, 0.14)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(14, 14, W - 28, H - 28);

      // 松石深绿顶部图志标题栏
      ctx.fillStyle = '#1e5641';
      ctx.fillRect(14, 14, W - 28, 114);
      ctx.strokeStyle = '#b88028';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(14, 128);
      ctx.lineTo(W - 14, 128);
      ctx.stroke();

      ctx.fillStyle = '#e6c88a';
      ctx.font = `600 13px ${monoFont}`;
      ctx.fillText('FIELD ATLAS · MAPSNAPPLUS', 38, 48);
      ctx.fillStyle = '#f6f2e9';
      ctx.font = `bold 30px ${serifFont}`;
      ctx.fillText(truncateCanvasText(ctx, activeTrip.name, 480), 38, 94);
      ctx.fillStyle = 'rgba(246, 242, 233, 0.78)';
      ctx.font = `13px ${monoFont}`;
      ctx.textAlign = 'right';
      ctx.fillText(new Date().toLocaleDateString('zh-CN'), W - 38, 92);
      ctx.textAlign = 'left';

      // 地图快照区域（若第三方瓦片触发 CORS 污染，优雅降级绘制 WGS-84 复古经纬轨迹示意）
      const mapX = 36;
      const mapY = 148;
      const mapW = W - 72;
      const mapH = 300;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(mapX, mapY, mapW, mapH, 20);
      ctx.clip();
      if (mapImg) {
        const scale = Math.max(mapW / mapImg.width, mapH / mapImg.height);
        const dw = mapImg.width * scale;
        const dh = mapImg.height * scale;
        ctx.drawImage(mapImg, mapX + (mapW - dw) / 2, mapY + (mapH - dh) / 2, dw, dh);
      } else {
        ctx.fillStyle = '#eae3d2';
        ctx.fillRect(mapX, mapY, mapW, mapH);
        ctx.strokeStyle = 'rgba(28, 36, 32, 0.1)';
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
            mapX + 48 + ((lon - minLon) / spanLon) * (mapW - 96),
            mapY + mapH - 48 - ((lat - minLat) / spanLat) * (mapH - 96),
          ];
          ctx.strokeStyle = '#1e5641';
          ctx.lineWidth = 4;
          ctx.lineJoin = 'round';
          ctx.lineCap = 'round';
          ctx.beginPath();
          tripPois.forEach((p, idx) => {
            const [px, py] = toXY(p.lonWgs84, p.latWgs84);
            if (idx === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          });
          ctx.stroke();
          tripPois.forEach((p, idx) => {
            const [px, py] = toXY(p.lonWgs84, p.latWgs84);
            ctx.fillStyle = '#f6f2e9';
            ctx.beginPath();
            ctx.arc(px, py, 16, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = p.visited ? '#2a7b5c' : '#d95d39';
            ctx.beginPath();
            ctx.arc(px, py, 13, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#f6f2e9';
            ctx.font = `bold 12px ${monoFont}`;
            ctx.textAlign = 'center';
            ctx.fillText(String(idx + 1), px, py + 4);
          });
          ctx.textAlign = 'left';
        }
      }
      ctx.restore();
      ctx.strokeStyle = 'rgba(28, 36, 32, 0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(mapX, mapY, mapW, mapH, 20);
      ctx.stroke();

      // 亚麻槽统计条
      const totalDistM = route
        ? route.totalDistanceM
        : totalPathDistanceM(tripPois.map((p) => ({ lon: p.lonWgs84, lat: p.latWgs84 })));
      ctx.fillStyle = '#eae3d2';
      ctx.beginPath();
      ctx.roundRect(36, 466, W - 72, 60, 16);
      ctx.fill();
      ctx.fillStyle = '#1c2420';
      ctx.font = `bold 17px ${monoFont}`;
      ctx.fillText(`共 ${tripPois.length} 站`, 62, 502);
      ctx.fillText(`总程 ${formatDistance(totalDistM)}`, 226, 502);
      ctx.fillText(
        route ? `耗时 ${formatDuration(route.totalDurationS)}` : `出发 ${activeTrip.startTime ?? '09:00'}`,
        452,
        502
      );

      // 站点列表
      let y = 562;
      tripPois.slice(0, 8).forEach((p, idx) => {
        const stop = timeline[idx];
        ctx.fillStyle = p.visited ? '#2a7b5c' : '#d95d39';
        ctx.beginPath();
        ctx.arc(54, y - 4, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f6f2e9';
        ctx.font = `bold 11px ${monoFont}`;
        ctx.textAlign = 'center';
        ctx.fillText(String(idx + 1), 54, y);
        ctx.textAlign = 'left';

        ctx.fillStyle = '#1c2420';
        ctx.font = `bold 17px ${serifFont}`;
        ctx.fillText(truncateCanvasText(ctx, p.name, 340), 80, y + 1);

        ctx.fillStyle = '#5f6862';
        ctx.font = `12px ${monoFont}`;
        ctx.textAlign = 'right';
        ctx.fillText(
          stop
            ? `${stop.arriveTime} 抵达 · 停留 ${stop.stayMinutes}m${p.visited ? ' · 已踏勘' : ''}`
            : '',
          W - 38,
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
    <div className="fixed inset-0 z-50 bg-[#1c2420]/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="atlas-surface w-full max-w-md rounded-[28px] overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-5 py-3.5 border-b border-[#1c2420]/10 flex items-center justify-between shrink-0 bg-[#f6f2e9]">
          <h3 className="font-editorial text-sm font-bold text-[#1c2420]">行程分享卡片</h3>
          <button
            type="button"
            onClick={() => setShareModalOpen(false)}
            className="atlas-press p-1 rounded-full text-[#5f6862] hover:bg-[#eae3d2]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto thin-scroll flex-1 bg-[#eae3d2]/80 flex justify-center">
          {imgUrl ? (
            <img src={imgUrl} alt="行程分享卡片预览" className="w-full rounded-2xl shadow-md" />
          ) : (
            <p className="text-xs text-[#5f6862] py-8">正在绘制图志卡片...</p>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-[#1c2420]/10 bg-[#f6f2e9] flex justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShareModalOpen(false)}
            className="atlas-press px-4 py-2 rounded-full text-xs font-medium text-[#5f6862] hover:bg-[#eae3d2]"
          >
            关闭
          </button>
          <button
            type="button"
            disabled={!pngBytes}
            onClick={() => void handleDownload()}
            className="atlas-press px-5 py-2 rounded-full text-xs font-semibold bg-[#1e5641] hover:bg-[#164232] text-[#f6f2e9] inline-flex items-center gap-1.5 disabled:opacity-45"
          >
            <Download className="w-3.5 h-3.5" />
            保存/分享图片
          </button>
        </div>
      </div>
    </div>
  );
}
