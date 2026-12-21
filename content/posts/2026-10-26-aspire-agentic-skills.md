---
title: "精读 ASPIRE：把机器人调试经验积累成可复用技能"
date: "2026-10-26"
slug: "aspire-agentic-skills"
category: "embodied"
subcategory: "rsi"
tags: ["ASPIRE", "Agentic Robotics", "Code-as-Policy", "技能库", "持续学习"]
excerpt: "从逐调用执行记录、技能入库验证到程序进化搜索，理解冻结大模型怎样通过代码和外部记忆持续改进，并核对跨任务与真机迁移实验。"
kind: "论文精读"
notice: "基于阅读版本的原文 §2–5 与附录整理。图示和伪代码为教学重绘；论文结果与个人推论分别标注，本文不代表复现实验。"
draft: false
---

<link rel="stylesheet" href="{{base}}/assets/agentic-reading.css">
<nav class="paper-series" aria-label="机器人自我改进系列"><strong>AGENTIC ROBOTICS · 三篇连读</strong><ol><li><a href="{{base}}/posts/aspire-agentic-skills/" aria-current="page">ASPIRE 精读</a></li><li><a href="{{base}}/posts/enpire-physical-autoresearch/">ENPIRE 精读</a></li><li><a href="{{base}}/posts/aspire-vs-enpire/">联系、共性与区别</a></li></ol></nav>

**ASPIRE 的核心，是让机器人编程 agent 在失败中积累经验：检查执行证据、修改程序、验证修复，再把可复用知识保存下来，帮助下一项任务。** 它的持续学习主要发生在程序、上下文和技能库中，负责推理的大模型保持冻结。[1, §2、§5]

论文标题为 *ASPIRE: Agentic /Skills Discovery for Robotics*；正文将 ASPIRE 展开为 *Agentic Skill Programming through Iterative Robot Exploration*。标题中的 `/Skills` 可以帮助理解其设计：skill 是可被检索、阅读和用于编程的经验条目，不必都是一个训练好的动作网络。

## 01 · 它要解决的，是机器人程序怎样越写越好

代码策略（code-as-policy）让模型生成程序，调用感知、规划、抓取和控制工具完成任务。困难在于，机器人失败的原因往往不在同一层：可能认错了物体，可能抓取不稳定，也可能目标位姿不可达。

只有一句“任务失败”，agent 很难判断该改哪一段。即使偶然改对，如果修复经验没有保留下来，下一个任务还会重新犯错。ASPIRE 因而把两个问题放在一起：**怎样获得能定位错误的证据，以及怎样把有效修复转化为未来可用的知识。**

它不是从空白开始发现全部机器人能力。系统已经提供感知、几何、运动规划和控制 API；agent 在这个接口范围内生成、组合和修改程序。固定 API 使调试有边界，也限制了系统能表达的行为。[1, §2.1、§5]

<figure class="paper-figure" aria-labelledby="aspire-loop-caption">
<span class="paper-kicker">ASPIRE / EXECUTION → EXPERIENCE</span><strong>一次修复，怎样成为下一次的经验</strong>
<ol class="paper-loop"><li><span>01 · PROGRAM</span><strong>编写与运行程序</strong><p>结合任务和已有技能，调用感知、规划与动作工具。</p></li><li><span>02 · TRACE</span><strong>定位失败调用</strong><p>查看输入输出、返回状态、图像和规划结果。</p></li><li><span>03 · REPAIR</span><strong>提出并测试修复</strong><p>修改程序；必要时并行探索不同候选策略。</p></li><li><span>04 · VERIFY</span><strong>独立复现有效经验</strong><p>Verifier 尝试源任务，coordinator 检查适用性与 API 合规。</p></li><li class="paper-memory"><span>05 · SKILL LIBRARY</span><strong>失败特征 + 适用条件 + 修复方法</strong><p>新任务检索经验；技能积累后，也可回头帮助之前表现差的任务。</p></li></ol>
<p class="paper-return">反馈关系：技能库回到第 01 步；尚未解决的失败回到第 03 步。</p><figcaption id="aspire-loop-caption">图 1 · 根据原文 §2 重绘的概念流程。技能独立验证与最终 held-out 评估承担不同职责，不能把两者合并成同一测试。</figcaption>
</figure>

## 02 · Robot Execution Engine：给 agent 一套可检查的执行记录

执行引擎围绕每个 primitive/API 调用记录证据，而不是只返回整次 rollout 的成功或失败。[1, §2.1]

| 记录 | 可以帮助回答的问题 |
| --- | --- |
| 调用名称、输入、输出、返回状态 | 哪一次调用首先异常？传入的目标是否合理？ |
| 调用前后的 RGB 关键帧与覆盖图 | 物体有没有被误识别？执行前后发生了什么变化？ |
| 抓取候选、物体位姿 | 选择的抓取姿态或几何估计是否合理？ |
| 运动规划与碰撞反馈 | 是目标不可达，还是路径碰撞、避碰边界等问题？ |

Agent 可以按当前问题选择查看相关证据。论文明确说明，这个接口保留调用前后帧等信息，并不是把完整视频的所有帧一次性塞进上下文。

一个代表性例子是 BEHAVIOR-1K 的“找到并拿起收音机”。感知已经成功定位，但多次导航返回 `PLANNING_ERROR`。Agent 检查后发现，候选目标位姿太靠近桌子，落入避碰缓冲区。它因此修改接近方向，尝试从物体其他侧面导航，再重新感知与抓取。

这里最有价值的环节是**用证据把问题定位到导航目标，而不是无目的地改检测提示词或抓取参数**。这是程序调试中的故障归因；不能仅凭这个例子就称系统已经获得形式化的因果模型。

## 03 · Skill Library：保存的到底是什么

ASPIRE 保存的是多种类型的修复知识，包括感知提示词、定位规则、抓取约束、导航恢复、运动原语、场景理解与调试流程。论文没有预先固定这一技能分类，条目从经过验证的修复中产生。[1, §2.2]

下面是对收音机例子的教学改写，不是原文技能文件的逐字复制：

```text
技能：从多个方向接近目标
失败特征：目标已检测到，但附近多个导航目标都返回规划错误。
适用条件：候选位姿可能落在障碍物或桌边避碰缓冲区内。
修复方法：保持目标物体不变，改变接近方向；成功到达后重新感知。
边界：先确认定位有效；这一规则不能替代感知错误的修复。
```

这种表示比保存整个“拿收音机程序”更容易迁移。下一次目标变成易拉罐，只要遇到相同的失败模式，经验仍可能有用。必要时技能也包含代码草图，但**技能条目与可直接调用的控制函数不是同一个概念**。

技能入库还有验证流程：actor 报告失败原因、有效修复和候选可迁移模式；一个新的 verifier actor 在部分源任务种子上独立尝试，并记录条目是否可靠；coordinator 检查允许使用的 API，只提升能被复现的可复用条目。这个机制降低了把未经验证的“自我反思”当成可靠技能的风险，却不意味着条目在所有新任务上都成立。

## 04 · Evolutionary Search：搜索的是程序

单条调试轨迹可能一直围绕同一策略小修小补。例如，抓取角度改了很多次，仍然没有考虑“先推开遮挡物再抓”。ASPIRE 因此加入程序种群搜索。[1, §2.3、Algorithm 1]

算法使用当前技能库、历史最优的若干程序以及残留失败记录，提出每轮 K 个候选。每个候选都在 debug seeds 上执行；保留表现较好的方案，再生成下一轮。达到成功阈值或用完 T 轮预算后停止，提取经过验证的修复模式，最后才对选中的程序做 held-out 评估。

```python
# 教学伪代码：强调数据划分，不对应仓库中的真实函数签名。
history = [evaluate(initial_program, debug_seeds)]
for _ in range(round_budget):
    candidates = propose_repairs(top_programs(history), skills, history)
    for program in candidates:
        history.append(evaluate(program, debug_seeds))
    if best_score(history) >= threshold:
        break
best_program = select_best(history)
patterns = extract_validated_patterns(history)
final_score = evaluate(best_program, held_out_seeds)
```

这不是通过梯度更新机器人策略网络的 RL 算法。候选是程序，模型负责提出修复，执行环境负责提供评分与证据。搜索仍可能花费大量模型调用和 rollout。

## 05 · Coordinator、Actor 和持续学习

Coordinator 维护共享技能库并分配任务；actor 负责当前任务的编写、运行和调试。**这里的 actor 是 coding agent，不是 actor-critic 中输出动作的神经网络。** 不同 actor 不需要交换全部聊天历史和原始轨迹，主要通过整理后的技能共享可迁移经验。[1, §2]

Coordinator 还承担 curriculum 的角色：选择能补足技能缺口、检验已有技能，或利用近期发现的任务。对于早期因技能不足而表现差的任务，完整技能库形成后还可以安排额外重试。这称为 backward skill transfer：后来学到的知识帮助更早尝试的任务。[1, §2.4]

需要区分三个层次：

| 层次 | 在 ASPIRE 中怎样变化 |
| --- | --- |
| 基础大模型参数 | 保持冻结，能力强弱仍影响结果 |
| 当前任务程序 | 通过调试、搜索被修改 |
| 外部技能与上下文 | 累积经过验证的经验，供未来调用 |

因此，“模型权重没变”并不妨碍系统层面持续改进。但这种改进依赖经验是否被正确保存、检索和应用，不能等同于模型已经在参数中学会了所有技能。

## 06 · 实验分别在验证什么

主实验使用 Claude Opus 4.6，另外进行不同基础模型的消融。阅读更强模型的结果时，应同时记录模型版本与实验条件，不能把所有数字当成同一个设置。[1, §3.1–3.4、§3.8]

| 实验 | 核心设计 | 可以支持的结论 |
| --- | --- | --- |
| LIBERO-Pro | 对象、目标和空间任务；位置与指令扰动；分离 debug/evaluation seeds | 学到的程序能否在新的布局或指令条件下工作 |
| Robosuite | 接触丰富的单臂、双臂任务 | 调试能否改进操作与协同 |
| BEHAVIOR-1K | 移动机器人导航并抓取物体；按当前记录逐块生成代码 | 长时程任务中的感知、导航与抓取能否衔接 |
| 跨任务零样本迁移 | LIBERO-90 上积累技能，再测试 LIBERO-Pro Long | 已有技能是否帮助未见任务 |
| 真机跨本体迁移 | 仿真 Franka 技能作为 YAM 编程的上下文 | 迁移知识能否减少真机调试成本 |
| 真机魔方 | 同一会话中连续三次任务经历 | 上下文与技能积累是否改善工具使用效率 |

LIBERO-Pro 和 Robosuite 的评价使用每任务一个生成程序，在 held-out seeds 上执行；BEHAVIOR-1K 使用增量代码块执行。因此不能把所有实验描述为完全相同的一次性代码生成。

几个值得记住、也容易被误读的结果：

- **组件消融**：原文 §3.8 所述设置中，执行引擎使宏平均成功率由 14% 提升到 62%，再加入进化搜索达到 72%。它支持细粒度执行环境的重要性，不是对所有模型和任务的统一提升幅度。
- **双臂交接**：主结果中由基线的 20% 提升到 92%。不能据此推出所有双臂任务都达到这一水平。
- **跨任务零样本迁移**：完整技能库在 LIBERO-Pro Long 的位置扰动和任务扰动上分别达到 23% 与 38%，摘要中的约 31% 是概括值。目标任务不再额外调试、重试或更新专属技能。

零样本迁移实验中的 N = 0、25、50、90，表示用于积累技能的**源任务数量**，不应直接当作技能条目数量。[1, §3.5]

## 07 · Sim-to-real 迁移的是知识，真机仍需要适配

仿真到真机实验把选定技能作为上下文，指导另一种机器人和 API 上的编程。它不是直接复制一套仿真策略权重。真机仍使用自己的感知、标定和控制栈，并通过真实执行反馈调整程序。[1, §3.6、Table 1]

| 真机任务 | 不使用技能 | 使用技能 | 结果解释 |
| --- | ---: | ---: | --- |
| 碗放到盘上 | 20/20 | 20/20 | 最终成功率相同，但技能减少了调试 token |
| 抬起易拉罐 | 13/20 | 19/20 | 调试成本下降，评价成功率提高 |
| 开/推抽屉 | 0/20 | 11/20 | 无技能方案耗尽更大预算；有技能仍未完全解决任务 |

这些是选定任务上的有限试验，不足以证明任意技能都能跨本体迁移。

真机魔方实验进一步展示在线上下文学习：agent 通过视觉识别魔方状态，可以调用符号求解器获得转动序列，再使用机器人工具执行、验证和恢复。它积累的经验包括支撑、单层隔离、轴对齐与滑移恢复。[1, §3.7]

第一轮未解出，之后两轮解出；每个已完成面转动的摊销时间下降。但总任务时长并不是单调下降，因为不同轮次的转动数量不同。论文按每次转动计算时间与 token，并包含失败、恢复和上下文压缩开销，不能只挑成功动作计时。

## 08 · 这篇论文的边界与可继续追问的问题

原文 §5 明确讨论了五类边界：真实世界长期运行仍需要可靠的验证与复位；性能依赖冻结大模型；固定 API 限制行为范围；技能可能陈旧、冗余或误导；搜索成本较高。

对后续研究最有价值的问题，是怎样检验“记住经验”真正产生了可迁移能力。例如，在固定模型、工具和执行预算的前提下，对比无记忆、原始历史、未经验证的总结与经过验证的技能库；再在未见任务和不同本体上测试。**这是基于论文机制提出的实验思路，不是原文已经完成的全部消融。**

<div class="paper-review"><details><summary>复习：ASPIRE 的 skill 一定是神经网络吗？</summary><p>不是。核心技能表示是紧凑的上下文指导，可以包括失败特征、条件、修复方法和代码草图。真正的底层能力由已提供的感知、规划与控制工具实现。</p></details><details><summary>复习：为什么技能验证与 held-out 评价要分开？</summary><p>技能验证检查候选经验能否在源任务中被独立复现；held-out 评价用于报告最终程序在未参与搜索的实例上的表现。用评价实例反复调试会破坏这种划分。</p></details><details><summary>复习：为什么还需要 ENPIRE？</summary><p>ASPIRE 重点组织程序修复与技能积累。真机上反复做实验还需要自动复位、可靠验证和训练系统，ENPIRE 重点把这些能力组织成自主策略改进流程。</p></details></div>

## 参考资料与阅读路线

1. Runyu Lu et al. *ASPIRE: Agentic /Skills Discovery for Robotics*. 本文以所读 PDF 的 §2–5、Algorithm 1、Table 1–2 为主；[官方项目与论文入口](https://research.nvidia.com/labs/gear/aspire/)，[官方代码](https://github.com/NVlabs/ASPIRE)。网页与后续论文版本可能更新，数字比较应以同一版本为准。
2. 下一篇：[ENPIRE：让真机自主开展策略改进实验]({{base}}/posts/enpire-physical-autoresearch/)。
3. 横向复习：[ASPIRE 与 ENPIRE 的联系、共性与区别]({{base}}/posts/aspire-vs-enpire/)。
