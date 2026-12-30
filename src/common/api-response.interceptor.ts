/**
 * 全局响应拦截器：把控制器返回值包成 { code, data, message }。
 * 已是统一信封的返回值原样透传，避免二次包裹。
 *
 * 对外接口：export ApiResponseInterceptor。
 */
import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { map, type Observable } from 'rxjs';

import { isApiResponse, success } from './response.js';

/** 把业务数据包装进统一成功信封 */
@Injectable()
export class ApiResponseInterceptor implements NestInterceptor {
  intercept(
    _context: ExecutionContext,
    next: CallHandler,
  ): Observable<unknown> {
    return next.handle().pipe(
      map((payload) => {
        // 控制器已自行返回 success / fail 时不再包裹
        if (isApiResponse(payload)) {
          return payload;
        }

        // undefined 按 Python 成功响应的空 data 处理
        return success(payload ?? null);
      }),
    );
  }
}
