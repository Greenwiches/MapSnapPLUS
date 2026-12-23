import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { extractPoiSubjectName, findMatchingSavedPoi, simplifyGateLabel } from '../poiMatch';
import { dedupeDrivingOptions, summarizeOptionViaRoads } from '../../services/amap';
import {
  clearBrowseTileCache,
  getPermanentTileBlobSize,
  getStorageSummary,
  promoteCacheTileToPermanent,
  putTileBlob,
} from '../../storage/blobAdapter';
import { db } from '../../storage/db';
import { analyzeRegionCoverage, runRegionDownload } from '../../storage/tileDownloader';
import { resolveDefaultOriginForDest, useAppStore } from '../../store/useAppStore';
import type { LayerConfig, OfflineRegion, RouteOptionSummary, SavedPoi } from '../../types/models';

const STORAGE_CFG = { storageLocationMode: 'app_data' as const, customStoragePath: 'MapSnapPLUS' };

function mkPoi(id: string, name: string, lon: number, lat: number, orderIndex: number, amapId?: string): SavedPoi {
  return {
    id,
    amapId,
    name,
    category: '景点',
    address: '',
    lonWgs84: lon,
    latWgs84: lat,
    source: 'amap_search',
    tripId: 't1',
    orderIndex,
    visited: false,
    note: '',
    photoRefs: [],
    createdAt: 1000 + orderIndex,
  };
}

describe('v3 features regression & unit tests', () => {
  beforeEach(async () => {
    await db.trips.clear();
    await db.pois.clear();
    await db.tileBlobs.clear();
    await db.offlineRegions.clear();
    useAppStore.setState({
      trips: [{ id: 't1', name: '测试行程', color: '#1e5641', createdAt: 1 }],
      activeTripId: 't1',
      pois: [],
      selectedPoiId: null,
      previewCandidate: null,
    });
  });

  it('deduplicates POIs by amapId, exact name within 150m, and containment within 35m', () => {
    const saved = [
      mkPoi('p1', '星海音乐厅', 113.3079, 23.1072, 0, 'B00140A1'),
      mkPoi('p2', '广州大学生活区', 113.368, 23.044, 1, 'B00140B2'),
    ];

    expect(
      findMatchingSavedPoi({ id: 'B00140A1', name: '星海音乐厅（售票处）', lonWgs84: 113.309, latWgs84: 23.108 }, saved)?.id
    ).toBe('p1');

    expect(
      findMatchingSavedPoi({ name: '星海音乐厅', lonWgs84: 113.3082, latWgs84: 23.1073 }, saved)?.id
    ).toBe('p1');

    // 远距离同名不应误判
    expect(
      findMatchingSavedPoi({ name: '星海音乐厅', lonWgs84: 113.4, latWgs84: 23.2 }, saved)
    ).toBeUndefined();

    // 近距离包含关系匹配
    expect(
      findMatchingSavedPoi({ name: '广州大学生活区西门', lonWgs84: 113.3681, latWgs84: 23.0441 }, saved)?.id
    ).toBe('p2');
  });

  it('extracts POI subject name and simplifies gate labels accurately', () => {
    expect(extractPoiSubjectName('广州大学生活区')).toBe('广州大学');
    expect(extractPoiSubjectName('广州大学(大学城校区)-东门')).toBe('广州大学');
    expect(extractPoiSubjectName('中山大学南校园北门')).toBe('中山大学');
    expect(extractPoiSubjectName('广东省博物馆东入口')).toBe('广东省博物馆');

    expect(simplifyGateLabel('广州大学(大学城校区)-东门', '广州大学')).toBe('东门');
    expect(simplifyGateLabel('广州大学生活区北门', '广州大学')).toBe('生活区北门');
  });

  it('prevents duplicate POI creation when saving an already-collected candidate', async () => {
    const c = {
      id: 'B00140A1',
      name: '星海音乐厅',
      category: '文化',
      address: '二沙岛',
      cityName: '广州',
      lonWgs84: 113.3079,
      latWgs84: 23.1072,
      rawGcj02: { lon: 113.313, lat: 23.104 },
    };
    const first = await useAppStore.getState().addPoiFromCandidate(c);
    const second = await useAppStore.getState().addPoiFromCandidate(c);
    expect(second.id).toBe(first.id);
    expect(useAppStore.getState().pois).toHaveLength(1);
  });

  it('keeps permanent offline tiles intact when clearing browse cache and never downgrades pinned tiles', async () => {
    const validBlob = new Blob([new Uint8Array(256)], { type: 'image/jpeg' });
    const cacheBlob = new Blob([new Uint8Array(300)], { type: 'image/jpeg' });

    await putTileBlob('esri-imagery', 12, 1, 1, 'jpg', validBlob, STORAGE_CFG, 'permanent');
    await putTileBlob('esri-imagery', 12, 2, 2, 'jpg', cacheBlob, STORAGE_CFG, 'cache');
    // 尝试用临时浏览缓存覆盖永久瓦片 -> 应保持 pinned: 1 与原字节数
    await putTileBlob('esri-imagery', 12, 1, 1, 'jpg', cacheBlob, STORAGE_CFG, 'cache');

    const before = await getStorageSummary(STORAGE_CFG);
    expect(before.permanentTileCount).toBe(1);
    expect(before.cacheTileCount).toBe(1);

    await clearBrowseTileCache(STORAGE_CFG);

    const after = await getStorageSummary(STORAGE_CFG);
    expect(after.permanentTileCount).toBe(1);
    expect(after.cacheTileCount).toBe(0);
    expect(await getPermanentTileBlobSize('esri-imagery', 12, 1, 1, 'jpg', STORAGE_CFG)).toBe(256);
  });

  it('promotes cached tiles and skips already-downloaded permanent tiles on second download', async () => {
    const layer: LayerConfig = {
      id: 'tianditu-img-w',
      name: '天地图影像',
      role: 'base',
      protocol: 'wmts',
      url: 'https://example.com/{z}/{x}/{y}',
      datum: 'WGS84',
      visible: true,
      opacity: 1,
      builtin: true,
      tileExt: 'jpg',
    };
    const region: OfflineRegion = {
      id: 'reg_test',
      name: '测试区域',
      layerIds: [layer.id],
      bboxWgs84: [113.31, 23.11, 113.311, 23.111],
      minZoom: 12,
      maxZoom: 12,
      tileCount: 0,
      downloadedCount: 0,
      failedCount: 0,
      sizeBytes: 0,
      status: 'downloading',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    const settings = {
      ...useAppStore.getState().settings,
      storageLocationMode: 'app_data' as const,
      customStoragePath: 'MapSnapPLUS',
    };

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(new Uint8Array(256), {
        status: 200,
        headers: { 'content-type': 'image/jpeg' },
      })
    );

    const first = await runRegionDownload(region, [layer], settings, () => {});
    expect(first.status).toBe('completed');
    expect(first.downloadedCount).toBe(1);
    expect(first.skippedCount).toBe(0);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    const cov = await analyzeRegionCoverage(
      region.bboxWgs84,
      12,
      12,
      [layer.id],
      [layer],
      settings
    );
    expect(cov.alreadyPermanentCount).toBe(1);
    expect(cov.needDownloadCount).toBe(0);

    // 第二次下载同一区域：0 次网络请求，全部自动跳过
    const second = await runRegionDownload({ ...region, id: 'reg_test_2' }, [layer], settings, () => {});
    expect(second.status).toBe('completed');
    expect(second.skippedCount).toBe(1);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    // 验证临时缓存晋升永久区
    const tmpBlob = new Blob([new Uint8Array(200)], { type: 'image/png' });
    await putTileBlob(layer.id, 13, 9, 9, 'png', tmpBlob, STORAGE_CFG, 'cache');
    expect(await getPermanentTileBlobSize(layer.id, 13, 9, 9, 'png', STORAGE_CFG)).toBeNull();
    const promoted = await promoteCacheTileToPermanent(layer.id, 13, 9, 9, 'png', STORAGE_CFG);
    expect(promoted).toBe(200);
    expect(await getPermanentTileBlobSize(layer.id, 13, 9, 9, 'png', STORAGE_CFG)).toBe(200);

    fetchSpy.mockRestore();
  });

  it('resolves default route origin as previous trip stop first, then current/last saved location', () => {
    const tripPois = [
      mkPoi('a', 'A站', 113.3, 23.1, 0),
      mkPoi('b', 'B站', 113.32, 23.12, 1),
    ];
    const cachedGps = {
      lonWgs84: 113.28,
      latWgs84: 23.09,
      timestamp: Date.now() - 3600_000,
      isCached: true,
    };

    const originForB = resolveDefaultOriginForDest('b', tripPois, cachedGps, { lon: 113.31, lat: 23.11 });
    expect(originForB.id).toBe('a');
    expect(originForB.kind).toBe('previous_poi');

    const originForA = resolveDefaultOriginForDest('a', tripPois, cachedGps, { lon: 113.31, lat: 23.11 });
    expect(originForA.id).toBe('__gps_origin__');
    expect(originForA.kind).toBe('last_known_gps');
    expect(originForA.name).toBe('上次保存位置');
  });

  it('deduplicates nearly identical driving route options while keeping distinct alternatives', () => {
    const mkOpt = (id: string, dist: number, dur: number, midLon: number): RouteOptionSummary => ({
      id,
      label: id,
      distanceM: dist,
      durationS: dur,
      segments: [
        {
          fromPoiId: 'o',
          toPoiId: 'd',
          distanceM: dist,
          durationS: dur,
          polylineWgs84: [
            [113.3, 23.1],
            [midLon, 23.12],
            [113.4, 23.15],
          ],
          steps: [],
        },
      ],
    });

    const out = dedupeDrivingOptions([
      mkOpt('o1', 10000, 1200, 113.35),
      mkOpt('o2', 10050, 1215, 113.3502), // 重复
      mkOpt('o3', 9200, 1380, 113.37), // 真实不同（更短）
    ]);
    expect(out).toHaveLength(2);
    expect(out[0].label).toBe('推荐路线');
    expect(out[1].label).toContain('路程更短');
  });

  it('summarizes top via roads cleanly while ignoring unnamed roads', () => {
    const summary = summarizeOptionViaRoads([
      { instruction: '直行', road: '无名道路', distanceM: 900, durationS: 60 },
      { instruction: '直行', road: '广州大道中', distanceM: 3200, durationS: 240 },
      { instruction: '右转', road: '阅江西路/滨江路', distanceM: 1800, durationS: 160 },
      { instruction: '左转', road: '广州大道中', distanceM: 1100, durationS: 90 },
      { instruction: '到达', road: '晴波路', distanceM: 600, durationS: 50 },
    ]);
    expect(summary).toBe('经 广州大道中、阅江西路、晴波路');
  });
});
