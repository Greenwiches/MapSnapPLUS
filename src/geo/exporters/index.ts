import type { CachedRoute, ExportFormat, SavedPoi, Trip } from '../../types/models';
import { exportToCsv } from './csv';
import { exportToGeoJSON } from './geojson';
import { exportToKml } from './kml';
import { exportToShapefileZip } from './shapefile';

export { exportToGeoJSON, exportToShapefileZip, exportToKml, exportToCsv };

function sanitizeFileSegment(name: string): string {
  return name.replace(/[\\/:*?"<>|\s]+/g, '_').replace(/^_+|_+$/g, '') || 'export';
}

function todayStamp(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

export interface ExportArtifact {
  filename: string;
  mimeType: string;
  data: string | Uint8Array;
}

export async function generateExportArtifact(
  format: ExportFormat,
  pois: SavedPoi[],
  routes: CachedRoute[],
  trips: Trip[],
  scopeLabel: string
): Promise<ExportArtifact> {
  const tripMap = new Map(trips.map((t) => [t.id, t]));
  const baseName = `MapSnapPLUS_${sanitizeFileSegment(scopeLabel)}_${todayStamp()}`;

  switch (format) {
    case 'geojson':
      return {
        filename: `${baseName}.geojson`,
        mimeType: 'application/geo+json;charset=utf-8',
        data: exportToGeoJSON(pois, routes, tripMap, scopeLabel),
      };
    case 'shapefile':
      return {
        filename: `${baseName}_shp.zip`,
        mimeType: 'application/zip',
        data: await exportToShapefileZip(pois, routes, tripMap),
      };
    case 'kml':
      return {
        filename: `${baseName}.kml`,
        mimeType: 'application/vnd.google-earth.kml+xml;charset=utf-8',
        data: exportToKml(pois, routes, tripMap, scopeLabel),
      };
    case 'csv':
      return {
        filename: `${baseName}.csv`,
        mimeType: 'text/csv;charset=utf-8',
        data: exportToCsv(pois, tripMap),
      };
  }
}
