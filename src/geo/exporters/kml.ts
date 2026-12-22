import type { CachedRoute, SavedPoi, Trip } from '../../types/models';

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function exportToKml(
  pois: SavedPoi[],
  routes: CachedRoute[],
  tripMap: Map<string, Trip>,
  docName = 'MapSnapPLUS Export'
): string {
  const poiPlacemarks = pois
    .map((p) => {
      const tripName = tripMap.get(p.tripId)?.name ?? '';
      const styleId = p.visited ? '#poiVisited' : '#poiPending';
      const descLines = [
        `行程: ${tripName}`,
        `序号: ${p.orderIndex + 1}`,
        `分类: ${p.category || '-'}`,
        `状态: ${p.visited ? '已打卡' : '未打卡'}`,
        p.visitedAt ? `打卡时间: ${new Date(p.visitedAt).toLocaleString('zh-CN')}` : '',
        p.address ? `地址: ${p.address}` : '',
        p.note ? `备注: ${p.note}` : '',
        p.photoRefs.length ? `照片: ${p.photoRefs.join(', ')}` : '',
        `WGS-84: ${p.lonWgs84.toFixed(6)}, ${p.latWgs84.toFixed(6)}`,
      ].filter(Boolean);
      return `    <Placemark>
      <name>${escapeXml(`${p.orderIndex + 1}. ${p.name}`)}</name>
      <styleUrl>${styleId}</styleUrl>
      <description>${escapeXml(descLines.join('\n'))}</description>
      <ExtendedData>
        <Data name="visited"><value>${p.visited ? 'true' : 'false'}</value></Data>
        <Data name="category"><value>${escapeXml(p.category || '')}</value></Data>
        <Data name="trip"><value>${escapeXml(tripName)}</value></Data>
        <Data name="note"><value>${escapeXml(p.note || '')}</value></Data>
      </ExtendedData>
      <Point>
        <coordinates>${p.lonWgs84.toFixed(7)},${p.latWgs84.toFixed(7)},0</coordinates>
      </Point>
    </Placemark>`;
    })
    .join('\n');

  const routePlacemarks = routes
    .flatMap((r) => {
      const tripName = tripMap.get(r.tripId)?.name ?? '';
      return r.segments
        .filter((s) => s.polylineWgs84.length >= 2)
        .map((s, idx) => {
          const coords = s.polylineWgs84
            .map(([lon, lat]) => `${lon.toFixed(7)},${lat.toFixed(7)},0`)
            .join(' ');
          return `    <Placemark>
      <name>${escapeXml(`${tripName} · 第${idx + 1}段 (${r.mode})`)}</name>
      <styleUrl>#routeLine</styleUrl>
      <description>${escapeXml(`距离: ${Math.round(s.distanceM)} m | 耗时: ${Math.round(s.durationS)} s`)}</description>
      <LineString>
        <tessellate>1</tessellate>
        <coordinates>${coords}</coordinates>
      </LineString>
    </Placemark>`;
        });
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>${escapeXml(docName)}</name>
    <Style id="poiPending">
      <IconStyle><color>ff2470f9</color><scale>1.1</scale></IconStyle>
    </Style>
    <Style id="poiVisited">
      <IconStyle><color>ff81b910</color><scale>1.1</scale></IconStyle>
    </Style>
    <Style id="routeLine">
      <LineStyle><color>ffe8a202</color><width>4</width></LineStyle>
    </Style>
    <Folder>
      <name>目标点位</name>
${poiPlacemarks}
    </Folder>
${
  routePlacemarks
    ? `    <Folder>
      <name>规划路线</name>
${routePlacemarks}
    </Folder>`
    : ''
}
  </Document>
</kml>`;
}
