# MapSnapPLUS v1.0 实施计划

## 阶段概览
1. **Git 初始化与脚手架**：初始化仓库、写入设计规范与计划、搭建 Vite + React + TS + Tailwind v4 + Vitest。
2. **共享模型与 `src/geo/` 算法层（TDD）**：CRS 双向纠偏、距离方位角、TSP 顺路优化、瓦片网格与体积估算、GeoJSON/Shapefile/KML/CSV 导出器。
3. **本地存储与离线下载器（`src/storage/`）**：Dexie 数据库、3 档可选目录存储适配器（Web / Capacitor Android）、并发限速断点续传下载器。
4. **外部服务与示例包（`src/services/`）**：高德 POI/路径规划/逆地理（自动纠偏）、WMTS Capabilities 解析与瓦片 URL 构建、广州示例行程包。
5. **OpenLayers 地图控制器与 Zustand 状态层**：离线优先 `tileLoadFunction`、POI 双态高亮、串行虚线与路线折线、GPS 蓝点、长按扎针与拉框交互。
6. **响应式 UI 工作台与弹窗**：顶部搜索与模式胶囊、浮动工具组、行程/路线抽屉、POI 打卡详情卡、手动扎针弹窗、图层面板、离线下载面板、导出弹窗、设置弹窗。
7. **Capacitor Android 与 CI**：配置 `capacitor.config.ts`、生成 Android 工程并补权限、配置 GitHub Actions 自动构建 APK、编写中文 `README.md`。
8. **综合验收**：`tsc --noEmit` + `vitest` + `vite build` + `cap sync android` + 真实浏览器桌面/手机双端端到端实测。
