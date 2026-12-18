/**
 * 文学分析：按用户问题中的 URL/路径拉取文本，统计并摘要，返回结构化结果与 Markdown。
 *
 * 对外：export runLiteraryAnalysis。
 * 依赖与约束：
 * - 依赖环境变量 GEMINI_API_KEY（主模型）、DEEPSEEK_API_KEY（失败回退）；拉取相对路径时依赖 PUBLIC_BASE_URL 或 PORT（默认 3333）。
 * - 拉文本失败时返回错误串（不抛错），交给模型自行说明限制。
 * 说明：主模型 Gemini，单次失败再换 DeepSeek；缺 URL/路径时走 clarify 追问。
 */
import type { BaseMessage } from '@langchain/core/messages';
import type { AgentResult } from '../types.js';
import type { LiteraryInput } from './types.js';

import { MemorySaver } from '@langchain/langgraph';
import {
  createAgent,
  modelFallbackMiddleware,
  toolStrategy,
} from 'langchain';

import { createLlm } from '../llm.js';
import { toAgentResult } from '../shared/agentResult.js';
import { CLARIFY_REPLY_SCHEMA } from '../shared/clarifyReply.js';
import { fetchTextFromUrlTool } from './tools.js';
import { LITERARY_REPLY_SCHEMA } from './schema.js';
import { LITERARY_SYSTEM_PROMPT } from './prompt.js';

// ====== 类型定义 ======

/** invoke 原始返回值：上层经 toAgentResult 整理 */
interface LiteraryAgentInvokeResult {
  /** toolStrategy 产出的原始结构化对象，需经 isAgentStructuredResponse 校验 */
  structuredResponse?: unknown;
  /** 本次 Agent 运行的完整消息轨迹 */
  messages?: BaseMessage[];
}

// ====== 常量 / 配置 ======

/** 文学接口主模型；单次调用失败后再换 FALLBACK_LLM_NAME */
const PRIMARY_LLM_NAME = 'gemini-3-flash-preview';

/** Gemini 单次调用失败后的备用模型 */
const FALLBACK_LLM_NAME = 'deepseek-flash';

/** 本接口 checkpointer 线程，与订单接口分开，避免串状态 */
const LITERARY_THREAD_ID = 'literary-analysis';

// ====== 分支执行 ======

/**
 * 跑文学分析 Agent：只挂 fetch_text_from_url，Gemini 优先，失败后同一轮改走 DeepSeek。
 * 每次运行新建 MemorySaver，不把上一问的工具过程留到下一次。
 * @param content 用户原问题
 * @returns createAgent 的 invoke 结果
 */
async function invokeAgent(
  content: string,
): Promise<LiteraryAgentInvokeResult> {
  console.log('[ai] literary.invokeAgent 开始', {
    contentLength: content.length,
    primary: PRIMARY_LLM_NAME,
    fallback: FALLBACK_LLM_NAME,
  });
  // 预先创建主备模型，主模型单次调用异常时由 modelFallbackMiddleware 自动切换
  const primaryModel = await createLlm(PRIMARY_LLM_NAME);
  const fallbackModel = await createLlm(FALLBACK_LLM_NAME);
  const agent = createAgent({
    model: primaryModel,
    // 仅挂载文本拉取工具，限制 Agent 行为边界
    tools: [fetchTextFromUrlTool],
    systemPrompt: LITERARY_SYSTEM_PROMPT,
    // 限定最终只能产出文学分析结果或缺参追问两种结构化格式
    responseFormat: toolStrategy([
      LITERARY_REPLY_SCHEMA,
      CLARIFY_REPLY_SCHEMA,
    ]),
    middleware: [modelFallbackMiddleware(fallbackModel)],
    // 每次调用新建内存检查点，隔离各次请求的工具调用上下文
    checkpointer: new MemorySaver(),
  });

  const agentResult = await agent.invoke(
    { messages: [{ role: 'user', content }] },
    {
      configurable: {
        // LangGraph checkpointer 约定字段名为 thread_id
        // eslint-disable-next-line camelcase -- LangGraph API 固定字段
        thread_id: LITERARY_THREAD_ID,
      },
    },
  );
  // 仅用于日志观测，安全读取未校验对象的 kind 字段
  console.log('[ai] literary.invokeAgent 完成', {
    messageCount: agentResult.messages?.length ?? 0,
    kind:
      agentResult.structuredResponse &&
      typeof agentResult.structuredResponse === 'object'
        ? ((agentResult.structuredResponse as { kind?: string }).kind ?? null)
        : null,
  });
  return agentResult;
}

// ====== 对外接口 ======

/**
 * 文学分析：根据用户问题中的文档 URL/路径做统计与摘要。
 *
 * @param input content 为用户原问题
 * @returns 整理后的 AgentResult（含 structuredResponse 与 agentOutput）
 */
export async function runLiteraryAnalysis(
  input: LiteraryInput,
): Promise<AgentResult> {
  console.log('[ai] runLiteraryAnalysis 开始', {
    contentLength: input.content.length,
  });
  const agentResult = await invokeAgent(input.content);
  const result = toAgentResult(agentResult);
  console.log('[ai] runLiteraryAnalysis 完成', {
    kind: result.structuredResponse?.kind ?? null,
    outputLength: result.agentOutput.length,
  });
  return result;
}
