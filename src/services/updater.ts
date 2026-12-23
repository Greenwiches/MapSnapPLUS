import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { APP_VERSION, GITHUB_LATEST_RELEASE_API, GITHUB_RELEASES_URL } from '../config/version';

export interface GithubReleaseInfo {
  version: string;
  tagName: string;
  name: string;
  notes: string;
  htmlUrl: string;
  publishedAt: string;
  apkDownloadUrl?: string;
  apkFileName?: string;
  apkSizeBytes?: number;
}

function parseSemverParts(raw: string): number[] {
  const clean = raw.trim().replace(/^v/i, '').split(/[-+]/)[0];
  return clean.split('.').map((p) => {
    const n = parseInt(p, 10);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  });
}

/** 比较语义版本号：a > b 返回 1，a < b 返回 -1，相等返回 0 */
export function compareSemver(a: string, b: string): number {
  const pa = parseSemverParts(a);
  const pb = parseSemverParts(b);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

interface RawGithubRelease {
  tag_name?: string;
  name?: string;
  body?: string;
  html_url?: string;
  published_at?: string;
  assets?: Array<{
    name?: string;
    browser_download_url?: string;
    size?: number;
  }>;
}

/** 检查 GitHub 最新 Release 是否高于当前 APP_VERSION */
export async function checkLatestGithubRelease(): Promise<{
  hasUpdate: boolean;
  release?: GithubReleaseInfo;
  error?: string;
}> {
  try {
    let data: RawGithubRelease;
    if (Capacitor.isNativePlatform()) {
      const res = await CapacitorHttp.get({
        url: GITHUB_LATEST_RELEASE_API,
        headers: { Accept: 'application/vnd.github+json' },
        connectTimeout: 8000,
        readTimeout: 8000,
      });
      if (res.status === 404) {
        return { hasUpdate: false };
      }
      if (res.status < 200 || res.status >= 300) {
        return { hasUpdate: false, error: `检查更新失败 (HTTP ${res.status})` };
      }
      data = (typeof res.data === 'string' ? JSON.parse(res.data) : res.data) as RawGithubRelease;
    } else {
      const ctrl = new AbortController();
      const timer = window.setTimeout(() => ctrl.abort(), 8000);
      try {
        const res = await fetch(GITHUB_LATEST_RELEASE_API, {
          headers: { Accept: 'application/vnd.github+json' },
          signal: ctrl.signal,
        });
        if (res.status === 404) return { hasUpdate: false };
        if (!res.ok) return { hasUpdate: false, error: `检查更新失败 (HTTP ${res.status})` };
        data = (await res.json()) as RawGithubRelease;
      } finally {
        window.clearTimeout(timer);
      }
    }

    const tag = data.tag_name ?? '';
    if (!tag) return { hasUpdate: false };

    const apkAsset = (data.assets ?? []).find((a) =>
      (a.name ?? '').toLowerCase().endsWith('.apk')
    );

    const release: GithubReleaseInfo = {
      version: tag.replace(/^v/i, ''),
      tagName: tag,
      name: data.name || tag,
      notes: (data.body ?? '').trim(),
      htmlUrl: data.html_url || GITHUB_RELEASES_URL,
      publishedAt: data.published_at ?? '',
      apkDownloadUrl: apkAsset?.browser_download_url,
      apkFileName: apkAsset?.name,
      apkSizeBytes: apkAsset?.size,
    };

    const hasUpdate = compareSemver(release.version, APP_VERSION) > 0;
    return { hasUpdate, release };
  } catch {
    return { hasUpdate: false, error: '当前网络无法连接 GitHub，请稍后再试' };
  }
}
