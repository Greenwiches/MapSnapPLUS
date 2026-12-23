import { useRef, useState } from 'react';
import {
  Check,
  Download,
  Eye,
  EyeOff,
  Globe,
  ImagePlus,
  Loader2,
  MapPin,
  Move,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  buildSidecarFileNames,
  parseWorldFileToOverlay,
  WGS84_PRJ_TEXT,
} from '../geo/georef';
import { parseWmtsCapabilities, type ParsedWmtsLayer } from '../services/wmts';
import { saveSidecarWorldFile } from '../storage/blobAdapter';
import { useAppStore } from '../store/useAppStore';
import type { CustomImageOverlay, DatumType } from '../types/models';

const WORLD_EXTS = ['.pgw', '.jgw', '.tfw', '.wld', '.bpw', '.gfw', '.jgwx', '.pgwx', '.tfwx'];

function readImageDimensionsFromUrl(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve({ width: img.naturalWidth || 1024, height: img.naturalHeight || 1024 });
    img.onerror = () => reject(new Error('无法读取图片（请检查地址是否有效或允许跨域）'));
    img.src = url;
  });
}

function readImageDimensionsFromBlob(blob: Blob): Promise<{ width: number; height: number }> {
  const url = URL.createObjectURL(blob);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const dims = { width: img.naturalWidth || 1024, height: img.naturalHeight || 1024 };
      URL.revokeObjectURL(url);
      resolve(dims);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('不支持该图片格式'));
    };
    img.src = url;
  });
}

function computeInitialMeters(
  imgW: number,
  imgH: number,
  mapZoom: number
): { widthMeters: number; heightMeters: number } {
  // 按当前缩放级别估算一个舒适的初始铺图宽度（大约占当前视口宽的一半）
  const baseWidthM = Math.max(200, Math.min(80000, 1800 * Math.pow(2, 14 - mapZoom)));
  const ratio = imgH / Math.max(1, imgW);
  return { widthMeters: baseWidthM, heightMeters: Math.max(100, baseWidthM * ratio) };
}

export function LayerPanel() {
  const layers = useAppStore((s) => s.layers);
  const settings = useAppStore((s) => s.settings);
  const customOverlays = useAppStore((s) => s.customOverlays);
  const mapCenterWgs84 = useAppStore((s) => s.mapCenterWgs84);
  const mapZoom = useAppStore((s) => s.mapZoom);

  const selectBaseLayer = useAppStore((s) => s.selectBaseLayer);
  const toggleOverlayLayer = useAppStore((s) => s.toggleOverlayLayer);
  const setLayerOpacity = useAppStore((s) => s.setLayerOpacity);
  const addCustomLayer = useAppStore((s) => s.addCustomLayer);
  const deleteCustomLayer = useAppStore((s) => s.deleteCustomLayer);
  const startGeorefOverlay = useAppStore((s) => s.startGeorefOverlay);
  const addDirectCustomOverlay = useAppStore((s) => s.addDirectCustomOverlay);
  const toggleCustomOverlay = useAppStore((s) => s.toggleCustomOverlay);
  const setCustomOverlayOpacity = useAppStore((s) => s.setCustomOverlayOpacity);
  const reeditCustomOverlay = useAppStore((s) => s.reeditCustomOverlay);
  const renameCustomOverlay = useAppStore((s) => s.renameCustomOverlay);
  const deleteCustomOverlay = useAppStore((s) => s.deleteCustomOverlay);
  const flyTo = useAppStore((s) => s.flyTo);
  const openConfirm = useAppStore((s) => s.openConfirm);
  const showToast = useAppStore((s) => s.showToast);

  const [editingOverlayId, setEditingOverlayId] = useState<string | null>(null);
  const [editingOverlayName, setEditingOverlayName] = useState('');

  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [role, setRole] = useState<'base' | 'overlay'>('base');
  const [protocol, setProtocol] = useState<'xyz' | 'wmts'>('xyz');
  const [url, setUrl] = useState('');
  const [datum, setDatum] = useState<DatumType>('WGS84');
  const [capUrl, setCapUrl] = useState('');
  const [parsing, setParsing] = useState(false);
  const [parsedLayers, setParsedLayers] = useState<ParsedWmtsLayer[]>([]);

  const [showRemoteImg, setShowRemoteImg] = useState(false);
  const [remoteUrl, setRemoteUrl] = useState('');
  const [remoteName, setRemoteName] = useState('');
  const [remoteWorldUrl, setRemoteWorldUrl] = useState('');
  const [loadingRemote, setLoadingRemote] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const baseLayers = layers
    .filter((l) => l.role === 'base')
    .sort((a, b) => Number(b.visible) - Number(a.visible) || Number(b.builtin) - Number(a.builtin));
  const overlayLayers = layers
    .filter((l) => l.role === 'overlay')
    .sort((a, b) => Number(b.builtin) - Number(a.builtin));

  const handleParseCap = async () => {
    if (!capUrl.trim()) return;
    setParsing(true);
    try {
      const list = await parseWmtsCapabilities(capUrl.trim());
      setParsedLayers(list);
      showToast(`解析成功，发现 ${list.length} 个 WMTS 图层`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '解析 Capabilities 失败', 'error');
    } finally {
      setParsing(false);
    }
  };

  const handleAddLayer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) {
      showToast('请输入有效的瓦片 URL 模板', 'error');
      return;
    }
    await addCustomLayer({
      name: name.trim() || '自定义图层',
      role,
      protocol,
      url: url.trim(),
      datum,
      visible: role === 'overlay',
      opacity: role === 'overlay' ? 0.9 : 1,
      tileExt: 'png',
      avgTileKb: role === 'overlay' ? 8 : 20,
      maxZoom: 18,
    });
    setName('');
    setUrl('');
    setParsedLayers([]);
    setShowAdd(false);
  };

  /** 本地选择手绘地图/遥感图片/GeoTIFF（支持同时选中图片+配套 World File） */
  const handlePickLocalOverlay = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;

    const worldFile = files.find((f) =>
      WORLD_EXTS.some((ext) => f.name.toLowerCase().endsWith(ext))
    );
    const imgFile = files.find((f) => f !== worldFile);
    if (!imgFile) {
      showToast('请选择图片文件（JPG / PNG / WebP / TIF），可一并勾选同名坐标文件', 'error');
      return;
    }

    const low = imgFile.name.toLowerCase();
    const isTiff = low.endsWith('.tif') || low.endsWith('.tiff');
    const extMatch = imgFile.name.match(/(\.[^.]+)$/);
    const fileExt = extMatch ? extMatch[1].toLowerCase() : isTiff ? '.tif' : '.png';
    const baseName = imgFile.name.replace(/\.[^.]+$/, '');
    const id = `ov_${Date.now()}`;
    const blobKey = `${id}_${imgFile.name.replace(/[^\w.\-一-龥]/g, '_')}`;

    let imgWidth = 1024;
    let imgHeight = 1024;
    try {
      if (isTiff) {
        const geotiffMod = await import('geotiff');
        const tiff = await geotiffMod.fromBlob(imgFile);
        const image = await tiff.getImage();
        imgWidth = image.getWidth();
        imgHeight = image.getHeight();
        // 尝试读取 GeoTIFF 自带 BoundingBox（若为 WGS-84 直接落位）
        try {
          const bbox = image.getBoundingBox();
          if (
            bbox &&
            bbox.length === 4 &&
            Math.abs(bbox[0]) <= 180 &&
            Math.abs(bbox[1]) <= 90 &&
            Math.abs(bbox[2]) <= 180 &&
            Math.abs(bbox[3]) <= 90
          ) {
            const cLon = (bbox[0] + bbox[2]) / 2;
            const cLat = (bbox[1] + bbox[3]) / 2;
            const metersPerLat = 111320;
            const metersPerLon = Math.max(20000, Math.cos((cLat * Math.PI) / 180) * metersPerLat);
            const overlay: CustomImageOverlay = {
              id,
              name: baseName,
              kind: 'local_geotiff',
              blobKey,
              fileName: imgFile.name,
              fileExt,
              imgWidth,
              imgHeight,
              centerWgs84: { lon: cLon, lat: cLat },
              widthMeters: Math.abs(bbox[2] - bbox[0]) * metersPerLon,
              heightMeters: Math.abs(bbox[3] - bbox[1]) * metersPerLat,
              rotationDeg: 0,
              geotiffBboxWgs84: [bbox[0], bbox[1], bbox[2], bbox[3]],
              storageMode: 'copy_to_app',
              visible: true,
              opacity: 1,
              createdAt: Date.now(),
            };
            await addDirectCustomOverlay(overlay, imgFile);
            flyTo(cLon, cLat);
            return;
          }
        } catch {
          // 无内置地理坐标则继续尝试 World File 或手动配准
        }
      } else {
        const dims = await readImageDimensionsFromBlob(imgFile);
        imgWidth = dims.width;
        imgHeight = dims.height;
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : '读取影像失败', 'error');
      return;
    }

    if (worldFile) {
      const worldText = await worldFile.text();
      const parsed = parseWorldFileToOverlay(worldText, imgWidth, imgHeight);
      if (parsed) {
        const overlay: CustomImageOverlay = {
          id,
          name: baseName,
          kind: isTiff ? 'local_geotiff' : 'local_image',
          blobKey,
          fileName: imgFile.name,
          fileExt,
          imgWidth,
          imgHeight,
          ...parsed,
          worldFileName: worldFile.name,
          worldFileText: worldText,
          storageMode: 'copy_to_app',
          visible: true,
          opacity: 1,
          createdAt: Date.now(),
        };
        await addDirectCustomOverlay(overlay, imgFile);
        flyTo(parsed.centerWgs84.lon, parsed.centerWgs84.lat);
        return;
      }
    }

    // 无坐标文件 → 进入手动交互地理配准！
    const { widthMeters, heightMeters } = computeInitialMeters(imgWidth, imgHeight, mapZoom);
    startGeorefOverlay(
      {
        id,
        name: '',
        kind: isTiff ? 'local_geotiff' : 'local_image',
        blobKey,
        fileName: imgFile.name,
        fileExt,
        imgWidth,
        imgHeight,
        centerWgs84: mapCenterWgs84,
        widthMeters,
        heightMeters,
        rotationDeg: 0,
        storageMode: 'copy_to_app',
        visible: true,
        opacity: 0.78,
        createdAt: Date.now(),
      },
      imgFile
    );
    showToast('可单指拖动、双指缩放与旋转对齐底图', 'info');
  };

  /** 网络地址导入（COG GeoTIFF / 普通网络图片，可选配套 World File） */
  const handleAddRemoteOverlay = async (e: React.FormEvent) => {
    e.preventDefault();
    const u = remoteUrl.trim();
    if (!u) return;
    setLoadingRemote(true);
    try {
      const low = u.split('?')[0].toLowerCase();
      const isTiff = low.endsWith('.tif') || low.endsWith('.tiff');
      const inferredFile = u.split('?')[0].split('/').pop() || (isTiff ? 'remote.tif' : 'remote.png');
      const title = remoteName.trim() || inferredFile.replace(/\.[^.]+$/, '');
      const id = `ov_${Date.now()}`;

      let imgWidth = 1024;
      let imgHeight = 1024;
      if (isTiff) {
        const geotiffMod = await import('geotiff');
        const tiff = await geotiffMod.fromUrl(u);
        const image = await tiff.getImage();
        imgWidth = image.getWidth();
        imgHeight = image.getHeight();
        try {
          const bbox = image.getBoundingBox();
          if (
            bbox &&
            bbox.length === 4 &&
            Math.abs(bbox[0]) <= 180 &&
            Math.abs(bbox[1]) <= 90 &&
            Math.abs(bbox[2]) <= 180 &&
            Math.abs(bbox[3]) <= 90
          ) {
            const cLon = (bbox[0] + bbox[2]) / 2;
            const cLat = (bbox[1] + bbox[3]) / 2;
            const metersPerLat = 111320;
            const metersPerLon = Math.max(20000, Math.cos((cLat * Math.PI) / 180) * metersPerLat);
            await addDirectCustomOverlay({
              id,
              name: title,
              kind: 'cog_geotiff',
              sourceUrl: u,
              fileName: inferredFile,
              imgWidth,
              imgHeight,
              centerWgs84: { lon: cLon, lat: cLat },
              widthMeters: Math.abs(bbox[2] - bbox[0]) * metersPerLon,
              heightMeters: Math.abs(bbox[3] - bbox[1]) * metersPerLat,
              rotationDeg: 0,
              geotiffBboxWgs84: [bbox[0], bbox[1], bbox[2], bbox[3]],
              visible: true,
              opacity: 0.85,
              createdAt: Date.now(),
            });
            flyTo(cLon, cLat);
            setShowRemoteImg(false);
            setRemoteUrl('');
            setRemoteName('');
            return;
          }
        } catch {
          // continue to world file / manual georef
        }
      } else {
        const dims = await readImageDimensionsFromUrl(u);
        imgWidth = dims.width;
        imgHeight = dims.height;
      }

      if (remoteWorldUrl.trim()) {
        const res = await fetch(remoteWorldUrl.trim());
        if (res.ok) {
          const txt = await res.text();
          const parsed = parseWorldFileToOverlay(txt, imgWidth, imgHeight);
          if (parsed) {
            await addDirectCustomOverlay({
              id,
              name: title,
              kind: isTiff ? 'cog_geotiff' : 'remote_image',
              sourceUrl: u,
              fileName: inferredFile,
              imgWidth,
              imgHeight,
              ...parsed,
              worldFileName: buildSidecarFileNames(inferredFile).worldFileName,
              worldFileText: txt,
              visible: true,
              opacity: 0.85,
              createdAt: Date.now(),
            });
            flyTo(parsed.centerWgs84.lon, parsed.centerWgs84.lat);
            setShowRemoteImg(false);
            setRemoteUrl('');
            setRemoteName('');
            setRemoteWorldUrl('');
            return;
          }
        }
      }

      const { widthMeters, heightMeters } = computeInitialMeters(imgWidth, imgHeight, mapZoom);
      setShowRemoteImg(false);
      startGeorefOverlay({
        id,
        name: title,
        kind: isTiff ? 'cog_geotiff' : 'remote_image',
        sourceUrl: u,
        fileName: inferredFile,
        imgWidth,
        imgHeight,
        centerWgs84: mapCenterWgs84,
        widthMeters,
        heightMeters,
        rotationDeg: 0,
        visible: true,
        opacity: 0.78,
        createdAt: Date.now(),
      });
      showToast('已加载网络影像，请手动拖动/缩放/旋转完成地理配准', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '加载网络影像失败', 'error');
    } finally {
      setLoadingRemote(false);
    }
  };

  const handleDownloadSidecar = async (ov: CustomImageOverlay) => {
    if (!ov.worldFileText) {
      showToast('该影像暂无生成的 World File', 'info');
      return;
    }
    const { worldFileName, prjFileName } = buildSidecarFileNames(ov.fileName || `${ov.name}.png`);
    const res = await saveSidecarWorldFile(
      worldFileName,
      ov.worldFileText,
      prjFileName,
      WGS84_PRJ_TEXT,
      settings,
      true
    );
    showToast(`坐标文件已保存：${res.savedPath}`, 'success');
  };

  return (
    <div className="h-full overflow-y-auto thin-scroll px-4 py-3.5 space-y-5 bg-[#f6f2e9]">
      <section className="space-y-2">
        <h3 className="text-xs font-bold text-[#1c2420]">底图图层</h3>
        <div className="space-y-1.5">
          {baseLayers.map((l) => (
            <div
              key={l.id}
              className={`rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2 transition ${
                l.visible
                  ? 'bg-[#1e5641] text-[#f6f2e9]'
                  : 'bg-[#eae3d2]/75 text-[#1c2420] hover:bg-[#eae3d2]'
              }`}
            >
              <button
                type="button"
                onClick={() => void selectBaseLayer(l.id)}
                className="flex-1 text-left min-w-0"
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className={`w-3.5 h-3.5 rounded-full border-2 shrink-0 ${
                      l.visible ? 'border-[#f6f2e9] bg-[#d95d39]' : 'border-[#8c928c]'
                    }`}
                  />
                  <span className="text-[13px] font-semibold truncate">{l.name}</span>
                </div>
              </button>
              {!l.builtin && (
                <button
                  type="button"
                  onClick={() =>
                    openConfirm({
                      title: `删除自定义底图「${l.name}」？`,
                      description: l.visible
                        ? '该底图正在显示中，删除后将自动回退至内置默认底图。'
                        : '删除后如需使用需重新添加 URL。',
                      confirmLabel: '确认删除',
                      danger: true,
                      onConfirm: () => deleteCustomLayer(l.id),
                    })
                  }
                  className="opacity-70 hover:opacity-100 p-1"
                  title="删除自定义图层"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      {Boolean(settings.showOverlayLabelsInLayerPanel) && (
      <section className="space-y-2">
        <h3 className="text-xs font-bold text-[#1c2420]">注记叠加层</h3>
        <div className="space-y-2">
          {overlayLayers.map((l) => (
            <div key={l.id} className="rounded-2xl bg-[#eae3d2]/75 px-3.5 py-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => void toggleOverlayLayer(l.id)}
                  className="flex items-center gap-2 flex-1 text-left min-w-0"
                >
                  {l.visible ? (
                    <Eye className="w-4 h-4 text-[#1e5641] shrink-0" />
                  ) : (
                    <EyeOff className="w-4 h-4 text-[#7c837c] shrink-0" />
                  )}
                  <span className="text-xs font-semibold text-[#1c2420] truncate">{l.name}</span>
                </button>
                {!l.builtin && (
                  <button
                    type="button"
                    onClick={() =>
                      openConfirm({
                        title: `删除自定义注记「${l.name}」？`,
                        description: '删除后如需使用需重新添加 URL。',
                        confirmLabel: '确认删除',
                        danger: true,
                        onConfirm: () => deleteCustomLayer(l.id),
                      })
                    }
                    className="text-[#7c837c] hover:text-[#b43c2a] p-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              {l.visible && (
                <div className="flex items-center gap-2 pl-6">
                  <span className="text-[10px] text-[#5f6862] shrink-0">透明度</span>
                  <input
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={l.opacity}
                    onChange={(e) => void setLayerOpacity(l.id, Number(e.target.value))}
                    className="flex-1 accent-[#1e5641] h-1"
                  />
                  <span className="text-[10px] font-instrument text-[#1c2420] w-8 text-right">
                    {Math.round(l.opacity * 100)}%
                  </span>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>
      )}

      {/* 手绘地图 / 遥感影像 / COG GeoTIFF 导入与手动地理配准 */}
      <section className="space-y-2.5 pt-3 border-t border-[#1c2420]/10">
        <div className="space-y-0.5">
          <h3 className="text-xs font-bold text-[#1c2420]">
            手绘地图 / 遥感影像（支持手动地理配准）
          </h3>
          <p className="text-[10.5px] text-[#5f6862] leading-relaxed">
            支持 JPG/PNG/WebP（可一并选同名 .jgw/.pgw 坐标文件）或 GeoTIFF / COG。无坐标文件时进入拖动/缩放/旋转配准，确认后自动生成同名 World File 与 .prj。
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="atlas-press flex items-center justify-center gap-1.5 py-2.5 rounded-2xl bg-[#1e5641] text-[#f6f2e9] text-xs font-semibold"
          >
            <ImagePlus className="w-3.5 h-3.5" />
            导入本地图片/TIF
          </button>
          <button
            type="button"
            onClick={() => setShowRemoteImg((v) => !v)}
            className="atlas-press flex items-center justify-center gap-1.5 py-2.5 rounded-2xl bg-[#eae3d2] text-[#1c2420] text-xs font-semibold"
          >
            <Globe className="w-3.5 h-3.5 text-[#d95d39]" />
            网络影像 / COG
          </button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*,.tif,.tiff,.pgw,.jgw,.tfw,.wld,.bpw,.gfw"
            onChange={(e) => void handlePickLocalOverlay(e)}
            className="hidden"
          />
        </div>

        {showRemoteImg && (
          <form onSubmit={handleAddRemoteOverlay} className="rounded-2xl bg-[#eae3d2] p-3 space-y-2">
            <input
              type="text"
              value={remoteName}
              onChange={(e) => setRemoteName(e.target.value)}
              placeholder="图层名称（可选）"
              className="w-full text-xs bg-[#f6f2e9] rounded-xl px-3 py-1.5 outline-none"
            />
            <input
              type="url"
              value={remoteUrl}
              onChange={(e) => setRemoteUrl(e.target.value)}
              placeholder="图片 URL 或 COG GeoTIFF URL (.tif)"
              className="w-full text-xs font-instrument bg-[#f6f2e9] rounded-xl px-3 py-1.5 outline-none"
              required
            />
            <input
              type="url"
              value={remoteWorldUrl}
              onChange={(e) => setRemoteWorldUrl(e.target.value)}
              placeholder="可选：配套 World File URL (.pgw/.jgw)"
              className="w-full text-xs font-instrument bg-[#f6f2e9] rounded-xl px-3 py-1.5 outline-none"
            />
            <button
              type="submit"
              disabled={loadingRemote}
              className="atlas-press w-full py-2 rounded-full bg-[#1e5641] text-[#f6f2e9] text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              {loadingRemote && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              加载并配准
            </button>
          </form>
        )}

        {customOverlays.length > 0 && (
          <div className="space-y-2">
            {customOverlays.map((ov) => (
              <div key={ov.id} className="rounded-2xl bg-[#eae3d2]/75 px-3 py-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  {editingOverlayId === ov.id ? (
                    <div className="flex items-center gap-1.5 flex-1 min-w-0">
                      <input
                        type="text"
                        value={editingOverlayName}
                        onChange={(e) => setEditingOverlayName(e.target.value)}
                        className="flex-1 min-w-0 text-xs bg-[#f6f2e9] rounded-xl px-2.5 py-1 outline-none"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => {
                          void renameCustomOverlay(ov.id, editingOverlayName);
                          setEditingOverlayId(null);
                        }}
                        className="p-1.5 rounded-full bg-[#1e5641] text-[#f6f2e9]"
                        title="保存名称"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingOverlayId(null)}
                        className="p-1.5 rounded-full bg-[#f6f2e9] text-[#5f6862]"
                        title="取消"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => void toggleCustomOverlay(ov.id)}
                        className="flex items-center gap-2 flex-1 min-w-0 text-left"
                      >
                        {ov.visible ? (
                          <Eye className="w-4 h-4 text-[#1e5641] shrink-0" />
                        ) : (
                          <EyeOff className="w-4 h-4 text-[#7c837c] shrink-0" />
                        )}
                        <div className="text-xs font-semibold text-[#1c2420] truncate">
                          {ov.name}
                        </div>
                      </button>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingOverlayId(ov.id);
                            setEditingOverlayName(ov.name);
                          }}
                          className="p-1.5 rounded-full hover:bg-[#f6f2e9] text-[#5f6862]"
                          title="重命名"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => flyTo(ov.centerWgs84.lon, ov.centerWgs84.lat)}
                          className="p-1.5 rounded-full hover:bg-[#f6f2e9] text-[#1c2420]"
                          title="定位到该影像"
                        >
                          <MapPin className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => reeditCustomOverlay(ov.id)}
                          className="p-1.5 rounded-full hover:bg-[#f6f2e9] text-[#1e5641]"
                          title="重新手动配准"
                        >
                          <Move className="w-3.5 h-3.5" />
                        </button>
                        {ov.worldFileText && (
                          <button
                            type="button"
                            onClick={() => void handleDownloadSidecar(ov)}
                            className="p-1.5 rounded-full hover:bg-[#f6f2e9] text-[#b88028]"
                            title="导出坐标文件"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void deleteCustomOverlay(ov.id)}
                          className="p-1.5 rounded-full hover:bg-[#f6f2e9] text-[#b43c2a]"
                          title="移除此影像"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
                {ov.visible && (
                  <div className="flex items-center gap-2 pl-6">
                    <span className="text-[10px] text-[#5f6862] shrink-0">透明度</span>
                    <input
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      value={ov.opacity}
                      onChange={(e) => void setCustomOverlayOpacity(ov.id, Number(e.target.value))}
                      className="flex-1 accent-[#d95d39] h-1"
                    />
                    <span className="text-[10px] font-instrument text-[#1c2420] w-8 text-right">
                      {Math.round(ov.opacity * 100)}%
                    </span>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-2.5 pt-1">
        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="atlas-press w-full flex items-center justify-center gap-1.5 py-2.5 rounded-2xl border border-dashed border-[#1c2420]/25 text-xs font-semibold text-[#1c2420] hover:bg-[#eae3d2]/60"
        >
          <Plus className="w-4 h-4" />
          <span>{showAdd ? '收起表单' : '挂载自定义 XYZ / WMTS 图源'}</span>
        </button>

        {showAdd && (
          <form onSubmit={handleAddLayer} className="rounded-[22px] bg-[#eae3d2] p-3.5 space-y-2.5">
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-[#5f6862]">
                可选：OGC WMTS Capabilities 地址自动解析
              </label>
              <div className="flex gap-1.5">
                <input
                  type="url"
                  value={capUrl}
                  onChange={(e) => setCapUrl(e.target.value)}
                  placeholder="https://.../wmts?REQUEST=GetCapabilities"
                  className="flex-1 text-xs bg-[#f6f2e9] text-[#1c2420] rounded-xl px-2.5 py-1.5 outline-none"
                />
                <button
                  type="button"
                  disabled={parsing}
                  onClick={() => void handleParseCap()}
                  className="atlas-press shrink-0 px-3 py-1.5 rounded-xl bg-[#1c2420] text-[#f6f2e9] text-xs font-semibold disabled:opacity-50"
                >
                  {parsing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : '解析'}
                </button>
              </div>
              {parsedLayers.length > 0 && (
                <div className="max-h-24 overflow-y-auto thin-scroll space-y-1 pt-1">
                  {parsedLayers.map((pl) => (
                    <button
                      key={pl.identifier}
                      type="button"
                      onClick={() => {
                        setName(pl.title);
                        setProtocol('wmts');
                        setUrl(pl.kvpTemplateUrl);
                        if (!pl.compatible3857) {
                          showToast(
                            `警告：矩阵集 ${pl.tileMatrixSet} 非 EPSG:3857，叠加时可能错位或加载失败`,
                            'error'
                          );
                        }
                      }}
                      className="w-full text-left text-[11px] bg-[#f6f2e9] rounded-xl px-2.5 py-1.5 hover:ring-1 hover:ring-[#1e5641]"
                    >
                      <b>{pl.title}</b> ({pl.tileMatrixSet})
                      {!pl.compatible3857 && (
                        <span className="ml-1 text-[#b88028] font-semibold">[非3857]</span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-[11px] text-[#5f6862]">图源名称</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="如：本地测绘影像"
                  className="w-full text-xs bg-[#f6f2e9] text-[#1c2420] rounded-xl px-2.5 py-1.5 outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-[#5f6862]">类型 / 基准</label>
                <div className="flex gap-1">
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as 'base' | 'overlay')}
                    className="flex-1 text-xs bg-[#f6f2e9] text-[#1c2420] rounded-xl px-1.5 py-1.5"
                  >
                    <option value="base">底图</option>
                    <option value="overlay">注记</option>
                  </select>
                  <select
                    value={datum}
                    onChange={(e) => setDatum(e.target.value as DatumType)}
                    className="flex-1 text-xs bg-[#f6f2e9] text-[#1c2420] rounded-xl px-1.5 py-1.5"
                  >
                    <option value="WGS84">WGS84</option>
                    <option value="GCJ02">GCJ02</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] text-[#5f6862]">
                瓦片 URL 模板（支持 {'{z}'}/{'{x}'}/{'{y}'} 及 {'{tk}'}）
              </label>
              <input
                type="text"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://example.com/tiles/{z}/{x}/{y}.png"
                className="w-full text-xs font-instrument bg-[#f6f2e9] text-[#1c2420] rounded-xl px-2.5 py-1.5 outline-none"
              />
            </div>

            <div className="flex items-center justify-between">
              <select
                value={protocol}
                onChange={(e) => setProtocol(e.target.value as 'xyz' | 'wmts')}
                className="text-xs bg-[#f6f2e9] text-[#1c2420] rounded-xl px-2.5 py-1.5"
              >
                <option value="xyz">XYZ</option>
                <option value="wmts">WMTS</option>
              </select>
              <button
                type="submit"
                className="atlas-press px-4 py-1.5 rounded-full bg-[#1e5641] text-[#f6f2e9] text-xs font-semibold"
              >
                保存图源
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
