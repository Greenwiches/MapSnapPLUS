import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import type { AppSettings, StorageLocationMode } from '../types/models';
import { db } from './db';

/** 桌面浏览器 File System Access API 目录句柄（会话内有效，不强依赖跨平台） */
let webDirHandle: FileSystemDirectoryHandle | null = null;

function sanitizeSubPath(raw: string): string {
  const cleaned = raw.trim().replace(/^\/+|\/+$/g, '').replace(/\.\./g, '');
  return cleaned || 'MapSnapPLUS';
}

function getNativeDirConfig(settings: Pick<AppSettings, 'storageLocationMode' | 'customStoragePath'>): {
  directory: Directory;
  basePath: string;
} {
  if (settings.storageLocationMode === 'documents') {
    return {
      directory: Directory.Documents,
      basePath: 'MapSnapPLUS',
    };
  }
  if (settings.storageLocationMode === 'custom_dir') {
    return {
      directory: Directory.Documents,
      basePath: sanitizeSubPath(settings.customStoragePath),
    };
  }
  return {
    directory: Directory.Data,
    basePath: 'MapSnapPLUS',
  };
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const clean = base64.includes(',') ? base64.split(',')[1] : base64;
  const binary = atob(clean);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

function extToMime(ext: string): string {
  const low = ext.toLowerCase();
  if (low === 'jpg' || low === 'jpeg') return 'image/jpeg';
  if (low === 'webp') return 'image/webp';
  return 'image/png';
}

async function getNestedDir(
  root: FileSystemDirectoryHandle,
  segments: string[],
  create: boolean
): Promise<FileSystemDirectoryHandle> {
  let curr = root;
  for (const seg of segments) {
    curr = await curr.getDirectoryHandle(seg, { create });
  }
  return curr;
}

export function tileKey(layerId: string, z: number, x: number, y: number): string {
  return `${layerId}/${z}/${x}/${y}`;
}

export function isWebDirectoryPickerSupported(): boolean {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window;
}

export function getActiveWebDirName(): string | null {
  return webDirHandle?.name ?? null;
}

/**
 * 让用户选择自定义目录（桌面 Chrome/Edge 调用系统目录选择器；Android 提示设置 Documents 子路径）
 */
export async function pickCustomDirectory(): Promise<{
  mode: StorageLocationMode;
  label: string;
} | null> {
  if (Capacitor.isNativePlatform()) {
    return null;
  }
  if (!isWebDirectoryPickerSupported()) {
    throw new Error('当前浏览器不支持直接授权本地文件夹，请改用 Chrome/Edge 或保持默认离线库');
  }
  const picker = (window as unknown as {
    showDirectoryPicker: (opts?: { mode?: string }) => Promise<FileSystemDirectoryHandle>;
  }).showDirectoryPicker;
  const handle = await picker({ mode: 'readwrite' });
  webDirHandle = handle;
  return { mode: 'custom_dir', label: handle.name };
}

export function getStorageDisplayLabel(settings: AppSettings): string {
  if (Capacitor.isNativePlatform()) {
    const cfg = getNativeDirConfig(settings);
    const rootName = cfg.directory === Directory.Data ? '应用私有目录' : '公共 Documents';
    return `${rootName}/${cfg.basePath}`;
  }
  if (settings.storageLocationMode === 'custom_dir' && webDirHandle) {
    return `本地文件夹：${webDirHandle.name}`;
  }
  if (settings.storageLocationMode === 'documents') {
    return '浏览器下载目录 / IndexedDB 离线库';
  }
  return '浏览器 IndexedDB 离线库（默认）';
}

/** 瓦片存储作用域：permanent = 终身离线下载；cache = 临时浏览缓存 */
export type TileScope = 'permanent' | 'cache';

/** 请求浏览器持久化存储，尽量避免浏览器自动清理离线地图 */
export async function requestPersistentStorage(): Promise<boolean> {
  if (Capacitor.isNativePlatform()) return true;
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      return await navigator.storage.persist();
    }
  } catch {
    // ignore
  }
  return false;
}

function tileDirName(scope: TileScope): string {
  return scope === 'permanent' ? 'offline_tiles' : 'browse_cache';
}

/** 写入单张瓦片（默认临时浏览缓存；离线下载器传入 'permanent' 终身保留） */
export async function putTileBlob(
  layerId: string,
  z: number,
  x: number,
  y: number,
  ext: string,
  blob: Blob,
  settings: Pick<AppSettings, 'storageLocationMode' | 'customStoragePath'>,
  scope: TileScope = 'cache'
): Promise<void> {
  const key = tileKey(layerId, z, x, y);
  const safeExt = ext || 'png';
  const pinned: 0 | 1 = scope === 'permanent' ? 1 : 0;

  if (Capacitor.isNativePlatform()) {
    const cfg = getNativeDirConfig(settings);
    const path = `${cfg.basePath}/${tileDirName(scope)}/${layerId}/${z}/${x}/${y}.${safeExt}`;
    const b64 = arrayBufferToBase64(await blob.arrayBuffer());
    await Filesystem.writeFile({
      path,
      data: b64,
      directory: cfg.directory,
      recursive: true,
    });
    return;
  }

  // 若用户在桌面端选定了本地文件夹，同步写入对应目录副本
  if (settings.storageLocationMode === 'custom_dir' && webDirHandle) {
    try {
      const dir = await getNestedDir(
        webDirHandle,
        [tileDirName(scope), layerId, String(z), String(x)],
        true
      );
      const fh = await dir.getFileHandle(`${y}.${safeExt}`, { create: true });
      const writable = await fh.createWritable();
      await writable.write(blob);
      await writable.close();
    } catch {
      // 句柄失效或权限撤销时回退 IndexedDB，不阻塞下载
    }
  }

  // 绝不允许临时浏览缓存覆盖/降级已永久下载的瓦片
  if (scope === 'cache') {
    const existing = await db.tileBlobs.get(key);
    if (existing?.pinned === 1) {
      return;
    }
  }

  await db.tileBlobs.put({
    key,
    layerId,
    z,
    x,
    y,
    ext: safeExt,
    blob,
    sizeBytes: blob.size,
    pinned,
    updatedAt: Date.now(),
  });
}

/** 读取单张离线瓦片（按优先级：永久离线区 → 临时浏览缓存 → 旧版 tiles 目录） */
export async function getTileBlob(
  layerId: string,
  z: number,
  x: number,
  y: number,
  ext: string,
  settings: Pick<AppSettings, 'storageLocationMode' | 'customStoragePath'>
): Promise<Blob | null> {
  const safeExt = ext || 'png';

  if (Capacitor.isNativePlatform()) {
    const cfg = getNativeDirConfig(settings);
    const candidates = [
      `${cfg.basePath}/offline_tiles/${layerId}/${z}/${x}/${y}.${safeExt}`,
      `${cfg.basePath}/browse_cache/${layerId}/${z}/${x}/${y}.${safeExt}`,
      `${cfg.basePath}/tiles/${layerId}/${z}/${x}/${y}.${safeExt}`,
    ];
    for (const path of candidates) {
      try {
        const res = await Filesystem.readFile({ path, directory: cfg.directory });
        const blob =
          typeof res.data === 'string'
            ? base64ToBlob(res.data, extToMime(safeExt))
            : res.data;
        if (blob && blob.size > 100) return blob;
      } catch {
        // continue checking next location
      }
    }
    return null;
  }

  const key = tileKey(layerId, z, x, y);
  const rec = await db.tileBlobs.get(key);
  if (rec?.blob && rec.blob.size > 100) return rec.blob;

  if (settings.storageLocationMode === 'custom_dir' && webDirHandle) {
    for (const folder of ['offline_tiles', 'browse_cache', 'tiles']) {
      try {
        const dir = await getNestedDir(
          webDirHandle,
          [folder, layerId, String(z), String(x)],
          false
        );
        const fh = await dir.getFileHandle(`${y}.${safeExt}`, { create: false });
        const file = await fh.getFile();
        if (file.size > 100) return file;
      } catch {
        // try next
      }
    }
  }

  return null;
}

/** 仅查询“永久离线区”中该瓦片的字节数（不存在返回 null） */
export async function getPermanentTileBlobSize(
  layerId: string,
  z: number,
  x: number,
  y: number,
  ext: string,
  settings: Pick<AppSettings, 'storageLocationMode' | 'customStoragePath'>
): Promise<number | null> {
  const safeExt = ext || 'png';
  if (Capacitor.isNativePlatform()) {
    const cfg = getNativeDirConfig(settings);
    const path = `${cfg.basePath}/offline_tiles/${layerId}/${z}/${x}/${y}.${safeExt}`;
    try {
      const info = await Filesystem.stat({ path, directory: cfg.directory });
      return typeof info.size === 'number' && info.size > 100 ? info.size : null;
    } catch {
      return null;
    }
  }
  const key = tileKey(layerId, z, x, y);
  const found = await db.tileBlobs.get(key);
  if (!found || found.pinned !== 1) return null;
  const size = found.sizeBytes || found.blob?.size || 0;
  return size > 100 ? size : null;
}

/** 若临时浏览缓存中已有有效瓦片，直接 0 网络请求晋升为永久离线瓦片 */
export async function promoteCacheTileToPermanent(
  layerId: string,
  z: number,
  x: number,
  y: number,
  ext: string,
  settings: Pick<AppSettings, 'storageLocationMode' | 'customStoragePath'>
): Promise<number | null> {
  const safeExt = ext || 'png';
  if (Capacitor.isNativePlatform()) {
    const cfg = getNativeDirConfig(settings);
    const srcCandidates = [
      `${cfg.basePath}/browse_cache/${layerId}/${z}/${x}/${y}.${safeExt}`,
      `${cfg.basePath}/tiles/${layerId}/${z}/${x}/${y}.${safeExt}`,
    ];
    for (const srcPath of srcCandidates) {
      try {
        const res = await Filesystem.readFile({ path: srcPath, directory: cfg.directory });
        const blob =
          typeof res.data === 'string'
            ? base64ToBlob(res.data, extToMime(safeExt))
            : res.data;
        if (blob && blob.size > 100) {
          await putTileBlob(layerId, z, x, y, safeExt, blob, settings, 'permanent');
          return blob.size;
        }
      } catch {
        // continue
      }
    }
    return null;
  }

  const key = tileKey(layerId, z, x, y);
  const found = await db.tileBlobs.get(key);
  if (!found?.blob || found.blob.size <= 100) return null;
  const size = found.sizeBytes || found.blob.size;
  if (found.pinned !== 1) {
    await db.tileBlobs.put({ ...found, pinned: 1, updatedAt: Date.now() });
  }
  return size;
}

/** 判断瓦片是否已缓存（供断点续传快速跳过） */
export async function hasTileBlob(
  layerId: string,
  z: number,
  x: number,
  y: number,
  ext: string,
  settings: Pick<AppSettings, 'storageLocationMode' | 'customStoragePath'>
): Promise<boolean> {
  return (await getTileBlobSize(layerId, z, x, y, ext, settings)) !== null;
}

/** 查询已缓存瓦片真实字节数（不存在返回 null，优先查永久区） */
export async function getTileBlobSize(
  layerId: string,
  z: number,
  x: number,
  y: number,
  ext: string,
  settings: Pick<AppSettings, 'storageLocationMode' | 'customStoragePath'>
): Promise<number | null> {
  const safeExt = ext || 'png';
  if (Capacitor.isNativePlatform()) {
    const cfg = getNativeDirConfig(settings);
    const candidates = [
      `${cfg.basePath}/offline_tiles/${layerId}/${z}/${x}/${y}.${safeExt}`,
      `${cfg.basePath}/browse_cache/${layerId}/${z}/${x}/${y}.${safeExt}`,
      `${cfg.basePath}/tiles/${layerId}/${z}/${x}/${y}.${safeExt}`,
    ];
    for (const path of candidates) {
      try {
        const info = await Filesystem.stat({ path, directory: cfg.directory });
        if (typeof info.size === 'number' && info.size > 100) return info.size;
      } catch {
        // continue
      }
    }
    return null;
  }
  const key = tileKey(layerId, z, x, y);
  const found = await db.tileBlobs.get(key);
  if (!found) return null;
  return found.sizeBytes || found.blob?.size || 0;
}

/** 删除单张瓦片（默认仅删除永久离线区对应瓦片） */
export async function deleteTileBlob(
  layerId: string,
  z: number,
  x: number,
  y: number,
  ext: string,
  settings: Pick<AppSettings, 'storageLocationMode' | 'customStoragePath'>,
  scope: TileScope = 'permanent'
): Promise<void> {
  const safeExt = ext || 'png';
  if (Capacitor.isNativePlatform()) {
    const cfg = getNativeDirConfig(settings);
    const path = `${cfg.basePath}/${tileDirName(scope)}/${layerId}/${z}/${x}/${y}.${safeExt}`;
    try {
      await Filesystem.deleteFile({ path, directory: cfg.directory });
    } catch {
      // ignore missing
    }
    return;
  }
  await db.tileBlobs.delete(tileKey(layerId, z, x, y));
}

/** 保存现场打卡照片（Android 仅写 Filesystem，避免与 IndexedDB 重复存储） */
export async function putPhotoBlob(
  poiId: string,
  filename: string,
  blob: Blob,
  settings: Pick<AppSettings, 'storageLocationMode' | 'customStoragePath'>
): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    const cfg = getNativeDirConfig(settings);
    const b64 = arrayBufferToBase64(await blob.arrayBuffer());
    await Filesystem.writeFile({
      path: `${cfg.basePath}/photos/${filename}`,
      data: b64,
      directory: cfg.directory,
      recursive: true,
    });
    return;
  }
  await db.photoBlobs.put({
    key: filename,
    poiId,
    blob,
    sizeBytes: blob.size,
    createdAt: Date.now(),
  });
}

export async function getPhotoBlob(
  filename: string,
  settings: Pick<AppSettings, 'storageLocationMode' | 'customStoragePath'>
): Promise<Blob | null> {
  if (Capacitor.isNativePlatform()) {
    const cfg = getNativeDirConfig(settings);
    try {
      const res = await Filesystem.readFile({
        path: `${cfg.basePath}/photos/${filename}`,
        directory: cfg.directory,
      });
      if (typeof res.data === 'string') {
        return base64ToBlob(res.data, 'image/jpeg');
      }
      return res.data;
    } catch {
      return null;
    }
  }
  const rec = await db.photoBlobs.get(filename);
  return rec?.blob ?? null;
}

export async function deletePhotoBlob(
  filename: string,
  settings: Pick<AppSettings, 'storageLocationMode' | 'customStoragePath'>
): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    const cfg = getNativeDirConfig(settings);
    try {
      await Filesystem.deleteFile({
        path: `${cfg.basePath}/photos/${filename}`,
        directory: cfg.directory,
      });
    } catch {
      // ignore
    }
    return;
  }
  await db.photoBlobs.delete(filename);
}

/**
 * 导出文件到用户选定目录（Web 端支持写入自定义本地文件夹或触发浏览器下载；Android 写入目录并可选系统分享）
 */
export async function saveExportFile(
  filename: string,
  data: string | Uint8Array,
  mimeType: string,
  settings: Pick<AppSettings, 'storageLocationMode' | 'customStoragePath'>,
  shareAfterSave = false
): Promise<{ savedPath: string }> {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  const blob = new Blob([bytes as BlobPart], { type: mimeType });

  if (Capacitor.isNativePlatform()) {
    const cfg = getNativeDirConfig(settings);
    const path = `${cfg.basePath}/exports/${filename}`;
    const b64 = arrayBufferToBase64(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
    const written = await Filesystem.writeFile({
      path,
      data: b64,
      directory: cfg.directory,
      recursive: true,
    });
    if (shareAfterSave) {
      await Share.share({
        title: filename,
        url: written.uri,
        dialogTitle: '分享或导入至 ArcGIS',
      });
    }
    return { savedPath: written.uri };
  }

  // Web 自定义本地文件夹直写
  if (settings.storageLocationMode === 'custom_dir' && webDirHandle) {
    try {
      const exportsDir = await getNestedDir(webDirHandle, ['exports'], true);
      const fh = await exportsDir.getFileHandle(filename, { create: true });
      const writable = await fh.createWritable();
      await writable.write(blob);
      await writable.close();
      return { savedPath: `${webDirHandle.name}/exports/${filename}` };
    } catch {
      // 回退浏览器下载
    }
  }

  // 标准浏览器下载
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 3000);
  return { savedPath: `浏览器默认下载目录/${filename}` };
}

async function statDirRecursive(
  directory: Directory,
  dirPath: string
): Promise<{ count: number; bytes: number }> {
  let count = 0;
  let bytes = 0;
  try {
    const res = await Filesystem.readdir({ path: dirPath, directory });
    for (const file of res.files) {
      const childPath = `${dirPath}/${file.name}`;
      if (file.type === 'directory') {
        const sub = await statDirRecursive(directory, childPath);
        count += sub.count;
        bytes += sub.bytes;
      } else {
        count++;
        bytes += typeof file.size === 'number' ? file.size : 0;
      }
    }
  } catch {
    // 目录不存在时安全返回 0
  }
  return { count, bytes };
}

/** 获取离线存储统计（严格区分永久离线地图与临时浏览缓存） */
export async function getStorageSummary(
  settings?: Pick<AppSettings, 'storageLocationMode' | 'customStoragePath'>
): Promise<{
  permanentTileCount: number;
  permanentTileBytes: number;
  cacheTileCount: number;
  cacheTileBytes: number;
  tileCount: number;
  tileBytes: number;
  photoCount: number;
  photoBytes: number;
}> {
  if (Capacitor.isNativePlatform() && settings) {
    const cfg = getNativeDirConfig(settings);
    const [perm, cache, legacy, photos] = await Promise.all([
      statDirRecursive(cfg.directory, `${cfg.basePath}/offline_tiles`),
      statDirRecursive(cfg.directory, `${cfg.basePath}/browse_cache`),
      statDirRecursive(cfg.directory, `${cfg.basePath}/tiles`),
      statDirRecursive(cfg.directory, `${cfg.basePath}/photos`),
    ]);
    const cacheTileCount = cache.count + legacy.count;
    const cacheTileBytes = cache.bytes + legacy.bytes;
    return {
      permanentTileCount: perm.count,
      permanentTileBytes: perm.bytes,
      cacheTileCount,
      cacheTileBytes,
      tileCount: perm.count + cacheTileCount,
      tileBytes: perm.bytes + cacheTileBytes,
      photoCount: photos.count,
      photoBytes: photos.bytes,
    };
  }

  let permanentTileBytes = 0;
  let permanentTileCount = 0;
  let cacheTileBytes = 0;
  let cacheTileCount = 0;
  await db.tileBlobs.each((rec) => {
    const sz = rec.sizeBytes || rec.blob.size || 0;
    if (rec.pinned === 1) {
      permanentTileCount++;
      permanentTileBytes += sz;
    } else {
      cacheTileCount++;
      cacheTileBytes += sz;
    }
  });
  let photoBytes = 0;
  let photoCount = 0;
  await db.photoBlobs.each((rec) => {
    photoCount++;
    photoBytes += rec.sizeBytes || rec.blob.size || 0;
  });
  return {
    permanentTileCount,
    permanentTileBytes,
    cacheTileCount,
    cacheTileBytes,
    tileCount: permanentTileCount + cacheTileCount,
    tileBytes: permanentTileBytes + cacheTileBytes,
    photoCount,
    photoBytes,
  };
}

/** 仅清理临时浏览缓存（100% 保护永久下载的离线地图瓦片） */
export async function clearBrowseTileCache(
  settings?: Pick<AppSettings, 'storageLocationMode' | 'customStoragePath'>
): Promise<void> {
  if (Capacitor.isNativePlatform() && settings) {
    const cfg = getNativeDirConfig(settings);
    for (const folder of ['browse_cache', 'tiles']) {
      try {
        await Filesystem.rmdir({
          path: `${cfg.basePath}/${folder}`,
          directory: cfg.directory,
          recursive: true,
        });
      } catch {
        // 目录不存在时忽略
      }
    }
    return;
  }

  const keysToDelete: string[] = [];
  await db.tileBlobs.each((rec) => {
    if (rec.pinned !== 1) {
      keysToDelete.push(rec.key);
    }
  });
  if (keysToDelete.length > 0) {
    await db.tileBlobs.bulkDelete(keysToDelete);
  }
}

/** 兼容旧调用方：默认仅清理临时浏览缓存，不再误删终身离线地图 */
export async function clearAllTileCache(
  settings?: Pick<AppSettings, 'storageLocationMode' | 'customStoragePath'>
): Promise<void> {
  await clearBrowseTileCache(settings);
}

/** 保存自定义导入的手绘地图 / 遥感影像二进制 */
export async function putOverlayBlob(
  key: string,
  blob: Blob,
  settings: Pick<AppSettings, 'storageLocationMode' | 'customStoragePath'>
): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    const cfg = getNativeDirConfig(settings);
    const b64 = arrayBufferToBase64(await blob.arrayBuffer());
    await Filesystem.writeFile({
      path: `${cfg.basePath}/overlays/${key}`,
      data: b64,
      directory: cfg.directory,
      recursive: true,
    });
    return;
  }

  if (settings.storageLocationMode === 'custom_dir' && webDirHandle) {
    try {
      const dir = await getNestedDir(webDirHandle, ['overlays'], true);
      const fh = await dir.getFileHandle(key, { create: true });
      const writable = await fh.createWritable();
      await writable.write(blob);
      await writable.close();
    } catch {
      // ignore and persist to IndexedDB
    }
  }

  await db.overlayBlobs.put({
    key,
    blob,
    sizeBytes: blob.size,
    createdAt: Date.now(),
  });
}

export async function getOverlayBlob(
  key: string,
  settings: Pick<AppSettings, 'storageLocationMode' | 'customStoragePath'>
): Promise<Blob | null> {
  if (Capacitor.isNativePlatform()) {
    const cfg = getNativeDirConfig(settings);
    try {
      const res = await Filesystem.readFile({
        path: `${cfg.basePath}/overlays/${key}`,
        directory: cfg.directory,
      });
      if (typeof res.data === 'string') {
        const mime = key.toLowerCase().endsWith('.png')
          ? 'image/png'
          : key.toLowerCase().endsWith('.tif') || key.toLowerCase().endsWith('.tiff')
          ? 'image/tiff'
          : 'image/jpeg';
        return base64ToBlob(res.data, mime);
      }
      return res.data;
    } catch {
      return null;
    }
  }

  const rec = await db.overlayBlobs.get(key);
  if (rec?.blob) return rec.blob;

  if (settings.storageLocationMode === 'custom_dir' && webDirHandle) {
    try {
      const dir = await getNestedDir(webDirHandle, ['overlays'], false);
      const fh = await dir.getFileHandle(key, { create: false });
      return await fh.getFile();
    } catch {
      return null;
    }
  }
  return null;
}

export async function deleteOverlayBlob(
  key: string,
  settings: Pick<AppSettings, 'storageLocationMode' | 'customStoragePath'>
): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    const cfg = getNativeDirConfig(settings);
    try {
      await Filesystem.deleteFile({
        path: `${cfg.basePath}/overlays/${key}`,
        directory: cfg.directory,
      });
    } catch {
      // ignore
    }
    return;
  }
  await db.overlayBlobs.delete(key);
}

/**
 * 将地理配准生成的 World File (.pgw/.jgw/.tfw/.wld) 与 .prj 写入与影像相同的目录
 */
export async function saveSidecarWorldFile(
  worldFileName: string,
  worldText: string,
  prjFileName: string,
  prjText: string,
  settings: Pick<AppSettings, 'storageLocationMode' | 'customStoragePath'>,
  downloadOnPlainWeb = false
): Promise<{ savedPath: string }> {
  if (Capacitor.isNativePlatform()) {
    const cfg = getNativeDirConfig(settings);
    const wPath = `${cfg.basePath}/overlays/${worldFileName}`;
    const pPath = `${cfg.basePath}/overlays/${prjFileName}`;
    await Filesystem.writeFile({
      path: wPath,
      data: btoa(unescape(encodeURIComponent(worldText))),
      directory: cfg.directory,
      recursive: true,
    });
    await Filesystem.writeFile({
      path: pPath,
      data: btoa(unescape(encodeURIComponent(prjText))),
      directory: cfg.directory,
      recursive: true,
    });
    return { savedPath: `${cfg.basePath}/overlays/${worldFileName}` };
  }

  if (settings.storageLocationMode === 'custom_dir' && webDirHandle) {
    try {
      const dir = await getNestedDir(webDirHandle, ['overlays'], true);
      const wfh = await dir.getFileHandle(worldFileName, { create: true });
      const ww = await wfh.createWritable();
      await ww.write(new Blob([worldText], { type: 'text/plain;charset=utf-8' }));
      await ww.close();
      const pfh = await dir.getFileHandle(prjFileName, { create: true });
      const pw = await pfh.createWritable();
      await pw.write(new Blob([prjText], { type: 'text/plain;charset=utf-8' }));
      await pw.close();
      return { savedPath: `${webDirHandle.name}/overlays/${worldFileName}` };
    } catch {
      // fall through
    }
  }

  if (downloadOnPlainWeb) {
    await saveExportFile(worldFileName, worldText, 'text/plain;charset=utf-8', settings, false);
    await saveExportFile(prjFileName, prjText, 'text/plain;charset=utf-8', settings, false);
    return { savedPath: `已下载 ${worldFileName} 与 ${prjFileName}` };
  }

  return { savedPath: `已保存于应用内（${worldFileName}，可在图层面板随时导出）` };
}
