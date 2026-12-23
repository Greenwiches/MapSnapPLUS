<div align="center">

<img src="public/app-icon.png" alt="MapSnapPLUS App Icon" width="96" />

# MapSnapPLUS

**离线 / 在线双模出行地图 · 复古博物图志美学 × 专业 GIS 数据流**

> **v5.0 现已发布**：极简清爽中文 UI · 钴蓝/天青蓝高对比轨迹配色 · 导航与大图详情融合卡片（可下拉收起/拉出看多方案与精简路线） · 长按拖动排序与大号停留时间调节 · 双指捏合/旋转手绘与遥感配准（原图无压缩，可选复制或仅存坐标） · 6 色小人位置图标 · 圆形橡皮擦一键清除路线与标记。前往 [**Releases**](https://github.com/Greenwiches/MapSnapPLUS/releases/latest) 直接下载最新 Android APK。

基于 **OpenLayers 10** + **React 19** + **TypeScript** + **Capacitor Android** 构建的全屏地图应用。  
为日常出行、城市漫游与野外踏勘提供**永久收藏 POI、同屏多方案导航与步骤详情、园区 AOI 与出入口联动、终身防重复离线地图、自定义影像地理配准、以及与 ArcGIS Pro 无缝对接的 WGS-84 双向导出**。

[![React](https://img.shields.io/badge/React-19-1e5641?style=flat-square&logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-7-1e5641?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![OpenLayers](https://img.shields.io/badge/OpenLayers-10-b88028?style=flat-square)](https://openlayers.org/)
[![Capacitor](https://img.shields.io/badge/Capacitor-9_Android-d95d39?style=flat-square&logo=capacitor&logoColor=white)](https://capacitorjs.com/)
[![Release](https://img.shields.io/github/v/release/Greenwiches/MapSnapPLUS?style=flat-square&color=163C63&label=Release)](https://github.com/Greenwiches/MapSnapPLUS/releases/latest)
[![Vitest](https://img.shields.io/badge/Tests-62_passed-2a7b5c?style=flat-square&logo=vitest&logoColor=white)](./src)
[![Android APK](https://img.shields.io/github/actions/workflow/status/Greenwiches/MapSnapPLUS/android-apk.yml?label=Android%20APK&style=flat-square&logo=android&logoColor=white)](./.github/workflows/android-apk.yml)

<br />

<img src="docs/images/01-hero-multi-route.jpg" alt="MapSnapPLUS 桌面全屏主视图：3 条路线同屏对比与复古 Field Atlas 美术风格" width="100%" />

</div>

---

## 设计美学 · Field Atlas

MapSnapPLUS 将**复古博物图志（Field Atlas）的纸感配色与衬线排版**，与**苹果式圆润扁平控件与清晰现代中文文案**结合，打造出一张既耐看又顺手的随身地图。

| 视觉令牌 | 色值 | 用途 |
| :--- | :---: | :--- |
| 暖羊皮纸 `--atlas-paper` | `#f6f2e9` | 悬浮面板、详情卡与地图描边底色 |
| 亚麻槽 `--atlas-cream` | `#eae3d2` | 分段控件底槽、输入框与信息卡片 |
| 松石深绿 `--atlas-pine` | `#1e5641` | 主选导航路线、主操作按钮与激活态 |
| 朱砂红 `--atlas-cinnabar` | `#d95d39` | 行程站点徽章、「收藏」与「开始导航」强调色 |
| 复古黄铜 `--atlas-ochre` | `#b88028` | 四角测绘图廓准星、出入口门牌与离线框选 |
| 翡翠绿 `--atlas-jade` | `#2a7b5c` | 已打卡站点印记与实时导航状态 |

---

## 界面画廊

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/images/02-route-detail-steps.jpg" alt="多方案路线详情与具体路线步骤" />
      <br />
      <sub><b>多方案对比与路线步骤详情</b> — 点击地图路线即展开，含途经道路摘要、起终点标记与分步导航</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/images/03-trip-panel-steps.jpg" alt="行程面板与默认展开的路线步骤" />
      <br />
      <sub><b>行程工作台</b> — 支持多行程切换、顺路重排、起点选择与默认展开的具体路线步骤</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/images/04-poi-detail.jpg" alt="POI 详情卡与 AOI 区域边界高亮" />
      <br />
      <sub><b>POI 详情与 AOI 边界</b> — 自动识别并高亮主体区域边界（如博物馆/高校），一键查看全貌</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/images/05-offline-storage.jpg" alt="终身离线地图框选下载面板" />
      <br />
      <sub><b>终身离线地图下载</b> — 支持地图拉框 / 按行程生成、覆盖预检与防重复下载</sub>
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <img src="docs/images/07-layer-georef.jpg" alt="图层面板：手绘地图与遥感影像手动地理配准" width="82%" />
      <br />
      <sub><b>手绘地图 / 遥感影像 / COG 导入与地理配准（v4.0）</b> — 支持本地图片与网络影像，无坐标文件时拖动/缩放/旋转对齐并自动生成 World File 与 .prj</sub>
    </td>
  </tr>
</table>

<p align="center">
  <img src="docs/images/06-mobile-view.jpg" alt="MapSnapPLUS 手机竖屏 390x844 界面" width="320" />
  <br />
  <sub><b>手机竖屏适配（Android / 移动端）</b> — 顶部圆润搜索舱、缩放层级仪器柱、比例尺与底部胶囊 Dock 清晰无遮挡</sub>
</p>

---

## 核心特性

### 1. 全屏地图优先与永久 POI 智能显隐（LOD）
- **无常驻侧栏**：100% 全屏地图画布，通过底部圆润 Dock 按需呼出 `行程 / 图层 / 离线 / 导出 / 设置`。
- **随缩放自动浮现**：`Z < 11` 保持视野干净；`Z11–Z12` 显示精巧圆点；放大至阈值（默认 **`Z13+`**，可在设置调节）自动浮现编号徽章与名称。
- **搜索去重与统一收藏**：结合 `amapId`、150 m 同名归一化、35 m 包含关系全链路去重；已收藏地点在搜索下拉直接显示绿色 **「✓ 已收藏」**，未收藏项统一使用醒目 **「★ 收藏」** 按钮，避免出现重复点位。
- **位置授权引导与两阶段降级定位**：首次打开弹出清晰的位置权限引导弹窗（支持「允许并获取位置 / 暂不开启」），授权后先高精度定位再自动降级粗定位，并节流持久化保存最近一次真实位置；下次打开无需重开手机位置服务即可显示「上次保存位置」并用于规划起点与测距。
- **搜索结果与 AOI 持久化保留**：点击空白或关闭卡片后，已搜索的 POI 标记与命中的 AOI 轮廓继续保留在地图上，方便多点对照（左上角提供一键「清除搜索与范围」）；标注移除冗长的 `（未收藏）` 文字，直接靠颜色区分已收藏点与临时搜索点，并将白色描边收细更通透。
- **全部卡片支持下拉折叠成小尾巴**：POI 详情卡、路线规划/详情卡、实时导航面板与底部工作台抽屉均支持按住往下拉折叠为底部单行小尾巴，随时拉回或点击展开，看地图不被卡片挡住。

### 2. 点击 POI 联动展示「精准其他门 / 出入口」与「橙色无字 AOI」
- 无论是已收藏地点还是搜索预览点，点击即可弹出统一详情卡（支持高德详情、电话、营业时间、评分、WGS-84 坐标复制、备注与现场拍照）。
- **严格精准出入口过滤**：点击园区/校园内某一点（例如「广州大学生活区」），自动提取主体名称，通过高德父子 POI Detail 与限定出入口类型码的周边检索聚合其他门；内置**黑/白名单正则与主体前缀校验**，拦截门诊部、门前停车场、分院医院等无关误配。
- **免梯子 4 级 AOI 边界**：依次尝试 **高德 `shape` 轮廓 → 高德行政区边界 → OSM Nominatim / Overpass（4.5s 快速超时并严格名称校验）→ 高德父子设施外扩凸包兜底**，杜绝「搜星海音乐厅错配二沙岛」。AOI 统一采用**透底橙色掩膜与 `#ea6a24` 外轮廓线（无冗杂文字标注）**，结果缓存在本地 IndexedDB。

### 3. 同屏多路线对比、具体步骤详情与应用内导航
- **多方案同时上屏**：支持 **驾车 / 公交地铁 / 步行 / 骑行**。驾车 2–18 站统一通过 `strategy=10` 多路径策略并在不足 2 条时并发补查最短/躲避拥堵路线，经距离、耗时与中点去重保留最多 3 条真实不同方案；公交地铁同步解析换乘站数与进出站口信息。
- **点击路线即看步骤**：路线主选（松石深绿）与备选（暖灰绿）同屏错位排布，自动避让放置悬浮胶囊标签。点击地图路线或胶囊即可打开详情卡，**「行程」面板与详情卡均默认直接展开具体路线步骤**（含途经主要道路摘要、起终点标记、道路标签、里程、单步耗时，点击步骤自动飞往对应路口）。
- **可编辑起终点**：规划起点默认取当前行程中的**上一站**（其次当前/上次保存位置）；支持随时修改起点/终点与一键互换，提供「当前/上次位置 / 上一站 / 地图选点 / 在线搜索 / 已收藏地点」五种选点方式。
- **应用内实时导航 HUD**：持续 GPS 跟随、屏幕常亮（Wake Lock）、顶部转向指引、**偏航 > 50 m 一键重算**、**抵达 80 m 自动提醒打卡**、ETA 计算与室内「模拟行进」。

### 4. 终身离线地图与天地图兼容优化
- **双层存储隔离（清理缓存不误删）**：
  - **永久离线地图**：Dexie `pinned = 1` / Android 原生 `offline_tiles/` 目录，并主动请求 `navigator.storage.persist()`；
  - **临时浏览缓存**：Dexie `pinned = 0` / Android 原生 `browse_cache/` 目录；点击「清浏览缓存」**仅删除临时缓存，100% 保护永久离线地图**。
- **跨区域防重复下载**：下载前通过 `analyzeRegionCoverage` 预检已永久下载张数；重叠区域自动跳过网络请求，若临时缓存命中有效图片则 0 流量直接晋升为永久离线瓦片。
- **图片有效性校验与 Overzoom**：严格校验 `content-type: image/*` 与最小字节数，防止网关错误页污染缓存；放大超出已下载层级时自动从上级缓存瓦片平滑裁剪顶替（Overzoom）。
- **天地图加载修复**：避开天地图无 CORS 头导致的拦截（禁用 `crossOrigin='anonymous'`），Android 原生端通过 `CapacitorHttp` 携带标准 Chrome UA / Referer 并支持异常回退；设置页提供 **「测天地图」** 按钮（提醒使用 **「浏览器端」Token**）。
- **合规保护与便携分享**：对 OSM / Esri 批量下载提供 `≤ Z15` 与 `≤ 400 张` 合规提醒；支持将离线区域打包为 `.zip` 导入导出。

### 5. 手绘地图 / 遥感影像导入与交互式地理配准（v4.0 新增）
- 在 **「图层」** 面板支持导入 **本地图片（PNG/JPG/WebP + 可选 World File）**、**本地 GeoTIFF (`.tif/.tiff`)** 以及 **网络图片 / COG GeoTIFF URL**（内置异步分包 `geotiff` 解码，不拖慢首屏）。
- **无坐标文件？直接手动地理配准**：在底图上直接**拖动图片位置、缩放尺寸、旋转角度、调整透明度**实时对齐；确认后自动保存至本地，并在同目录/下载生成标准的同名 **ESRI World File (`.pgw` / `.jgw` / `.tfw` / `.wld`)** 与 **WGS-84 `.prj`** 文件，可直接拖入 ArcGIS Pro / QGIS。

### 6. GitHub Release 自动检查更新与覆盖安装（v4.0 新增）
- 启动时静默检查 GitHub Releases 最新版本（设置页亦可随时手动点 **「检查更新」**）；发现新版本时弹窗展示更新日志并直链下载 APK。
- 覆盖安装**不会丢失**本地收藏 POI、行程、离线地图与自定义配准图层（注：使用与旧包相同签名的 APK 可直接无缝覆盖）。

### 7. 严谨 GIS 坐标系与 ArcGIS 双向数据流
- **统一内部基准**：全应用存储与导出严格统一为 **`WGS-84 (EPSG:4326)`**；仅在高德 API 交互边界与 GCJ-02 底图渲染时做双向纠偏（`WGS-84 ↔ GCJ-02`）。
- **导出至 ArcGIS**：
  - **Shapefile (`.zip`)**：含 `.shp` / `.shx` / `.dbf` / **`.prj` (WGS-84)** / **`.cpg` (UTF-8)**，拖入 ArcGIS Pro 零乱码；
  - **GeoJSON (`.geojson`)**（RFC 7946）、**KML (`.kml`)**（Google Earth / ArcGIS Online）、**CSV (`.csv`)**（UTF-8 BOM，含 WGS-84 与原始 GCJ-02 双坐标）。
- **反向导入与全量备份**：支持导入 GeoJSON / KML / CSV（可选 GCJ-02 自动纠偏，支持 `MultiPoint`）；支持导出/恢复全量 `.mapsnap.zip`（含行程、POI、缓存路线、自定义图层与现场照片，默认脱敏 API Key）。

---

## 系统架构与数据流

```mermaid
flowchart LR
    subgraph UI["React 19 + Field Atlas UI"]
        S["搜索栏 / 行程 / 图层 / 离线 / 导出 / 设置"]
        D["POI 详情卡 & 路线规划/详情卡"]
        H["应用内导航 HUD"]
    end

    subgraph MAP["OpenLayers 10 渲染引擎"]
        T["XYZ / WMTS 底图与注记层\n(自动 Overzoom / 无 CORS 回退)"]
        V["矢量层\nAOI 多边形 · 门牌 · 多方案路线 · POI LOD"]
    end

    subgraph GEO["GIS 服务与纠偏层"]
        C["WGS-84 ↔ GCJ-02 纠偏"]
        A["高德 API\n(联想/详情/父子门/多策略路径)"]
        O["OSM Nominatim / Overpass\n(AOI 边界查询)"]
        E["ArcGIS 双向导入导出\n(SHP / GeoJSON / KML / CSV)"]
    end

    subgraph STORE["本地持久化层 (IndexedDB / Android Filesystem)"]
        DB["Dexie v2 元数据\n行程 · POI · 路线 · AOI 缓存"]
        PERM["永久离线区\npinned=1 / offline_tiles/"]
        CACHE["临时浏览缓存\npinned=0 / browse_cache/"]
    end

    UI --> MAP
    UI --> GEO
    A --> C
    C --> V
    O --> DB
    O --> V
    E --> DB
    T --> PERM
    T --> CACHE
    PERM -. "清缓存 100% 保护" .- CACHE
    D --> DB
```

---

## 目录结构

```text
VII.MapSnapPLUS/
├── .github/workflows/android-apk.yml   # GitHub Actions 云端自动构建 Android APK
├── android/                            # Capacitor 9 原生 Android 工程
├── docs/images/                        # README 纯净实拍界面截图
├── src/
│   ├── components/                     # 全部 UI 组件（行程、搜索、详情、路线、图层、离线、导出、设置等）
│   ├── geo/                            # CRS 纠偏、距离、LOD、去重与门名解析、路线标签避让、导入导出器
│   │   └── __tests__/                  # Geo / 导入导出 / v2 & v3 核心单测
│   ├── map/MapController.ts            # OpenLayers 10 地图控制器与交互命中管理
│   ├── services/                       # 高德 API、WMTS/天地图拉取校验、POI 门与 AOI 增强、演示数据
│   ├── storage/                        # Dexie v2 数据库、双层 blobAdapter、防重下载器与全量备份
│   ├── store/useAppStore.ts            # Zustand 全局状态管理
│   └── types/models.ts                 # TypeScript 领域模型定义
└── package.json
```

---

## 快速开始

### 1. 安装与本地运行

> Windows PowerShell 5.1 若限制执行 `npm.ps1`，请改用 `npm.cmd` / `npx.cmd`。

```bash
git clone https://github.com/Greenwiches/MapSnapPLUS.git
cd MapSnapPLUS
npm install

npm run dev        # 启动开发服务器
npm run typecheck  # TypeScript 严格类型检查
npm run test:run   # 运行全部 Vitest 单元测试（13 个测试文件 / 62 条用例）
npm run build      # 生产构建（已配置按需懒加载与分包）
```

### 2. 配置在线 API 密钥（可选，仅本地保存）

未填写任何 Key 时，应用会自动使用免 Key 的 **Esri 卫星影像**，并可通过「行程 → 载入广州示例与 3 条演示路线」体验完整交互；填入密钥后解锁全部在线能力（所有密钥仅保存在本机浏览器/设备，绝不上传至任何第三方服务器）：

1. **天地图 Token**（解锁中文卫星影像与中文地名注记，**推荐**）
   - 在 [国家地理信息公共服务平台](https://console.tianditu.gov.cn/) 申请密钥，**⚠️ 控制台「应用类型」务必选择「浏览器端」**（选错「服务端」等类型会导致瓦片请求全部失败，这是最常见的配置错误）。
   - 在应用内 **「设置」** 填入后点击 **「测天地图」** 验证，成功即自动启用中文影像与注记。
2. **高德开放平台 Web 服务 Key**（解锁搜索联想、周边搜索、多路线规划、父子门出入口查询）
   - 在高德开放平台申请 **「Web服务」** 类型 Key，在 **「设置」** 填入并点击 **「测高德 Key」** 验证。

### 3. 下载与打包 Android APK

- **方式一：直接下载 Release 安装包（最省心）**
  - 前往 [**GitHub Releases**](https://github.com/Greenwiches/MapSnapPLUS/releases/latest) 直接下载最新版 `MapSnapPLUS-v*-android.apk`（应用内「设置 → 检查更新」亦会自动检测新版本）。
- **方式二：GitHub Actions 云端自动构建**
  - 本仓库内置 `.github/workflows/android-apk.yml`，每次推送到 `main` 自动构建测试包，推送 `v*` 标签时自动发布至 Release。
- **方式三：本地构建**
  ```bash
  npm run build
  npx cap sync android
  cd android && ./gradlew assembleDebug
  # Windows: cd android; .\gradlew.bat assembleDebug
  ```
  产物位于 `android/app/build/outputs/apk/debug/app-debug.apk`。

---

## 说明与致谢

- 地图渲染与空间计算基于 [OpenLayers](https://openlayers.org/)、[proj4js](https://github.com/proj4js/proj4js)、[Dexie.js](https://dexie.org/)、[JSZip](https://stuk.github.io/jszip/) 与 [Capacitor](https://capacitorjs.com/)。
- 内置底图与数据服务分别来源于天地图、Esri World Imagery、OpenStreetMap / CARTO、Nominatim / Overpass 与高德开放平台；批量离线下载请遵守对应图源服务条款（应用已对 OSM / Esri 默认开启合规上限提醒）。
