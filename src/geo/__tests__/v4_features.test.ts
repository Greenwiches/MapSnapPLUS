import { describe, expect, it } from 'vitest';
import {
  computeConvexHullBufferWgs84,
  isAoiNameMatchingTarget,
  isValidGateName,
} from '../poiMatch';
import {
  buildSidecarFileNames,
  buildWorldFileText,
  computeOverlayCornersWgs84,
  parseWorldFileToOverlay,
  worldFileExtensionFor,
} from '../georef';
import { compareSemver } from '../../services/updater';

describe('isValidGateName', () => {
  it('accepts authentic campus and venue gates', () => {
    expect(isValidGateName('广州大学(大学城校区)正门', '广州大学', true)).toBe(true);
    expect(isValidGateName('广州大学东北门', '广州大学', false)).toBe(true);
    expect(isValidGateName('广州大学(大学城校区)-南门(人行)', '广州大学', false)).toBe(true);
    expect(isValidGateName('星海音乐厅正门', '星海音乐厅', false)).toBe(true);
    expect(isValidGateName('星海音乐厅西门', '星海音乐厅', true)).toBe(true);
    expect(isValidGateName('广州市动物园2号门', '广州市动物园', false)).toBe(true);
  });

  it('rejects clinics, parking lots, branch hospitals, and unrelated gates', () => {
    expect(isValidGateName('广州大学门诊部', '广州大学', true)).toBe(false);
    expect(isValidGateName('广州大学门诊部', '广州大学', false)).toBe(false);
    expect(isValidGateName('星海音乐厅门前停车场', '星海音乐厅', false)).toBe(false);
    expect(isValidGateName('星海音乐厅门前停车场入口', '星海音乐厅', false)).toBe(false);
    expect(isValidGateName('广东省中医院二沙岛分院门诊楼', '星海音乐厅', false)).toBe(false);
    expect(isValidGateName('广东省中医院二沙岛分院东门', '星海音乐厅', false)).toBe(false);
    expect(isValidGateName('华南师范大学南门', '广州大学', false)).toBe(false);
    expect(isValidGateName('广州大学门卫室', '广州大学', true)).toBe(false);
    expect(isValidGateName('广州大学教学楼', '广州大学', true)).toBe(false);
  });
});

describe('isAoiNameMatchingTarget', () => {
  it('matches exact and closely named AOIs', () => {
    expect(isAoiNameMatchingTarget('广州大学(大学城校区)', '广州大学生活区', '广州大学')).toBe(true);
    expect(isAoiNameMatchingTarget('星海音乐厅', '星海音乐厅', '星海音乐厅')).toBe(true);
    expect(isAoiNameMatchingTarget('广东星海音乐厅', '星海音乐厅', '星海音乐厅')).toBe(true);
  });

  it('rejects mismatched broad areas like Ersha Island for Xinghai Concert Hall', () => {
    expect(isAoiNameMatchingTarget('二沙岛', '星海音乐厅', '星海音乐厅')).toBe(false);
    expect(isAoiNameMatchingTarget('广州大学城', '星海音乐厅', '星海音乐厅')).toBe(false);
    expect(isAoiNameMatchingTarget('天河区', '中山大学', '中山大学')).toBe(false);
    expect(isAoiNameMatchingTarget('岛', '海心沙亚运公园', '海心沙亚运公园')).toBe(false);
  });
});

describe('computeConvexHullBufferWgs84', () => {
  it('returns null when fewer than 3 points are provided', () => {
    expect(computeConvexHullBufferWgs84([])).toBeNull();
    expect(
      computeConvexHullBufferWgs84([
        { lon: 113.3, lat: 23.1 },
        { lon: 113.31, lat: 23.11 },
      ])
    ).toBeNull();
  });

  it('builds a closed expanded polygon ring enclosing all input points', () => {
    const pts = [
      { lon: 113.36, lat: 23.04 },
      { lon: 113.38, lat: 23.04 },
      { lon: 113.38, lat: 23.06 },
      { lon: 113.36, lat: 23.06 },
      { lon: 113.37, lat: 23.05 }, // interior point
    ];
    const ring = computeConvexHullBufferWgs84(pts, 40);
    expect(ring).not.toBeNull();
    expect(ring!.length).toBe(5); // 4 hull vertices + closing vertex
    expect(ring![0]).toEqual(ring![ring!.length - 1]);

    const minLon = Math.min(...ring!.map((p) => p[0]));
    const maxLon = Math.max(...ring!.map((p) => p[0]));
    const minLat = Math.min(...ring!.map((p) => p[1]));
    const maxLat = Math.max(...ring!.map((p) => p[1]));
    expect(minLon).toBeLessThan(113.36);
    expect(maxLon).toBeGreaterThan(113.38);
    expect(minLat).toBeLessThan(23.04);
    expect(maxLat).toBeGreaterThan(23.06);
  });
});

describe('georef world file round-trip', () => {
  it('maps image extensions to ESRI world file sidecars', () => {
    expect(worldFileExtensionFor('campus.PNG')).toBe('.pgw');
    expect(worldFileExtensionFor('map.jpeg')).toBe('.jgw');
    expect(worldFileExtensionFor('sat.tif')).toBe('.tfw');
    expect(worldFileExtensionFor('sketch.webp')).toBe('.wld');
    expect(buildSidecarFileNames('校园手绘.jpg')).toEqual({
      worldFileName: '校园手绘.jgw',
      prjFileName: '校园手绘.prj',
    });
  });

  it('round-trips 0° and 30° rotation accurately', () => {
    for (const rotationDeg of [0, 30, -18.5]) {
      const center = { lon: 113.3685, lat: 23.0442 };
      const widthMeters = 1200;
      const heightMeters = 800;
      const imgWidth = 1500;
      const imgHeight = 1000;

      const worldText = buildWorldFileText(
        center,
        widthMeters,
        heightMeters,
        rotationDeg,
        imgWidth,
        imgHeight
      );
      const parsed = parseWorldFileToOverlay(worldText, imgWidth, imgHeight);
      expect(parsed).not.toBeNull();
      expect(parsed!.centerWgs84.lon).toBeCloseTo(center.lon, 5);
      expect(parsed!.centerWgs84.lat).toBeCloseTo(center.lat, 5);
      expect(parsed!.widthMeters).toBeCloseTo(widthMeters, 0);
      expect(parsed!.heightMeters).toBeCloseTo(heightMeters, 0);
      expect(parsed!.rotationDeg).toBeCloseTo(rotationDeg, 1);
    }
  });

  it('computes 4 distinct corners around center', () => {
    const corners = computeOverlayCornersWgs84({ lon: 113.32, lat: 23.11 }, 500, 300, 0);
    expect(corners).toHaveLength(4);
    expect(corners[0][0]).toBeLessThan(corners[1][0]); // TL lon < TR lon
    expect(corners[0][1]).toBeGreaterThan(corners[3][1]); // TL lat > BL lat
  });
});

describe('compareSemver', () => {
  it('compares semantic versions properly with optional v prefix', () => {
    expect(compareSemver('v4.0.0', '3.1.0')).toBe(1);
    expect(compareSemver('4.0.1', '4.0.0')).toBe(1);
    expect(compareSemver('4.0', '4.0.0')).toBe(0);
    expect(compareSemver('v3.9.9', '4.0.0')).toBe(-1);
    expect(compareSemver('4.10.0', '4.2.0')).toBe(1);
  });
});
