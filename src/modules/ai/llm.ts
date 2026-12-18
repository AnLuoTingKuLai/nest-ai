/**
 * 多模型启动器：按调用方传入的模型名，从映射表读取该模型自己的环境变量并创建 LLM。
 *
 * 对外：export createLlm、DEFAULT_DEEPSEEK_MODEL。
 * 依赖 .env：DEFAULT_MODEL 为默认模型名；密钥与基址见 DEEPSEEK_API_KEY / GEMINI_API_KEY / OLLAMA_BASE_URL。
 * 可传入：ollama、deepseek-flash、gemini-3-flash-preview。
 * 各业务链自行 createLlm，不在此做模块级单例，避免 import 时抢先建连。
 */
import { initChatModel } from 'langchain/chat_models/universal';

// ====== 类型定义 ======

/** 已接入的模型供应商 */
type AiProvider = 'ollama' | 'deepseek' | 'google-genai';

/** 调用方传入的模型名 */
type LlmName = 'ollama' | 'deepseek-flash' | 'gemini-3-flash-preview';

/** 交给 initChatModel 的第二参数 */
interface LlmInitOption {
  /** 供应商包：ollama / deepseek / google-genai，决定 initChatModel 加载哪个类 */
  modelProvider: AiProvider;
  /** 云端密钥；Ollama 本地不需要 */
  apiKey?: string;
  /** 请求基址；不配时 DeepSeek、Gemini 走各自官方地址 */
  baseUrl?: string;
  /** 仅 Ollama：关闭模型默认的长思考 */
  think?: boolean;
  /** DeepSeek 请求体附加参数；关闭思考，避免工具调用和翻译被思考过程拖慢 */
  modelKwargs?: {
    /** 显式关闭深度思考模式 */
    thinking: { type: 'disabled' };
    /** 推理力度；关闭思考后暂不生效，保留便于后续开启 */
    reasoning_effort: 'low';
  };
}

/** getModelConfig 的返回值：供应商模型 ID + initChatModel 选项 */
interface ModelConfig {
  /** 传给 initChatModel 的第一个参数，是供应商侧的模型 ID，不是调用方传入的名字 */
  modelId: string;
  /** 传给 initChatModel 的第二个参数，包含供应商标识、鉴权及模型特性配置 */
  modelFields: LlmInitOption;
}

// ====== 环境变量 ======

/**
 * 读取 process.env 并去掉首尾空白。
 *
 * @param value 环境变量原始值
 * @returns 去除首尾空白后的字符串，未设置时返回空串
 */
function readEnv(value: string | undefined): string {
  return (value || '').trim();
}

// ====== 常量 / 配置 ======

/** .env 未配置 DEFAULT_MODEL 时的兜底模型名 */
export const DEFAULT_DEEPSEEK_MODEL = 'deepseek-flash';

/**
 * 模型名 → initChatModel 的 modelId 与 modelFields。
 * 注意：环境变量在模块首次加载时即求值，因此 .env 需在导入本模块前完成加载。
 * 新增模型时直接在这里写完整配置，不要和其他模型共用变量名。
 */
const LLM_OPTIONS_MAP: Record<LlmName, ModelConfig> = {
  ollama: {
    // 本地模型 ID 固定；调用方传入的是 ollama，不是这个 ID
    modelId: 'deepseek-r1:8b',
    modelFields: {
      modelProvider: 'ollama',
      // 去掉末尾斜杠，避免和 Ollama 接口路径拼出双斜杠
      baseUrl: readEnv(process.env.OLLAMA_BASE_URL).replace(/\/$/, ''),
      // deepseek-r1 默认会长思考，工具调用和翻译先关掉
      think: false,
    },
  },
  'deepseek-flash': {
    // 云端模型 ID 固定，与映射表 key 相同
    modelId: 'deepseek-flash',
    modelFields: {
      modelProvider: 'deepseek',
      apiKey: readEnv(process.env.DEEPSEEK_API_KEY),
      modelKwargs: {
        // 官方默认开思考；关闭后下面的 effort 暂无效果，保留便于以后再开
        thinking: { type: 'disabled' },
        // eslint-disable-next-line camelcase -- DeepSeek API 固定字段
        reasoning_effort: 'low',
      },
    },
  },
  'gemini-3-flash-preview': {
    // 云端模型 ID 固定，与映射表 key 相同
    modelId: 'gemini-3-flash-preview',
    modelFields: {
      modelProvider: 'google-genai',
      // Google AI Studio 密钥，不与 DeepSeek、Ollama 共用变量
      apiKey: readEnv(process.env.GEMINI_API_KEY),
    },
  },
};

// ====== 工具 / 内部函数 ======

/**
 * 判断调用方传入的名字是否已在映射表登记。
 *
 * @param modelName createLlm 收到的模型名
 * @returns 是否为已支持的 LlmName
 */
function isLlmName(modelName: string): modelName is LlmName {
  return modelName in LLM_OPTIONS_MAP;
}

/**
 * 按模型名取出 initChatModel 需要的 modelId 和 modelFields。
 * 未登记或为空时直接抛错，避免传入无效参数给供应商 SDK。
 *
 * @param modelName ollama、deepseek-flash 或 gemini-3-flash-preview
 * @returns 对应的供应商模型 ID 与初始化选项
 */
function getModelConfig(modelName: string | undefined): ModelConfig {
  if (!modelName || !isLlmName(modelName)) {
    throw new Error(`LLM_OPTIONS_MAP 未登记模型 "${modelName || ''}"`);
  }

  return LLM_OPTIONS_MAP[modelName];
}

// ====== 对外接口 ======

/**
 * 按模型名创建对应 LLM。三个供应商都走 initChatModel。
 *
 * @param modelName ollama、deepseek-flash 或 gemini-3-flash-preview；空字符串时改用 DEFAULT_MODEL，再兜底 DEFAULT_DEEPSEEK_MODEL
 * @returns 初始化完成的 LangChain 通用聊天模型实例
 */
export async function createLlm(modelName = '') {
  // 优先级：调用方显式传入 > 环境变量 DEFAULT_MODEL > 兜底常量
  const resolvedName =
    modelName || readEnv(process.env.DEFAULT_MODEL) || DEFAULT_DEEPSEEK_MODEL;
  console.log('[ai] createLlm 开始', { modelName: resolvedName });
  // 校验并解析出供应商模型 ID 与初始化字段
  const config = getModelConfig(resolvedName);
  const model = await initChatModel(config.modelId, config.modelFields);
  console.log('[ai] createLlm 完成', {
    modelName: resolvedName,
    modelId: config.modelId,
    provider: config.modelFields.modelProvider,
  });
  return model;
}
