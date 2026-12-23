import ScaleLine from 'ol/control/ScaleLine';
import Feature from 'ol/Feature';
import Map from 'ol/Map';
import View from 'ol/View';
import { boundingExtent } from 'ol/extent';
import LineString from 'ol/geom/LineString';
import MultiPolygon from 'ol/geom/MultiPolygon';
import Point from 'ol/geom/Point';
import Polygon from 'ol/geom/Polygon';
import { fromExtent as polygonFromExtent } from 'ol/geom/Polygon';
import type ImageTile from 'ol/ImageTile';
import DragBox from 'ol/interaction/DragBox';
import ImageLayer from 'ol/layer/Image';
import TileLayer from 'ol/layer/Tile';
import VectorLayer from 'ol/layer/Vector';
import { fromLonLat, toLonLat, transformExtent } from 'ol/proj';
import ImageCanvasSource from 'ol/source/ImageCanvas';
import VectorSource from 'ol/source/Vector';
import XYZ from 'ol/source/XYZ';
import { Circle as CircleStyle, Fill, Stroke, Style, Text } from 'ol/style';
import { inverseFromLayerDatum, transformForLayerDatum } from '../geo/crs';
import { formatDistance, haversineDistanceM } from '../geo/distance';
import { computeOverlayCornersWgs84 } from '../geo/georef';
import { computePoiRenderMode } from '../geo/lod';
import { findAncestorTileCrop } from '../geo/overzoom';
import { pickDistinctLabelCoord } from '../geo/routeLabelPosition';
import { buildTileUrl, fetchTileBinary } from '../services/wmts';
import { getOverlayBlob, getTileBlob, putTileBlob } from '../storage/blobAdapter';
import { Capacitor } from '@capacitor/core';
import type {
  AppSettings,
  BBoxWgs84,
  CachedRoute,
  CoordinateWgs84,
  CustomImageOverlay,
  DatumType,
  GpsPosition,
  LayerConfig,
  PoiAoiGeometry,
  PoiEnrichmentData,
  PoiRelatedGate,
  RouteSegment,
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
  ctx.fillStyle = '#f2ede1';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#e0d7c3';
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
  ctx.fillStyle = '#8d8676';
  ctx.font = '11px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('未下载离线区域', 128, 128);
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

export interface RouteOptionRenderItem {
  id: string;
  label: string;
  shortLabel: string;
  segments: RouteSegment[];
  selected: boolean;
}

export interface MapCallbacks {
  onSelectPoi: (poiId: string | null) => void;
  onSelectSearchedPoi: (searchedId: string) => void;
  onSelectGate: (gate: PoiRelatedGate) => void;
  onSelectRouteOption: (optionId: string | undefined, scope: 'preview' | 'trip') => void;
  onPickRoutePoint: (coordWgs84: CoordinateWgs84) => void;
  onDragGeorefCenter: (centerWgs84: CoordinateWgs84) => void;
  onLongPressMap: (coordWgs84: CoordinateWgs84) => void;
  onBoxDrawn: (bboxWgs84: BBoxWgs84) => void;
  onViewChange: (centerWgs84: CoordinateWgs84, zoom: number, rotationRad: number) => void;
}

export interface MapRouteSyncPayload {
  activeTripRoute?: CachedRoute;
  activeTripRouteStale?: boolean;
  tripRouteOptions?: RouteOptionRenderItem[];
  previewRoute?: CachedRoute;
  previewRouteOptions?: RouteOptionRenderItem[];
  navRoute?: CachedRoute;
  navDestPoiId?: string;
}

export class MapController {
  readonly map: Map;
  private tileLayersMap = new globalThis.Map<string, TileLayer<XYZ>>();
  private tileSourceSigMap = new globalThis.Map<string, string>();
  private overlayLayerMap = new globalThis.Map<string, ImageLayer<ImageCanvasSource>>();
  private overlayBitmapMap = new globalThis.Map<string, HTMLImageElement | HTMLCanvasElement>();
  private overlayCfgMap = new globalThis.Map<string, CustomImageOverlay>();
  private overlayLoadingSet = new Set<string>();
  private georefDragActive = false;
  private georefDragging = false;
  private georefDragStartPx: [number, number] | null = null;
  private georefDragStartCenter3857: [number, number] | null = null;
  private georefActiveDraftId: string | null = null;
  private currentDatum: DatumType = 'WGS84';
  private settingsRef: AppSettings;

  private aoiSource = new VectorSource();
  private chainSource = new VectorSource();
  private routeSource = new VectorSource();
  private routeLabelSource = new VectorSource();
  private bboxSource = new VectorSource();
  private poiSource = new VectorSource();
  private gateSource = new VectorSource();
  private previewSource = new VectorSource();
  private gpsSource = new VectorSource();

  private dragBox: DragBox;
  private callbacks: MapCallbacks;
  private longPressTimer: number | null = null;
  private pointerDownPx: [number, number] | null = null;
  private suppressNextClick = false;
  private lastPoiRevealZoom = 13;
  private pickRoutePointActive = false;

  constructor(target: HTMLElement, initialSettings: AppSettings, callbacks: MapCallbacks) {
    this.settingsRef = initialSettings;
    this.lastPoiRevealZoom = initialSettings.poiRevealZoom ?? 13;
    this.callbacks = callbacks;

    // 主体 AOI 范围多边形层：半透明透底掩膜 + 橙色外轮廓线，不加繁杂文字标注
    const aoiLayer = new VectorLayer({
      source: this.aoiSource,
      zIndex: 18,
      style: () => [
        new Style({
          fill: new Fill({ color: 'rgba(234, 106, 36, 0.14)' }),
          stroke: new Stroke({
            color: 'rgba(255, 255, 255, 0.45)',
            width: 4.5,
          }),
        }),
        new Style({
          stroke: new Stroke({
            color: '#ea6a24',
            width: 2.6,
            lineCap: 'round',
            lineJoin: 'round',
          }),
        }),
      ],
    });

    const chainLayer = new VectorLayer({
      source: this.chainSource,
      zIndex: 20,
      style: (feat) => {
        const label = feat.get('label') as string | undefined;
        return new Style({
          stroke: new Stroke({
            color: 'rgba(217, 93, 57, 0.72)',
            width: 2.5,
            lineDash: [7, 7],
            lineCap: 'round',
          }),
          text: label
            ? new Text({
                text: label,
                font: '600 11px "JetBrains Mono", "SF Mono", Consolas, monospace',
                fill: new Fill({ color: '#1c2420' }),
                backgroundFill: new Fill({ color: 'rgba(246, 242, 233, 0.94)' }),
                backgroundStroke: new Stroke({ color: 'rgba(217, 93, 57, 0.45)', width: 1 }),
                padding: [2, 6, 2, 6],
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
        const isSelected = feat.get('selected') !== false;

        if (stale) {
          return [
            new Style({
              zIndex: 1,
              stroke: new Stroke({
                color: 'rgba(246, 242, 233, 0.78)',
                width: 6.5,
                lineDash: [9, 8],
                lineCap: 'round',
              }),
            }),
            new Style({
              zIndex: 2,
              stroke: new Stroke({
                color: '#8f9690',
                width: 3.5,
                lineDash: [9, 8],
                lineCap: 'round',
              }),
            }),
          ];
        }

        // 未选中的备选路线：圆润柔和暖灰绿宽线，置于主路线下方
        if (!isSelected) {
          return [
            new Style({
              zIndex: 2,
              stroke: new Stroke({
                color: 'rgba(246, 242, 233, 0.92)',
                width: 9,
                lineCap: 'round',
                lineJoin: 'round',
              }),
            }),
            new Style({
              zIndex: 3,
              stroke: new Stroke({
                color: '#8a9d92',
                width: 5.2,
                lineCap: 'round',
                lineJoin: 'round',
              }),
            }),
          ];
        }

        // 主选路线：复古国家公园松石深绿（导航态为更亮翡翠绿），羊皮纸宽外描边
        const mainColor = kind === 'nav' ? '#2a7b5c' : '#1e5641';
        return [
          new Style({
            zIndex: 10,
            stroke: new Stroke({
              color: 'rgba(246, 242, 233, 0.98)',
              width: kind === 'nav' ? 12 : 11,
              lineCap: 'round',
              lineJoin: 'round',
            }),
          }),
          new Style({
            zIndex: 11,
            stroke: new Stroke({
              color: mainColor,
              width: kind === 'nav' ? 7 : 6.2,
              lineCap: 'round',
              lineJoin: 'round',
            }),
          }),
        ];
      },
    });

    // 路线悬浮胶囊标签层（点击可切换备选方案）
    const routeLabelLayer = new VectorLayer({
      source: this.routeLabelSource,
      zIndex: 32,
      style: (feat) => {
        const text = String(feat.get('text') ?? '');
        const selected = Boolean(feat.get('selected'));
        return new Style({
          zIndex: selected ? 20 : 10,
          text: new Text({
            text,
            font: selected
              ? '700 11px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif'
              : '600 11px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif',
            fill: new Fill({ color: selected ? '#f6f2e9' : '#1c2420' }),
            backgroundFill: new Fill({
              color: selected ? '#1e5641' : 'rgba(246, 242, 233, 0.96)',
            }),
            backgroundStroke: new Stroke({
              color: selected ? '#f6f2e9' : 'rgba(28, 36, 32, 0.25)',
              width: selected ? 2 : 1.2,
            }),
            padding: [4, 9, 4, 9],
          }),
        });
      },
    });

    const bboxLayer = new VectorLayer({
      source: this.bboxSource,
      zIndex: 28,
      style: new Style({
        fill: new Fill({ color: 'rgba(184, 128, 40, 0.12)' }),
        stroke: new Stroke({ color: '#b88028', width: 2.5, lineDash: [7, 5] }),
      }),
    });

    const poiLayer = new VectorLayer({
      source: this.poiSource,
      zIndex: 40,
      style: (feat, resolution) => this.buildPoiStyle(feat as Feature, resolution),
    });

    // 关联出入口 / 其他门标记层
    const gateLayer = new VectorLayer({
      source: this.gateSource,
      zIndex: 42,
      style: (feat) => {
        const label = String(feat.get('shortLabel') ?? '');
        return new Style({
          image: new CircleStyle({
            radius: 7.5,
            fill: new Fill({ color: '#b88028' }),
            stroke: new Stroke({ color: '#f6f2e9', width: 2.4 }),
          }),
          text: new Text({
            text: label,
            offsetY: -18,
            font: '600 10.5px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif',
            fill: new Fill({ color: '#1c2420' }),
            backgroundFill: new Fill({ color: 'rgba(246, 242, 233, 0.95)' }),
            backgroundStroke: new Stroke({ color: 'rgba(184, 128, 40, 0.65)', width: 1.2 }),
            padding: [2, 6, 2, 6],
          }),
        });
      },
    });

    const previewLayer = new VectorLayer({
      source: this.previewSource,
      zIndex: 45,
      style: (feat) =>
        new Style({
          image: new CircleStyle({
            radius: 10.5,
            fill: new Fill({ color: '#1e5641' }),
            stroke: new Stroke({ color: '#f6f2e9', width: 2.6 }),
          }),
          text: new Text({
            text: String(feat.get('name') ?? ''),
            offsetY: -22,
            font: '700 12.5px "Songti SC", Georgia, serif',
            fill: new Fill({ color: '#1e5641' }),
            stroke: new Stroke({ color: 'rgba(246, 242, 233, 0.92)', width: 2.8 }),
          }),
        }),
    });

    const gpsLayer = new VectorLayer({
      source: this.gpsSource,
      zIndex: 50,
      style: (feat) => {
        const kind = feat.get('kind');
        const isCached = Boolean(feat.get('isCached'));
        if (kind === 'accuracy') {
          return new Style({
            fill: new Fill({
              color: isCached ? 'rgba(95, 104, 98, 0.1)' : 'rgba(30, 86, 65, 0.14)',
            }),
            stroke: new Stroke({
              color: isCached ? 'rgba(95, 104, 98, 0.35)' : 'rgba(30, 86, 65, 0.45)',
              width: 1.4,
              lineDash: isCached ? [4, 4] : undefined,
            }),
          });
        }
        return new Style({
          image: new CircleStyle({
            radius: 8,
            fill: new Fill({ color: isCached ? '#6d7a72' : '#1e5641' }),
            stroke: new Stroke({ color: '#f6f2e9', width: 3.2 }),
          }),
        });
      },
    });

    this.map = new Map({
      target,
      layers: [
        aoiLayer,
        chainLayer,
        routeLayer,
        bboxLayer,
        routeLabelLayer,
        poiLayer,
        gateLayer,
        previewLayer,
        gpsLayer,
      ],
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

    // 复古博物图志配色：已踏勘翡翠绿 / 当前行程朱砂红 / 其他收藏黄铜色
    const fillColor = visited ? '#2a7b5c' : isCurrentTrip ? '#d95d39' : '#b88028';
    const haloColor = visited
      ? 'rgba(42, 123, 92, 0.25)'
      : isCurrentTrip
      ? 'rgba(217, 93, 57, 0.28)'
      : 'rgba(184, 128, 40, 0.26)';

    if (mode === 'dot') {
      return [
        new Style({
          image: new CircleStyle({
            radius: isCurrentTrip ? 7 : 5.5,
            fill: new Fill({ color: fillColor }),
            stroke: new Stroke({ color: '#f6f2e9', width: 2.2 }),
          }),
        }),
      ];
    }

    const orderLabel = String(feat.get('orderLabel') ?? '');
    const name = String(feat.get('name') ?? '');
    const radius = selected || isNavigatingTarget ? 15.5 : isCurrentTrip ? 13 : 11.5;

    return [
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
          stroke: new Stroke({ color: '#f6f2e9', width: selected ? 3.5 : 2.5 }),
        }),
        text: new Text({
          text: visited ? '✓' : isCurrentTrip ? orderLabel : '★',
          font: '700 11px -apple-system, sans-serif',
          fill: new Fill({ color: '#f6f2e9' }),
        }),
      }),
      new Style({
        text: new Text({
          text: name,
          offsetY: -(radius + 14),
          font: selected || isNavigatingTarget
            ? '700 13.5px "Songti SC", "STSong", Georgia, serif'
            : '700 12.5px "Songti SC", "STSong", Georgia, serif',
          fill: new Fill({ color: visited ? '#164232' : '#1c2420' }),
          stroke: new Stroke({
            color: 'rgba(246, 242, 233, 0.92)',
            width: selected || isNavigatingTarget ? 3.0 : 2.8,
          }),
        }),
      }),
    ];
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
      if (this.georefDragActive && this.georefActiveDraftId && e.button === 0) {
        const draftCfg = this.overlayCfgMap.get(this.georefActiveDraftId);
        if (draftCfg) {
          this.georefDragging = true;
          this.georefDragStartPx = [e.clientX, e.clientY];
          const [mx, my] = this.toMapCoord(draftCfg.centerWgs84.lon, draftCfg.centerWgs84.lat);
          this.georefDragStartCenter3857 = [mx, my];
          viewport.setPointerCapture?.(e.pointerId);
          e.stopPropagation();
          e.preventDefault();
          return;
        }
      }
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
    }, true);

    viewport.addEventListener('pointermove', (e) => {
      if (this.georefDragging && this.georefDragStartPx && this.georefDragStartCenter3857 && this.georefActiveDraftId) {
        const res = this.map.getView().getResolution() ?? 1;
        const dx = (e.clientX - this.georefDragStartPx[0]) * res;
        const dy = -(e.clientY - this.georefDragStartPx[1]) * res;
        const newMx = this.georefDragStartCenter3857[0] + dx;
        const newMy = this.georefDragStartCenter3857[1] + dy;
        const [lon, lat] = toLonLat([newMx, newMy]);
        const wgs = inverseFromLayerDatum(lon, lat, this.currentDatum);
        const cur = this.overlayCfgMap.get(this.georefActiveDraftId);
        if (cur) {
          this.overlayCfgMap.set(this.georefActiveDraftId, { ...cur, centerWgs84: wgs });
          this.overlayLayerMap.get(this.georefActiveDraftId)?.getSource()?.changed();
        }
        this.callbacks.onDragGeorefCenter(wgs);
        e.stopPropagation();
        e.preventDefault();
        return;
      }
      if (!this.pointerDownPx) return;
      const dx = e.clientX - this.pointerDownPx[0];
      const dy = e.clientY - this.pointerDownPx[1];
      if (Math.hypot(dx, dy) > 10) {
        cancelLongPress();
      }
    }, true);

    const endGeorefDrag = () => {
      if (this.georefDragging) {
        this.georefDragging = false;
        this.georefDragStartPx = null;
        this.georefDragStartCenter3857 = null;
      }
      cancelLongPress();
    };
    viewport.addEventListener('pointerup', endGeorefDrag, true);
    viewport.addEventListener('pointercancel', endGeorefDrag, true);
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

    this.map.on('pointermove', (evt) => {
      if (evt.dragging || this.dragBox.getActive()) return;
      if (this.pickRoutePointActive) {
        viewport.style.cursor = 'crosshair';
        return;
      }
      const hit = this.map.hasFeatureAtPixel(evt.pixel, {
        hitTolerance: 14,
        layerFilter: (l) => {
          const z = l.getZIndex() ?? 0;
          return z === 40 || z === 42 || z === 45 || z === 32 || z === 25;
        },
      });
      viewport.style.cursor = hit ? 'pointer' : '';
    });

    this.map.on('singleclick', (evt) => {
      if (this.suppressNextClick) {
        this.suppressNextClick = false;
        return;
      }
      if (this.dragBox.getActive()) return;

      // 0) 若正在地图选择起点或终点
      if (this.pickRoutePointActive) {
        const [lon, lat] = toLonLat(evt.coordinate);
        const wgs = inverseFromLayerDatum(lon, lat, this.currentDatum);
        this.callbacks.onPickRoutePoint(wgs);
        return;
      }

      // 1) 优先检测已收藏 POI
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
        { hitTolerance: 14 }
      );
      if (hitPoiId) {
        this.callbacks.onSelectPoi(hitPoiId);
        return;
      }

      // 2) 检测保留的搜索结果点
      let hitSearchedId: string | null = null;
      this.map.forEachFeatureAtPixel(
        evt.pixel,
        (feature) => {
          const sid = feature.get('searchedPoiId');
          if (typeof sid === 'string') {
            hitSearchedId = sid;
            return true;
          }
          return false;
        },
        { hitTolerance: 14 }
      );
      if (hitSearchedId) {
        this.callbacks.onSelectSearchedPoi(hitSearchedId);
        return;
      }

      // 3) 检测关联门标记
      let hitGate: PoiRelatedGate | null = null;
      this.map.forEachFeatureAtPixel(
        evt.pixel,
        (feature) => {
          const gate = feature.get('gateData') as PoiRelatedGate | undefined;
          if (gate) {
            hitGate = gate;
            return true;
          }
          return false;
        },
        { hitTolerance: 14 }
      );
      if (hitGate) {
        this.callbacks.onSelectGate(hitGate);
        return;
      }

      // 4) 检测路线胶囊标签或路线折线（点击任意路线均展开具体路线详情 & 多方案切换）
      let hitRoute = false;
      let hitRouteOptionId: string | undefined;
      let hitRouteScope: 'preview' | 'trip' = 'trip';
      this.map.forEachFeatureAtPixel(
        evt.pixel,
        (feature) => {
          const scope = feature.get('routeScope');
          if (scope === 'preview' || scope === 'trip') {
            hitRoute = true;
            const optId = feature.get('routeOptionId');
            hitRouteOptionId = typeof optId === 'string' ? optId : undefined;
            hitRouteScope = scope;
            return true;
          }
          return false;
        },
        { hitTolerance: 16 }
      );
      if (hitRoute) {
        this.callbacks.onSelectRouteOption(hitRouteOptionId, hitRouteScope);
        return;
      }

      this.callbacks.onSelectPoi(null);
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
        const isTianditu = Boolean(cfg.requiresTiandituToken);
        const source = new XYZ({
          maxZoom: cfg.maxZoom ?? 19,
          // 天地图瓦片服务无 CORS 响应头，不能设置 crossOrigin='anonymous'，否则会被浏览器拦截白屏
          crossOrigin: isTianditu ? undefined : 'anonymous',
          attributions: cfg.attribution,
          tileUrlFunction: (tileCoord) => {
            if (!tileCoord) return '';
            const [z, x, y] = tileCoord;
            if (isTianditu && !this.settingsRef.tiandituToken.trim()) {
              return '';
            }
            return buildTileUrl(cfg, z, x, y, this.settingsRef);
          },
          tileLoadFunction: (tile, src) => {
            const img = (tile as ImageTile).getImage() as HTMLImageElement;
            const [z, x, y] = tile.getTileCoord();
            const ext = cfg.tileExt || 'png';
            const mode = this.settingsRef.networkMode;

            if (isTianditu && !this.settingsRef.tiandituToken.trim()) {
              img.src = OFFLINE_PLACEHOLDER_DATA_URL;
              return;
            }

            const loadDirectlyWithoutCors = () => {
              if (!src) {
                fallbackToOverzoomOrPlaceholder();
                return;
              }
              img.removeAttribute('crossorigin');
              img.src = src;
            };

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
              // Web 端天地图无 CORS 头：直接走原生 <img> 加载，彻底避免 fetch 失败白屏
              if (isTianditu && !Capacitor.isNativePlatform()) {
                loadDirectlyWithoutCors();
                return;
              }
              if (!this.settingsRef.autoCacheViewedTiles) {
                loadDirectlyWithoutCors();
                return;
              }
              fetchTileBinary(src, { isTianditu })
                .then((blob) => {
                  if (!blob) {
                    // 例如 CloudWAF 418 或非图片响应 → 回退 WebView 原生加载出图，绝不污染缓存
                    loadDirectlyWithoutCors();
                    return;
                  }
                  const objUrl = URL.createObjectURL(blob);
                  const cleanup = () => URL.revokeObjectURL(objUrl);
                  img.addEventListener('load', cleanup, { once: true });
                  img.addEventListener('error', cleanup, { once: true });
                  img.src = objUrl;
                  void putTileBlob(cfg.id, z, x, y, ext, blob, this.settingsRef, 'cache');
                })
                .catch(() => {
                  loadDirectlyWithoutCors();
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

  private flattenSegments(segments: RouteSegment[]): [number, number][] {
    const out: [number, number][] = [];
    for (const seg of segments) {
      for (const pt of seg.polylineWgs84) {
        out.push(pt);
      }
    }
    return out;
  }

  syncPoisAndRoute(
    allPois: SavedPoi[],
    activeTripId: string,
    selectedPoiId: string | null,
    routePayload: MapRouteSyncPayload,
    previewCandidate: SearchPoiCandidate | null
  ): void {
    // 1) 永久保存的全部 POI（由 style 里的 LOD 控制缩放显隐）
    this.poiSource.clear();
    const activeSorted = allPois
      .filter((p) => p.tripId === activeTripId)
      .sort((a, b) => a.orderIndex - b.orderIndex || a.createdAt - b.createdAt);

    for (const p of allPois) {
      this.poiSource.addFeature(
        new Feature({
          geometry: new Point(this.toMapCoord(p.lonWgs84, p.latWgs84)),
          poiId: p.id,
          name: p.name,
          visited: p.visited,
          selected: p.id === selectedPoiId,
          isCurrentTrip: p.tripId === activeTripId,
          isNavigatingTarget: p.id === routePayload.navDestPoiId,
          orderLabel: String(p.orderIndex + 1),
        })
      );
    }

    // 2) 串行虚线（无路线时显示直线距离示意）
    this.chainSource.clear();
    const displayRoute =
      routePayload.navRoute ?? routePayload.previewRoute ?? routePayload.activeTripRoute;
    if (!displayRoute && activeSorted.length >= 2) {
      for (let i = 1; i < activeSorted.length; i++) {
        const a = activeSorted[i - 1];
        const b = activeSorted[i];
        const dist = haversineDistanceM(
          { lon: a.lonWgs84, lat: a.latWgs84 },
          { lon: b.lonWgs84, lat: b.latWgs84 }
        );
        this.chainSource.addFeature(
          new Feature({
            geometry: new LineString([
              this.toMapCoord(a.lonWgs84, a.latWgs84),
              this.toMapCoord(b.lonWgs84, b.latWgs84),
            ]),
            label: formatDistance(dist),
          })
        );
      }
    }

    // 3) 路网折线与错位可点击方案胶囊标签
    this.routeSource.clear();
    this.routeLabelSource.clear();

    const drawMultiOptions = (
      items: RouteOptionRenderItem[],
      scope: 'preview' | 'trip',
      stale = false
    ) => {
      // 备选路线先画，主选路线最后画压在顶层
      const ordered = [...items].sort((a, b) => Number(a.selected) - Number(b.selected));
      const usedLines: [number, number][][] = [];

      // 先记录主选路线折线位置，让备选标签避开主选线
      const selectedItem = items.find((i) => i.selected) ?? items[0];
      const primaryFlat = selectedItem ? this.flattenSegments(selectedItem.segments) : [];

      for (const item of ordered) {
        for (const seg of item.segments) {
          if (seg.polylineWgs84.length < 2) continue;
          const coords = seg.polylineWgs84.map(([lon, lat]) => this.toMapCoord(lon, lat));
          this.routeSource.addFeature(
            new Feature({
              geometry: new LineString(coords),
              kind: scope,
              selected: item.selected,
              stale,
              routeOptionId: item.id,
              routeScope: scope,
            })
          );
        }

        // 为每条方案在互不重叠位置放置可点击胶囊标签（>1 条或非过期时显示）
        if (!stale && items.length > 1) {
          const flat = this.flattenSegments(item.segments);
          if (flat.length >= 2) {
            const compareLines = item.selected
              ? []
              : primaryFlat.length
              ? [primaryFlat, ...usedLines]
              : usedLines;
            const fallbackRatio = item.selected ? 0.5 : usedLines.length % 2 === 0 ? 0.35 : 0.65;
            const labelWgs = pickDistinctLabelCoord(flat, compareLines, fallbackRatio);
            usedLines.push(flat);
            this.routeLabelSource.addFeature(
              new Feature({
                geometry: new Point(this.toMapCoord(labelWgs[0], labelWgs[1])),
                text: item.shortLabel,
                selected: item.selected,
                routeOptionId: item.id,
                routeScope: scope,
              })
            );
          }
        }
      }
    };

    const drawSingleRoute = (
      route: CachedRoute | undefined,
      kind: 'preview' | 'trip' | 'nav',
      stale = false
    ) => {
      if (!route) return;
      for (const seg of route.segments) {
        if (seg.polylineWgs84.length < 2) continue;
        const coords = seg.polylineWgs84.map(([lon, lat]) => this.toMapCoord(lon, lat));
        this.routeSource.addFeature(
          new Feature({
            geometry: new LineString(coords),
            kind,
            selected: true,
            stale,
            routeOptionId: route.selectedOptionId,
            routeScope: kind === 'preview' ? 'preview' : kind === 'trip' ? 'trip' : undefined,
          })
        );
      }
    };

    if (routePayload.navRoute) {
      drawSingleRoute(routePayload.navRoute, 'nav', false);
    } else if (routePayload.previewRouteOptions && routePayload.previewRouteOptions.length > 0) {
      drawMultiOptions(routePayload.previewRouteOptions, 'preview', false);
    } else if (routePayload.previewRoute) {
      drawSingleRoute(routePayload.previewRoute, 'preview', false);
    } else if (routePayload.tripRouteOptions && routePayload.tripRouteOptions.length > 0) {
      drawMultiOptions(
        routePayload.tripRouteOptions,
        'trip',
        Boolean(routePayload.activeTripRouteStale)
      );
    } else {
      drawSingleRoute(
        routePayload.activeTripRoute,
        'trip',
        Boolean(routePayload.activeTripRouteStale)
      );
    }

    // 4) 所有搜索过的点位持久化保留（仅显示地点名，去掉“(未收藏)”冗余文字）
    this.previewSource.clear();
    const listToShow =
      previewCandidate && !this.callbacks ? [previewCandidate] : undefined;
    void listToShow;
  }

  /** 渲染所有已搜索过且保留在地图上的地点 */
  syncSearchedPois(searchedPois: SearchPoiCandidate[]): void {
    this.previewSource.clear();
    for (const c of searchedPois) {
      this.previewSource.addFeature(
        new Feature({
          geometry: new Point(this.toMapCoord(c.lonWgs84, c.latWgs84)),
          searchedPoiId: c.id,
          name: c.name,
        })
      );
    }
  }

  /** 同步渲染所有保留的 AOI 范围（橙色描边 + 透底掩膜，无文字）以及当前选中 POI 的门标记 */
  syncEnrichmentAndAois(
    pinnedAois: Record<string, PoiAoiGeometry>,
    activeEnrichment: PoiEnrichmentData | null
  ): void {
    this.aoiSource.clear();
    this.gateSource.clear();

    for (const aoi of Object.values(pinnedAois)) {
      if (!aoi.polygonsWgs84.length) continue;
      const shiftedMulti = aoi.polygonsWgs84.map((poly) =>
        poly.map((ring) => ring.map(([lon, lat]) => this.toMapCoord(lon, lat)))
      );
      this.aoiSource.addFeature(new Feature({ geometry: new MultiPolygon(shiftedMulti) }));
    }

    if (activeEnrichment) {
      for (const gate of activeEnrichment.gates) {
        this.gateSource.addFeature(
          new Feature({
            geometry: new Point(this.toMapCoord(gate.lonWgs84, gate.latWgs84)),
            gateData: gate,
            shortLabel: gate.shortLabel,
          })
        );
      }
    }
  }

  private async loadOverlayDrawable(
    cfg: CustomImageOverlay,
    draftBlob: Blob | null
  ): Promise<HTMLImageElement | HTMLCanvasElement | null> {
    const isTiff = cfg.kind === 'cog_geotiff' || cfg.kind === 'local_geotiff';
    if (isTiff) {
      try {
        const geotiffMod = await import('geotiff');
        let tiff;
        if (cfg.kind === 'local_geotiff') {
          const blob =
            draftBlob || (cfg.blobKey ? await getOverlayBlob(cfg.blobKey, this.settingsRef) : null);
          if (!blob) return null;
          tiff = await geotiffMod.fromBlob(blob);
        } else if (cfg.sourceUrl) {
          tiff = await geotiffMod.fromUrl(cfg.sourceUrl);
        } else {
          return null;
        }
        const image = await tiff.getImage();
        const iw = image.getWidth();
        const ih = image.getHeight();
        const maxSide = 1200;
        const scale = Math.min(1, maxSide / Math.max(iw, ih));
        const dw = Math.max(1, Math.round(iw * scale));
        const dh = Math.max(1, Math.round(ih * scale));
        const raster = await image.readRGB({ width: dw, height: dh, interleave: true });
        const canvas = document.createElement('canvas');
        canvas.width = dw;
        canvas.height = dh;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;
        const imgData = ctx.createImageData(dw, dh);
        const src = raster as Uint8Array | Uint16Array | Float32Array;
        const pxCount = dw * dh;
        for (let i = 0; i < pxCount; i++) {
          imgData.data[i * 4] = Number(src[i * 3] ?? 0);
          imgData.data[i * 4 + 1] = Number(src[i * 3 + 1] ?? 0);
          imgData.data[i * 4 + 2] = Number(src[i * 3 + 2] ?? 0);
          imgData.data[i * 4 + 3] = 255;
        }
        ctx.putImageData(imgData, 0, 0);
        return canvas;
      } catch {
        return null;
      }
    }

    let url = cfg.sourceUrl ?? '';
    let shouldRevoke = false;
    const localBlob =
      draftBlob || (cfg.blobKey ? await getOverlayBlob(cfg.blobKey, this.settingsRef) : null);
    if (localBlob) {
      url = URL.createObjectURL(localBlob);
      shouldRevoke = true;
    }
    if (!url) return null;

    return new Promise((resolve) => {
      const img = new Image();
      if (!shouldRevoke) {
        img.crossOrigin = 'anonymous';
      }
      img.onload = () => {
        if (shouldRevoke) URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = () => {
        if (shouldRevoke) URL.revokeObjectURL(url);
        resolve(null);
      };
      img.src = url;
    });
  }

  /** 同步渲染全部自定义影像/手绘地图/GeoTIFF 以及配准中草稿（支持任意角度旋转与拖拽） */
  syncCustomOverlays(
    overlays: CustomImageOverlay[],
    georefDraft: CustomImageOverlay | null,
    georefDraftBlob: Blob | null,
    dragMode: 'image' | 'map'
  ): void {
    this.georefActiveDraftId = georefDraft?.id ?? null;
    this.georefDragActive = Boolean(georefDraft && dragMode === 'image');

    const viewport = this.map.getViewport();
    if (viewport && this.georefDragActive) {
      viewport.style.cursor = 'move';
    }

    const combined: CustomImageOverlay[] = georefDraft
      ? [...overlays.filter((o) => o.id !== georefDraft.id), georefDraft]
      : overlays;

    const keepIds = new Set(combined.map((o) => o.id));
    for (const [id, layer] of this.overlayLayerMap.entries()) {
      if (!keepIds.has(id)) {
        this.map.removeLayer(layer);
        this.overlayLayerMap.delete(id);
        this.overlayBitmapMap.delete(id);
        this.overlayCfgMap.delete(id);
      }
    }

    for (const cfg of combined) {
      this.overlayCfgMap.set(cfg.id, cfg);
      if (!this.overlayBitmapMap.has(cfg.id) && !this.overlayLoadingSet.has(cfg.id)) {
        this.overlayLoadingSet.add(cfg.id);
        const draftBlobForThis = georefDraft && georefDraft.id === cfg.id ? georefDraftBlob : null;
        void this.loadOverlayDrawable(cfg, draftBlobForThis)
          .then((drawable) => {
            this.overlayLoadingSet.delete(cfg.id);
            if (!drawable) return;
            this.overlayBitmapMap.set(cfg.id, drawable);
            this.overlayLayerMap.get(cfg.id)?.getSource()?.changed();
          })
          .catch(() => {
            this.overlayLoadingSet.delete(cfg.id);
          });
      }

      let layer = this.overlayLayerMap.get(cfg.id);
      if (!layer) {
        const source = new ImageCanvasSource({
          canvasFunction: (extent, resolution, pixelRatio, size) => {
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(size[0]));
            canvas.height = Math.max(1, Math.round(size[1]));
            const drawable = this.overlayBitmapMap.get(cfg.id);
            const curCfg = this.overlayCfgMap.get(cfg.id);
            if (!drawable || !curCfg || !curCfg.visible) return canvas;

            const ctx = canvas.getContext('2d');
            if (!ctx) return canvas;

            const [tlW, trW, , blW] = computeOverlayCornersWgs84(
              curCfg.centerWgs84,
              curCfg.widthMeters,
              curCfg.heightMeters,
              curCfg.rotationDeg
            );
            const tlM = this.toMapCoord(tlW[0], tlW[1]);
            const trM = this.toMapCoord(trW[0], trW[1]);
            const blM = this.toMapCoord(blW[0], blW[1]);

            const toPx = (m: number[]): [number, number] => [
              ((m[0] - extent[0]) / resolution) * pixelRatio,
              ((extent[3] - m[1]) / resolution) * pixelRatio,
            ];

            const tl = toPx(tlM);
            const tr = toPx(trM);
            const bl = toPx(blM);

            const dw = drawable.width || 1;
            const dh = drawable.height || 1;
            const a = (tr[0] - tl[0]) / dw;
            const b = (tr[1] - tl[1]) / dw;
            const c = (bl[0] - tl[0]) / dh;
            const d = (bl[1] - tl[1]) / dh;
            const e = tl[0];
            const f = tl[1];

            ctx.save();
            ctx.setTransform(a, b, c, d, e, f);
            ctx.drawImage(drawable, 0, 0, dw, dh);
            ctx.restore();

            // 配准草稿态绘制醒目虚线边界辅助对齐
            if (this.georefActiveDraftId === cfg.id) {
              const br: [number, number] = [tr[0] + (bl[0] - tl[0]), tr[1] + (bl[1] - tl[1])];
              ctx.save();
              ctx.strokeStyle = '#ea6a24';
              ctx.lineWidth = 2.5 * pixelRatio;
              ctx.setLineDash([8 * pixelRatio, 5 * pixelRatio]);
              ctx.beginPath();
              ctx.moveTo(tl[0], tl[1]);
              ctx.lineTo(tr[0], tr[1]);
              ctx.lineTo(br[0], br[1]);
              ctx.lineTo(bl[0], bl[1]);
              ctx.closePath();
              ctx.stroke();
              ctx.restore();
            }

            return canvas;
          },
          ratio: 1,
        });
        layer = new ImageLayer({
          source,
          visible: cfg.visible,
          opacity: cfg.opacity,
          zIndex: georefDraft && georefDraft.id === cfg.id ? 15 : 12,
        });
        this.overlayLayerMap.set(cfg.id, layer);
        this.map.addLayer(layer);
      } else {
        layer.setVisible(cfg.visible);
        layer.setOpacity(cfg.opacity);
        layer.setZIndex(georefDraft && georefDraft.id === cfg.id ? 15 : 12);
        layer.getSource()?.changed();
      }
    }
  }

  fitToAoi(aoi: PoiAoiGeometry): void {
    if (!aoi.polygonsWgs84.length) return;
    const pts: number[][] = [];
    for (const poly of aoi.polygonsWgs84) {
      const outer = poly[0];
      if (!outer) continue;
      for (const [lon, lat] of outer) {
        pts.push(this.toMapCoord(lon, lat));
      }
    }
    if (pts.length === 0) return;
    this.map.getView().fit(boundingExtent(pts), {
      padding: [92, 56, 220, 56],
      duration: 420,
      maxZoom: 17,
    });
  }

  setPickRoutePointActive(active: boolean): void {
    this.pickRoutePointActive = active;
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
      this.gpsSource.addFeature(
        new Feature({ geometry: ring, kind: 'accuracy', isCached: gps.isCached })
      );
    }
    this.gpsSource.addFeature(
      new Feature({ geometry: new Point(center), kind: 'dot', isCached: gps.isCached })
    );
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
      padding: [100, 72, 165, 72],
      duration: 440,
      maxZoom: 16,
    });
  }

  fitToBbox(bbox: BBoxWgs84): void {
    const sw = this.toMapCoord(bbox[0], bbox[1]);
    const ne = this.toMapCoord(bbox[2], bbox[3]);
    this.map.getView().fit([sw[0], sw[1], ne[0], ne[1]], {
      padding: [92, 60, 145, 60],
      duration: 420,
    });
  }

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
