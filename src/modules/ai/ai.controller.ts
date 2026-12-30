/**
 * AI HTTP 接口：对外暴露翻译、查询订单、文学分析三个 POST 端点。
 *
 * 对外接口：export AiController（路由前缀 /ai：POST /ai/translate、POST /ai/query-order、POST /ai/literary-analysis）。
 * 依赖与约束：本层只收参、调服务、回统一信封 { code, data, message }。
 */
import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Logger,
  Post,
} from '@nestjs/common';

import { fail, success } from '../../common/response.js';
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
  private readonly logger = new Logger(AiController.name);

  constructor(private readonly aiService: AiService) {}

  // ====== 对外接口 ======

  /**
   * 翻译：初译；原文超过长度阈值时再润色，返回两份正文。
   *
   * @param body 请求体（language：目标语言；text：待译原文）
   * @returns 统一信封，data 含 translation 与 polished
   */
  @Post('translate')
  @HttpCode(HttpStatus.OK)
  async translate(@Body() body: TranslateBody) {
    try {
      const result = await this.aiService.translate({
        language: body.language,
        text: body.text,
      });
      return success(result, '翻译成功');
    } catch (error) {
      this.logger.error(
        '翻译失败',
        error instanceof Error ? error.stack : error,
      );
      return fail(500, '翻译失败');
    }
  }

  /**
   * 查询订单：按问题中的订单号查询状态，缺订单号时返回追问。
   *
   * @param body 请求体（content：用户原始问题）
   * @returns 统一信封，data 含 structuredResponse 与 agentOutput
   */
  @Post('query-order')
  @HttpCode(HttpStatus.OK)
  async queryOrder(@Body() body: QueryOrderBody) {
    try {
      const result = await this.aiService.queryOrder({
        content: body.content,
      });
      return success(result, '查询成功');
    } catch (error) {
      this.logger.error(
        '查询订单失败',
        error instanceof Error ? error.stack : error,
      );
      return fail(500, '查询订单失败');
    }
  }

  /**
   * 文学分析：按问题中的 URL 或相对路径拉取纯文本，完成统计与摘要。
   *
   * @param body 请求体（content：用户原始问题）
   * @returns 统一信封，data 含 structuredResponse 与 agentOutput
   */
  @Post('literary-analysis')
  @HttpCode(HttpStatus.OK)
  async literaryAnalysis(@Body() body: LiteraryAnalysisBody) {
    try {
      const result = await this.aiService.literaryAnalysis({
        content: body.content,
      });
      return success(result, '分析成功');
    } catch (error) {
      this.logger.error(
        '文学分析失败',
        error instanceof Error ? error.stack : error,
      );
      return fail(500, '文学分析失败');
    }
  }
}
