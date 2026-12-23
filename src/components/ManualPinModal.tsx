import { useEffect, useState } from 'react';
import { Copy, Loader2, MapPinPlus, Navigation, X } from 'lucide-react';
import { formatCoord, wgs84ToGcj02 } from '../geo/crs';
import { reverseGeocodeAmap } from '../services/amap';
import { useAppStore } from '../store/useAppStore';

export function ManualPinModal() {
  const pendingPin = useAppStore((s) => s.pendingPin);
  const settings = useAppStore((s) => s.settings);
  const setPendingPin = useAppStore((s) => s.setPendingPin);
  const addManualPoi = useAppStore((s) => s.addManualPoi);
  const openSingleRoutePreview = useAppStore((s) => s.openSingleRoutePreview);
  const showToast = useAppStore((s) => s.showToast);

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

  const gcj = wgs84ToGcj02(pendingPin.lonWgs84, pendingPin.latWgs84);

  const copyCoords = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`已复制坐标：${text}`, 'success');
    } catch {
      showToast('复制失败，请手动选中复制', 'error');
    }
  };

  const handleGoHere = () => {
    const destName = name.trim() || `所选位置`;
    const coord = { lon: pendingPin.lonWgs84, lat: pendingPin.latWgs84 };
    setPendingPin(null);
    void openSingleRoutePreview({ id: `tmp_${Date.now()}`, name: destName, coord });
  };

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
    <div className="fixed inset-0 z-50 bg-[#1c2420]/45 backdrop-blur-[3px] flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="atlas-surface w-full max-w-sm rounded-[26px] overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-[#1c2420]/10 flex items-center justify-between">
          <div className="flex items-center gap-2 font-editorial text-sm font-bold text-[#1c2420]">
            <MapPinPlus className="w-4 h-4 text-[#d95d39]" />
            <span>位置信息与手动添加标点</span>
          </div>
          <button
            type="button"
            onClick={() => setPendingPin(null)}
            className="atlas-press p-1 rounded-full text-[#5f6862] hover:bg-[#eae3d2]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3 bg-[#f6f2e9]">
          <div className="text-[11px] font-instrument text-[#1c2420] bg-[#eae3d2]/80 rounded-2xl px-3.5 py-2.5 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate">
                <b>WGS-84</b>：{formatCoord(pendingPin.lonWgs84, pendingPin.latWgs84, 6)}
              </span>
              <div className="flex items-center gap-1 shrink-0">
                {loadingGeo && <Loader2 className="w-3 h-3 animate-spin text-[#1e5641]" />}
                <button
                  type="button"
                  onClick={() =>
                    void copyCoords(formatCoord(pendingPin.lonWgs84, pendingPin.latWgs84, 6))
                  }
                  className="text-[#1e5641] hover:text-[#164232] p-0.5"
                  title="复制 WGS-84 坐标"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 text-[#5f6862]">
              <span className="truncate">GCJ-02：{formatCoord(gcj.lon, gcj.lat, 6)}</span>
              <button
                type="button"
                onClick={() => void copyCoords(formatCoord(gcj.lon, gcj.lat, 6))}
                className="hover:text-[#1c2420] p-0.5"
                title="复制 GCJ-02 坐标"
              >
                <Copy className="w-3 h-3" />
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-[#5f6862]">点位名称</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="如：江边观景台 / 停车入口"
              className="w-full text-sm bg-[#eae3d2]/60 border border-[#1c2420]/10 rounded-2xl px-3.5 py-2 outline-none focus:border-[#1e5641]"
              autoFocus
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#5f6862]">分类</label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full text-xs bg-[#eae3d2]/60 border border-[#1c2420]/10 rounded-2xl px-3 py-2 outline-none focus:border-[#1e5641]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#5f6862]">地址（可选）</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="自动解析或手填"
                className="w-full text-xs bg-[#eae3d2]/60 border border-[#1c2420]/10 rounded-2xl px-3 py-2 outline-none focus:border-[#1e5641]"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-[#5f6862]">备注（可选）</label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="添加打卡提醒或调查说明"
              className="w-full text-xs bg-[#eae3d2]/60 border border-[#1c2420]/10 rounded-2xl p-3 outline-none focus:border-[#1e5641] resize-none"
            />
          </div>
        </div>

        <div className="px-5 py-3.5 bg-[#eae3d2]/75 border-t border-[#1c2420]/10 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleGoHere}
            className="atlas-press px-3.5 py-2 rounded-full text-xs font-semibold bg-[#1e5641]/14 text-[#1e5641] hover:bg-[#1e5641]/22 inline-flex items-center gap-1"
          >
            <Navigation className="w-3.5 h-3.5" />
            到这去
          </button>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setPendingPin(null)}
              className="atlas-press px-3.5 py-2 rounded-full text-xs font-medium text-[#5f6862] hover:bg-[#e0d7c3]"
            >
              取消
            </button>
            <button
              type="submit"
              className="atlas-press px-4 py-2 rounded-full text-xs font-semibold bg-[#d95d39] hover:bg-[#be4b2a] text-[#f6f2e9]"
            >
              永久保存
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
