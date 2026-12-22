import { useEffect, useState } from 'react';
import { Loader2, MapPinPlus, X } from 'lucide-react';
import { formatCoord } from '../geo/crs';
import { reverseGeocodeAmap } from '../services/amap';
import { useAppStore } from '../store/useAppStore';

export function ManualPinModal() {
  const pendingPin = useAppStore((s) => s.pendingPin);
  const settings = useAppStore((s) => s.settings);
  const setPendingPin = useAppStore((s) => s.setPendingPin);
  const addManualPoi = useAppStore((s) => s.addManualPoi);

  const [name, setName] = useState('');
  const [category, setCategory] = useState('自定义标点');
  const [address, setAddress] = useState('');
  const [note, setNote] = useState('');
  const [loadingGeo, setLoadingGeo] = useState(false);

  useEffect(() => {
    if (!pendingPin) return;
    setName('');
    setAddress('');
    setNote('');
    setCategory('自定义标点');

    if (settings.networkMode !== 'offline' && settings.amapWebKey.trim()) {
      setLoadingGeo(true);
      reverseGeocodeAmap(pendingPin.lonWgs84, pendingPin.latWgs84, settings.amapWebKey)
        .then((res) => {
          if (res) {
            setAddress(res.address);
            setName((prev) => prev || res.suggestedName);
          }
        })
        .finally(() => setLoadingGeo(false));
    }
  }, [pendingPin, settings.networkMode, settings.amapWebKey]);

  if (!pendingPin) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await addManualPoi({
      name: name || `标点 (${pendingPin.lonWgs84.toFixed(4)}, ${pendingPin.latWgs84.toFixed(4)})`,
      category,
      address,
      lonWgs84: pendingPin.lonWgs84,
      latWgs84: pendingPin.latWgs84,
      note,
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <MapPinPlus className="w-4 h-4 text-orange-500" />
            <span>手动扎针添加目标点</span>
          </div>
          <button
            type="button"
            onClick={() => setPendingPin(null)}
            className="text-slate-400 hover:text-slate-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div className="text-[11px] text-slate-500 bg-slate-50 rounded-lg px-3 py-1.5 flex items-center justify-between">
            <span>WGS-84：{formatCoord(pendingPin.lonWgs84, pendingPin.latWgs84, 6)}</span>
            {loadingGeo && <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-600" />}
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-700">点位名称</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="如：江边观景台 / 停车入口"
              className="w-full text-sm border border-slate-200 rounded-xl px-3 py-2 outline-none focus:border-slate-500"
              autoFocus
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700">分类</label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full text-xs border border-slate-200 rounded-xl px-2.5 py-2 outline-none focus:border-slate-500"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700">地址（可选）</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="自动解析或手填"
                className="w-full text-xs border border-slate-200 rounded-xl px-2.5 py-2 outline-none focus:border-slate-500"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-700">备注（可选）</label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="添加打卡提醒或调查说明"
              className="w-full text-xs border border-slate-200 rounded-xl p-2.5 outline-none focus:border-slate-500 resize-none"
            />
          </div>
        </div>

        <div className="px-4 py-3 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setPendingPin(null)}
            className="px-3.5 py-1.5 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-200"
          >
            取消
          </button>
          <button
            type="submit"
            className="px-4 py-1.5 rounded-xl text-xs font-semibold bg-orange-500 hover:bg-orange-600 text-white"
          >
            保存点位
          </button>
        </div>
      </form>
    </div>
  );
}
