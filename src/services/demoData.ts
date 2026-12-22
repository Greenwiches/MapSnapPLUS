import { wgs84ToGcj02 } from '../geo/crs';
import type { SavedPoi } from '../types/models';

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
    createdAt: now + idx,
  }));
}
