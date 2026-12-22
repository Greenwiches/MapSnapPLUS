# MapSnapPLUS v1.0 设计规范

- **日期**：2026-12-23
- **目标平台**：Android 优先（Capacitor 原生外壳 + GitHub Actions 云端自动构建 APK），响应式布局同步适配平板 / iPad / 桌面宽屏（后续有 Mac 环境可直接 `cap add ios` 复用）。
- **核心技术栈**：TypeScript + React + Vite + Tailwind CSS v4 + OpenLayers (`ol`) + `proj4` + Dexie.js + Zustand + JSZip + Capacitor。

## 1. 架构与 CRS 规范

### 1.1 工程形态与存储分层
- **GIS 与 UI 内核**：OpenLayers 2D Canvas 渲染，支持 OGC WMTS / XYZ 与自定义图层。
- **结构化业务库（Dexie.js / IndexedDB）**：保存行程、永久 POI、打卡笔记、已缓存路径规划、离线区域元数据与图层配置。
- **大体积二进制存储（`BlobStorageAdapter`）**：
  - 瓦片按 `tiles/{layerId}/{z}/{x}/{y}.{ext}` 存储，打卡照片按 `photos/{poiId}_{id}.jpg` 存储。
  - **可选文件存放位置（用户设置页 3 档可选）**：
    1. `app_data`：应用默认私有目录（Android `Directory.Data` / Web IndexedDB）。
    2. `documents`：公共 `Documents/MapSnapPLUS` 目录（卸载不丢、文件管理器直见）。
    3. `custom_dir`：自定义目录（Android 子路径或桌面浏览器 File System Access API `showDirectoryPicker`）。
- **双模/三模瓦片加载**：
  - `hybrid`（默认）：优先本地离线瓦片，未命中时拉取在线瓦片（可选“边看边缓存”）。
  - `offline`：仅读本地瓦片，断网零报错，未下载区域显示柔和网格占位。
  - `online`：强制拉取在线瓦片（忽略本地缓存）。

### 1.2 坐标系（CRS）刚性规范
1. **内部唯一基准**：所有持久化 POI、扎针点、串行折线与缓存路线统一存 **WGS-84 (`EPSG:4326`)**，并保留 `rawGcj02` 源坐标备查。
2. **高德 API 边界双向纠偏**：POI 搜索返回结果先 `GCJ-02 → WGS-84` 入库；路径规划先 `WGS-84 → GCJ-02` 发请求，返回 `polyline` 再 `GCJ-02 → WGS-84` 存库与渲染。
3. **底图动态对齐**：每个图层声明 `datum: 'WGS84' | 'GCJ02'`，渲染时按底图 datum 自动偏移对齐，默认视图投影 `EPSG:3857`。
4. **ArcGIS 导出基准**：GeoJSON / Shapefile / KML / CSV 一律输出标准 **WGS-84 (`EPSG:4326`)**。

## 2. 数据模型

- `SavedPoi`：id、name、category、address、lonWgs84、latWgs84、rawGcj02、source (`amap_search` | `manual_pin`)、tripId、orderIndex、visited、visitedAt、note、photoRefs、createdAt。
- `Trip`：id、name、color、createdAt。
- `CachedRoute`：id、tripId、mode (`driving` | `walking` | `bicycling`)、waypointPoiIds、totalDistanceM、totalDurationS、segments（含步骤转向指引 `steps` 与 WGS-84 折线）、updatedAt。
- `OfflineRegion`：id、name、layerIds、bboxWgs84、minZoom、maxZoom、tileCount、downloadedCount、failedCount、sizeBytes、status (`downloading` | `paused` | `completed` | `error`)。
- `LayerConfig`：id、name、role (`base` | `overlay`)、protocol (`xyz` | `wmts`)、url、wmtsParams、datum (`WGS84` | `GCJ02`)、visible、opacity、builtin。

## 3. 四大业务闭环

1. **多源底图与离线瓦片下载**：开箱内置免 Key 的 Esri 影像 / Carto 矢量 / OSM / Esri 影像注记，预置天地图 WMTS 模板（影像/矢量及其注记，填 Token 即可用），支持添加自定义 XYZ 或解析 OGC WMTS Capabilities；支持地图拉框或“沿当前行程外扩缓冲（0.5–5 km）”下载，实时预估瓦片数与 MB 体积（>500 MB 提示），并发限速 + 暂停/断点续传。
2. **轻流量 POI 搜索与永久落图高亮**：用户输入自己的高德 Web 服务 Key（零硬编码），搜索返回轻流量 JSON，一键永久保存到本地；地图上常驻高亮气泡（行程序号 + 名称，未打卡亮橙色、已打卡翡翠绿）；支持长按地图空白处手动扎针补点。
3. **多点串行顺路排序与纯应用内路径规划**：拖拽/上移下移调序或一键“顺路优化”（固定起点 + 最近邻 + 2-opt 局部优化）；调用高德驾车/步行/骑行路径规划 API，不跳第三方、无语音，在地图自绘路线并展示总里程/耗时/各段转向卡片，自动缓存供断网 GPS 跟随。
4. **到点打卡笔记与导出 ArcGIS**：标记打卡状态与时间、文字笔记、拍照/选图；一键导出 GeoJSON、Shapefile `.zip`（标准 `.shp/.shx/.dbf/.prj(WGS-84)/.cpg(UTF-8)`）、KML、UTF-8 BOM CSV 至用户选定目录，支持系统分享。

## 4. 界面布局与验收策略

- **响应式双布局**：`<768px` 手机竖屏底部三段式抽屉；`>=768px` 平板/iPad/桌面左侧 360px 固定工作台 + 右侧全高地图。
- **验证策略**：Vitest 覆盖 CRS 纠偏精度、距离/方位角、TSP 顺路优化、瓦片网格估算、4 种 ArcGIS 导出格式与 IndexedDB 存取；TypeScript 严格检查 + Vite 生产构建 + Capacitor Android 同步 + 真实浏览器双端布局与端到端交互验收。
