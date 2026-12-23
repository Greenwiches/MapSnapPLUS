import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { simplifyRouteSteps } from '../routeSteps';
import type { RouteStep } from '../../types/models';
import { useAppStore } from '../../store/useAppStore';

describe('simplifyRouteSteps', () => {
  it('filters out fragmented walking steps in transit mode and keeps boarding steps + long walks', () => {
    const steps: RouteStep[] = [
      { instruction: '向东步行至地铁口', road: '临江大道', distanceM: 120, durationS: 90 },
      { instruction: '右转进入通道', road: '', distanceM: 80, durationS: 60 },
      { instruction: '乘坐 地铁3号线：珠江新城 → 广州塔（共 1 站）', road: '地铁3号线', distanceM: 1800, durationS: 240 },
      { instruction: '出站左转步行', road: '艺苑路', distanceM: 250, durationS: 180 },
      { instruction: '沿艺苑路向南步行', road: '艺苑路', distanceM: 260, durationS: 190 },
      { instruction: '乘坐 公交262路：广州塔 → 新港中路（共 3 站）', road: '公交262路', distanceM: 2400, durationS: 480 },
      { instruction: '向西步行到达终点', road: '', distanceM: 90, durationS: 70 },
    ];
    const result = simplifyRouteSteps(steps, 'transit');
    expect(result).toHaveLength(3);
    expect(result[0].instruction).toContain('乘坐 地铁3号线');
    expect(result[1].instruction).toBe('步行约 510 米');
    expect(result[2].instruction).toContain('乘坐 公交262路');
  });

  it('merges same-road steps and caps walking/bicycling steps to at most 7 major nodes', () => {
    const steps: RouteStep[] = Array.from({ length: 14 }, (_, i) => ({
      instruction: i % 2 === 0 ? `沿道路${Math.floor(i / 2)}前行` : `左转进入道路${Math.floor(i / 2)}`,
      road: `道路${Math.floor(i / 2)}`,
      distanceM: i === 3 ? 20 : 180 + i * 20,
      durationS: 120,
    }));
    const walkRes = simplifyRouteSteps(steps, 'walking');
    const bikeRes = simplifyRouteSteps(steps, 'bicycling');
    expect(walkRes.length).toBeLessThanOrEqual(7);
    expect(bikeRes.length).toBeLessThanOrEqual(7);
    expect(walkRes.length).toBeGreaterThan(0);
  });

  it('merges consecutive identical road names in driving mode and removes tiny unnamed tweaks', () => {
    const steps: RouteStep[] = [
      { instruction: '沿晴波路向东行驶', road: '晴波路', distanceM: 300, durationS: 30 },
      { instruction: '继续沿晴波路行驶', road: '晴波路', distanceM: 450, durationS: 45 },
      { instruction: '靠右微调', road: '', distanceM: 25, durationS: 5 },
      { instruction: '驶入临江大道', road: '临江大道', distanceM: 1200, durationS: 110 },
    ];
    const res = simplifyRouteSteps(steps, 'driving');
    expect(res).toHaveLength(2);
    expect(res[0].distanceM).toBe(775); // 300 + 450 + merged 25m
    expect(res[1].road).toBe('临江大道');
  });
});

describe('v5.0 store behaviors', () => {
  it('collapseAllSheets collapses open sheets without destroying selection or navigation', () => {
    useAppStore.setState({
      panelOpen: true,
      panelCollapsed: false,
      selectedPoiId: 'poi_1',
      poiSheetCollapsed: false,
      searchDropdownOpen: true,
    });
    useAppStore.getState().collapseAllSheets();
    const s = useAppStore.getState();
    expect(s.panelOpen).toBe(true);
    expect(s.panelCollapsed).toBe(true);
    expect(s.selectedPoiId).toBe('poi_1');
    expect(s.poiSheetCollapsed).toBe(true);
    expect(s.searchDropdownOpen).toBe(false);
  });

  it('returns to trip tab when closing trip_view route inspector', () => {
    useAppStore.setState({
      panelOpen: false,
      activeTab: 'layers',
      singleRoutePreview: {
        sourceKind: 'trip_view',
        returnToTab: 'trip',
        origin: { id: 'a', name: 'A', coord: { lon: 113.3, lat: 23.1 }, kind: 'poi' },
        destination: { id: 'b', name: 'B', coord: { lon: 113.32, lat: 23.12 }, kind: 'poi' },
        destPoiId: 'b',
        destName: 'A → B',
        destCoord: { lon: 113.32, lat: 23.12 },
        originCoord: { lon: 113.3, lat: 23.1 },
        mode: 'driving',
        options: [],
        selectedOptionId: '',
        loading: false,
      },
    });
    useAppStore.getState().closeSingleRoutePreview();
    const s = useAppStore.getState();
    expect(s.singleRoutePreview).toBeNull();
    expect(s.panelOpen).toBe(true);
    expect(s.panelCollapsed).toBe(false);
    expect(s.activeTab).toBe('trip');
  });

  it('clearAllMapOverlaysAndRoutes clears navigation, preview, searched POIs, and pinned AOIs', async () => {
    useAppStore.setState({
      searchedPois: [
        {
          id: 's1',
          name: '测试点',
          category: '景点',
          address: '',
          cityName: '广州',
          lonWgs84: 113.3,
          latWgs84: 23.1,
          rawGcj02: { lon: 113.3, lat: 23.1 },
        },
      ],
      pinnedAois: {
        测试点: { name: '测试点', polygonsWgs84: [], source: 'amap' },
      },
      navigationSession: {
        route: {
          id: 'nav_tmp',
          tripId: 't1',
          mode: 'driving',
          waypointPoiIds: ['b'],
          totalDistanceM: 1000,
          totalDurationS: 120,
          segments: [],
          updatedAt: Date.now(),
        },
        destName: 'B',
        destCoord: { lon: 113.32, lat: 23.12 },
        followGps: true,
        simulating: false,
        startedAt: Date.now(),
      },
    });
    await useAppStore.getState().clearAllMapOverlaysAndRoutes();
    const s = useAppStore.getState();
    expect(s.navigationSession).toBeNull();
    expect(s.singleRoutePreview).toBeNull();
    expect(s.searchedPois).toHaveLength(0);
    expect(Object.keys(s.pinnedAois)).toHaveLength(0);
  });

  it('confirmGeorefOverlay restores full opacity, respects custom name and reference_only mode', async () => {
    useAppStore.setState({
      georefDraft: {
        id: 'ov_test_v5',
        name: '',
        kind: 'local_image',
        blobKey: 'raw_4517.jpg',
        fileName: '4517.jpg',
        fileExt: '.jpg',
        imgWidth: 1000,
        imgHeight: 800,
        centerWgs84: { lon: 113.31, lat: 23.11 },
        widthMeters: 1000,
        heightMeters: 800,
        rotationDeg: 12,
        visible: true,
        opacity: 0.65,
        createdAt: Date.now(),
      },
      georefDraftBlob: new Blob(['fake-img'], { type: 'image/jpeg' }),
    });
    await useAppStore.getState().confirmGeorefOverlay({
      name: '校园手绘图',
      storageMode: 'reference_only',
    });
    const saved = useAppStore.getState().customOverlays.find((o) => o.id === 'ov_test_v5');
    expect(saved).toBeDefined();
    expect(saved!.name).toBe('校园手绘图');
    expect(saved!.opacity).toBe(1);
    expect(saved!.storageMode).toBe('reference_only');
    expect(saved!.blobKey).toBeUndefined();
    expect(saved!.worldFileName).toBe('校园手绘图.jgw');
  });
});
