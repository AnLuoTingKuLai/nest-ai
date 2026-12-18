/**
 * 文学分析工具定义：按路径或 URL 拉取纯文本供 Agent 统计与摘要。
 *
 * 对外接口：export fetchTextFromUrlTool。
 * 依赖与约束：
 * - 拉取相对路径时依赖 PUBLIC_BASE_URL 或 PORT（默认 3333），指向本服务 public 静态资源。
 * - 拉文本失败时返回错误串（不抛错），交给模型自行说明限制。
 */
import { z } from 'zod';
import { tool } from 'langchain';

// ====== 常量 / 配置 ======

/** fetch 超时（毫秒）；大文本或慢网时避免一直挂起 */
const FETCH_TIMEOUT_MS = 120_000;

// ====== 内部辅助 ======

/**
 * 把相对路径收成可 fetch 的绝对 URL。
 * 相对路径（如 /great-gatsby-excerpt.txt）默认指向本服务 public 静态资源。
 *
 * @param url 用户或模型给出的路径/URL
 * @returns 可直接传给 fetch 的绝对 URL 字符串
 */
function resolveFetchUrl(url: string): string {
  const trimmed = url.trim();
  // 已是完整 HTTP(S) 地址时直接使用，不拼接本地基址
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }

  // 未配置 PUBLIC_BASE_URL 时回退到本机端口（与服务监听端口保持一致）
  const port = process.env.PORT ?? '3333';
  const base = process.env.PUBLIC_BASE_URL ?? `http://127.0.0.1:${port}`;
  return new URL(trimmed, base).toString();
}

// ====== 工具执行 ======

/**
 * 按路径/URL 拉取纯文本；失败时返回错误串，交给模型自行说明限制。
 * 相对路径会解析到本服务静态目录（public/）。
 *
 * @param input.url 文档路径或完整 HTTP(S) URL
 * @returns 文档纯文本或失败说明串
 */
export const fetchTextFromUrlTool = tool(
  async ({ url }: { url: string }): Promise<string> => {
    const resolvedUrl = resolveFetchUrl(url);
    console.log('[ai] fetch_text_from_url 开始', { url, resolvedUrl });
    // 为单次拉取挂载超时中止控制，防止慢网或大文件无限阻塞工具调用
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
      const resp = await fetch(resolvedUrl, {
        signal: controller.signal,
      });

      // 非 2xx 状态不抛错，转成可读错误串交由模型向用户解释
      if (!resp.ok) {
        const failed = `Fetch failed: HTTP ${resp.status} ${resp.statusText}`;
        console.log('[ai] fetch_text_from_url 完成', {
          url,
          resolvedUrl,
          failed,
        });
        return failed;
      }

      const text = await resp.text();
      console.log('[ai] fetch_text_from_url 完成', {
        url,
        resolvedUrl,
        textLength: text.length,
      });
      return text;
    } catch (e) {
      // 网络异常或超时中止同样转为错误串返回，避免中断 Agent 流程
      const msg = e instanceof Error ? e.message : String(e);
      const failed = `Fetch failed: ${msg}`;
      console.log('[ai] fetch_text_from_url 完成', {
        url,
        resolvedUrl,
        failed,
      });
      return failed;
    } finally {
      // 无论成功或失败均释放定时器，避免句柄泄漏
      clearTimeout(timeoutId);
    }
  },
  {
    name: 'fetch_text_from_url',
    description:
      '从路径或 URL 拉取文档纯文本，供文学/文档统计、摘要、按行检索。相对路径（如 /great-gatsby-excerpt.txt）由本服务 public 提供。只对用户给出的那一个 URL/路径调用一次，不要探测其它路径；用户未给出路径时不要调用。',
    schema: z.object({ url: z.string().min(1) }),
  },
);
