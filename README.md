# MapSnapPLUS v2.0

面向日常出行与野外踏勘的**全屏离线/在线双模地图应用**，基于开源 GIS 前端框架 **OpenLayers** + **React / TypeScript / Vite** + **Capacitor Android** 构建。

## v2.0 核心特性

- **100% 全屏地图优先 + 永久 POI 放大浮现（LOD）**
  - 取消常驻侧栏，桌面/平板/手机均为全屏地图画布；通过底部轻悬浮 Dock 按需呼出 `收藏 / 图层 / 离线 / 导出 / 设置` 面板。
  - **永久收藏点随缩放动态显隐**：`Z < 11` 隐藏保持地图清爽；`Z11–Z12` 显示精巧圆点；放大至设定阈值（默认 **`Z13+`**，可在设置调节）自动高亮浮现完整徽章与中文名称；选中点/导航目标点全缩放常显。
- **中文注记方案 A + 专业 GIS 控件**
  - 默认优先 **天地图影像 + 天地图中文注记 (WGS-84)**；未填 Token 时自动降级至免 Key Esri 影像，填入 Token 即自动切换。
  - 补齐 **OpenLayers 原生比例尺 (`ScaleLine`)**、缩放 `+`/`-` 与当前 `Z` 层级徽章、动态指北针（旋转后出现，一键复位正北）、长按显示 WGS-84 / GCJ-02 双坐标并支持复制与“到这去”。
  - **离线 Overzoom**：放大超出已下载层级时自动从上级缓存瓦片平滑裁剪顶替，告别灰色网格。
  - **合规保护与便携归档**：对 OSM/Esri 批量下载加 ≤ Z15 且 ≤ 400 张上限提醒；支持离线瓦片包 `.zip` 导入导出。
- **搜得到、找得快、断网也能搜**
  - 输入时置顶匹配本地永久收藏点（**仅离线模式 100% 可用**）。
  - 在线支持高德 **输入联想 (`inputtips`)**、最近搜索历史、周边快捷分类（美食 / 停车 / 地铁站 / 卫生间），以及 `extensions=all` 详情（电话、营业时间、评分、实景图）。
- **单点“到这去” + 公交地铁 + 应用内实时导航 HUD（无语音、不跳第三方）**
  - 支持 **驾车 / 公交地铁 / 步行 / 骑行** 4 种出行方式及多方案对比（驾车多途经点单次请求降低 QPS）。
  - 实时导航模式：持续 GPS 跟随、屏幕常亮（Wake Lock）、顶部转向指引条、**偏航 > 50 m 一键重算**、**抵达 80 m 自动弹窗打卡**、剩余距离/时间/ETA，以及便于室内预览的“模拟行进”。
  - **缓存路线过期检测**：点位增删或调序后旧路线变灰虚线并提示重算。
- **安全与双向 GIS 数据流**
  - 删除行程/离线包/清空缓存带确认弹窗，删除单个 POI 支持 **4 秒撤销**。
  - Android 照片仅存 Filesystem（去重消除双倍占用）。
  - **导出 ArcGIS**：标准 **WGS-84 (`EPSG:4326`)** 的 **Shapefile (`.zip`, 含 `.prj` + `UTF-8 .cpg`)**、GeoJSON、KML、UTF-8 BOM CSV。
  - **反向导入**：支持 GeoJSON / KML / CSV 导入并自动拦截非 WGS-84 投影坐标，可选 GCJ-02 自动纠偏。
  - **全量备份与恢复**：打包行程、POI、缓存路线、图层与现场照片为 `.mapsnap.zip`（默认脱敏 API Key）。
- **行程时间轴与分享卡片**
  - 设定出发时间与每站停留/闭馆时间，自动计算各站抵达时间并在可能赶不上闭馆时预警。
  - 一键生成包含地图画面/轨迹、统计与时间轴的竖版 PNG 分享海报。

## 本地开发与测试

> Windows PowerShell 5.1 若禁止 `npm.ps1`，请使用 `npm.cmd` / `npx.cmd`。

```bash
npm install
npm run dev        # 启动本地开发调试
npm run typecheck  # TypeScript 严格类型检查
npm run test:run   # 运行 Vitest 单元测试
npm run build      # 构建生产包（已启用按需懒加载与 vendor 分包）
```

## 打包 Android APK

1. **GitHub Actions 云端自动构建（推荐，免本机 JDK/Android Studio）**：推送至 GitHub 后由 `.github/workflows/android-apk.yml` 自动打包并上传 `MapSnapPLUS-debug-apk`。
2. **本机 Android Studio**：运行 `npm run build && npx cap sync android && npx cap open android`。
