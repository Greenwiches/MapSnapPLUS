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
    <div className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden">
        {/* 进度指示 */}
        <div className="px-6 pt-5 pb-3 flex items-center justify-between border-b border-slate-100">
          <div>
            <h2 className="text-base font-bold text-slate-900">欢迎使用 MapSnapPLUS v2</h2>
            <p className="text-[11px] text-slate-500 mt-0.5">全屏双模地图 · 永久收藏随缩放浮现</p>
          </div>
          <div className="flex gap-1.5">
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className={`h-1.5 rounded-full transition-all ${
                  i === step ? 'w-5 bg-slate-900' : 'w-1.5 bg-slate-200'
                }`}
              />
            ))}
          </div>
        </div>

        <div className="p-6 min-h-[210px] flex flex-col justify-between">
          {step === 0 && (
            <div className="space-y-3">
              <div className="w-11 h-11 rounded-2xl bg-sky-50 text-sky-600 flex items-center justify-center">
                <Layers className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-bold text-slate-900">1. 底图与中文注记方案</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                推荐填入免费<b>天地图 Token</b>，系统会自动启用<b>天地图影像 + 中文注记 (WGS-84)</b>。
                暂未申请也没关系，将默认降级至免 Key 的 Esri 卫星影像，随时可在「设置」补填解锁中文注记。
              </p>
              <p className="text-[11px] text-emerald-700 bg-emerald-50 rounded-xl px-3 py-2">
                💡 永久收藏的 POI 不会常驻挤占侧栏，<b>放大地图至 Z13+ 即可自然高亮浮现</b>，低缩放保持视野清爽。
              </p>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-3">
              <div className="w-11 h-11 rounded-2xl bg-orange-50 text-orange-500 flex items-center justify-center">
                <KeyRound className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-bold text-slate-900">2. 填写在线 API 密钥（可跳过）</h3>
              <div className="space-y-2">
                <div>
                  <label className="text-[11px] font-medium text-slate-600">
                    天地图 Token（解锁中文影像/矢量注记）
                  </label>
                  <input
                    type="text"
                    value={tdtToken}
                    onChange={(e) => setTdtToken(e.target.value)}
                    placeholder="可选，填入后自动切换天地图中文注记"
                    className="mt-1 w-full text-xs border border-slate-200 rounded-xl px-3 py-2 outline-none focus:border-slate-500"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-slate-600">
                    高德 Web 服务 Key（解锁联想搜索与路径规划）
                  </label>
                  <input
                    type="text"
                    value={amapKey}
                    onChange={(e) => setAmapKey(e.target.value)}
                    placeholder="可选，仅保存在本地浏览器/设备"
                    className="mt-1 w-full text-xs border border-slate-200 rounded-xl px-3 py-2 outline-none focus:border-slate-500"
                  />
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3">
              <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <LocateFixed className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-bold text-slate-900">3. 准备就绪，随时出发</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                在应用内可随时一键开启定位跟随与实时导航（含转向指引、偏航重算与到点打卡提醒），并在「导入/导出」随时备份全量数据或导出 Shapefile 给 ArcGIS Pro。
              </p>
              <label className="flex items-center gap-2 text-xs text-slate-700 bg-orange-50 border border-orange-200/70 rounded-xl px-3 py-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={loadDemo}
                  onChange={(e) => setLoadDemo(e.target.checked)}
                  className="accent-orange-500"
                />
                <Sparkles className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                <span>同时载入「广州一日游」5 个示例点位立即体验</span>
              </label>
            </div>
          )}
        </div>

        <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between">
          <button
            type="button"
            onClick={() => void finish()}
            className="text-xs text-slate-500 hover:text-slate-800 font-medium"
          >
            跳过引导
          </button>

          {step < 2 ? (
            <button
              type="button"
              onClick={() => setStep((s) => s + 1)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
            >
              下一步
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void finish()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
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
