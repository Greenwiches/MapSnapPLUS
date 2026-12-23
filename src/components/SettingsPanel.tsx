import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Eye, FolderOpen, HelpCircle, KeyRound, Layers, Loader2, LocateFixed, RefreshCw, ShieldCheck, Sparkles, Trash2, UserRound } from 'lucide-react';
import { APP_VERSION, GITHUB_RELEASES_URL } from '../config/version';
import { formatBytes } from '../geo/tileMath';
import { testAmapKey } from '../services/amap';
import { testTiandituToken } from '../services/wmts';
import {
  clearBrowseTileCache,
  getStorageDisplayLabel,
  getStorageSummary,
  isWebDirectoryPickerSupported,
  pickCustomDirectory,
} from '../storage/blobAdapter';
import { useAppStore } from '../store/useAppStore';
import type { StorageLocationMode } from '../types/models';

export default function SettingsPanel() {
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const activateTiandituDefault = useAppStore((s) => s.activateTiandituDefault);
  const clearSavedLocation = useAppStore((s) => s.clearSavedLocation);
  const checkAppUpdate = useAppStore((s) => s.checkAppUpdate);
  const checkingUpdate = useAppStore((s) => s.checkingUpdate);
  const loadDemoTripData = useAppStore((s) => s.loadDemoTripData);
  const clearDemoPois = useAppStore((s) => s.clearDemoPois);
  const openConfirm = useAppStore((s) => s.openConfirm);
  const showToast = useAppStore((s) => s.showToast);

  const [amapKey, setAmapKey] = useState(settings.amapWebKey);
  const [tdtToken, setTdtToken] = useState(settings.tiandituToken);
  const [customSubPath, setCustomSubPath] = useState(settings.customStoragePath);
  const [testingAmap, setTestingAmap] = useState(false);
  const [testingTdt, setTestingTdt] = useState(false);
  const [showTips, setShowTips] = useState(false);
  const [storageInfo, setStorageInfo] = useState<{
    permanentTileCount: number;
    permanentTileBytes: number;
    cacheTileCount: number;
    cacheTileBytes: number;
    tileCount: number;
    tileBytes: number;
    photoCount: number;
    photoBytes: number;
  } | null>(null);

  useEffect(() => {
    void getStorageSummary(settings).then(setStorageInfo);
  }, [settings.storageLocationMode, settings.customStoragePath]);

  const handleSaveKeys = async () => {
    const cleanTdt = tdtToken.trim();
    const prevTdt = settings.tiandituToken.trim();
    await updateSettings({
      amapWebKey: amapKey.trim(),
      tiandituToken: cleanTdt,
    });
    if (cleanTdt && !prevTdt) {
      await activateTiandituDefault();
    } else {
      showToast('API Key / Token 已保存至本地', 'success');
    }
  };

  const handleTestAmap = async () => {
    setTestingAmap(true);
    try {
      const msg = await testAmapKey(amapKey);
      await updateSettings({ amapWebKey: amapKey.trim() });
      showToast(msg, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '测试失败', 'error');
    } finally {
      setTestingAmap(false);
    }
  };

  const handleTestTdt = async () => {
    setTestingTdt(true);
    try {
      const clean = tdtToken.trim();
      const res = await testTiandituToken(clean);
      if (res.ok) {
        await updateSettings({ tiandituToken: clean });
        showToast(res.message, 'success');
      } else {
        showToast(res.message, 'error');
      }
    } finally {
      setTestingTdt(false);
    }
  };

  const handlePickMode = async (mode: StorageLocationMode) => {
    if (mode === 'custom_dir' && !Capacitor.isNativePlatform()) {
      try {
        const picked = await pickCustomDirectory();
        if (picked) {
          await updateSettings({
            storageLocationMode: 'custom_dir',
            customStoragePath: picked.label,
          });
          setCustomSubPath(picked.label);
          showToast(`已授权本地目录：${picked.label}`, 'success');
        }
      } catch (err) {
        if ((err as { name?: string })?.name !== 'AbortError') {
          showToast(err instanceof Error ? err.message : '选择目录失败', 'error');
        }
      }
      return;
    }
    await updateSettings({ storageLocationMode: mode });
    showToast('存储位置设置已更新', 'success');
  };

  const handleClearCache = () => {
    openConfirm({
      title: '清理临时浏览缓存？',
      description:
        '仅清理日常浏览产生的临时瓦片缓存。你手动下载的“永久离线地图”、收藏地点和现场照片均终身保留，不会被删除。',
      confirmLabel: '清理临时缓存',
      danger: false,
      onConfirm: async () => {
        await clearBrowseTileCache(settings);
        setStorageInfo(await getStorageSummary(settings));
        showToast('已清理临时浏览缓存（永久离线地图已完整保留）', 'success');
      },
    });
  };

  return (
    <div className="h-full overflow-y-auto thin-scroll px-4 py-3.5 space-y-5 bg-[#f6f2e9]">
      {/* 永久 POI 放大浮现阈值 */}
      <section className="space-y-2.5 rounded-[22px] bg-[#eae3d2]/85 p-3.5">
        <div className="flex items-center gap-1.5 text-xs font-bold text-[#1c2420]">
          <Eye className="w-4 h-4 text-[#1e5641]" />
          <span>永久收藏点浮现级别（LOD）</span>
        </div>
        <p className="text-[11px] text-[#5f6862] leading-relaxed">
          地图缩小保持干净，放大至{' '}
          <b className="font-instrument text-[#1e5641]">Z{settings.poiRevealZoom}+</b>{' '}
          时自动高亮浮现收藏点名称与徽章。
        </p>
        <input
          type="range"
          min={10}
          max={17}
          step={1}
          value={settings.poiRevealZoom}
          onChange={(e) => void updateSettings({ poiRevealZoom: Number(e.target.value) })}
          className="w-full accent-[#1e5641]"
        />
        <div className="flex justify-between text-[10px] font-instrument text-[#5f6862]">
          <span>Z10 城市远景</span>
          <span>Z13 推荐</span>
          <span>Z17 街区近景</span>
        </div>
      </section>

      {/* API 密钥 */}
      <section className="space-y-2.5">
        <div className="flex items-center gap-1.5 text-xs font-bold text-[#1c2420]">
          <KeyRound className="w-4 h-4 text-[#b88028]" />
          <span>在线服务密钥（仅本地保存）</span>
        </div>

        <div className="space-y-1">
          <label className="text-[11px] font-medium text-[#5f6862]">
            高德 Web 服务 API Key（联想搜索、周边、公交/驾车规划）
          </label>
          <input
            type="password"
            value={amapKey}
            onChange={(e) => setAmapKey(e.target.value)}
            placeholder="粘贴高德开放平台「Web服务」Key"
            className="w-full text-xs font-instrument text-[#1c2420] placeholder:text-[#8c928c] bg-[#eae3d2]/60 border border-[#1c2420]/10 rounded-2xl px-3.5 py-2.5 outline-none focus:border-[#1e5641]"
          />
        </div>

        <div className="space-y-1">
          <label className="text-[11px] font-medium text-[#5f6862]">
            天地图 Token（<b className="text-[#b43c2a]">重要：控制台应用类型必须选「浏览器端」</b>，否则无法加载地图）
          </label>
          <input
            type="password"
            value={tdtToken}
            onChange={(e) => setTdtToken(e.target.value)}
            placeholder="粘贴天地图「浏览器端」Token"
            className="w-full text-xs font-instrument text-[#1c2420] placeholder:text-[#8c928c] bg-[#eae3d2]/60 border border-[#1c2420]/10 rounded-2xl px-3.5 py-2.5 outline-none focus:border-[#1e5641]"
          />
          <p className="text-[10px] text-[#6d460d] bg-[#b88028]/12 rounded-xl px-2.5 py-1.5 leading-relaxed">
            常见避坑：若填入 Token 后地图空白，请检查天地图开放平台 → 我的应用 → 类型是否误选为「服务端」，改为「浏览器端」即可。
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => void handleSaveKeys()}
            className="atlas-press py-2.5 rounded-full bg-[#1c2420] hover:bg-[#2c3832] text-[#f6f2e9] text-xs font-semibold"
          >
            保存密钥
          </button>
          <button
            type="button"
            disabled={testingAmap || !amapKey.trim()}
            onClick={() => void handleTestAmap()}
            className="atlas-press px-2 py-2.5 rounded-full bg-[#eae3d2] hover:bg-[#e0d7c3] text-[11px] font-semibold text-[#1c2420] disabled:opacity-45 inline-flex items-center justify-center gap-1"
          >
            {testingAmap && <Loader2 className="w-3 h-3 animate-spin" />}
            测高德 Key
          </button>
          <button
            type="button"
            disabled={testingTdt || !tdtToken.trim()}
            onClick={() => void handleTestTdt()}
            className="atlas-press px-2 py-2.5 rounded-full bg-[#eae3d2] hover:bg-[#e0d7c3] text-[11px] font-semibold text-[#1c2420] disabled:opacity-45 inline-flex items-center justify-center gap-1"
          >
            {testingTdt && <Loader2 className="w-3 h-3 animate-spin" />}
            测天地图
          </button>
        </div>
      </section>

      {/* 上次保存的位置 */}
      {settings.lastKnownLocation && (
        <section className="space-y-2 rounded-2xl bg-[#eae3d2]/75 px-3.5 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#1c2420]">
              <LocateFixed className="w-3.5 h-3.5 text-[#1e5641]" />
              <span>已保存上次位置</span>
            </div>
            <button
              type="button"
              onClick={() => void clearSavedLocation()}
              className="text-[10.5px] font-semibold text-[#b43c2a] hover:underline"
            >
              清除记录
            </button>
          </div>
          <p className="text-[11px] font-instrument text-[#5f6862]">
            {settings.lastKnownLocation.latWgs84.toFixed(5)}°N,{' '}
            {settings.lastKnownLocation.lonWgs84.toFixed(5)}°E ·{' '}
            {new Date(settings.lastKnownLocation.timestamp).toLocaleString('zh-CN')}
          </p>
        </section>
      )}

      {/* 文件存放位置选择 */}
      <section className="space-y-2.5 pt-4 border-t border-[#1c2420]/10">
        <div className="flex items-center gap-1.5 text-xs font-bold text-[#1c2420]">
          <FolderOpen className="w-4 h-4 text-[#d95d39]" />
          <span>离线瓦片与导出文件存放位置</span>
        </div>

        <div className="space-y-1.5">
          {[
            {
              mode: 'app_data' as const,
              title: '应用默认目录',
              desc: Capacitor.isNativePlatform()
                ? '写入 Android 应用私有 Data 目录（安全免权限）'
                : '浏览器 IndexedDB 离线库 + 默认下载目录',
            },
            {
              mode: 'documents' as const,
              title: '公共 Documents/MapSnapPLUS',
              desc: Capacitor.isNativePlatform()
                ? '文件管理器直接可见，卸载重装不丢瓦片与导出'
                : '保留离线库缓存，导出文件保存至系统下载目录',
            },
            {
              mode: 'custom_dir' as const,
              title: '自定义文件夹',
              desc: Capacitor.isNativePlatform()
                ? '自定义 Documents 下的子目录路径'
                : isWebDirectoryPickerSupported()
                ? '授权本地任意文件夹直写瓦片与导出文件'
                : '当前浏览器不支持授权本地目录（建议 Chrome/Edge）',
            },
          ].map((opt) => (
            <button
              key={opt.mode}
              type="button"
              onClick={() => void handlePickMode(opt.mode)}
              className={`atlas-press w-full text-left rounded-2xl p-3 transition ${
                settings.storageLocationMode === opt.mode
                  ? 'bg-[#1e5641] text-[#f6f2e9]'
                  : 'bg-[#eae3d2]/75 text-[#1c2420] hover:bg-[#eae3d2]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold">{opt.title}</div>
                <span
                  className={`w-3.5 h-3.5 rounded-full border-2 shrink-0 ${
                    settings.storageLocationMode === opt.mode
                      ? 'border-[#f6f2e9] bg-[#d95d39]'
                      : 'border-[#8c928c]'
                  }`}
                />
              </div>
              <div
                className={`text-[11px] mt-0.5 leading-relaxed ${
                  settings.storageLocationMode === opt.mode
                    ? 'text-[#f6f2e9]/80'
                    : 'text-[#5f6862]'
                }`}
              >
                {opt.desc}
              </div>
            </button>
          ))}
        </div>

        {settings.storageLocationMode === 'custom_dir' && Capacitor.isNativePlatform() && (
          <div className="flex gap-1.5">
            <input
              type="text"
              value={customSubPath}
              onChange={(e) => setCustomSubPath(e.target.value)}
              placeholder="如：MyMaps/Trip2026"
              className="flex-1 text-xs font-instrument bg-[#eae3d2]/60 border border-[#1c2420]/10 rounded-xl px-3 py-2 outline-none focus:border-[#1e5641]"
            />
            <button
              type="button"
              onClick={() => void updateSettings({ customStoragePath: customSubPath })}
              className="atlas-press px-4 py-2 rounded-full bg-[#1c2420] text-[#f6f2e9] text-xs font-semibold"
            >
              应用
            </button>
          </div>
        )}

        <p className="text-[11px] text-[#5f6862] bg-[#eae3d2]/60 rounded-xl px-3 py-2">
          当前生效：<b className="font-instrument text-[#1c2420]">{getStorageDisplayLabel(settings)}</b>
        </p>

        <label className="flex items-center gap-2 text-xs text-[#1c2420] cursor-pointer px-1">
          <input
            type="checkbox"
            checked={settings.autoCacheViewedTiles}
            onChange={(e) => void updateSettings({ autoCacheViewedTiles: e.target.checked })}
            className="accent-[#1e5641]"
          />
          <span>浏览在线地图时自动缓存瓦片供离线回看</span>
        </label>

        {storageInfo && (
          <div className="rounded-2xl bg-[#eae3d2]/75 px-3.5 py-3 space-y-2 text-[11px]">
            <div className="flex items-start justify-between gap-2 pb-2 border-b border-[#1c2420]/8">
              <div className="text-[#1c2420] leading-relaxed">
                <span className="inline-flex items-center gap-1 font-bold text-[#1e5641]">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  永久离线地图
                </span>
                ：
                <b className="font-instrument">{storageInfo.permanentTileCount}</b> 张（
                <span className="font-instrument">
                  {formatBytes(storageInfo.permanentTileBytes)}
                </span>
                ）
                <div className="text-[10px] text-[#5f6862]">
                  终身保留，点击“清理浏览缓存”不会删除
                </div>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2">
              <div className="text-[#5f6862] leading-relaxed">
                临时浏览缓存：<b className="font-instrument text-[#1c2420]">{storageInfo.cacheTileCount}</b> 张（
                <span className="font-instrument">{formatBytes(storageInfo.cacheTileBytes)}</span>）
                <br />
                现场照片：<b className="font-instrument text-[#1c2420]">{storageInfo.photoCount}</b> 张（
                <span className="font-instrument">{formatBytes(storageInfo.photoBytes)}</span>）
              </div>
              <button
                type="button"
                onClick={handleClearCache}
                className="atlas-press shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#1c2420]/10 text-[#1c2420] hover:bg-[#1c2420]/18 font-semibold"
              >
                <Trash2 className="w-3.5 h-3.5" />
                清浏览缓存
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 版本与 GitHub 自动更新 */}
      <section className="space-y-2 rounded-2xl bg-[#eae3d2]/75 px-3.5 py-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-bold text-[#1c2420]">
              版本与更新 · <span className="font-instrument">v{APP_VERSION}</span>
            </div>
            <p className="text-[10.5px] text-[#5f6862] mt-0.5">
              从 GitHub Release 下载新版覆盖安装，全部本地数据与离线地图均保留
            </p>
          </div>
          <button
            type="button"
            disabled={checkingUpdate}
            onClick={() => void checkAppUpdate(true)}
            className="atlas-press shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#1e5641] text-[#f6f2e9] text-[11px] font-semibold disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${checkingUpdate ? 'animate-spin' : ''}`} />
            检查更新
          </button>
        </div>
        <a
          href={GITHUB_RELEASES_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-block text-[10.5px] font-instrument text-[#1e5641] hover:underline"
        >
          查看 GitHub Releases 发布页 →
        </a>
      </section>

      {/* 本人位置图标颜色 & 图层注记叠加开关 */}
      <section className="space-y-3 rounded-[22px] bg-[#eae3d2]/85 p-3.5">
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#1c2420]">
            <UserRound className="w-4 h-4 text-[#1a73e8]" />
            <span>本人位置图标颜色</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            {[
              { hex: '#1a73e8', label: '钴蓝' },
              { hex: '#d95d39', label: '朱砂' },
              { hex: '#1e5641', label: '松绿' },
              { hex: '#7c3aed', label: '紫罗兰' },
              { hex: '#d97706', label: '琥珀' },
              { hex: '#db2777', label: '玫红' },
            ].map((c) => {
              const active = (settings.userMarkerColor ?? '#1a73e8') === c.hex;
              return (
                <button
                  key={c.hex}
                  type="button"
                  onClick={() => void updateSettings({ userMarkerColor: c.hex })}
                  title={c.label}
                  className={`atlas-press w-9 h-9 rounded-full flex items-center justify-center border-2 transition ${
                    active ? 'border-[#1c2420] scale-110 shadow-md' : 'border-white/90'
                  }`}
                  style={{ backgroundColor: c.hex }}
                >
                  <UserRound className="w-4 h-4 text-white" />
                </button>
              );
            })}
          </div>
        </div>

        <label className="pt-2.5 border-t border-[#1c2420]/10 flex items-center justify-between gap-3 cursor-pointer">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-[#1c2420]">
            <Layers className="w-4 h-4 text-[#1e5641]" />
            在图层面板显示「注记叠加层」
          </span>
          <input
            type="checkbox"
            checked={Boolean(settings.showOverlayLabelsInLayerPanel)}
            onChange={(e) =>
              void updateSettings({ showOverlayLabelsInLayerPanel: e.target.checked })
            }
            className="w-4 h-4 accent-[#1a73e8]"
          />
        </label>
      </section>

      {/* 体验与引导 */}
      <section className="space-y-2 pt-4 border-t border-[#1c2420]/10">
        <button
          type="button"
          onClick={() => setShowTips((v) => !v)}
          className="atlas-press w-full py-2 px-3 rounded-2xl bg-[#eae3d2]/75 text-xs font-semibold text-[#1c2420] flex items-center justify-between"
        >
          <span>实用技巧</span>
          <span className="text-[11px] text-[#5f6862]">{showTips ? '收起' : '展开'}</span>
        </button>
        {showTips && (
          <ul className="rounded-2xl bg-[#eae3d2]/60 px-3.5 py-2.5 space-y-1.5 text-[11px] text-[#5f6862] leading-relaxed list-disc list-inside">
            <li>点击路线中的任意步骤，地图会自动飞往对应路口或车站</li>
            <li>行程卡片按住拖动（或拖左侧把手）可丝滑调整站点顺序</li>
            <li>手动配准手绘地图或遥感影像时，支持单指拖动、双指捏合缩放与旋转</li>
            <li>点击地图空白区域或右侧「全貌」按钮，会自动将当前卡片收起成小尾巴</li>
          </ul>
        )}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void loadDemoTripData()}
            className="atlas-press flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-full bg-[#d95d39] hover:bg-[#be4b2a] text-[#f6f2e9] text-xs font-semibold"
          >
            <Sparkles className="w-3.5 h-3.5" />
            载入广州示例点
          </button>
          <button
            type="button"
            onClick={() => void clearDemoPois()}
            className="atlas-press px-4 py-2.5 rounded-full bg-[#eae3d2] hover:bg-[#e0d7c3] text-xs font-semibold text-[#1c2420]"
          >
            清演示点
          </button>
        </div>
        <button
          type="button"
          onClick={() => void updateSettings({ onboardingCompleted: false })}
          className="atlas-press w-full py-2 rounded-full bg-[#eae3d2]/60 hover:bg-[#eae3d2] text-[11px] font-medium text-[#5f6862] hover:text-[#1c2420] inline-flex items-center justify-center gap-1"
        >
          <HelpCircle className="w-3.5 h-3.5" />
          重新查看新手引导
        </button>
      </section>
    </div>
  );
}
