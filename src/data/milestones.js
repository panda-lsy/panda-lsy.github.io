import { REPO_NAME, REPO_OWNER } from '../api/config.js';

const github = `https://github.com/${REPO_OWNER}`;
const repo = path => `${github}/${path}`;
const release = (name, tag) => repo(`${name}/releases/tag/${encodeURIComponent(tag)}`);
const studio = 'https://www.modelscope.cn/studios/mcshengxia/are-you-human-3d';

// Calendar dates in Asia/Shanghai. Keep year-only records at their known precision.
export const milestones = [
  {
    date: '2026-12-29', type: '项目', title: 'SVL 桌面开发版加入独立 Mod 方案',
    excerpt: '在 Mod 管理页切换方案，按各自的配置启动 SMAPI。',
    url: repo('SVL-StardewValleyLauncher/commit/96f40a74b'),
  },
  {
    date: '2026-12-29', type: '项目', title: '个人博客更新 Projects 页面',
    excerpt: '整理公开作品、开发笔记和开源贡献，接入 GitHub Stars。',
    url: '#/projects',
  },
  {
    date: '2026-12-28', type: '项目', title: 'SVL Wiki 更新农场存档互传指南',
    excerpt: '记录电脑与手机之间的存档备份、恢复和双向配对，以及 Android 真机测试进展。',
    url: repo('SVL-Wiki/commit/ff1d42317'),
  },
  {
    date: '2026-12-26', type: '开源', title: '继续维护 HNNU-Wiki 海师学生互助手册',
    excerpt: '在原项目的 Fork 上更新综合测评和学生权益资料，保留旧链接并改善移动端阅读体验。',
    url: repo('HNNU-IC-Manual/commit/51031c4bd'),
  },
  {
    date: '2026-12-21', type: '项目', title: 'ClearSky 发布 v0.4.0',
    excerpt: '基于 OpenSky 二次开发的中英文桌面语音助手。',
    url: release('ClearSky', 'v0.4.0'),
  },
  {
    date: '2026-12-19', type: '项目', title: 'ClearSky 发布 v0.3.3',
    excerpt: '补充中文说明、语音合成指南和项目展示页。',
    url: release('ClearSky', 'v0.3.3'),
  },
  {
    date: '2026-12-18', type: '项目', title: 'ClearSky 发布 v0.3.2',
    excerpt: '加入中文语音识别和多来源模型管理，完善中文语音指令的风险提示。',
    url: release('ClearSky', 'v0.3.2'),
  },
  {
    date: '2026-12-09', type: '项目', title: 'ChemVision 发布 v1.0.68+69',
    excerpt: '恢复登录页的密码显示切换，补充回归测试，并将 Android 构建固定到 JDK 17。',
    url: release('ChemVision', 'v1.0.68+69'),
  },
  {
    date: '2026-11-19', type: '开源', title: 'DSH 远程工作台合并了我的 PR #1',
    excerpt: '为 Freakz2z/dsh-remote-workbench 增加 Windows 主机指标采集，修复 SSH 凭据保存问题。',
    url: 'https://github.com/Freakz2z/dsh-remote-workbench/pull/1',
  },
  {
    date: '2026-11-18', type: '项目', title: '在魔搭更新《赛博折磨王》',
    excerpt: '用 Lux3D、Three.js 和 Rapier 做了十二道考验空间直觉的 3D 物理谜题。',
    url: studio,
  },
  {
    date: '2026-11-04', type: '项目', title: 'SVL 开始 Android 启动器预览开发',
    excerpt: '加入 Android 启动器预览和独立游戏导入流程，进入移动端适配阶段。',
    url: repo('SVL-StardewValleyLauncher/commit/bbc31fdec'),
  },
  {
    date: '2026-11-03', type: '项目', title: 'SVL 发布 v1.2.0.0 新架构预览版',
    excerpt: '从 WPF 迁到 Avalonia 和 .NET 10，首次提供 Windows、macOS 与 Linux 三个平台的新架构预览包。',
    url: release('SVL-StardewValleyLauncher', 'v1.2.0.0'),
  },
  {
    date: '2026-11-02', type: '开源', title: '以撒桌面组件合并了我的 PR #1',
    excerpt: '为 komeiji-cobalt/dsh-isaac-widget 增加八种以撒泡泡预设，支持从菜单切换。',
    url: 'https://github.com/komeiji-cobalt/dsh-isaac-widget/pull/1',
  },
  {
    date: '2026-10-31', type: '项目', title: 'ChemVision 发布 v1.0.66+67',
    excerpt: 'Web 版改为从本站加载 Flutter 引擎和字体。',
    url: release('ChemVision', 'v1.0.66+67'),
  },
  {
    date: '2026-10-28', type: '项目', title: 'ChemVision 发布 v1.0.65+66',
    excerpt: '改用系统语音识别服务，并整理开放原子 2026 参赛材料。',
    url: release('ChemVision', 'v1.0.65+66'),
  },
  {
    date: '2026-10-28', type: '项目', title: '赛事通发布 v0.2.2',
    excerpt: '改进元宝搜索结果的审核流程和赛历时效性。',
    url: release('saishi-tong', 'v0.2.2'),
  },
  {
    date: '2026-10-26', type: '项目', title: '赛事通发布 v0.2.0 和 v0.2.1',
    excerpt: '把检索、来源核验和人工审核串成开发者赛历，当天修正了技术征文的收录范围。',
    url: repo('saishi-tong/releases'),
  },
  {
    date: '2026-10-08', type: '项目', title: 'ChemVision 发布 v1.0.63+64 和 v1.0.64+65',
    excerpt: '接入 Supabase 登录与托管的 DeepSeek 调用额度。',
    url: release('ChemVision', 'v1.0.64+65'),
  },
  {
    date: '2026-09-23', type: '获奖', title: 'LocalPulse Edge 获英特尔 × 魔搭智能体技能创新大赛优胜奖',
    excerpt: '在苏州总决赛展示本地舆情分析流程。NPU 初筛 588 条评论，GPU 深度复核其中 48 条。',
    url: 'https://www.51openlab.com/article/943/',
  },
  {
    date: '2026-09-22', type: '参会', title: '在苏州参加 Intel Connection 2026',
    excerpt: '9 月 22 至 23 日，在苏州国际博览中心参加英特尔技术创新与产业生态大会，记录 AI PC 展区与项目路演。',
    url: '#/posts/4',
  },
  {
    date: '2026-09-14', type: '开源', title: '合并星露谷社区本地化贡献 #33',
    excerpt: '为 Pokehaan Dew 整合包更新中文本地化条目。',
    url: repo('StardewValley-Community-Localization/pull/33'),
  },
  {
    date: '2026-09-09', type: '项目', title: 'LocalPulse Edge 发布 v0.1.0',
    excerpt: '开源在 Intel AI PC 上运行的舆情决策 Skill，附带合成评论样例。',
    url: release('localpulse-edge', 'v0.1.0'),
  },
  {
    date: '2026-09-08', type: '项目', title: '个人博客迁移到 Cloudflare',
    excerpt: '将文章和评论从 GitHub Issues 迁到 D1，用 Workers 提供接口，配图存入 R2。',
    url: repo(`${REPO_NAME}/compare/8096eaa...e6bccb7`),
  },
  {
    date: '2026-07-26', type: '项目', title: '本地社交媒体舆情分析 Skill 加入情感分析与点赞预测',
    url: repo('social-sentiment-analyzer/commit/9462ed410'),
  },
  {
    date: '2026-07-04', type: '项目', title: 'ChemVision Skill 发布 v3.3.0',
    excerpt: '适配 PilotDeck 和跨平台部署，避免与 Agent 主进程的端口冲突。',
    url: release('chemvision-skill', 'v3.3.0'),
  },
  {
    date: '2026-06-13', type: '项目', title: 'ChemVision 发布 v1.0.6+7',
    url: release('ChemVision', 'v1.0.6+7'),
  },
  {
    date: '2026-05-31', type: '项目', title: 'ChemVision Skill 发布 v3.2.0',
    url: release('chemvision-skill', 'v3.2.0'),
  },
  {
    date: '2026-05-30', type: '项目', title: 'ChemVision Skill 发布 v3.1.0',
    excerpt: '让 Agent 查询化学数据库，返回分子结构和化学方程式。',
    url: release('chemvision-skill', 'v3.1.0'),
  },
  {
    date: '2026-04-02', type: '项目', title: '积存金交易模拟器改进语音合成与重播',
    url: repo('gold-trading/commit/dcd7f038f'),
  },
  {
    date: '2026-03-24', type: '项目', title: 'SVL 发布 v1.1.8.6',
    url: release('SVL-StardewValleyLauncher', 'v1.1.8.6'),
  },
  {
    date: '2026-03-01', type: '项目', title: '星露谷物语启动器 SVL 首次发布',
    excerpt: '发布 v1.0.0，开始在 GitHub 维护自己的星露谷启动器。',
    url: release('SVL-StardewValleyLauncher', 'v1.0.0'),
  },
  {
    date: '2025-05-13', type: '项目', title: '提交链智护图像特征提取组件的首版代码',
    url: repo('gradio-ChainGuard-feature_extractor/commit/e5c21301f'),
  },
  {
    date: '2024', type: '获奖', title: '海南省大学生 RPA+AI 创新挑战赛省级二等奖',
    excerpt: '参赛作品《AI 驱动的社交媒体热点追踪与分析系统》。',
    url: repo('RPA-AI-2024-My-Project'),
  },
];
