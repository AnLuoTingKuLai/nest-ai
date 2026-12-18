/**
 * 订单查询：按用户问题中的订单号调用 query_order，返回结构化状态与 Markdown。
 *
 * 对外：export runQueryOrder。
 * 依赖与约束：
 * - 依赖环境变量 GEMINI_API_KEY（主模型）与 DEEPSEEK_API_KEY（单次失败回退模型）。
 * - 当前为演示占位实现，工具返回固定文案；实际项目中替换成订单数据库查询。
 * 说明：主模型 Gemini，单次失败再换 DeepSeek；缺订单号时走 clarify 追问。
 */
import type { BaseMessage } from '@langchain/core/messages';
import type { AgentResult } from '../types.js';
import type { QueryOrderInput } from './types.js';

import { MemorySaver } from '@langchain/langgraph';
import {
  createAgent,
  modelFallbackMiddleware,
  toolStrategy,
} from 'langchain';

import { createLlm } from '../llm.js';
import { toAgentResult } from '../shared/agentResult.js';
import { CLARIFY_REPLY_SCHEMA } from '../shared/clarifyReply.js';
import { queryOrderTool } from './tools.js';
import { ORDER_SYSTEM_PROMPT } from './prompt.js';
import { QUERY_ORDER_REPLY_SCHEMA } from './schema.js';

// ====== 类型定义 ======

/** invoke 原始返回值：上层经 toAgentResult 整理 */
interface OrderAgentInvokeResult {
  /** toolStrategy 产出的原始结构化对象，需经 isAgentStructuredResponse 校验 */
  structuredResponse?: unknown;
  /** 本次 Agent 运行的完整消息轨迹 */
  messages?: BaseMessage[];
}

// ====== 常量 / 配置 ======

/** 订单接口主模型；单次调用失败后再换 FALLBACK_LLM_NAME */
const PRIMARY_LLM_NAME = 'gemini-3-flash-preview';

/** Gemini 单次调用失败后的备用模型 */
const FALLBACK_LLM_NAME = 'deepseek-flash';

/** 本接口 checkpointer 线程，与文学接口分开，避免串状态 */
const ORDER_THREAD_ID = 'query-order';

// ====== 分支执行 ======

/**
 * 跑订单查询 Agent：只挂 query_order，Gemini 优先，失败后同一轮改走 DeepSeek。
 * 每次运行新建 MemorySaver，不把上一问的工具过程留到下一次。
 * @param content 用户原问题
 * @returns createAgent 的 invoke 结果
 */
async function invokeAgent(content: string): Promise<OrderAgentInvokeResult> {
  console.log('[ai] queryOrder.invokeAgent 开始', {
    contentLength: content.length,
    primary: PRIMARY_LLM_NAME,
    fallback: FALLBACK_LLM_NAME,
  });
  // 主模型：默认优先调用；单次调用失败时，由下方 modelFallbackMiddleware 自动切换到 fallbackModel
  const primaryModel = await createLlm(PRIMARY_LLM_NAME);
  // 备用模型：仅在主模型单次调用异常时接管当前请求
  const fallbackModel = await createLlm(FALLBACK_LLM_NAME);
  const agent = createAgent({
    model: primaryModel,
    // 仅挂载订单查询工具，限制 Agent 行为边界
    tools: [queryOrderTool],
    systemPrompt: ORDER_SYSTEM_PROMPT,
    // 限定最终只能产出订单结果或缺参追问两种结构化格式
    responseFormat: toolStrategy([
      QUERY_ORDER_REPLY_SCHEMA,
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
        thread_id: ORDER_THREAD_ID,
      },
    },
  );
  // 仅用于日志观测，安全读取未校验对象的 kind 字段
  console.log('[ai] queryOrder.invokeAgent 完成', {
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
 * 查询订单：根据用户问题中的订单号返回状态与 Markdown。
 *
 * @param input content 为用户原问题
 * @returns 整理后的 AgentResult（含 structuredResponse 与 agentOutput）
 */
export async function runQueryOrder(
  input: QueryOrderInput,
): Promise<AgentResult> {
  console.log('[ai] runQueryOrder 开始', {
    contentLength: input.content.length,
  });
  const agentResult = await invokeAgent(input.content);
  const result = toAgentResult(agentResult);
  console.log('[ai] runQueryOrder 完成', {
    kind: result.structuredResponse?.kind ?? null,
    outputLength: result.agentOutput.length,
  });
  return result;
}
