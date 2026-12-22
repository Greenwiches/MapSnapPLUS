# MapSnapPLUS v1.0

面向日常出行与野外踏勘的**离线/在线双模地图应用**，基于开源 GIS 前端框架 **OpenLayers** + **React / TypeScript / Vite** + **Capacitor Android** 构建。手机端（竖屏底部抽屉）与平板 / iPad / 桌面端（左侧固定工作台）双布局自适应。

## 核心功能

- **多源底图与离线瓦片下载**
  - 开箱内置免 Key 底图：Esri 卫星影像、Carto 矢量、OSM 街道、Esri 地名注记。
  - 内置天地图 WMTS 模板（影像 `img_w`、矢量 `vec_w`、影像/矢量中文注记 `cia_w`/`cva_w`），填入自己的天地图 Token 即用。
  - 支持添加任意自定义 XYZ / OGC WMTS 图层（含 `GetCapabilities` XML 自动解析与 `WGS84`/`GCJ02` 基准选择）。
  - 支持**地图拉框**或**沿当前行程外扩缓冲（0.5–5 km）**一键下载离线瓦片包：实时预估瓦片数与体积（≥500 MB 预警）、4 路并发限速、暂停/断点续传、单包删除释放空间。
  - 顶部一键切换 **混合（优先离线）/ 纯离线 / 纯在线** 模式。
- **轻流量 POI 搜索与永久落图高亮**
  - 对接高德 Web 服务 API（用户在“设置”页自行填写 Key，代码零硬编码），搜索返回轻流量 JSON 并一键永久保存在本地。
  - 已保存目标点在地图上常驻高亮（行程序号 + 名称气泡，未打卡亮橙色、已打卡翡翠绿），后续完全离线可见。
  - 支持**长按地图空白处**（桌面右键）手动扎针补点；在线且有高德 Key 时自动反查地名地址。
- **多点顺路排序与纯应用内路线规划**
  - 支持拖拽/上移下移调序，或一键**“顺路优化”**（固定起点 + 最近邻 + 2-opt）。
  - 调用高德步行/骑行/驾车路径规划 API，**不跳第三方、无语音**，在地图自绘路线并展示总里程、预计耗时及各段转向文字指引，同时自动缓存至本地供断网 GPS 跟随。
- **到点打卡笔记与导出 ArcGIS**
  - 点击地图点位即可打卡记录时间、填写现场笔记、拍照/选图附件。
  - 一键导出标准 **WGS-84 (`EPSG:4326`)** 文件至用户选定目录（默认应用目录 / 公共 `Documents/MapSnapPLUS` / 自定义文件夹），支持：
    - **Shapefile (`.zip`)**：含 `pois.{shp,shx,dbf,prj,cpg}` 及可选 `routes.*`，`UTF-8` `.cpg` + 标准 `GCS_WGS_1984` `.prj`，拖入 ArcGIS Pro 零乱码、零坐标系告警。
    - **GeoJSON (`.geojson`)**、**KML (`.kml`)**、**CSV (`.csv`, UTF-8 BOM)**。

## 坐标系（CRS）说明

- 应用内部数据库与所有导出文件统一使用 **WGS-84 (`EPSG:4326`)**，同时保留 `rawGcj02` 源坐标备查。
- 与高德 API 通信时，边界层自动执行 `WGS-84 ↔ GCJ-02` 精确双向纠偏（往返误差 `< 0.1 m`）。

## 本地开发与测试

> Windows PowerShell 若禁止 `npm.ps1`，请将下面命令中的 `npm`/`npx` 替换为 `npm.cmd`/`npx.cmd`。

```bash
npm install
npm run dev        # 启动本地调试服务（浏览器即可体验全部核心功能）
npm run typecheck  # TypeScript 严格类型检查
npm run test:run   # 运行 Vitest 单元测试
npm run build      # 生成生产静态资源到 dist/
```

## 申请并填入 API Key

1. **高德 Web 服务 Key**：前往高德开放平台控制台 → 应用管理 → 添加 Key → 服务平台选择 **「Web服务」**，复制 Key 填入应用「设置 → 高德 Web 服务 API Key」并点击“测试高德 Key”。
2. **天地图 Token（可选）**：前往国家地理信息公共服务平台申请浏览器端/服务端 Token，填入「设置 → 天地图 Token」，即可在「图层」中启用天地图影像/矢量及中文注记。

## 打包 Android APK

### 方式一：GitHub Actions 云端自动构建（无需本机装 Android Studio）
将本仓库推送至 GitHub 后，`.github/workflows/android-apk.yml` 会自动运行类型检查、单测、Web 构建、`cap sync android` 并执行 `./gradlew assembleDebug`，完成后在 Actions 页面的 **Artifacts** 中下载 `MapSnapPLUS-debug-apk`。

### 方式二：本机 Android Studio 构建
```bash
npm run build
npx cap sync android
npx cap open android
```
在 Android Studio 中点击 `Build → Build Bundle(s) / APK(s) → Build APK(s)` 即可导出安装包。未来具备 Mac 环境时，可执行 `npx cap add ios` 复用全部代码打包 iPadOS 版本。
