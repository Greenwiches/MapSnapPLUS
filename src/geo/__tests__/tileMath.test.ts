import { describe, expect, it } from 'vitest';
import {
  bboxToTileRanges,
  computePoisBbox,
  estimateDownloadStats,
  iterateTilesInBbox,
  lonLatToTileXY,
} from '../tileMath';
import type { SavedPoi } from '../../types/models';

describe('tileMath', () => {
  it('converts Guangzhou lon/lat to valid XYZ tiles', () => {
    const t = lonLatToTileXY(113.3079, 23.1072, 12);
    expect(t.x).toBeGreaterThan(3300);
    expect(t.x).toBeLessThan(3350);
    expect(t.y).toBeGreaterThan(1770);
    expect(t.y).toBeLessThan(1800);
  });

  it('computes buffered bbox from POIs and estimates tile counts consistently', () => {
    const pois: SavedPoi[] = [
      {
        id: '1',
        name: '星海音乐厅',
        category: '',
        address: '',
        lonWgs84: 113.3079,
        latWgs84: 23.1072,
        source: 'demo',
        tripId: 't1',
        orderIndex: 0,
        visited: false,
        note: '',
        photoRefs: [],
        createdAt: 0,
      },
    ];
    const bbox = computePoisBbox(pois, 1.0);
    expect(bbox).not.toBeNull();
    const ranges = bboxToTileRanges(bbox!, 11, 13);
    expect(ranges).toHaveLength(3);

    const est = estimateDownloadStats(bbox!, 11, 13, [22, 10]);
    const yielded = Array.from(iterateTilesInBbox(bbox!, 11, 13));
    expect(est.tilesPerLayer).toBe(yielded.length);
    expect(est.totalTiles).toBe(yielded.length * 2);
    expect(est.estimatedBytes).toBeGreaterThan(0);
    expect(est.warnLarge).toBe(false);
  });
});
