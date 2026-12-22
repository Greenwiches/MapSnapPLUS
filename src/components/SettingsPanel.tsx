import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { FolderOpen, KeyRound, Loader2, Sparkles, Trash2 } from 'lucide-react';
import { formatBytes } from '../geo/tileMath';
import { testAmapKey } from '../services/amap';
import {
  clearAllTileCache,
  getStorageDisplayLabel,
  getStorageSummary,
  isWebDirectoryPickerSupported,
  pickCustomDirectory,
} from '../storage/blobAdapter';
import { useAppStore } from '../store/useAppStore';
import type { StorageLocationMode } from '../types/models';

export function SettingsPanel() {
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const loadDemoTripData = useAppStore((s) => s.loadDemoTripData);
  const clearDemoPois = useAppStore((s) => s.clearDemoPois);
  const showToast = useAppStore((s) => s.showToast);

  const [amapKey, setAmapKey] = useState(settings.amapWebKey);
  const [tdtToken, setTdtToken] = useState(settings.tiandituToken);
  const [customSubPath, setCustomSubPath] = useState(settings.customStoragePath);
  const [testingAmap, setTestingAmap] = useState(false);
  const [storageInfo, setStorageInfo] = useState<{
    tileCount: number;
    tileBytes: number;
    photoCount: number;
    photoBytes: number;
  } | null>(null);

  useEffect(() => {
    void getStorageSummary().then(setStorageInfo);
  }, []);

  const handleSaveKeys = async () => {
    await updateSettings({
      amapWebKey: amapKey.trim(),
      tiandituToken: tdtToken.trim(),
    });
    showToast('API Key / Token 已保存至本地', 'success');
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

  const handleClearCache = async () => {
    await clearAllTileCache();
    setStorageInfo(await getStorageSummary());
    showToast('已清空本地瓦片缓存', 'info');
  };

  return (
    <div className="h-full overflow-y-auto thin-scroll px-3 py-3 space-y-4">
      {/* API 密钥 */}
      <section className="space-y-2.5">
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
          <KeyRound className="w-4 h-4 text-sky-600" />
          <span>在线服务密钥（仅本地保存，不上传）</span>
        </div>

        <div className="space-y-1">
          <label className="text-[11px] font-medium text-slate-600">
            高德 Web 服务 API Key（用于 POI 搜索与路径规划）
          </label>
          <input
            type="password"
            value={amapKey}
            onChange={(e) => setAmapKey(e.target.value)}
            placeholder="粘贴高德开放平台「Web服务」Key"
            className="w-full text-xs border border-slate-200 rounded-xl px-3 py-2 outline-none focus:border-slate-500"
          />
        </div>

        <div className="space-y-1">
          <label className="text-[11px] font-medium text-slate-600">
            天地图 Token（用于天地图影像/矢量/中文注记 WMTS）
          </label>
          <input
            type="password"
            value={tdtToken}
            onChange={(e) => setTdtToken(e.target.value)}
            placeholder="粘贴国家地理信息公共服务平台 Token"
            className="w-full text-xs border border-slate-200 rounded-xl px-3 py-2 outline-none focus:border-slate-500"
          />
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void handleSaveKeys()}
            className="flex-1 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
          >
            保存密钥
          </button>
          <button
            type="button"
            disabled={testingAmap || !amapKey.trim()}
            onClick={() => void handleTestAmap()}
            className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-45 inline-flex items-center gap-1"
          >
            {testingAmap && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            测试高德 Key
          </button>
        </div>
      </section>

      {/* 文件存放位置选择 */}
      <section className="space-y-2.5 pt-2 border-t border-slate-100">
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
          <FolderOpen className="w-4 h-4 text-orange-500" />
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
              className={`w-full text-left rounded-xl border p-2.5 transition ${
                settings.storageLocationMode === opt.mode
                  ? 'border-orange-500 bg-orange-50/70'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="text-xs font-semibold text-slate-800">{opt.title}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">{opt.desc}</div>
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
              className="flex-1 text-xs border border-slate-200 rounded-lg px-2.5 py-1.5"
            />
            <button
              type="button"
              onClick={() => void updateSettings({ customStoragePath: customSubPath })}
              className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs"
            >
              应用
            </button>
          </div>
        )}

        <p className="text-[11px] text-slate-500 bg-slate-50 rounded-lg px-2.5 py-1.5">
          当前生效：<b>{getStorageDisplayLabel(settings)}</b>
        </p>

        <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={settings.autoCacheViewedTiles}
            onChange={(e) => void updateSettings({ autoCacheViewedTiles: e.target.checked })}
            className="accent-slate-900"
          />
          <span>浏览在线地图时自动缓存瓦片供离线回看</span>
        </label>

        {storageInfo && (
          <div className="rounded-xl border border-slate-200 bg-white p-2.5 flex items-center justify-between gap-2 text-[11px]">
            <div className="text-slate-600">
              缓存瓦片：<b>{storageInfo.tileCount}</b> 张（{formatBytes(storageInfo.tileBytes)}）
              <br />
              现场照片：<b>{storageInfo.photoCount}</b> 张（{formatBytes(storageInfo.photoBytes)}）
            </div>
            <button
              type="button"
              onClick={() => void handleClearCache()}
              className="shrink-0 inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100 font-medium"
            >
              <Trash2 className="w-3.5 h-3.5" />
              清缓存
            </button>
          </div>
        )}
      </section>

      {/* 示例数据快捷工具 */}
      <section className="space-y-2 pt-2 border-t border-slate-100">
        <h3 className="text-xs font-bold text-slate-700">快速体验与数据工具</h3>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void loadDemoTripData()}
            className="flex-1 inline-flex items-center justify-center gap-1 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold"
          >
            <Sparkles className="w-3.5 h-3.5" />
            载入广州示例点
          </button>
          <button
            type="button"
            onClick={() => void clearDemoPois()}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-600 hover:bg-slate-50"
          >
            清除演示点
          </button>
        </div>
      </section>
    </div>
  );
}
