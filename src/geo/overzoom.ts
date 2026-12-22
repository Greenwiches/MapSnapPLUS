export interface AncestorTileCrop {
  z: number;
  x: number;
  y: number;
  /** 祖先瓦片内部裁剪区域（0~1 归一化比例，可直接乘以源图片宽高） */
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

/**
 * 计算目标瓦片 (z, x, y) 在某个上级祖先层级 ancestorZ 中对应的子块裁剪比例，
 * 用于离线 Overzoom 放大顶替（消除超出已下载级别时的灰色网格）
 */
export function findAncestorTileCrop(
  z: number,
  x: number,
  y: number,
  ancestorZ: number
): AncestorTileCrop | null {
  if (ancestorZ < 0 || ancestorZ >= z) return null;
  const dz = z - ancestorZ;
  const scale = Math.pow(2, dz);
  const ax = Math.floor(x / scale);
  const ay = Math.floor(y / scale);
  const localX = x - ax * scale;
  const localY = y - ay * scale;
  const frac = 1 / scale;
  return {
    z: ancestorZ,
    x: ax,
    y: ay,
    sx: localX * frac,
    sy: localY * frac,
    sw: frac,
    sh: frac,
  };
}
