import { Download, ExternalLink, Sparkles, X } from 'lucide-react';
import { APP_VERSION } from '../config/version';
import { formatBytes } from '../geo/tileMath';
import { useAppStore } from '../store/useAppStore';

export function UpdatePromptModal() {
  const update = useAppStore((s) => s.availableUpdate);
  const dismissUpdate = useAppStore((s) => s.dismissUpdate);

  if (!update) return null;

  const openExternal = (url: string) => {
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#1c2420]/50 backdrop-blur-[3px] flex items-center justify-center p-4">
      <div className="atlas-surface w-full max-w-md rounded-[28px] overflow-hidden">
        <div className="px-5 pt-5 pb-3.5 border-b border-[#1c2420]/10 flex items-start justify-between gap-2 bg-[#f6f2e9]">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-[#d95d39]/14 text-[#d95d39] flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-editorial text-base font-bold text-[#1c2420]">
                发现新版本 v{update.version}
              </h3>
              <p className="text-[11px] font-instrument text-[#5f6862]">
                当前版本 v{APP_VERSION} · 覆盖安装保留全部数据
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void dismissUpdate(false)}
            className="atlas-press p-1 rounded-full text-[#5f6862] hover:bg-[#eae3d2]"
            aria-label="稍后提醒"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3 bg-[#f6f2e9]">
          <div className="rounded-2xl bg-[#eae3d2]/80 p-3.5 max-h-48 overflow-y-auto thin-scroll">
            <p className="text-[11px] font-bold text-[#1c2420] mb-1">{update.name}</p>
            <p className="text-xs text-[#5f6862] whitespace-pre-wrap leading-relaxed">
              {update.notes || '包含功能优化与问题修复。'}
            </p>
          </div>
          <p className="text-[11px] text-[#1e5641] bg-[#1e5641]/10 rounded-xl px-3 py-2">
            提示：下载 APK 后直接点击覆盖安装，所有收藏地点、行程、照片、离线地图和 API Key 都会完整保留。
          </p>
        </div>

        <div className="px-5 py-3.5 bg-[#eae3d2]/75 border-t border-[#1c2420]/10 flex items-center justify-between gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => void dismissUpdate(true)}
            className="text-[11px] text-[#5f6862] hover:text-[#1c2420]"
          >
            忽略此版本
          </button>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => openExternal(update.htmlUrl)}
              className="atlas-press px-3.5 py-2 rounded-full bg-[#f6f2e9] text-[#1c2420] text-xs font-semibold inline-flex items-center gap-1"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Release 页
            </button>
            <button
              type="button"
              onClick={() => {
                openExternal(update.apkDownloadUrl || update.htmlUrl);
                void dismissUpdate(false);
              }}
              className="atlas-press px-4 py-2 rounded-full bg-[#1e5641] hover:bg-[#164232] text-[#f6f2e9] text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              下载 APK
              {update.apkSizeBytes ? ` (${formatBytes(update.apkSizeBytes)})` : ''}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
