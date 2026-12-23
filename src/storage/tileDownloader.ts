import JSZip from 'jszip';
import { iterateTilesInBbox } from '../geo/tileMath';
import { buildTileUrl, fetchTileBinary } from '../services/wmts';
import type { AppSettings, BBoxWgs84, LayerConfig, OfflineRegion } from '../types/models';
import {
  deleteTileBlob,
  getPermanentTileBlobSize,
  getTileBlob,
  promoteCacheTileToPermanent,
  putTileBlob,
  requestPersistentStorage,
} from './blobAdapter';
import { db } from './db';

/**
 * 预分析指定范围与图层中哪些瓦片已永久下载（避免第二次重复下载）。
 * 超过 maxCheck 上限时按已扫描部分估算并标记 truncated。
 */
export async function analyzeRegionCoverage(
  bbox: BBoxWgs84,
  minZoom: number,
  maxZoom: number,
  layerIds: string[],
  layers: LayerConfig[],
  settings: AppSettings,
  maxCheck = 4500
): Promise<{
  totalTiles: number;
  alreadyPermanentCount: number;
  needDownloadCount: number;
  truncated: boolean;
}> {
  const selectedLayers = layers.filter((l) => layerIds.includes(l.id));
  let totalTiles = 0;
  let checked = 0;
  let alreadyPermanentCount = 0;
  let truncated = false;

  for (const tile of iterateTilesInBbox(bbox, minZoom, maxZoom)) {
    for (const layer of selectedLayers) {
      totalTiles++;
      if (checked < maxCheck) {
        checked++;
        const ext = layer.tileExt || 'png';
        const size = await getPermanentTileBlobSize(layer.id, tile.z, tile.x, tile.y, ext, settings);
        if (size !== null) {
          alreadyPermanentCount++;
        }
      } else {
        truncated = true;
      }
    }
  }

  return {
    totalTiles,
    alreadyPermanentCount,
    needDownloadCount: Math.max(0, totalTiles - alreadyPermanentCount),
    truncated,
  };
}

interface ActiveTaskHandle {
  paused: boolean;
  cancelled: boolean;
}

const activeHandles = new Map<string, ActiveTaskHandle>();

export function isRegionDownloading(regionId: string): boolean {
  return activeHandles.has(regionId);
}

export function pauseRegionDownload(regionId: string): void {
  const h = activeHandles.get(regionId);
  if (h) {
    h.paused = true;
  }
}

export function cancelRegionDownload(regionId: string): void {
  const h = activeHandles.get(regionId);
  if (h) {
    h.cancelled = true;
  }
}

/**
 * 执行（或断点续传）一个离线瓦片区域包下载任务
 * - 并发限速（默认 4 路），自动跳过本地已存在的瓦片
 * - 实时写回 Dexie offlineRegions 表并回调 UI
 */
export async function runRegionDownload(
  region: OfflineRegion,
  layers: LayerConfig[],
  settings: AppSettings,
  onProgress: (updated: OfflineRegion) => void,
  concurrency = 4
): Promise<OfflineRegion> {
  if (activeHandles.has(region.id)) {
    return region;
  }

  const handle: ActiveTaskHandle = { paused: false, cancelled: false };
  activeHandles.set(region.id, handle);

  const selectedLayers = layers.filter((l) => region.layerIds.includes(l.id));
  const jobs: Array<{ layer: LayerConfig; z: number; x: number; y: number }> = [];
  for (const tile of iterateTilesInBbox(region.bboxWgs84, region.minZoom, region.maxZoom)) {
    for (const layer of selectedLayers) {
      jobs.push({ layer, z: tile.z, x: tile.x, y: tile.y });
    }
  }

  let current: OfflineRegion = {
    ...region,
    tileCount: jobs.length,
    downloadedCount: 0,
    skippedCount: 0,
    failedCount: 0,
    sizeBytes: 0,
    status: 'downloading',
    updatedAt: Date.now(),
  };

  void requestPersistentStorage();
  await db.offlineRegions.put(current);
  onProgress(current);

  let cursor = 0;
  let lastFlushAt = Date.now();

  const flush = async (force = false) => {
    const now = Date.now();
    if (!force && now - lastFlushAt < 250) return;
    lastFlushAt = now;
    current = { ...current, updatedAt: now };
    await db.offlineRegions.put(current);
    onProgress(current);
  };

  const worker = async () => {
    while (true) {
      if (handle.paused || handle.cancelled) return;
      const idx = cursor++;
      if (idx >= jobs.length) return;
      const job = jobs[idx];
      const ext = job.layer.tileExt || 'png';

      try {
        // 1) 已在永久离线区 → 跳过，绝不重复下载
        const permanentSize = await getPermanentTileBlobSize(
          job.layer.id,
          job.z,
          job.x,
          job.y,
          ext,
          settings
        );
        if (permanentSize !== null) {
          current.downloadedCount++;
          current.skippedCount = (current.skippedCount ?? 0) + 1;
          current.sizeBytes += permanentSize;
          await flush();
          continue;
        }

        // 2) 若临时浏览缓存里已有有效图片 → 直接晋升为永久离线瓦片（0 网络请求）
        const promotedSize = await promoteCacheTileToPermanent(
          job.layer.id,
          job.z,
          job.x,
          job.y,
          ext,
          settings
        );
        if (promotedSize !== null) {
          current.downloadedCount++;
          current.skippedCount = (current.skippedCount ?? 0) + 1;
          current.sizeBytes += promotedSize;
          await flush();
          continue;
        }

        // 3) 真实网络拉取并严格校验为 image/*
        const url = buildTileUrl(job.layer, job.z, job.x, job.y, settings);
        const blob = await fetchTileBinary(url, {
          isTianditu: Boolean(job.layer.requiresTiandituToken),
        });
        if (!blob) {
          current.failedCount++;
        } else {
          await putTileBlob(job.layer.id, job.z, job.x, job.y, ext, blob, settings, 'permanent');
          current.downloadedCount++;
          current.sizeBytes += blob.size;
        }
      } catch {
        current.failedCount++;
      }

      await flush();
    }
  };

  try {
    const workers = Array.from({ length: Math.min(concurrency, Math.max(1, jobs.length)) }, () =>
      worker()
    );
    await Promise.all(workers);

    if (handle.cancelled) {
      current.status = 'paused';
    } else if (handle.paused) {
      current.status = 'paused';
    } else if (current.downloadedCount === 0 && current.failedCount > 0) {
      current.status = 'error';
    } else {
      current.status = 'completed';
    }
    await flush(true);
    return current;
  } finally {
    activeHandles.delete(region.id);
  }
}

/**
 * 删除离线区域包及其关联瓦片（避免误删仍被其他区域引用的瓦片）
 */
export async function deleteRegionWithTiles(
  region: OfflineRegion,
  allRegions: OfflineRegion[],
  layers: LayerConfig[],
  settings: AppSettings
): Promise<void> {
  cancelRegionDownload(region.id);
  const otherRegions = allRegions.filter((r) => r.id !== region.id);
  const keepSet = new Set<string>();
  for (const r of otherRegions) {
    for (const lid of r.layerIds) {
      for (const t of iterateTilesInBbox(r.bboxWgs84, r.minZoom, r.maxZoom)) {
        keepSet.add(`${lid}/${t.z}/${t.x}/${t.y}`);
      }
    }
  }

  for (const lid of region.layerIds) {
    const layer = layers.find((l) => l.id === lid);
    const ext = layer?.tileExt || 'png';
    for (const t of iterateTilesInBbox(region.bboxWgs84, region.minZoom, region.maxZoom)) {
      const k = `${lid}/${t.z}/${t.x}/${t.y}`;
      if (!keepSet.has(k)) {
        await deleteTileBlob(lid, t.z, t.x, t.y, ext, settings, 'permanent');
      }
    }
  }

  await db.offlineRegions.delete(region.id);
}

/**
 * 将某个离线区域包及其已下载瓦片导出为便携 .zip 归档
 */
export async function exportOfflineRegionArchive(
  region: OfflineRegion,
  layers: LayerConfig[],
  settings: AppSettings
): Promise<{ filename: string; data: Uint8Array; tileCount: number }> {
  const zip = new JSZip();
  zip.file('region.json', JSON.stringify(region, null, 2));
  let count = 0;

  for (const lid of region.layerIds) {
    const layer = layers.find((l) => l.id === lid);
    const ext = layer?.tileExt || 'png';
    for (const t of iterateTilesInBbox(region.bboxWgs84, region.minZoom, region.maxZoom)) {
      const blob = await getTileBlob(lid, t.z, t.x, t.y, ext, settings);
      if (blob) {
        zip.file(`tiles/${lid}/${t.z}/${t.x}/${t.y}.${ext}`, await blob.arrayBuffer());
        count++;
      }
    }
  }

  const data = await zip.generateAsync({ type: 'uint8array' });
  const safeName = region.name.replace(/[\\/:*?"<>|\s]+/g, '_') || 'offline_region';
  return { filename: `MapSnapTiles_${safeName}.zip`, data, tileCount: count };
}

/**
 * 导入便携离线瓦片包 .zip
 */
export async function importOfflineRegionArchive(
  zipBytes: Uint8Array,
  settings: AppSettings
): Promise<OfflineRegion> {
  const zip = await JSZip.loadAsync(zipBytes);
  const metaFile = zip.file('region.json');
  if (!metaFile) {
    throw new Error('无效瓦片包：未找到 region.json');
  }
  const meta = JSON.parse(await metaFile.async('string')) as OfflineRegion;
  let importedTiles = 0;
  let totalBytes = 0;

  const entries = Object.keys(zip.files).filter((k) => k.startsWith('tiles/') && !zip.files[k].dir);
  for (const path of entries) {
    // tiles/{layerId}/{z}/{x}/{y}.{ext}
    const parts = path.split('/');
    if (parts.length !== 5) continue;
    const [, layerId, zStr, xStr, filePart] = parts;
    const dotIdx = filePart.lastIndexOf('.');
    const yStr = dotIdx >= 0 ? filePart.slice(0, dotIdx) : filePart;
    const ext = dotIdx >= 0 ? filePart.slice(dotIdx + 1) : 'png';
    const z = Number(zStr);
    const x = Number(xStr);
    const y = Number(yStr);
    if (!Number.isFinite(z) || !Number.isFinite(x) || !Number.isFinite(y)) continue;
    const buf = await zip.files[path].async('arraybuffer');
    const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : 'image/png';
    const blob = new Blob([buf], { type: mime });
    await putTileBlob(layerId, z, x, y, ext, blob, settings, 'permanent');
    importedTiles++;
    totalBytes += blob.size;
  }

  const saved: OfflineRegion = {
    ...meta,
    id: `imp_reg_${Date.now()}`,
    downloadedCount: importedTiles,
    sizeBytes: totalBytes,
    status: 'completed',
    updatedAt: Date.now(),
  };
  await db.offlineRegions.put(saved);
  return saved;
}
