/**
 * Agent 结果整理：把 createAgent 的 invoke 结果收成结构化回复 + 可展示文本。
 *
 * 对外：export toAgentResult、isAgentStructuredResponse。
 * 说明：订单与文学两个接口共用同一套展示规则。
 */
import type { BaseMessage } from '@langchain/core/messages';

import { AIMessage } from '@langchain/core/messages';

import type {
  AgentResult,
  AgentStructuredResponse,
} from '../types.js';

// ====== 消息 / 结果解析 ======

/**
 * 从消息中取出可展示正文。
 * DeepSeek 等模型的 contentBlocks 常含 reasoning + text；优先取 text，避免把推理块或整段 JSON 暴露给用户。
 *
 * @param message 单条 LangChain 消息
 * @returns 可展示的纯文本，无有效正文时返回空串
 */
function getMessageDisplayText(message: BaseMessage): string {
  // message.text 会自动聚合文本块并跳过非文本内容
  const fromText = message.text?.trim();
  if (fromText) {
    return fromText;
  }

  // 兼容旧版或纯字符串 content 的消息格式
  if (typeof message.content === 'string') {
    return message.content;
  }

  return '';
}

/**
 * 取最后一条有正文的 AI 回复（跳过仅含 tool_calls 的中间轮）。
 *
 * @param messages invoke 返回的 messages 数组
 * @returns 最后一条 AI 消息的正文，未找到时返回空串
 */
function formatLastMessageContent(messages: BaseMessage[]): string {
  // 从末尾向前查找，优先拿到最终回答而非早期的中间思考
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i];
    // 跳过用户消息与工具返回消息
    if (!AIMessage.isInstance(message)) {
      continue;
    }

    const text = getMessageDisplayText(message);
    if (text) {
      return text;
    }
  }

  return '';
}

/**
 * 把结构化回复转成可展示文本。
 * literary / order 优先用模型填的 markdown；clarify 用 question；否则回退 JSON 代码块。
 *
 * @param structuredResponse toolStrategy 产出的对象
 * @returns 面向用户的展示文本或 Markdown 代码块
 */
function formatStructuredResponse(
  structuredResponse: AgentStructuredResponse,
): string {
  // 业务结果分支：优先渲染模型生成的面向用户的 Markdown 正文
  if (
    structuredResponse.kind === 'literary' ||
    structuredResponse.kind === 'order'
  ) {
    const markdown = structuredResponse.markdown.trim();
    if (markdown) {
      return markdown;
    }
  }

  // 缺参追问分支：直接展示向用户追问的问题
  if (structuredResponse.kind === 'clarify') {
    return structuredResponse.question;
  }

  // 兜底：markdown 为空或其他未预期分支时输出格式化 JSON，便于排查与展示
  return `\`\`\`json\n${JSON.stringify(structuredResponse, null, 2)}\n\`\`\``;
}

// ====== 对外接口 ======

/**
 * 判断对象是否为订单 / 文学 / 追问结构化回复（有 kind 判别字段）。
 *
 * @param value 待校验的未知值
 * @returns 是否满足 AgentStructuredResponse 联合类型
 */
export function isAgentStructuredResponse(
  value: unknown,
): value is AgentStructuredResponse {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const kind = (value as { kind?: unknown }).kind;
  return kind === 'literary' || kind === 'order' || kind === 'clarify';
}

/**
 * 把分支 invoke 结果收成对外返回值。
 * 有结构化回复时优先用它生成展示文本；没有时退回最后一条 AI 正文。
 *
 * @param agentResult createAgent 的 invoke 结果
 * @returns 统一格式的 AgentResult（structuredResponse 与 agentOutput）
 */
export function toAgentResult(agentResult: {
  structuredResponse?: unknown;
  messages?: BaseMessage[];
}): AgentResult {
  const rawStructured = agentResult.structuredResponse;
  // 校验不通过时统一置为 null，避免下游拿到非约定结构
  const structuredResponse = isAgentStructuredResponse(rawStructured)
    ? rawStructured
    : null;

  // 有合法结构化结果时由其生成展示文本，否则回退到最后一条有效 AI 正文
  const agentOutput = structuredResponse
    ? formatStructuredResponse(structuredResponse)
    : formatLastMessageContent(agentResult.messages ?? []);

  console.log('[ai] toAgentResult', {
    kind: structuredResponse?.kind ?? null,
    outputLength: agentOutput.length,
  });

  return {
    structuredResponse,
    agentOutput,
  };
}
