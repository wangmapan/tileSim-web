import { defineGuide } from "../schema";

export const designSpaceGuide = defineGuide({
  id: "design_space",
  title: "方案对比",
  description: "比较候选配置的报告指标、排名和细化结果，并核对每个变量的实际执行范围。",
  takeaway:
    "候选排名只在当前负载、模型、执行范围和仿真精度内成立，不代表全系统或真实硬件最优。进入更高精度阶段不等于完成校准。",
  steps: [
    {
      id: "scope",
      title: "执行范围",
      body: "当比较仅执行网络配置时，未执行的运行时、缓存、设备或集合通信变量保留 unresolved_not_executed。不能把候选配置中出现的变量全部视为已经模拟。",
      anchor: "design_space-scope",
    },
    {
      id: "summary",
      title: "候选与比较目标",
      body: "先看候选数量与正式比较目标。前沿成员数来自报告对每个候选的标记。",
      anchor: "design_space-summary",
    },
    {
      id: "ranking",
      title: "排名与多目标比较",
      body: "选择排名表中的候选名称，可以查看该方案的精度、支配关系、参数和原始证据。",
      anchor: "design_space-ranking",
    },
    {
      id: "evidence",
      title: "候选配置与证据",
      body: "候选记录区分请求参数和实际采用参数。复现时保留 candidate ID、输入配置及对应报告，不根据显示结果反推未报告参数。",
      anchor: "design_space-evidence",
    },
  ],
  terms: [
    {
      id: "pareto",
      term: "Pareto 集",
      definition: "在多个目标上不存在被另一方案全面压倒的候选集合。",
    },
    {
      id: "promotion",
      term: "进一步精细模拟",
      definition: "把少量候选提升到更高仿真精度继续比较，不代表结果已校准。",
    },
    {
      id: "scope",
      term: "execution_scope",
      definition: "本次运行实际执行和比较的模块与参数范围。",
    },
  ],
  next: {
    label: "新建实验",
    routeName: "experiment",
  },
  advanced: {
    title: "原始记录与复核",
    body: "使用 manifest、Schema、SHA-256、JSON Pointer 以及原始排名字段核查候选。前端不扩写未执行变量，也不重新计算最优方案。",
  },
});
