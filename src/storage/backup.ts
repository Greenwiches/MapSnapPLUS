import JSZip from 'jszip';
import type { AppSettings, CachedRoute, LayerConfig, SavedPoi, Trip } from '../types/models';
import { getPhotoBlob, putPhotoBlob } from './blobAdapter';
import { db, saveSettingsToDb } from './db';

export interface FullBackupManifest {
  version: 2;
  exportedAt: string;
  trips: Trip[];
  pois: SavedPoi[];
  cachedRoutes: CachedRoute[];
  layers: LayerConfig[];
  settings?: Partial<AppSettings>;
  photoFiles: string[];
}

/**
 * 打包全量数据（行程 + 永久 POI + 缓存路线 + 自定义图层 + 现场照片）为 .mapsnap.zip
 */
export async function exportFullBackupZip(
  settings: AppSettings,
  includeApiKeys = false
): Promise<{ filename: string; data: Uint8Array }> {
  const [trips, pois, cachedRoutes, layers] = await Promise.all([
    db.trips.toArray(),
    db.pois.toArray(),
    db.cachedRoutes.toArray(),
    db.layers.toArray(),
  ]);

  const zip = new JSZip();
  const photoFiles: string[] = [];

  for (const p of pois) {
    for (const ref of p.photoRefs) {
      try {
        const blob = await getPhotoBlob(ref, settings);
        if (blob) {
          zip.file(`photos/${ref}`, await blob.arrayBuffer());
          photoFiles.push(ref);
        }
      } catch {
        // skip unreadable photo
      }
    }
  }

  const safeSettings: Partial<AppSettings> = includeApiKeys
    ? { ...settings }
    : {
        ...settings,
        amapWebKey: '',
        tiandituToken: '',
      };

  const manifest: FullBackupManifest = {
    version: 2,
    exportedAt: new Date().toISOString(),
    trips,
    pois,
    cachedRoutes,
    layers,
    settings: safeSettings,
    photoFiles,
  };

  zip.file('backup.json', JSON.stringify(manifest, null, 2));
  const data = await zip.generateAsync({ type: 'uint8array' });
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  return {
    filename: `MapSnapPLUS_Backup_${stamp}.mapsnap.zip`,
    data,
  };
}

function inferPhotoMime(filename: string): string {
  const ext = filename.toLowerCase().split('.').pop() ?? '';
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  return 'image/jpeg';
}

/**
 * 从 .mapsnap.zip 恢复全量数据
 * - merge：合并保留现有数据（同 ID 覆盖）
 * - replace：清空现有行程/点位/路线后完全恢复
 */
export async function restoreFullBackupZip(
  zipBytes: Uint8Array,
  mode: 'merge' | 'replace',
  currentSettings: AppSettings
): Promise<{ tripCount: number; poiCount: number; photoCount: number }> {
  const zip = await JSZip.loadAsync(zipBytes);
  const manifestFile = zip.file('backup.json');
  if (!manifestFile) {
    throw new Error('无效备份包：未找到 backup.json');
  }
  const manifest = JSON.parse(await manifestFile.async('string')) as FullBackupManifest;
  if (!Array.isArray(manifest.trips) || !Array.isArray(manifest.pois)) {
    throw new Error('备份包数据结构不完整');
  }

  await db.transaction('rw', db.trips, db.pois, db.cachedRoutes, db.layers, db.photoBlobs, async () => {
    if (mode === 'replace') {
      await db.trips.clear();
      await db.pois.clear();
      await db.cachedRoutes.clear();
      await db.photoBlobs.clear();
    }
    if (manifest.trips.length) await db.trips.bulkPut(manifest.trips);
    if (manifest.pois.length) await db.pois.bulkPut(manifest.pois);
    if (manifest.cachedRoutes?.length) await db.cachedRoutes.bulkPut(manifest.cachedRoutes);
    if (manifest.layers?.length) await db.layers.bulkPut(manifest.layers);
  });

  // 恢复照片（按扩展名还原真实 MIME 类型）
  let restoredPhotos = 0;
  for (const ref of manifest.photoFiles ?? []) {
    const file = zip.file(`photos/${ref}`);
    if (!file) continue;
    const ownerPoi = manifest.pois.find((p) => p.photoRefs.includes(ref));
    const buf = await file.async('arraybuffer');
    const blob = new Blob([buf], { type: inferPhotoMime(ref) });
    await putPhotoBlob(ownerPoi?.id ?? 'restored', ref, blob, currentSettings);
    restoredPhotos++;
  }

  if (manifest.settings && mode === 'replace') {
    await saveSettingsToDb({
      ...currentSettings,
      ...manifest.settings,
      amapWebKey: manifest.settings.amapWebKey || currentSettings.amapWebKey,
      tiandituToken: manifest.settings.tiandituToken || currentSettings.tiandituToken,
    });
  }

  return {
    tripCount: manifest.trips.length,
    poiCount: manifest.pois.length,
    photoCount: restoredPhotos,
  };
}
