import { AlertTriangle } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';

export function ConfirmDialog() {
  const dialog = useAppStore((s) => s.confirmDialog);
  const closeConfirm = useAppStore((s) => s.closeConfirm);

  if (!dialog) return null;

  const handleConfirm = async () => {
    const fn = dialog.onConfirm;
    closeConfirm();
    await fn();
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#1c2420]/45 backdrop-blur-[3px] flex items-center justify-center p-4">
      <div className="atlas-surface w-full max-w-sm rounded-[26px] overflow-hidden">
        <div className="p-5 space-y-2 bg-[#f6f2e9]">
          <div className="flex items-start gap-3">
            {dialog.danger && (
              <div className="w-9 h-9 rounded-full bg-[#d95d39]/14 text-[#b43c2a] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
            )}
            <div className="space-y-1 min-w-0">
              <h3 className="font-editorial text-sm font-bold text-[#1c2420]">{dialog.title}</h3>
              <p className="text-xs text-[#5f6862] leading-relaxed">{dialog.description}</p>
            </div>
          </div>
        </div>
        <div className="px-5 py-3.5 bg-[#eae3d2]/75 border-t border-[#1c2420]/10 flex justify-end gap-2">
          <button
            type="button"
            onClick={closeConfirm}
            className="atlas-press px-4 py-2 rounded-full text-xs font-medium text-[#5f6862] hover:bg-[#e0d7c3]"
          >
            {dialog.cancelLabel || '取消'}
          </button>
          <button
            type="button"
            onClick={() => void handleConfirm()}
            className={`atlas-press px-4 py-2 rounded-full text-xs font-semibold text-[#f6f2e9] ${
              dialog.danger
                ? 'bg-[#d95d39] hover:bg-[#be4b2a]'
                : 'bg-[#1e5641] hover:bg-[#164232]'
            }`}
          >
            {dialog.confirmLabel || '确定'}
          </button>
        </div>
      </div>
    </div>
  );
}
