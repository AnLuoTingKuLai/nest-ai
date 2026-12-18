/**
 * AI HTTP 接口：对外暴露翻译、查询订单、文学分析三个 POST 端点。
 *
 * 对外接口：export AiController（路由前缀 /ai：POST /ai/translate、POST /ai/query-order、POST /ai/literary-analysis）。
 * 依赖与约束：所有业务均委托给注入的 AiService，本层仅做请求体透传，不持有状态。
 */
import { Body, Controller, Post } from '@nestjs/common';

import { AiService } from './ai.service.js';

// ====== 类型定义 ======

/** POST /ai/translate 请求体 */
interface TranslateBody {
  /** 目标语言 */
  language: string;
  /** 待译原文，仅作翻译不作对话指令 */
  text: string;
}

/** POST /ai/query-order 请求体 */
interface QueryOrderBody {
  /** 用户原始问题（含订单号时可直接查，缺失时返回追问） */
  content: string;
}

/** POST /ai/literary-analysis 请求体 */
interface LiteraryAnalysisBody {
  /** 用户原始问题（含文档 URL 或相对路径时拉取分析，缺失时返回追问） */
  content: string;
}

/** AI 路由控制器：负责接收 HTTP 请求并转发至 AiService */
@Controller('ai')
export class AiController {
  constructor(private readonly aiService: AiService) {}

  // ====== 对外接口 ======

  /**
   * 翻译：返回初译与润色两份正文（短文未润色时 polished 为空串）。
   *
   * @param body 请求体（language：目标语言；text：待译原文）
   * @returns 包含 translation 与 polished 的翻译结果
   */
  @Post('translate')
  translate(@Body() body: TranslateBody) {
    debugger
    return this.aiService.translate({
      language: body.language,
      text: body.text,
    });
  }

  /**
   * 查询订单：按问题中的订单号查询状态，缺订单号时返回追问。
   *
   * @param body 请求体（content：用户原始问题）
   * @returns 包含 structuredResponse 与 agentOutput 的 Agent 结果
   */
  @Post('query-order')
  queryOrder(@Body() body: QueryOrderBody) {
    return this.aiService.queryOrder({
      content: body.content,
    });
  }

  /**
   * 文学分析：按问题中的 URL 或相对路径拉取纯文本，完成统计与摘要。
   *
   * @param body 请求体（content：用户原始问题）
   * @returns 包含 structuredResponse 与 agentOutput 的 Agent 结果
   */
  @Post('literary-analysis')
  literaryAnalysis(@Body() body: LiteraryAnalysisBody) {
    return this.aiService.literaryAnalysis({
      content: body.content,
    });
  }
}
