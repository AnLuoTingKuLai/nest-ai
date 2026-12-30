/**
 * 全局异常过滤器：把未捕获异常也收成 { code, data, message }。
 * HTTP 状态码保持 Nest 原值，便于 404 等路由级错误仍按 REST 语义返回。
 *
 * 对外接口：export ApiExceptionFilter。
 */
import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { Response } from 'express';

import { fail } from './response.js';

/**
 * 从 HttpException 或普通 Error 中取出给调用方看的文案。
 *
 * @param exception 未捕获异常
 */
function readExceptionMessage(exception: unknown): string {
  if (exception instanceof HttpException) {
    const response = exception.getResponse();
    if (typeof response === 'string') {
      return response;
    }

    if (response && typeof response === 'object' && 'message' in response) {
      const message = (response as { message: string | string[] }).message;
      if (Array.isArray(message)) {
        return message.join('; ');
      }
      if (typeof message === 'string') {
        return message;
      }
    }

    return exception.message;
  }

  if (exception instanceof Error) {
    return exception.message;
  }

  return '服务器内部错误';
}

/** 未捕获异常统一转成失败信封 */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const response = http.getResponse<Response>();

    // 业务码与 HTTP 状态对齐，便于前端同时看 status 和 body.code
    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    if (exception instanceof HttpException) {
      status = exception.getStatus();
    }

    response.status(status).json(fail(status, readExceptionMessage(exception)));
  }
}
