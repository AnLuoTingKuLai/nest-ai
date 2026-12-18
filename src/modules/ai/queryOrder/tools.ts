/**
 * 订单查询工具定义。
 *
 * 对外接口：export queryOrderTool。
 * 依赖与约束：
 * - 当前为演示占位实现，返回固定文案；实际项目中替换成订单数据库查询。
 */
import { z } from 'zod';
import { tool } from 'langchain';

/**
 * 根据订单编号查询订单状态；用户询问订单进度时由 Agent 调用。
 *
 * @param input.orderId 订单编号
 * @returns 订单状态描述文案
 */
export const queryOrderTool = tool(
  async ({ orderId }: { orderId: string }): Promise<string> => {
    console.log('[ai] query_order 开始', { orderId });
    // 实际项目中替换成订单数据库查询
    const result = `订单 ${orderId} 的状态：已发货`;
    console.log('[ai] query_order 完成', { orderId, result });
    return result;
  },
  {
    name: 'query_order',
    description:
      '根据订单编号查询订单状态（发货/物流等）。仅在用户给出订单号或询问订单进度时使用；没有订单号时不要调用。',
    schema: z.object({
      orderId: z.string().describe('订单编号'),
    }),
  },
);
