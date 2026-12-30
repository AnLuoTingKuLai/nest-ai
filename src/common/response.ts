/**
 * 统一组装接口返回，避免每个路由各自拼 code、data、message。
 * 成功码与 Python `core/response.py` 对齐：200 表示业务成功。
 *
 * 对外接口：export SUCCESS_CODE、ApiResponse、success、fail。
 */

// 成功时固定使用 200，前端据此判断业务是否成功
export const SUCCESS_CODE = 200;

/** 统一接口返回。列表接口 data 为数组，详情接口 data 为对象。 */
export interface ApiResponse<T = unknown> {
  /** 业务码，200 表示成功 */
  code: number;
  /** 业务数据，失败时一般为 null */
  data: T | null;
  /** 提示信息 */
  message: string;
}

/**
 * 组装成功响应。
 *
 * @param data 业务数据，列表传数组，详情传对象，没有数据时为 null
 * @param message 提示信息，默认 ok
 * @returns 统一结构的成功响应
 */
export function success<T>(
  data: T | null = null,
  message = 'ok',
): ApiResponse<T> {
  return {
    code: SUCCESS_CODE,
    data,
    message,
  };
}

/**
 * 组装失败响应。
 *
 * @param code 业务码，建议与 HTTP 状态码保持一致，例如 400、404、500
 * @param message 失败原因，给调用方看
 * @param data 失败时的附加数据，默认 null
 * @returns 统一结构的失败响应
 */
export function fail<T = unknown>(
  code: number,
  message: string,
  data: T | null = null,
): ApiResponse<T> {
  return {
    code,
    data,
    message,
  };
}

/**
 * 判断返回值是否已经是统一信封，避免拦截器重复包裹。
 *
 * @param value 控制器原始返回值
 */
export function isApiResponse(value: unknown): value is ApiResponse {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const record = value as Record<string, unknown>;
  return (
    typeof record.code === 'number' &&
    typeof record.message === 'string' &&
    'data' in record
  );
}
