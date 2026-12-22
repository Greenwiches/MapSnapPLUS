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
    <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
        <div className="p-5 space-y-2">
          <div className="flex items-start gap-3">
            {dialog.danger && (
              <div className="w-9 h-9 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
            )}
            <div className="space-y-1 min-w-0">
              <h3 className="text-sm font-bold text-slate-900">{dialog.title}</h3>
              <p className="text-xs text-slate-600 leading-relaxed">{dialog.description}</p>
            </div>
          </div>
        </div>
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
          <button
            type="button"
            onClick={closeConfirm}
            className="px-3.5 py-1.5 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-200"
          >
            {dialog.cancelLabel || '取消'}
          </button>
          <button
            type="button"
            onClick={() => void handleConfirm()}
            className={`px-4 py-1.5 rounded-xl text-xs font-semibold text-white ${
              dialog.danger
                ? 'bg-rose-600 hover:bg-rose-700'
                : 'bg-slate-900 hover:bg-slate-800'
            }`}
          >
            {dialog.confirmLabel || '确定'}
          </button>
        </div>
      </div>
    </div>
  );
}
