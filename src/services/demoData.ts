import { wgs84ToGcj02 } from '../geo/crs';
import type { CachedRoute, RouteOptionSummary, SavedPoi } from '../types/models';

interface RawDemoPlace {
  name: string;
  category: string;
  address: string;
  lonWgs84: number;
  latWgs84: number;
  note: string;
}

/** 广州中轴线与老城经典一日游示例点位（精确 WGS-84 坐标） */
const GUANGZHOU_DEMO_PLACES: RawDemoPlace[] = [
  {
    name: '星海音乐厅',
    category: '文化场馆',
    address: '广州市越秀区二沙岛晴波路33号',
    lonWgs84: 113.3079,
    latWgs84: 23.1072,
    note: '滨江草坪与建筑线条非常适合日落拍照',
  },
  {
    name: '广东省博物馆',
    category: '博物馆',
    address: '广州市天河区珠江东路2号',
    lonWgs84: 113.3211,
    latWgs84: 23.1149,
    note: '需提前预约入馆，推荐南粤古驿道与自然馆',
  },
  {
    name: '花城广场',
    category: '城市广场',
    address: '广州市天河区珠江新城',
    lonWgs84: 113.3243,
    latWgs84: 23.1223,
    note: '中轴线夜景视野最佳机位',
  },
  {
    name: '广州塔',
    category: '地标建筑',
    address: '广州市海珠区阅江西路222号',
    lonWgs84: 113.3245,
    latWgs84: 23.1065,
    note: '珠江对岸打卡地标，可顺路坐有轨电车',
  },
  {
    name: '永庆坊',
    category: '历史街区',
    address: '广州市荔湾区恩宁路99号',
    lonWgs84: 113.2348,
    latWgs84: 23.1157,
    note: '西关骑楼老街，傍晚月亮桥点灯很出片',
  },
];

export function buildDemoPois(tripId: string, startOrderIndex = 0): SavedPoi[] {
  const now = Date.now();
  return GUANGZHOU_DEMO_PLACES.map((item, idx) => ({
    id: `demo_${now}_${idx}`,
    name: item.name,
    category: item.category,
    address: item.address,
    lonWgs84: item.lonWgs84,
    latWgs84: item.latWgs84,
    rawGcj02: wgs84ToGcj02(item.lonWgs84, item.latWgs84),
    source: 'demo',
    tripId,
    orderIndex: startOrderIndex + idx,
    visited: false,
    note: item.note,
    photoRefs: [],
    stayMinutes: 60,
    createdAt: now + idx,
  }));
}

/**
 * 为广州示例点位构造 3 条不同走向的多方案演示路线（仅供无高德 Key 时直接体验同屏多路线切换）
 */
export function buildDemoMultiRoute(tripId: string, demoPois: SavedPoi[]): CachedRoute | null {
  if (demoPois.length < 2) return null;
  const fromId = demoPois[0].id;
  const toId = demoPois[demoPois.length - 1].id;

  const optRiver: RouteOptionSummary = {
    id: 'demo_opt_river',
    label: '方案一 · 沿江景观线',
    distanceM: 12400,
    durationS: 1740,
    segments: [
      {
        fromPoiId: fromId,
        toPoiId: toId,
        distanceM: 12400,
        durationS: 1740,
        polylineWgs84: [
          [113.3079, 23.1072],
          [113.3145, 23.1088],
          [113.3211, 23.1149],
          [113.3243, 23.1223],
          [113.3292, 23.1162],
          [113.3245, 23.1065],
          [113.3045, 23.1028],
          [113.2815, 23.1045],
          [113.2582, 23.1062],
          [113.2348, 23.1157],
        ],
        steps: [
          { instruction: '沿二沙岛晴波路向东行进，欣赏江岸绿道', road: '晴波路', distanceM: 2200, durationS: 360 },
          { instruction: '经海心沙北侧转入珠江东路', road: '珠江东路', distanceM: 2600, durationS: 420 },
          { instruction: '沿阅江西路至广州塔西侧观景点', road: '阅江西路', distanceM: 2800, durationS: 390 },
          { instruction: '沿滨江西路一路西行抵达永庆坊', road: '滨江西路', distanceM: 4800, durationS: 570 },
        ],
      },
    ],
  };

  const optNorth: RouteOptionSummary = {
    id: 'demo_opt_north',
    label: '方案二 · 城市主干北线',
    distanceM: 13800,
    durationS: 1560,
    segments: [
      {
        fromPoiId: fromId,
        toPoiId: toId,
        distanceM: 13800,
        durationS: 1560,
        polylineWgs84: [
          [113.3079, 23.1072],
          [113.3088, 23.1215],
          [113.3211, 23.1149],
          [113.3243, 23.1223],
          [113.3012, 23.1286],
          [113.2748, 23.1298],
          [113.2518, 23.1264],
          [113.2348, 23.1157],
        ],
        steps: [
          { instruction: '经广州大道北侧快速通道进入珠江新城', road: '广州大道', distanceM: 3400, durationS: 380 },
          { instruction: '沿中山大道 / 东风西路向西直行（演示北线）', road: '东风西路', distanceM: 7600, durationS: 840 },
          { instruction: '转入恩宁路抵达永庆坊', road: '恩宁路', distanceM: 2800, durationS: 340 },
        ],
      },
    ],
  };

  const optSouth: RouteOptionSummary = {
    id: 'demo_opt_south',
    label: '方案三 · 河南岸快线',
    distanceM: 11900,
    durationS: 1920,
    segments: [
      {
        fromPoiId: fromId,
        toPoiId: toId,
        distanceM: 11900,
        durationS: 1920,
        polylineWgs84: [
          [113.3079, 23.1072],
          [113.3245, 23.1065],
          [113.3142, 23.0912],
          [113.2905, 23.0894],
          [113.2664, 23.0938],
          [113.2465, 23.1025],
          [113.2348, 23.1157],
        ],
        steps: [
          { instruction: '自广州塔向南转入新港中路', road: '新港中路', distanceM: 3100, durationS: 510 },
          { instruction: '沿南田路 / 昌岗中路西行（演示南线）', road: '昌岗中路', distanceM: 6100, durationS: 960 },
          { instruction: '过人民桥进入恩宁路抵达永庆坊', road: '人民桥', distanceM: 2700, durationS: 450 },
        ],
      },
    ],
  };

  const alternatives = [optRiver, optNorth, optSouth];
  return {
    id: `route_${tripId}_driving`,
    tripId,
    mode: 'driving',
    waypointPoiIds: demoPois.map((p) => p.id),
    totalDistanceM: optRiver.distanceM,
    totalDurationS: optRiver.durationS,
    segments: optRiver.segments,
    selectedOptionId: optRiver.id,
    alternatives,
    updatedAt: Date.now(),
  };
}
