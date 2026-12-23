import { useState } from 'react';
import { ArrowRight, CheckCircle2, KeyRound, Layers, LocateFixed, Sparkles } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';

export function OnboardingModal() {
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const activateTiandituDefault = useAppStore((s) => s.activateTiandituDefault);
  const loadDemoTripData = useAppStore((s) => s.loadDemoTripData);
  const showToast = useAppStore((s) => s.showToast);

  const [step, setStep] = useState(0);
  const [amapKey, setAmapKey] = useState(settings.amapWebKey);
  const [tdtToken, setTdtToken] = useState(settings.tiandituToken);
  const [loadDemo, setLoadDemo] = useState(true);

  if (settings.onboardingCompleted) return null;

  const finish = async () => {
    const cleanTdt = tdtToken.trim();
    await updateSettings({
      amapWebKey: amapKey.trim(),
      tiandituToken: cleanTdt,
      onboardingCompleted: true,
    });
    if (cleanTdt) {
      await activateTiandituDefault();
    }
    if (loadDemo) {
      await loadDemoTripData();
    }
    showToast('欢迎使用 MapSnapPLUS！放大地图即可自动高亮永久收藏点', 'success');
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#1c2420]/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="atlas-surface w-full max-w-md rounded-[28px] overflow-hidden">
        {/* 顶部图册眉题与进度指示 */}
        <div className="px-6 pt-5 pb-3.5 flex items-center justify-between border-b border-[#1c2420]/10">
          <div>
            <div className="text-[10px] font-instrument uppercase tracking-[0.14em] text-[#b88028] font-semibold">
              Field Atlas · MapSnapPLUS
            </div>
            <h2 className="font-editorial text-lg font-bold text-[#1c2420] mt-0.5">
              欢迎使用
            </h2>
          </div>
          <div className="flex gap-1.5">
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className={`h-1.5 rounded-full transition-all ${
                  i === step ? 'w-6 bg-[#1e5641]' : 'w-1.5 bg-[#1c2420]/18'
                }`}
              />
            ))}
          </div>
        </div>

        <div className="p-6 min-h-[224px] flex flex-col justify-between bg-[#f6f2e9]">
          {step === 0 && (
            <div className="space-y-3">
              <div className="w-11 h-11 rounded-2xl bg-[#1e5641]/12 text-[#1e5641] flex items-center justify-center">
                <Layers className="w-6 h-6" />
              </div>
              <h3 className="font-editorial text-base font-bold text-[#1c2420]">
                1. 底图与中文注记方案
              </h3>
              <p className="text-xs text-[#5f6862] leading-relaxed">
                推荐填入免费<b className="text-[#1c2420]">天地图 Token</b>，系统会自动启用
                <b className="text-[#1c2420]">天地图影像 + 中文注记 (WGS-84)</b>。
                暂未申请也没关系，将默认降级至免 Key 的 Esri 卫星影像，随时可在「设置」补填解锁中文注记。
              </p>
              <p className="text-[11px] text-[#1e5641] bg-[#1e5641]/10 rounded-2xl px-3.5 py-2.5 leading-relaxed">
                永久收藏的 POI 不会常驻挤占侧栏，<b>放大地图至 Z13+ 即可自然高亮浮现</b>，低缩放保持视野清爽。
              </p>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-3">
              <div className="w-11 h-11 rounded-2xl bg-[#b88028]/14 text-[#b88028] flex items-center justify-center">
                <KeyRound className="w-6 h-6" />
              </div>
              <h3 className="font-editorial text-base font-bold text-[#1c2420]">
                2. 填写在线 API 密钥（可跳过）
              </h3>
              <div className="space-y-2.5">
                <div>
                  <label className="text-[11px] font-medium text-[#5f6862]">
                    天地图 Token（<b className="text-[#b43c2a]">类型必选「浏览器端」</b>）
                  </label>
                  <input
                    type="text"
                    value={tdtToken}
                    onChange={(e) => setTdtToken(e.target.value)}
                    placeholder="可选，填入后自动切换天地图中文注记"
                    className="mt-1 w-full text-xs font-instrument bg-[#eae3d2]/70 border border-[#1c2420]/10 rounded-2xl px-3.5 py-2.5 outline-none focus:border-[#1e5641]"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-[#5f6862]">
                    高德 Web 服务 Key（解锁联想搜索与多路线规划）
                  </label>
                  <input
                    type="text"
                    value={amapKey}
                    onChange={(e) => setAmapKey(e.target.value)}
                    placeholder="可选，仅保存在本地浏览器/设备"
                    className="mt-1 w-full text-xs font-instrument bg-[#eae3d2]/70 border border-[#1c2420]/10 rounded-2xl px-3.5 py-2.5 outline-none focus:border-[#1e5641]"
                  />
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3">
              <div className="w-11 h-11 rounded-2xl bg-[#2a7b5c]/14 text-[#2a7b5c] flex items-center justify-center">
                <LocateFixed className="w-6 h-6" />
              </div>
              <h3 className="font-editorial text-base font-bold text-[#1c2420]">
                3. 准备就绪，随时出发
              </h3>
              <p className="text-xs text-[#5f6862] leading-relaxed">
                在地图上可同时对比多条导航方案并直接点击切换，支持转向指引、偏航重算与到点打卡提醒，并可随时导出 Shapefile 给 ArcGIS Pro。
              </p>
              <label className="flex items-center gap-2 text-xs text-[#1c2420] bg-[#d95d39]/10 border border-[#d95d39]/25 rounded-2xl px-3.5 py-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={loadDemo}
                  onChange={(e) => setLoadDemo(e.target.checked)}
                  className="accent-[#d95d39]"
                />
                <Sparkles className="w-3.5 h-3.5 text-[#d95d39] shrink-0" />
                <span>同时载入「广州一日游」5 个示例点与 3 条演示路线</span>
              </label>
            </div>
          )}
        </div>

        <div className="px-6 py-4 bg-[#eae3d2]/75 border-t border-[#1c2420]/10 flex items-center justify-between">
          <button
            type="button"
            onClick={() => void finish()}
            className="text-xs text-[#5f6862] hover:text-[#1c2420] font-medium"
          >
            跳过引导
          </button>

          {step < 2 ? (
            <button
              type="button"
              onClick={() => setStep((s) => s + 1)}
              className="atlas-press inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-[#1c2420] hover:bg-[#2c3832] text-[#f6f2e9] text-xs font-semibold"
            >
              下一步
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void finish()}
              className="atlas-press inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-[#1e5641] hover:bg-[#164232] text-[#f6f2e9] text-xs font-semibold"
            >
              <CheckCircle2 className="w-4 h-4" />
              开始使用
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
