export type PoiRenderMode = 'hidden' | 'dot' | 'full';

export interface PoiLodInput {
  zoom: number;
  revealZoom: number;
  isSelected: boolean;
  isActiveTrip: boolean;
  isNavigatingTarget?: boolean;
}

/**
 * 计算永久保存 POI 在当前缩放级别下的显示模式（实现用户要求的“放大地图才浮现”）
 * - 选中点 / 导航目标点：任意级别都完整高亮显示
 * - 当前行程点：缩放 >= revealZoom - 1 完整徽章，低缩放精巧圆点
 * - 其他永久收藏点：缩放 >= revealZoom 完整高亮显示；>= 11 显示精巧圆点；< 11 隐藏保持底图干净
 */
export function computePoiRenderMode(input: PoiLodInput): PoiRenderMode {
  const { zoom, revealZoom, isSelected, isActiveTrip, isNavigatingTarget } = input;
  if (isSelected || isNavigatingTarget) return 'full';

  const threshold = Math.max(10, Math.min(18, revealZoom));

  if (isActiveTrip) {
    return zoom >= threshold - 1 ? 'full' : 'dot';
  }

  if (zoom >= threshold) return 'full';
  if (zoom >= 11) return 'dot';
  return 'hidden';
}
