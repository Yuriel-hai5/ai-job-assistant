// ========================================
// AI求职助手 - 核心逻辑
// ========================================

const pdfjsLib = window.pdfjsLib;

// 设置pdf.js worker路径
pdfjsLib.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('lib/pdf.worker.min.js');

// ========================================
// 常量定义
// ========================================
const STORAGE_KEYS = {
  API_CONFIG: 'apiConfig',
  SETTINGS: 'settings',
  RESUME_TEXT: 'resumeText',
  RESUME_NAME: 'resumeName'
};

// AI服务商配置
const AI_PROVIDERS = {
  deepseek: {
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1/chat/completions',
    defaultModel: 'deepseek-chat'
  },
  openai: {
    name: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1/chat/completions',
    defaultModel: 'gpt-4o-mini'
  },
  qwen: {
    name: '通义千问',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions',
    defaultModel: 'qwen-plus'
  },
  zhipu: {
    name: '智谱AI',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4/chat/completions',
    defaultModel: 'glm-4-flash'
  }
};

// ========================================
// DOM元素
// ========================================
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

const elements = {
  // Tab
  tabBtns: $$('.tab-btn'),
  tabPanels: $$('.tab-panel'),
  // 简历
  resumeArea: $('#resumeArea'),
  resumeUpload: $('#resumeUpload'),
  resumeInfo: $('#resumeInfo'),
  resumeFileName: $('#resumeFileName'),
  removeResume: $('#removeResume'),
  resumeInput: $('#resumeInput'),
  // JD
  jdInput: $('#jdInput'),
  // 分析
  analyzeBtn: $('#analyzeBtn'),
  loadingArea: $('#loadingArea'),
  resultArea: $('#resultArea'),
  // 结果
  salaryAlert: $('#salaryAlert'),
  salaryAlertText: $('#salaryAlertText'),
  matchList: $('#matchList'),
  mismatchList: $('#mismatchList'),
  negativeSection: $('#negativeSection'),
  negativeList: $('#negativeList'),
  greetingCard: $('#greetingCard'),
  copyGreetingBtn: $('#copyGreetingBtn'),
  // 配置
  salaryMin: $('#salaryMin'),
  salaryMax: $('#salaryMax'),
  negativeKeywords: $('#negativeKeywords'),
  saveSettingsBtn: $('#saveSettingsBtn'),
  saveTip: $('#saveTip'),
  // API
  aiProvider: $('#aiProvider'),
  apiKey: $('#apiKey'),
  modelName: $('#modelName'),
  toggleKeyVisibility: $('#toggleKeyVisibility'),
  saveApiBtn: $('#saveApiBtn'),
  apiSaveTip: $('#apiSaveTip')
};

// ========================================
// 状态
// ========================================
let resumeText = '';
let greetingText = '';

// ========================================
// 初始化
// ========================================
document.addEventListener('DOMContentLoaded', init);

async function init() {
  bindTabSwitch();
  bindResumeUpload();
  bindAnalysis();
  bindSettings();
  bindApiConfig();
  await loadSavedData();
}

// ========================================
// Tab切换
// ========================================
function bindTabSwitch() {
  elements.tabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const tabName = btn.dataset.tab;
      elements.tabBtns.forEach(b => b.classList.remove('active'));
      elements.tabPanels.forEach(p => p.classList.remove('active'));
      btn.classList.add('active');
      $(`#tab-${tabName}`).classList.add('active');
    });
  });
}

// ========================================
// 简历上传与解析
// ========================================
function bindResumeUpload() {
  // 点击上传
  elements.resumeUpload.addEventListener('click', () => {
    elements.resumeInput.click();
  });

  // 文件选择
  elements.resumeInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file) handleResumeFile(file);
  });

  // 拖拽
  elements.resumeArea.addEventListener('dragover', (e) => {
    e.preventDefault();
    elements.resumeArea.classList.add('drag-over');
  });

  elements.resumeArea.addEventListener('dragleave', () => {
    elements.resumeArea.classList.remove('drag-over');
  });

  elements.resumeArea.addEventListener('drop', (e) => {
    e.preventDefault();
    elements.resumeArea.classList.remove('drag-over');
    const file = e.dataTransfer.files[0];
    if (file && file.type === 'application/pdf') {
      handleResumeFile(file);
    } else if (file) {
      alert('仅支持PDF格式文件');
    }
  });

  // 移除简历
  elements.removeResume.addEventListener('click', () => {
    resumeText = '';
    chrome.storage.local.remove([STORAGE_KEYS.RESUME_TEXT, STORAGE_KEYS.RESUME_NAME]);
    elements.resumeUpload.style.display = 'flex';
    elements.resumeInfo.style.display = 'none';
    elements.resumeInput.value = '';
  });
}

async function handleResumeFile(file) {
  try {
    const arrayBuffer = await file.arrayBuffer();
    const text = await extractPdfText(arrayBuffer);
    resumeText = text;

    // 保存到storage
    chrome.storage.local.set({
      [STORAGE_KEYS.RESUME_TEXT]: text,
      [STORAGE_KEYS.RESUME_NAME]: file.name
    });

    // 更新UI
    elements.resumeFileName.textContent = file.name;
    elements.resumeUpload.style.display = 'none';
    elements.resumeInfo.style.display = 'flex';
  } catch (err) {
    alert('简历解析失败，请确认是有效的PDF文件：' + err.message);
  }
}

async function extractPdfText(arrayBuffer) {
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  const pages = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const strings = content.items.map(item => item.str);
    pages.push(strings.join(' '));
  }
  return pages.join('\n');
}

// ========================================
// 岗位分析
// ========================================
function bindAnalysis() {
  elements.analyzeBtn.addEventListener('click', startAnalysis);

  elements.copyGreetingBtn.addEventListener('click', () => {
    if (!greetingText) return;
    navigator.clipboard.writeText(greetingText).then(() => {
      elements.copyGreetingBtn.classList.add('copied');
      elements.copyGreetingBtn.querySelector('span').textContent = '已复制';
      setTimeout(() => {
        elements.copyGreetingBtn.classList.remove('copied');
        elements.copyGreetingBtn.querySelector('span').textContent = '复制文案';
      }, 2000);
    });
  });
}

async function startAnalysis() {
  const jd = elements.jdInput.value.trim();

  if (!resumeText) {
    alert('请先上传简历');
    return;
  }
  if (!jd) {
    alert('请粘贴岗位JD');
    return;
  }

  // 获取API配置
  const apiConfig = await getApiConfig();
  if (!apiConfig) return;

  // 获取筛选配置
  const settings = await getSettings();

  // 显示加载
  elements.analyzeBtn.disabled = true;
  elements.loadingArea.style.display = 'flex';
  elements.resultArea.style.display = 'none';

  try {
    // 构建prompt
    const prompt = buildAnalysisPrompt(resumeText, jd, settings);

    // 调用AI
    const responseText = await callAI(apiConfig, prompt);

    // 解析结果
    const result = parseAIResponse(responseText);

    // 薪资本地检查
    checkSalary(jd, settings);

    // 显示结果
    displayResult(result);
  } catch (err) {
    alert('分析失败：' + err.message);
  } finally {
    elements.analyzeBtn.disabled = false;
    elements.loadingArea.style.display = 'none';
  }
}

function buildAnalysisPrompt(resumeText, jd, settings) {
  let salaryHint = '';
  if (settings.salaryMin || settings.salaryMax) {
    salaryHint = `\n求职者期望薪资区间：${settings.salaryMin || '不限'}-${settings.salaryMax || '不限'} 元/月。如果JD中的薪资范围与期望不匹配，请在薪资匹配项中标注"不匹配"。`;
  }

  let negativeHint = '';
  if (settings.negativeKeywords.length > 0) {
    negativeHint = `\n求职者不接受的岗位特征（负面关键词）：${settings.negativeKeywords.join('、')}。请检查JD中是否包含这些内容，如果有请在"负面关键词命中"中列出。`;
  }

  return `你是一个专业的求职顾问。请根据求职者的简历和岗位JD，进行匹配度分析。

## 求职者简历
${resumeText}

## 岗位JD
${jd}
${salaryHint}${negativeHint}

## 请严格按照以下JSON格式返回结果（不要添加任何其他文字，只返回JSON）：
{
  "matches": ["匹配点1", "匹配点2", ...],
  "mismatches": ["不匹配点1", "不匹配点2", ...],
  "negativeHits": ["命中的负面关键词及对应JD原文内容1", ...],
  "greeting": "一段用于BOSS直聘的打招呼文案，100-150字，基于匹配点来写，突出求职者的优势，语气自然亲切，不要过于正式"
}

要求：
1. matches列出简历与JD匹配的技能、经验、学历等
2. mismatches列出简历与JD不匹配的地方
3. negativeHits只在JD中确实包含负面关键词时才列出，没有则为空数组
4. greeting是基于匹配点写的个性化打招呼语，让招聘者有回复的欲望
5. 每个列表项简洁明了，一句话说清楚`;
}

async function callAI(apiConfig, prompt) {
  const provider = AI_PROVIDERS[apiConfig.provider];
  const baseUrl = provider.baseUrl;
  const model = apiConfig.model || provider.defaultModel;

  const body = {
    model: model,
    messages: [
      { role: 'user', content: prompt }
    ],
    temperature: 0.3,
    max_tokens: 2000
  };

  const response = await fetch(baseUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiConfig.apiKey}`
    },
    body: JSON.stringify(body)
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.error?.message || `API请求失败 (${response.status})`);
  }

  const data = await response.json();
  let content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error('AI返回内容为空');

  // 提取JSON（可能被```json包裹）
  const jsonMatch = content.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error('AI返回格式异常，无法解析');
  content = jsonMatch[0];

  return content;
}

function parseAIResponse(jsonStr) {
  try {
    return JSON.parse(jsonStr);
  } catch (e) {
    throw new Error('AI返回的JSON解析失败');
  }
}

function checkSalary(jd, settings) {
  if (!settings.salaryMin && !settings.salaryMax) {
    elements.salaryAlert.style.display = 'none';
    return;
  }

  // 尝试从JD中提取薪资数字
  const salaryPatterns = [
    /(\d+\.?\d*)\s*[-~至到]\s*(\d+\.?\d*)\s*万/,
    /(\d+)\s*[-~至到]\s*(\d+)\s*[kK千]/,
    /(\d+)\s*[-~至到]\s*(\d+)/,
    /(\d+)[kK]\s*[-~至到]\s*(\d+)[kK]/
  ];

  let jdMin = null, jdMax = null, isWan = false;
  for (const pattern of salaryPatterns) {
    const match = jd.match(pattern);
    if (match) {
      jdMin = parseFloat(match[1]);
      jdMax = parseFloat(match[2]);
      // "万"单位转换为元（月薪=万*10000）
      if (pattern.source.includes('万')) {
        isWan = true;
        jdMin = Math.round(jdMin * 10000);
        jdMax = Math.round(jdMax * 10000);
      }
      // K单位转换为元
      if (jd.toLowerCase().includes('k') && !isWan) {
        jdMin *= 1000;
        jdMax *= 1000;
      }
      break;
    }
  }

  if (jdMin === null && jdMax === null) {
    elements.salaryAlert.style.display = 'none';
    return;
  }

  const salaryMin = settings.salaryMin ? parseInt(settings.salaryMin) : 0;
  const salaryMax = settings.salaryMax ? parseInt(settings.salaryMax) : Infinity;

  // JD薪资上限低于期望下限
  if (jdMax < salaryMin) {
    elements.salaryAlertText.textContent = `JD薪资范围（${jdMin}-${jdMax}元）低于你的期望下限（${salaryMin}元）`;
    elements.salaryAlert.style.display = 'flex';
    return;
  }

  // JD薪资下限高于期望上限
  if (jdMin > salaryMax) {
    elements.salaryAlertText.textContent = `JD薪资范围（${jdMin}-${jdMax}元）高于你的期望上限（${salaryMax}元），可能难以谈薪`;
    elements.salaryAlert.style.display = 'flex';
    return;
  }

  elements.salaryAlert.style.display = 'none';
}

function displayResult(result) {
  // 匹配点
  renderList(elements.matchList, result.matches || []);

  // 不匹配点
  renderList(elements.mismatchList, result.mismatches || []);

  // 负面关键词
  if (result.negativeHits && result.negativeHits.length > 0) {
    elements.negativeSection.style.display = 'block';
    renderList(elements.negativeList, result.negativeHits);
  } else {
    elements.negativeSection.style.display = 'none';
  }

  // 打招呼文案
  greetingText = result.greeting || '';
  elements.greetingCard.textContent = greetingText;

  // 显示结果区域
  elements.resultArea.style.display = 'block';
}

function renderList(listEl, items) {
  listEl.innerHTML = '';
  items.forEach(item => {
    const li = document.createElement('li');
    li.textContent = item;
    listEl.appendChild(li);
  });
}

// ========================================
// 筛选配置
// ========================================
function bindSettings() {
  elements.saveSettingsBtn.addEventListener('click', saveSettings);
}

async function saveSettings() {
  const settings = {
    salaryMin: elements.salaryMin.value,
    salaryMax: elements.salaryMax.value,
    negativeKeywords: elements.negativeKeywords.value
      .split('\n')
      .map(k => k.trim())
      .filter(k => k.length > 0)
  };

  chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: settings });

  // 显示保存提示
  elements.saveTip.style.display = 'block';
  setTimeout(() => {
    elements.saveTip.style.display = 'none';
  }, 2000);
}

// ========================================
// API配置
// ========================================
function bindApiConfig() {
  // 切换服务商时更新默认模型
  elements.aiProvider.addEventListener('change', () => {
    const provider = AI_PROVIDERS[elements.aiProvider.value];
    elements.modelName.placeholder = `默认：${provider.defaultModel}`;
  });

  // API Key显示/隐藏
  elements.toggleKeyVisibility.addEventListener('click', () => {
    const input = elements.apiKey;
    if (input.type === 'password') {
      input.type = 'text';
    } else {
      input.type = 'password';
    }
  });

  // 保存API配置
  elements.saveApiBtn.addEventListener('click', saveApiConfig);
}

async function saveApiConfig() {
  const apiConfig = {
    provider: elements.aiProvider.value,
    apiKey: elements.apiKey.value.trim(),
    model: elements.modelName.value.trim()
  };

  chrome.storage.local.set({ [STORAGE_KEYS.API_CONFIG]: apiConfig });

  elements.apiSaveTip.style.display = 'block';
  setTimeout(() => {
    elements.apiSaveTip.style.display = 'none';
  }, 2000);
}

// ========================================
// 数据加载
// ========================================
async function loadSavedData() {
  const data = await chrome.storage.local.get([
    STORAGE_KEYS.API_CONFIG,
    STORAGE_KEYS.SETTINGS,
    STORAGE_KEYS.RESUME_TEXT,
    STORAGE_KEYS.RESUME_NAME
  ]);

  // 恢复API配置
  if (data[STORAGE_KEYS.API_CONFIG]) {
    const config = data[STORAGE_KEYS.API_CONFIG];
    elements.aiProvider.value = config.provider || 'deepseek';
    elements.apiKey.value = config.apiKey || '';
    elements.modelName.value = config.model || '';
    // 根据已保存的服务商更新placeholder
    const provider = AI_PROVIDERS[elements.aiProvider.value];
    if (provider) {
      elements.modelName.placeholder = `默认：${provider.defaultModel}`;
    }
  }

  // 恢复筛选配置
  if (data[STORAGE_KEYS.SETTINGS]) {
    const settings = data[STORAGE_KEYS.SETTINGS];
    elements.salaryMin.value = settings.salaryMin || '';
    elements.salaryMax.value = settings.salaryMax || '';
    elements.negativeKeywords.value = (settings.negativeKeywords || []).join('\n');
  }

  // 恢复简历
  if (data[STORAGE_KEYS.RESUME_TEXT]) {
    resumeText = data[STORAGE_KEYS.RESUME_TEXT];
    elements.resumeFileName.textContent = data[STORAGE_KEYS.RESUME_NAME] || '已保存的简历';
    elements.resumeUpload.style.display = 'none';
    elements.resumeInfo.style.display = 'flex';
  }
}

// ========================================
// 工具函数
// ========================================
async function getApiConfig() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.API_CONFIG);
  const config = data[STORAGE_KEYS.API_CONFIG];

  if (!config || !config.apiKey) {
    alert('请先在"API设置"中配置API Key');
    // 切换到API设置Tab
    elements.tabBtns.forEach(b => b.classList.remove('active'));
    elements.tabPanels.forEach(p => p.classList.remove('active'));
    elements.tabBtns[2].classList.add('active');
    $('#tab-api-config').classList.add('active');
    return null;
  }

  return config;
}

async function getSettings() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.SETTINGS);
  return data[STORAGE_KEYS.SETTINGS] || {
    salaryMin: '',
    salaryMax: '',
    negativeKeywords: []
  };
}