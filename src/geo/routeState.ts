import type { CachedRoute, SavedPoi } from '../types/models';

/**
 * 判断行程缓存路线是否因点位增删或顺序调整而过期
 */
export function isRouteStale(
  route: CachedRoute | undefined,
  orderedTripPois: SavedPoi[]
): boolean {
  if (!route) return false;
  if (route.isSinglePoint) return false;
  const currentIds = orderedTripPois.map((p) => p.id);
  const cachedIds = route.waypointPoiIds;
  if (currentIds.length !== cachedIds.length) return true;
  for (let i = 0; i < currentIds.length; i++) {
    if (currentIds[i] !== cachedIds[i]) return true;
  }
  return false;
}
