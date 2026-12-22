import type { SavedPoi, Trip } from '../../types/models';

function csvCell(val: string | number | boolean | null | undefined): string {
  const s = val == null ? '' : String(val);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/** 导出 UTF-8 BOM CSV（Excel / ArcGIS Pro 导入均无中文乱码） */
export function exportToCsv(pois: SavedPoi[], tripMap: Map<string, Trip>): string {
  const header = [
    '序号',
    '名称',
    '分类',
    '行程',
    '状态',
    '打卡时间',
    'WGS84_经度',
    'WGS84_纬度',
    '原始GCJ02_经度',
    '原始GCJ02_纬度',
    '地址',
    '备注',
    '照片文件',
    '来源',
    '创建时间',
  ];

  const lines = [header.join(',')];
  for (const p of pois) {
    const tripName = tripMap.get(p.tripId)?.name ?? '';
    lines.push(
      [
        p.orderIndex + 1,
        p.name,
        p.category,
        tripName,
        p.visited ? '已打卡' : '未打卡',
        p.visitedAt ? new Date(p.visitedAt).toISOString() : '',
        p.lonWgs84.toFixed(7),
        p.latWgs84.toFixed(7),
        p.rawGcj02 ? p.rawGcj02.lon.toFixed(6) : '',
        p.rawGcj02 ? p.rawGcj02.lat.toFixed(6) : '',
        p.address,
        p.note,
        p.photoRefs.join(';'),
        p.source,
        new Date(p.createdAt).toISOString(),
      ]
        .map(csvCell)
        .join(',')
    );
  }

  return '\uFEFF' + lines.join('\r\n');
}
