const PROBE_GLOBAL = ["https://www.baidu.com/favicon.ico"];
const PROBE_NOCHINA = [
  "https://www.gstatic.com/images/branding/searchlogo/ico/favicon.ico",
  "https://chatgpt.com/favicon.ico",
];

export interface IsChinaByNetworkOptions {
  /**
   * 单个探测请求的超时时间（毫秒）
   * @default 3000
   */
  timeout?: number;
  /**
   * 自定义探针图片。
   * noChina：在中国大陆通常不可达的探针。
   * global：在中国大陆和海外通常都可达的对照探针。
   */
  probes?: {
    noChina?: string[];
    global?: string[];
  };
}

export interface IsChinaByNetworkProbeResult {
  type: "noChina" | "global";
  url: string;
  reachable: boolean;
}

export interface IsChinaByNetworkDetailResult {
  result: boolean | null;
  probes: IsChinaByNetworkProbeResult[];
}

function withCacheBuster(url: string): string {
  const separator = url.includes("?") ? "&" : "?";
  return `${url}${separator}_=${Date.now()}`;
}

/**
 * 通过网络可达性判断是否是中国大陆网络环境（大陆 探测）
 *
 * 原理：同时探测两个资源
 * - 探针：在中国大陆被屏蔽的资源
 * - 对照：在大陆和海外都可达的资源
 *
 * 结果：
 * - 探针可达 → 不在大陆网络（或已走代理），返回 false
 * - 探针不可达但对照可达 → 典型大陆特征，返回 true
 * - 两者都不可达 → 可能离线或被浏览器扩展拦截，返回 null（无法判断）
 *
 * 与语言/时区/字体等设备信号不同，此方法反映的是**当前网络出口**，
 * 更接近服务端（如各类 API）实际看到的用户位置。
 * 注意：这是异步方法，且会产生真实网络请求。
 */
export function isChinaByNetwork(
  options?: IsChinaByNetworkOptions & { detail?: false },
): Promise<boolean | null>;
export function isChinaByNetwork(
  options: IsChinaByNetworkOptions & { detail: true },
): Promise<IsChinaByNetworkDetailResult | null>;
export async function isChinaByNetwork(
  options?: IsChinaByNetworkOptions & { detail?: boolean },
): Promise<boolean | IsChinaByNetworkDetailResult | null> {
  if (typeof Image !== "function") return null;

  const timeout = options?.timeout ?? 3000;
  const noChinaProbes = options?.probes?.noChina ?? PROBE_NOCHINA;
  const globalProbes = options?.probes?.global ?? PROBE_GLOBAL;

  const probe = async (url: string): Promise<boolean> => {
    return new Promise((resolve) => {
      const img = new Image();
      let settled = false;

      const finish = (reachable: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        img.onload = null;
        img.onerror = null;
        resolve(reachable);
      };

      const timer = setTimeout(() => finish(false), timeout);

      img.onload = () => finish(true);
      img.onerror = () => finish(false);
      img.src = withCacheBuster(url);
    });
  };

  const [blockedSiteResults, controlSiteResults] = await Promise.all([
    Promise.all(
      noChinaProbes.map(async (url) => ({
        type: "noChina" as const,
        url,
        reachable: await probe(url),
      })),
    ),
    Promise.all(
      globalProbes.map(async (url) => ({
        type: "global" as const,
        url,
        reachable: await probe(url),
      })),
    ),
  ]);

  const blockedSiteReachable = blockedSiteResults.some(
    ({ reachable }) => reachable,
  );
  const controlSiteReachable = controlSiteResults.some(
    ({ reachable }) => reachable,
  );

  const result = blockedSiteReachable
    ? false
    : controlSiteReachable
      ? true
      : null;

  if (options?.detail) {
    return {
      result,
      probes: [...blockedSiteResults, ...controlSiteResults],
    };
  }

  return result;
}
