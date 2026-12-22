import type { CachedRoute, SavedPoi, Trip } from '../../types/models';

export interface GeoJsonFeature {
  type: 'Feature';
  geometry: {
    type: 'Point' | 'LineString';
    coordinates: [number, number] | [number, number][];
  };
  properties: Record<string, string | number | boolean | null>;
}

export interface GeoJsonFeatureCollection {
  type: 'FeatureCollection';
  name: string;
  crs?: {
    type: 'name';
    properties: { name: string };
  };
  features: GeoJsonFeature[];
}

export function exportToGeoJSON(
  pois: SavedPoi[],
  routes: CachedRoute[],
  tripMap: Map<string, Trip>,
  collectionName = 'MapSnapPLUS Export'
): string {
  const features: GeoJsonFeature[] = [];

  for (const p of pois) {
    const trip = tripMap.get(p.tripId);
    features.push({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [Number(p.lonWgs84.toFixed(7)), Number(p.latWgs84.toFixed(7))],
      },
      properties: {
        feat_type: 'poi',
        id: p.id,
        name: p.name,
        category: p.category || '',
        address: p.address || '',
        trip_id: p.tripId,
        trip_name: trip?.name ?? '',
        order_idx: p.orderIndex + 1,
        visited: p.visited,
        visited_at: p.visitedAt ? new Date(p.visitedAt).toISOString() : null,
        note: p.note || '',
        photos: p.photoRefs.join(';'),
        source: p.source,
        lon_wgs84: Number(p.lonWgs84.toFixed(7)),
        lat_wgs84: Number(p.latWgs84.toFixed(7)),
        raw_gcj02: p.rawGcj02
          ? `${p.rawGcj02.lon.toFixed(6)},${p.rawGcj02.lat.toFixed(6)}`
          : null,
        created_at: new Date(p.createdAt).toISOString(),
      },
    });
  }

  for (const r of routes) {
    const trip = tripMap.get(r.tripId);
    r.segments.forEach((seg, segIdx) => {
      if (seg.polylineWgs84.length < 2) return;
      features.push({
        type: 'Feature',
        geometry: {
          type: 'LineString',
          coordinates: seg.polylineWgs84.map(([lon, lat]) => [
            Number(lon.toFixed(7)),
            Number(lat.toFixed(7)),
          ]),
        },
        properties: {
          feat_type: 'route_segment',
          route_id: r.id,
          trip_id: r.tripId,
          trip_name: trip?.name ?? '',
          mode: r.mode,
          segment_idx: segIdx + 1,
          from_poi: seg.fromPoiId,
          to_poi: seg.toPoiId,
          dist_m: Math.round(seg.distanceM),
          dur_s: Math.round(seg.durationS),
          updated_at: new Date(r.updatedAt).toISOString(),
        },
      });
    });
  }

  const fc: GeoJsonFeatureCollection = {
    type: 'FeatureCollection',
    name: collectionName,
    crs: {
      type: 'name',
      properties: { name: 'urn:ogc:def:crs:OGC:1.3:CRS84' },
    },
    features,
  };

  return JSON.stringify(fc, null, 2);
}
