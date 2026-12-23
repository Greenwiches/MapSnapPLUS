import { LocateFixed, ShieldCheck, X } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';

export function LocationPermissionModal() {
  const open = useAppStore((s) => s.locationPromptOpen);
  const setLocationPromptOpen = useAppStore((s) => s.setLocationPromptOpen);
  const requestAndFetchLocation = useAppStore((s) => s.requestAndFetchLocation);
  const updateSettings = useAppStore((s) => s.updateSettings);

  if (!open) return null;

  const handleAllow = async () => {
    setLocationPromptOpen(false);
    await requestAndFetchLocation(true);
  };

  const handleDismiss = async () => {
    setLocationPromptOpen(false);
    await updateSettings({ locationModalDismissed: true });
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#1c2420]/50 backdrop-blur-[3px] flex items-center justify-center p-4">
      <div className="atlas-surface w-full max-w-sm rounded-[28px] overflow-hidden">
        <div className="px-5 pt-5 pb-3 flex items-start justify-between gap-2 bg-[#f6f2e9]">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-[#1e5641]/14 text-[#1e5641] flex items-center justify-center shrink-0">
              <LocateFixed className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-editorial text-base font-bold text-[#1c2420]">
                开启位置权限
              </h3>
              <p className="text-[11px] text-[#5f6862]">仅保存在本机，不会上传至第三方</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleDismiss()}
            className="atlas-press p-1 rounded-full text-[#5f6862] hover:bg-[#eae3d2]"
            aria-label="关闭位置权限提示"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 pb-5 space-y-3 bg-[#f6f2e9]">
          <p className="text-xs text-[#1c2420] leading-relaxed">
            允许访问位置后，MapSnapPLUS 可以为你：
          </p>
          <ul className="space-y-1.5 text-xs text-[#5f6862] bg-[#eae3d2]/80 rounded-2xl p-3">
            <li className="flex items-center gap-2">
              <ShieldCheck className="w-3.5 h-3.5 text-[#1e5641] shrink-0" />
              <span>自动定位当前位置并显示与各收藏点的距离</span>
            </li>
            <li className="flex items-center gap-2">
              <ShieldCheck className="w-3.5 h-3.5 text-[#1e5641] shrink-0" />
              <span>规划路线时直接以当前位置作为默认起点</span>
            </li>
            <li className="flex items-center gap-2">
              <ShieldCheck className="w-3.5 h-3.5 text-[#1e5641] shrink-0" />
              <span>自动保存最近一次位置，后续无需每次开手机定位</span>
            </li>
          </ul>
        </div>

        <div className="px-5 py-3.5 bg-[#eae3d2]/75 border-t border-[#1c2420]/10 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => void handleDismiss()}
            className="atlas-press px-4 py-2 rounded-full text-xs font-medium text-[#5f6862] hover:bg-[#e0d7c3]"
          >
            暂不开启
          </button>
          <button
            type="button"
            onClick={() => void handleAllow()}
            className="atlas-press px-5 py-2 rounded-full text-xs font-semibold bg-[#1e5641] hover:bg-[#164232] text-[#f6f2e9]"
          >
            允许并定位
          </button>
        </div>
      </div>
    </div>
  );
}
