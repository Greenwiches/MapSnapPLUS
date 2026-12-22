import ScaleLine from 'ol/control/ScaleLine';
import Feature from 'ol/Feature';
import Map from 'ol/Map';
import View from 'ol/View';
import { boundingExtent } from 'ol/extent';
import LineString from 'ol/geom/LineString';
import Point from 'ol/geom/Point';
import Polygon from 'ol/geom/Polygon';
import { fromExtent as polygonFromExtent } from 'ol/geom/Polygon';
import type ImageTile from 'ol/ImageTile';
import DragBox from 'ol/interaction/DragBox';
import TileLayer from 'ol/layer/Tile';
import VectorLayer from 'ol/layer/Vector';
import { fromLonLat, toLonLat, transformExtent } from 'ol/proj';
import VectorSource from 'ol/source/Vector';
import XYZ from 'ol/source/XYZ';
import { Circle as CircleStyle, Fill, Stroke, Style, Text } from 'ol/style';
import { inverseFromLayerDatum, transformForLayerDatum } from '../geo/crs';
import { formatDistance, haversineDistanceM } from '../geo/distance';
import { computePoiRenderMode } from '../geo/lod';
import { findAncestorTileCrop } from '../geo/overzoom';
import { buildTileUrl } from '../services/wmts';
import { getTileBlob, putTileBlob } from '../storage/blobAdapter';
import type {
  AppSettings,
  BBoxWgs84,
  CachedRoute,
  CoordinateWgs84,
  DatumType,
  GpsPosition,
  LayerConfig,
  SavedPoi,
  SearchPoiCandidate,
} from '../types/models';

const OFFLINE_PLACEHOLDER_DATA_URL = (() => {
  if (typeof document === 'undefined') return '';
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (!ctx) return '';
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 256; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
    ctx.stroke();
  }
  ctx.fillStyle = '#94a3b8';
  ctx.font = '11px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('离线未下载区域', 128, 128);
  return c.toDataURL('image/png');
})();

async function renderOverzoomFromAncestor(
  layerId: string,
  z: number,
  x: number,
  y: number,
  ext: string,
  settings: AppSettings
): Promise<string | null> {
  if (typeof document === 'undefined') return null;
  for (let dz = 1; dz <= 5; dz++) {
    const ancestorZ = z - dz;
    if (ancestorZ < 0) break;
    const crop = findAncestorTileCrop(z, x, y, ancestorZ);
    if (!crop) continue;
    const blob = await getTileBlob(layerId, crop.z, crop.x, crop.y, ext, settings);
    if (!blob) continue;

    try {
      const bmp = await createImageBitmap(blob);
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 256;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        bmp.close();
        continue;
      }
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(
        bmp,
        crop.sx * bmp.width,
        crop.sy * bmp.height,
        crop.sw * bmp.width,
        crop.sh * bmp.height,
        0,
        0,
        256,
        256
      );
      bmp.close();
      return canvas.toDataURL('image/png');
    } catch {
      continue;
    }
  }
  return null;
}

export interface MapCallbacks {
  onSelectPoi: (poiId: string | null) => void;
  onLongPressMap: (coordWgs84: CoordinateWgs84) => void;
  onBoxDrawn: (bboxWgs84: BBoxWgs84) => void;
  onViewChange: (centerWgs84: CoordinateWgs84, zoom: number, rotationRad: number) => void;
}

export interface MapRouteSyncPayload {
  activeTripRoute?: CachedRoute;
  activeTripRouteStale?: boolean;
  previewRoute?: CachedRoute;
  navRoute?: CachedRoute;
  navDestPoiId?: string;
}

export class MapController {
  readonly map: Map;
  private tileLayersMap = new globalThis.Map<string, TileLayer<XYZ>>();
  private tileSourceSigMap = new globalThis.Map<string, string>();
  private currentDatum: DatumType = 'WGS84';
  private settingsRef: AppSettings;

  private chainSource = new VectorSource();
  private routeSource = new VectorSource();
  private bboxSource = new VectorSource();
  private poiSource = new VectorSource();
  private previewSource = new VectorSource();
  private gpsSource = new VectorSource();

  private dragBox: DragBox;
  private callbacks: MapCallbacks;
  private longPressTimer: number | null = null;
  private pointerDownPx: [number, number] | null = null;
  private suppressNextClick = false;
  private lastPoiRevealZoom = 13;

  constructor(target: HTMLElement, initialSettings: AppSettings, callbacks: MapCallbacks) {
    this.settingsRef = initialSettings;
    this.callbacks = callbacks;

    const chainLayer = new VectorLayer({
      source: this.chainSource,
      zIndex: 20,
      style: (feat) => {
        const label = feat.get('label') as string | undefined;
        return new Style({
          stroke: new Stroke({
            color: 'rgba(249, 115, 22, 0.72)',
            width: 2.5,
            lineDash: [8, 7],
          }),
          text: label
            ? new Text({
                text: label,
                font: '600 11px sans-serif',
                fill: new Fill({ color: '#9a3412' }),
                backgroundFill: new Fill({ color: 'rgba(255,255,255,0.9)' }),
                backgroundStroke: new Stroke({ color: 'rgba(249,115,22,0.45)', width: 1 }),
                padding: [2, 5, 2, 5],
              })
            : undefined,
        });
      },
    });

    const routeLayer = new VectorLayer({
      source: this.routeSource,
      zIndex: 25,
      style: (feat) => {
        const stale = Boolean(feat.get('stale'));
        const kind = feat.get('kind') as string | undefined;
        if (stale) {
          return [
            new Style({
              stroke: new Stroke({
                color: 'rgba(255,255,255,0.7)',
                width: 6,
                lineDash: [10, 8],
              }),
            }),
            new Style({
              stroke: new Stroke({
                color: '#94a3b8',
                width: 3.5,
                lineDash: [10, 8],
              }),
            }),
          ];
        }
        const mainColor = kind === 'nav' ? '#10b981' : '#0284c7';
        return [
          new Style({
            stroke: new Stroke({
              color: 'rgba(255, 255, 255, 0.96)',
              width: kind === 'nav' ? 10 : 8.5,
              lineCap: 'round',
              lineJoin: 'round',
            }),
          }),
          new Style({
            stroke: new Stroke({
              color: mainColor,
              width: kind === 'nav' ? 6.5 : 5,
              lineCap: 'round',
              lineJoin: 'round',
            }),
          }),
        ];
      },
    });

    const bboxLayer = new VectorLayer({
      source: this.bboxSource,
      zIndex: 30,
      style: new Style({
        fill: new Fill({ color: 'rgba(14, 165, 233, 0.14)' }),
        stroke: new Stroke({ color: '#0284c7', width: 2.5, lineDash: [6, 5] }),
      }),
    });

    const poiLayer = new VectorLayer({
      source: this.poiSource,
      zIndex: 40,
      style: (feat, resolution) => this.buildPoiStyle(feat as Feature, resolution),
    });

    const previewLayer = new VectorLayer({
      source: this.previewSource,
      zIndex: 45,
      style: (feat) =>
        new Style({
          image: new CircleStyle({
            radius: 10,
            fill: new Fill({ color: '#2563eb' }),
            stroke: new Stroke({ color: '#ffffff', width: 3 }),
          }),
          text: new Text({
            text: String(feat.get('name') ?? ''),
            offsetY: -22,
            font: '700 12px sans-serif',
            fill: new Fill({ color: '#1e3a8a' }),
            stroke: new Stroke({ color: '#ffffff', width: 4 }),
          }),
        }),
    });

    const gpsLayer = new VectorLayer({
      source: this.gpsSource,
      zIndex: 50,
      style: (feat) => {
        const kind = feat.get('kind');
        if (kind === 'accuracy') {
          return new Style({
            fill: new Fill({ color: 'rgba(37, 99, 235, 0.14)' }),
            stroke: new Stroke({ color: 'rgba(37, 99, 235, 0.4)', width: 1.2 }),
          });
        }
        return new Style({
          image: new CircleStyle({
            radius: 8,
            fill: new Fill({ color: '#2563eb' }),
            stroke: new Stroke({ color: '#ffffff', width: 3 }),
          }),
        });
      },
    });

    this.map = new Map({
      target,
      layers: [chainLayer, routeLayer, bboxLayer, poiLayer, previewLayer, gpsLayer],
      controls: [
        new ScaleLine({
          units: 'metric',
          bar: false,
          minWidth: 64,
        }),
      ],
      view: new View({
        center: fromLonLat([113.314, 23.112]),
        zoom: 13,
        minZoom: 3,
        maxZoom: 20,
      }),
    });

    this.dragBox = new DragBox({});
    this.dragBox.setActive(false);
    this.dragBox.on('boxend', () => {
      const extent = this.dragBox.getGeometry().getExtent();
      const [minLon, minLat, maxLon, maxLat] = transformExtent(extent, 'EPSG:3857', 'EPSG:4326');
      const sw = inverseFromLayerDatum(minLon, minLat, this.currentDatum);
      const ne = inverseFromLayerDatum(maxLon, maxLat, this.currentDatum);
      this.callbacks.onBoxDrawn([sw.lon, sw.lat, ne.lon, ne.lat]);
    });
    this.map.addInteraction(this.dragBox);

    this.bindMapEvents();
  }

  private buildPoiStyle(feat: Feature, resolution: number): Style[] {
    const view = this.map.getView();
    const zoom = view.getZoomForResolution(resolution) ?? view.getZoom() ?? 13;
    const visited = Boolean(feat.get('visited'));
    const selected = Boolean(feat.get('selected'));
    const isCurrentTrip = Boolean(feat.get('isCurrentTrip'));
    const isNavigatingTarget = Boolean(feat.get('isNavigatingTarget'));
    const revealZoom = this.settingsRef.poiRevealZoom ?? 13;

    const mode = computePoiRenderMode({
      zoom,
      revealZoom,
      isSelected: selected,
      isActiveTrip: isCurrentTrip,
      isNavigatingTarget,
    });

    if (mode === 'hidden') return [];

    const fillColor = visited ? '#10b981' : isCurrentTrip ? '#f97316' : '#0284c7';
    const haloColor = visited
      ? 'rgba(16,185,129,0.28)'
      : isCurrentTrip
      ? 'rgba(249,115,22,0.32)'
      : 'rgba(2,132,199,0.28)';

    // 低缩放简洁圆点态（不堆满文字）
    if (mode === 'dot') {
      return [
        new Style({
          image: new CircleStyle({
            radius: isCurrentTrip ? 6.5 : 5,
            fill: new Fill({ color: fillColor }),
            stroke: new Stroke({ color: '#ffffff', width: 2 }),
          }),
        }),
      ];
    }

    const orderLabel = String(feat.get('orderLabel') ?? '');
    const name = String(feat.get('name') ?? '');
    const radius = selected || isNavigatingTarget ? 15 : isCurrentTrip ? 12.5 : 11;

    const styles: Style[] = [
      new Style({
        image: new CircleStyle({
          radius: selected || isNavigatingTarget ? radius + 8 : radius + 4.5,
          fill: new Fill({ color: haloColor }),
        }),
      }),
      new Style({
        image: new CircleStyle({
          radius,
          fill: new Fill({ color: fillColor }),
          stroke: new Stroke({ color: '#ffffff', width: selected ? 3.5 : 2.5 }),
        }),
        text: new Text({
          text: visited ? '✓' : isCurrentTrip ? orderLabel : '★',
          font: 'bold 11px sans-serif',
          fill: new Fill({ color: '#ffffff' }),
        }),
      }),
      new Style({
        text: new Text({
          text: name,
          offsetY: -(radius + 13),
          font: selected || isNavigatingTarget ? '700 13px sans-serif' : '600 12px sans-serif',
          fill: new Fill({ color: visited ? '#065f46' : '#0f172a' }),
          stroke: new Stroke({ color: 'rgba(255,255,255,0.96)', width: 4 }),
        }),
      }),
    ];

    return styles;
  }

  private bindMapEvents(): void {
    const viewport = this.map.getViewport();
    if (!viewport) return;

    const cancelLongPress = () => {
      if (this.longPressTimer !== null) {
        window.clearTimeout(this.longPressTimer);
        this.longPressTimer = null;
      }
      this.pointerDownPx = null;
    };

    viewport.addEventListener('pointerdown', (e) => {
      if (this.dragBox.getActive() || e.button === 2) return;
      cancelLongPress();
      this.pointerDownPx = [e.clientX, e.clientY];
      const pixel = this.map.getEventPixel(e);
      this.longPressTimer = window.setTimeout(() => {
        this.suppressNextClick = true;
        const coord3857 = this.map.getCoordinateFromPixel(pixel);
        const [lon, lat] = toLonLat(coord3857);
        const wgs = inverseFromLayerDatum(lon, lat, this.currentDatum);
        this.callbacks.onLongPressMap(wgs);
      }, 550);
    });

    viewport.addEventListener('pointermove', (e) => {
      if (!this.pointerDownPx) return;
      const dx = e.clientX - this.pointerDownPx[0];
      const dy = e.clientY - this.pointerDownPx[1];
      if (Math.hypot(dx, dy) > 10) {
        cancelLongPress();
      }
    });

    viewport.addEventListener('pointerup', cancelLongPress);
    viewport.addEventListener('pointercancel', cancelLongPress);
    viewport.addEventListener('pointerleave', cancelLongPress);

    viewport.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (this.dragBox.getActive()) return;
      const pixel = this.map.getEventPixel(e);
      const coord3857 = this.map.getCoordinateFromPixel(pixel);
      const [lon, lat] = toLonLat(coord3857);
      const wgs = inverseFromLayerDatum(lon, lat, this.currentDatum);
      this.callbacks.onLongPressMap(wgs);
    });

    this.map.on('singleclick', (evt) => {
      if (this.suppressNextClick) {
        this.suppressNextClick = false;
        return;
      }
      if (this.dragBox.getActive()) return;
      let hitPoiId: string | null = null;
      this.map.forEachFeatureAtPixel(
        evt.pixel,
        (feature) => {
          const poiId = feature.get('poiId');
          if (typeof poiId === 'string') {
            hitPoiId = poiId;
            return true;
          }
          return false;
        },
        { hitTolerance: 10 }
      );
      this.callbacks.onSelectPoi(hitPoiId);
    });

    this.map.on('moveend', () => {
      const view = this.map.getView();
      const center = view.getCenter();
      if (!center) return;
      const [lon, lat] = toLonLat(center);
      const wgs = inverseFromLayerDatum(lon, lat, this.currentDatum);
      this.callbacks.onViewChange(wgs, view.getZoom() ?? 13, view.getRotation() ?? 0);
    });
  }

  private toMapCoord(lonWgs84: number, latWgs84: number): number[] {
    const shifted = transformForLayerDatum(lonWgs84, latWgs84, this.currentDatum);
    return fromLonLat([shifted.lon, shifted.lat]);
  }

  syncLayers(layers: LayerConfig[], settings: AppSettings): boolean {
    const prevDatum = this.currentDatum;
    const prevRevealZoom = this.lastPoiRevealZoom;
    this.settingsRef = settings;
    this.lastPoiRevealZoom = settings.poiRevealZoom ?? 13;
    const activeBase = layers.find((l) => l.role === 'base' && l.visible);
    this.currentDatum = activeBase?.datum ?? 'WGS84';

    const keepIds = new Set(layers.map((l) => l.id));
    for (const [id, olLayer] of this.tileLayersMap.entries()) {
      if (!keepIds.has(id)) {
        this.map.removeLayer(olLayer);
        this.tileLayersMap.delete(id);
        this.tileSourceSigMap.delete(id);
      }
    }

    layers.forEach((cfg) => {
      const existing = this.tileLayersMap.get(cfg.id);
      const sourceSig = `${settings.networkMode}|${settings.tiandituToken}|${cfg.url}|${
        cfg.maxZoom ?? 19
      }|${cfg.tileExt ?? 'png'}|${cfg.requiresTiandituToken ? '1' : '0'}|${
        settings.autoCacheViewedTiles ? '1' : '0'
      }`;
      const needsNewSource = !existing || this.tileSourceSigMap.get(cfg.id) !== sourceSig;

      if (needsNewSource) {
        const source = new XYZ({
          maxZoom: cfg.maxZoom ?? 19,
          crossOrigin: 'anonymous',
          attributions: cfg.attribution,
          tileUrlFunction: (tileCoord) => {
            if (!tileCoord) return '';
            const [z, x, y] = tileCoord;
            if (cfg.requiresTiandituToken && !this.settingsRef.tiandituToken.trim()) {
              return '';
            }
            return buildTileUrl(cfg, z, x, y, this.settingsRef);
          },
          tileLoadFunction: (tile, src) => {
            const img = (tile as ImageTile).getImage() as HTMLImageElement;
            const [z, x, y] = tile.getTileCoord();
            const ext = cfg.tileExt || 'png';
            const mode = this.settingsRef.networkMode;

            if (cfg.requiresTiandituToken && !this.settingsRef.tiandituToken.trim()) {
              img.src = OFFLINE_PLACEHOLDER_DATA_URL;
              return;
            }

            const fallbackToOverzoomOrPlaceholder = () => {
              renderOverzoomFromAncestor(cfg.id, z, x, y, ext, this.settingsRef)
                .then((dataUrl) => {
                  img.src = dataUrl || OFFLINE_PLACEHOLDER_DATA_URL;
                })
                .catch(() => {
                  img.src = OFFLINE_PLACEHOLDER_DATA_URL;
                });
            };

            const loadOnlineWithOptionalCache = () => {
              if (!src) {
                fallbackToOverzoomOrPlaceholder();
                return;
              }
              if (!this.settingsRef.autoCacheViewedTiles) {
                img.src = src;
                return;
              }
              fetch(src)
                .then((res) => {
                  if (!res.ok) throw new Error('HTTP ' + res.status);
                  return res.blob();
                })
                .then((blob) => {
                  const objUrl = URL.createObjectURL(blob);
                  const cleanup = () => URL.revokeObjectURL(objUrl);
                  img.addEventListener('load', cleanup, { once: true });
                  img.addEventListener('error', cleanup, { once: true });
                  img.src = objUrl;
                  void putTileBlob(cfg.id, z, x, y, ext, blob, this.settingsRef);
                })
                .catch(() => {
                  img.src = src;
                });
            };

            getTileBlob(cfg.id, z, x, y, ext, this.settingsRef)
              .then((cached) => {
                if (cached) {
                  const objUrl = URL.createObjectURL(cached);
                  const cleanup = () => URL.revokeObjectURL(objUrl);
                  img.addEventListener('load', cleanup, { once: true });
                  img.addEventListener('error', cleanup, { once: true });
                  img.src = objUrl;
                } else if (mode === 'offline') {
                  fallbackToOverzoomOrPlaceholder();
                } else {
                  loadOnlineWithOptionalCache();
                }
              })
              .catch(() => {
                if (mode === 'offline') {
                  fallbackToOverzoomOrPlaceholder();
                } else {
                  loadOnlineWithOptionalCache();
                }
              });
          },
        });

        this.tileSourceSigMap.set(cfg.id, sourceSig);
        if (!existing) {
          const created = new TileLayer({
            source,
            visible: cfg.visible,
            opacity: cfg.opacity,
            zIndex: cfg.role === 'base' ? 1 : 10,
          });
          this.tileLayersMap.set(cfg.id, created);
          this.map.addLayer(created);
        } else {
          existing.setSource(source);
        }
      }

      const layerInstance = this.tileLayersMap.get(cfg.id);
      if (layerInstance) {
        layerInstance.setVisible(cfg.visible);
        layerInstance.setOpacity(cfg.opacity);
        layerInstance.setZIndex(cfg.role === 'base' ? 1 : 10);
      }
    });

    if (prevRevealZoom !== this.lastPoiRevealZoom) {
      this.poiSource.changed();
    }

    return prevDatum !== this.currentDatum;
  }

  syncPoisAndRoute(
    allPois: SavedPoi[],
    activeTripId: string,
    selectedPoiId: string | null,
    routePayload: MapRouteSyncPayload,
    previewCandidate: SearchPoiCandidate | null
  ): void {
    // 永久保存的全部 POI 均加入图层，由 style 里的 LOD 控制缩放显隐
    this.poiSource.clear();
    const activeSorted = allPois
      .filter((p) => p.tripId === activeTripId)
      .sort((a, b) => a.orderIndex - b.orderIndex || a.createdAt - b.createdAt);

    for (const p of allPois) {
      const f = new Feature({
        geometry: new Point(this.toMapCoord(p.lonWgs84, p.latWgs84)),
        poiId: p.id,
        name: p.name,
        visited: p.visited,
        selected: p.id === selectedPoiId,
        isCurrentTrip: p.tripId === activeTripId,
        isNavigatingTarget: p.id === routePayload.navDestPoiId,
        orderLabel: String(p.orderIndex + 1),
      });
      this.poiSource.addFeature(f);
    }

    // 串行虚线（无路网或无单点/导航预览时显示当前行程直线距离示意）
    this.chainSource.clear();
    const displayRoute = routePayload.navRoute ?? routePayload.previewRoute ?? routePayload.activeTripRoute;
    if (!displayRoute && activeSorted.length >= 2) {
      for (let i = 1; i < activeSorted.length; i++) {
        const a = activeSorted[i - 1];
        const b = activeSorted[i];
        const dist = haversineDistanceM(
          { lon: a.lonWgs84, lat: a.latWgs84 },
          { lon: b.lonWgs84, lat: b.latWgs84 }
        );
        const line = new LineString([
          this.toMapCoord(a.lonWgs84, a.latWgs84),
          this.toMapCoord(b.lonWgs84, b.latWgs84),
        ]);
        this.chainSource.addFeature(
          new Feature({
            geometry: line,
            label: formatDistance(dist),
          })
        );
      }
    }

    // 路网折线（优先导航 > 单点预览 > 行程缓存路线）
    this.routeSource.clear();
    const drawRoute = (route: CachedRoute | undefined, kind: string, stale = false) => {
      if (!route) return;
      for (const seg of route.segments) {
        if (seg.polylineWgs84.length < 2) continue;
        const coords = seg.polylineWgs84.map(([lon, lat]) => this.toMapCoord(lon, lat));
        this.routeSource.addFeature(
          new Feature({
            geometry: new LineString(coords),
            kind,
            stale,
          })
        );
      }
    };

    if (routePayload.navRoute) {
      drawRoute(routePayload.navRoute, 'nav', false);
    } else if (routePayload.previewRoute) {
      drawRoute(routePayload.previewRoute, 'preview', false);
    } else {
      drawRoute(routePayload.activeTripRoute, 'trip', Boolean(routePayload.activeTripRouteStale));
    }

    // 搜索预览临时点
    this.previewSource.clear();
    if (previewCandidate) {
      this.previewSource.addFeature(
        new Feature({
          geometry: new Point(
            this.toMapCoord(previewCandidate.lonWgs84, previewCandidate.latWgs84)
          ),
          name: `${previewCandidate.name}（未保存）`,
        })
      );
    }
  }

  syncGps(gps: GpsPosition | null): void {
    this.gpsSource.clear();
    if (!gps) return;
    const center = this.toMapCoord(gps.lonWgs84, gps.latWgs84);
    if (gps.accuracyM && gps.accuracyM > 5) {
      const metersPerDegLat = 111320;
      const dLat = Math.min(0.05, gps.accuracyM / metersPerDegLat);
      const dLon = dLat / Math.max(0.2, Math.cos((gps.latWgs84 * Math.PI) / 180));
      const sw = this.toMapCoord(gps.lonWgs84 - dLon, gps.latWgs84 - dLat);
      const ne = this.toMapCoord(gps.lonWgs84 + dLon, gps.latWgs84 + dLat);
      const ring = new Polygon([
        [
          [sw[0], sw[1]],
          [ne[0], sw[1]],
          [ne[0], ne[1]],
          [sw[0], ne[1]],
          [sw[0], sw[1]],
        ],
      ]);
      this.gpsSource.addFeature(new Feature({ geometry: ring, kind: 'accuracy' }));
    }
    this.gpsSource.addFeature(new Feature({ geometry: new Point(center), kind: 'dot' }));
  }

  syncPendingBbox(bbox: BBoxWgs84 | null): void {
    this.bboxSource.clear();
    if (!bbox) return;
    const sw = this.toMapCoord(bbox[0], bbox[1]);
    const ne = this.toMapCoord(bbox[2], bbox[3]);
    this.bboxSource.addFeature(
      new Feature({
        geometry: polygonFromExtent([sw[0], sw[1], ne[0], ne[1]]),
      })
    );
  }

  setDrawBoxActive(active: boolean): void {
    this.dragBox.setActive(active);
  }

  flyTo(lonWgs84: number, latWgs84: number, zoom?: number): void {
    this.map.getView().animate({
      center: this.toMapCoord(lonWgs84, latWgs84),
      zoom: zoom ?? this.map.getView().getZoom(),
      duration: 380,
    });
  }

  zoomBy(delta: number): void {
    const view = this.map.getView();
    const cur = view.getZoom() ?? 13;
    view.animate({ zoom: Math.max(3, Math.min(20, cur + delta)), duration: 220 });
  }

  resetNorth(): void {
    this.map.getView().animate({ rotation: 0, duration: 260 });
  }

  fitToPois(pois: SavedPoi[]): void {
    if (pois.length === 0) return;
    if (pois.length === 1) {
      this.flyTo(pois[0].lonWgs84, pois[0].latWgs84, 15);
      return;
    }
    const ext = boundingExtent(pois.map((p) => this.toMapCoord(p.lonWgs84, p.latWgs84)));
    this.map.getView().fit(ext, {
      padding: [90, 60, 120, 60],
      duration: 440,
      maxZoom: 16,
    });
  }

  fitToBbox(bbox: BBoxWgs84): void {
    const sw = this.toMapCoord(bbox[0], bbox[1]);
    const ne = this.toMapCoord(bbox[2], bbox[3]);
    this.map.getView().fit([sw[0], sw[1], ne[0], ne[1]], {
      padding: [80, 60, 100, 60],
      duration: 420,
    });
  }

  /** 安全尝试导出当前地图合成画面 DataURL（遇到 CORS 污染时返回 null） */
  captureSnapshotDataUrl(): string | null {
    try {
      const size = this.map.getSize();
      if (!size) return null;
      const mapCanvas = document.createElement('canvas');
      mapCanvas.width = size[0];
      mapCanvas.height = size[1];
      const ctx = mapCanvas.getContext('2d');
      if (!ctx) return null;
      const viewport = this.map.getViewport();
      if (!viewport) return null;
      const canvases = viewport.querySelectorAll('.ol-layer canvas');
      canvases.forEach((canvasEl) => {
        const c = canvasEl as HTMLCanvasElement;
        if (c.width === 0 || c.height === 0) return;
        const opacity = c.parentElement?.style.opacity || c.style.opacity;
        ctx.globalAlpha = opacity === '' ? 1 : Number(opacity);
        ctx.drawImage(c, 0, 0, mapCanvas.width, mapCanvas.height);
      });
      ctx.globalAlpha = 1;
      return mapCanvas.toDataURL('image/png');
    } catch {
      return null;
    }
  }

  updateSize(): void {
    this.map.updateSize();
  }

  dispose(): void {
    this.map.setTarget(undefined);
  }
}
