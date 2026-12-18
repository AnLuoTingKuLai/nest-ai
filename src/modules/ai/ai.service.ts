/**
 * AI 业务服务层：作为 Controller 与各 LangChain/LangGraph 业务链之间的薄转发入口，
 * 本身不持有模型实例、会话状态或业务分支。
 *
 * 对外接口：export AiService（提供 translate、queryOrder、literaryAnalysis，由 AiModule 导出）。
 * 依赖与约束：
 * - translate 子模块在首次导入时会通过顶层 await 初始化本地 Ollama 模型，需确保 Ollama 可用且已配置 OLLAMA_BASE_URL。
 * - queryOrder、literaryAnalysis 依赖 GEMINI_API_KEY（主模型）与 DEEPSEEK_API_KEY（失败回退），每次调用均不跨请求保留记忆。
 * - 文学分析拉取相对路径时依赖本服务 public/ 静态资源（PORT / PUBLIC_BASE_URL）。
 */
import { Injectable } from '@nestjs/common';

import { streamTranslate } from './translate/index.js';
import { runQueryOrder } from './queryOrder/index.js';
import { runLiteraryAnalysis } from './literary/index.js';
import type { TranslateInput, TranslateResult } from './translate/types.js';
import type { QueryOrderInput } from './queryOrder/types.js';
import type { LiteraryInput } from './literary/types.js';
import type { AgentResult } from './types.js';

/** AI 能力统一服务：注入至 AiController 并经 AiModule 导出，将请求原样委托给对应子模块 */
@Injectable()
export class AiService {
  // ====== 对外接口 ======

  /**
   * 翻译：先初译，原文超过 LONG_TEXT_MIN_LENGTH 时再润色。
   * 调用约束：固定走本地 Ollama；底层 streamTranslate 实际通过 invoke 等待完整结果，并非流式推送。
   *
   * @param input 入参对象（language：目标语言，必填；text：待译原文，必填，仅作翻译不作对话指令）
   * @returns translation 为初译译文；polished 为润色译文（短文未润色时为空串）
   */
  translate(input: TranslateInput): Promise<TranslateResult> {
    return streamTranslate(input);
  }

  /**
   * 查询订单：按用户问题中的订单号调用 query_order 工具查询状态；缺订单号时返回追问。
   * 调用约束：当前底层 query_order 为演示占位实现，未连接真实数据库。
   *
   * @param input 入参对象（content：用户原始问题，必填）
   * @returns structuredResponse 为结构化回复（订单结果或追问，未产出时为 null）；agentOutput 为可直接展示的文本
   */
  queryOrder(input: QueryOrderInput): Promise<AgentResult> {
    return runQueryOrder(input);
  }

  /**
   * 文学分析：按用户问题中的 URL 或相对路径拉取纯文本，完成统计与摘要；缺路径时返回追问。
   * 调用约束：相对路径解析到本服务 public/ 目录；拉取失败时以错误串交给模型说明，不直接抛错。
   *
   * @param input 入参对象（content：用户原始问题，必填）
   * @returns structuredResponse 为结构化回复（分析结果或追问，未产出时为 null）；agentOutput 为可直接展示的文本
   */
  literaryAnalysis(input: LiteraryInput): Promise<AgentResult> {
    return runLiteraryAnalysis(input);
  }
}
