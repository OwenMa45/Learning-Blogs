---
title: "精读 PEAR：把动作写成 JSON，Qwen 怎样学会控制真机？"
date: "2026-12-21"
slug: "pear-robot-use-rl"
category: "embodied"
subcategory: "rua"
tags: ["PEAR", "Robot-Use Agent", "Qwen3.8-27B", "强化学习", "Sim-to-Real"]
excerpt: "从三角尺推积木的 8 轮真机操作出发，拆开文本动作、仿真奖励和闭环纠错。再回到 18/30 这个结果，看看究竟有什么能力从仿真迁移到了现实。"
kind: "论文精读"
notice: "根据论文 v2、附录与公开代码整理。实验数据来自原文，示意图和抽屉算例用于解释机制，未独立复现实验。"
draft: false
---

<link rel="stylesheet" href="{{base}}/assets/agentic-reading.css">

桌上有三块红色积木，斜着排开。机器人面前有一把三角尺。给它的要求是用尺子把积木推成一条直线，然后松开尺子，让机械臂复位。

我读这篇论文时，最想弄清楚的是推到一半的那一刻。假如只有两块积木贴着尺边，第三块还差一点，**谁告诉机器人还要再推一下？** 训练时，模拟器只在任务结束时给 0 或 1。到了真机上，连这个训练分数也用不上了。

<figure class="paper-figure" aria-labelledby="pear-scene-caption">
<span class="paper-kicker">YAM　/　ALIGN BLOCKS</span>
<strong>从斜着散开到沿尺边排齐</strong>
<svg xmlns="http://www.w3.org/2000/svg" width="100%" viewBox="0 0 552 155" role="img" aria-labelledby="pear-scene-title">
<title id="pear-scene-title">三个俯视示意图。第 1 轮两侧夹爪分开，三块积木斜排。第 3 轮右夹爪靠近尺端。第 8 轮三块积木沿同一条边排齐，夹爪退开。</title>
<g fill="var(--bg)" stroke="var(--line)"><rect x="1" y="1" width="176" height="119" rx="9"/><rect x="188" y="1" width="176" height="119" rx="9"/><rect x="375" y="1" width="176" height="119" rx="9"/></g>
<g fill="#d24f45" stroke="#9d3e37" stroke-width="1"><rect x="53" y="21" width="15" height="15" rx="2" transform="rotate(-19 60 28)"/><rect x="80" y="39" width="15" height="15" rx="2" transform="rotate(23 88 46)"/><rect x="107" y="57" width="15" height="15" rx="2" transform="rotate(12 114 65)"/><rect x="240" y="21" width="15" height="15" rx="2" transform="rotate(-19 247 28)"/><rect x="267" y="39" width="15" height="15" rx="2" transform="rotate(23 275 46)"/><rect x="294" y="57" width="15" height="15" rx="2" transform="rotate(12 301 65)"/><rect x="427" y="26" width="15" height="15" rx="2"/><rect x="454" y="26" width="15" height="15" rx="2"/><rect x="481" y="26" width="15" height="15" rx="2"/></g>
<g fill="var(--accent-light)" stroke="var(--accent)" stroke-width="1.8"><rect x="31" y="79" width="114" height="8" rx="2"/><rect x="218" y="79" width="114" height="8" rx="2"/><rect x="405" y="42" width="114" height="8" rx="2"/></g>
<g fill="none" stroke="var(--text)" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"><path d="M16 114V101M8 90V101H24V90M160 114V101M152 90V101H168V90"/><path d="M203 114V101M195 90V101H211V90M358 83H343M327 70H343V96H327"/><path d="M390 114V101M382 90V101H398V90M534 114V101M526 90V101H542V90"/></g>
<g fill="var(--text)" text-anchor="middle" font-size="17" font-weight="600"><text x="89" y="146">第 1 轮</text><text x="276" y="146">第 3 轮</text><text x="463" y="146">第 8 轮</text></g>
</svg>
<figcaption id="pear-scene-caption">图 1 · 按论文图 7b 下排重绘，绿色细条只表示三角尺的工作边。原图展示了同一次成功试验的三个时刻。“两块已经贴边”是帮助理解反馈的假设，论文没有给出中间每一步的动作记录。</figcaption>
</figure>

作者直接对预训练的 **Qwen3.8-27B 做基于 GRPO 的仿真强化学习**。模型看图、读状态，用 JSON 文本给出下一步动作。这一步步的动作没有专家答案，训练信号来自整次任务的成败。整个机器人后训练过程都在仿真里完成，没有使用真机轨迹。

这里有三个容易混用的名字。**RUA**（Robot-Use Agent）是会操作机器人的智能体，**RURL**（Robot-Use Reinforcement Learning）是训练它的方法，**PEAR**（Post-training Engine for Agentic Robotics）是支撑大规模仿真交互与模型更新的后训练引擎。下文用“PEAR 模型”指经过这套流程训练的 Qwen。

## 01 · 一段文字怎么让机械臂动起来？

先把双臂场景简化成一个单臂任务。指令是“打开柜子中间的抽屉”。模型从固定相机看柜子和抽屉的位置，从腕部相机看夹爪离把手还有多远。系统提示词告诉它坐标轴朝向、长度单位和回复格式。

假设夹爪已在把手上方，需要下降 2 厘米。模型可以在回复末尾写出这样一段动作。

```json
{
  "arm": {
    "x": 0, "y": 0, "z": -2,
    "roll": 0, "pitch": 0, "yaw": 0
  },
  "gripper": { "width": 0 }
}
```

容易读反的是 `z` 和 `width`。在观测里，`z` 是实际高度，`width` 是指间距。在动作里，`z: -2` 表示在当前位置基础上下降 2 cm。LIBERO 的夹爪命令只看符号，正值张开、负值闭合，零保持原来的命令。若夹爪已经张开，`width: 0` 会保持原有命令，不会主动闭合。[论文 §3.1、附录 H 和[控制器实现](https://github.com/mit-han-lab/pear/blob/ee0deca897028af5979226733fbb47ee6135cf7b/pear/envs/libero/controller.py#L56-L105)]

在这个单臂例子里，两张 512 × 512 的 RGB 图像经过视觉编码和合并，共占 512 个视觉 token 位置。末端位姿和夹爪间距也写成 JSON，与任务指令一起作为文本输入。动作里有 7 个数，写成 JSON 需要的 token 数则随内容变化。

模型用原有的语言输出层逐个生成 token。解析器取出并检查动作 JSON，控制器再把目标变成多次底层运动。LIBERO 的控制器每 50 ms 更新一次。若某个目标花了 8 个控制步，合计就是 0.4 秒仿真运动时间，期间只需要模型给出一次目标。

**把机器人动作写成文字，解决的是模型如何表达意图。** 真正把夹爪移动到指定位置，还依赖各台机器人的控制器。换成双臂时，模型同时填写左右两臂和两个夹爪的字段，按同样的方式表达 14 个数值。

## 02 · 只有终局奖励，为什么中途还能纠错？

沿用上面的抽屉。假设第一次观测到的高度恰好是 18.0 cm。执行完下降动作，下一次观测却显示 16.7 cm。

| 量 | 数值 | 信息来源 |
| --- | --- | --- |
| 原来在哪里 | 18.0 cm | 上一轮状态 |
| 要移动多少 | −2.0 cm | 上一轮动作 |
| 预计到哪里 | 16.0 cm | 两者相加 |
| 实际到哪里 | 16.7 cm | 新一轮状态 |

只给最后一行，模型不知道这次移动是否到位。有了历史记录，它就能算出夹爪只下降了 1.3 cm。差的 0.7 cm 还不足以解释原因。如果腕部图像显示手指抵住了面板，下一步就有理由考虑先退开，再重新对准。

<figure class="paper-figure" aria-labelledby="pear-feedback-caption">
<span class="paper-kicker">OBSERVATION　/　REWARD</span>
<strong>两种反馈，两个时间尺度</strong>
<div class="paper-lanes">
<div class="paper-lane"><strong>每轮观测</strong><p>新图像和实测状态进入上下文。模型可以比较上一次目标与这一次结果，改变接下来的动作。</p><small>影响下一步怎么做，真机部署时仍然存在。</small></div>
<div class="paper-lane"><strong>终局奖励</strong><p>模拟器检查任务是否完成。打开中间抽屉得 1。如果只打开了上层抽屉，直到任务结束仍未打开中层，就得 0。</p><small>影响训练时的参数更新。部署时模型权重保持固定。</small></div>
</div>
<figcaption id="pear-feedback-caption">图 2 · 依据论文 §3.1–3.2 及附录 H 整理。模型可以通过新观测发现偏差，并不保证它一定能诊断出原因。</figcaption>
</figure>

再看开头的三角尺。尺边与积木之间还有没有空隙，下一张照片就能提供线索。即使模型在整次任务中都没有收到过“推得不错”这样的评价，它仍有机会调整下一步动作。

## 03 · 没有示范，第一条成功轨迹从哪来？

读 [EpisodeDataset 的实现](https://github.com/mit-han-lab/pear/blob/ee0deca897028af5979226733fbb47ee6135cf7b/pear/agent_loop/dataset.py#L15-L52)时，我停在了两个字段上。初始的 `prompt` 是空列表，`ground_truth` 是空字符串。一行数据最有用的部分，是一份仿真环境的启动配置。

```json
{"suite": "libero_goal", "task_id": 0, "trial_id": 0}
```

这行配置对应前面的[中间抽屉任务](https://github.com/Lifelong-Robot-Learning/LIBERO/blob/8f1084e3132a39270c3a13ebe37270a43ece2a01/libero/libero/benchmark/libero_suite_task_map.py)及它的第一个初态。四个任务集合，每个集合 10 个任务，每个任务 50 个初态，共有 **2,000 个起点**。从同一个起点尝试八次，模型可能给出八种动作序列，之后看到的画面也会分岔。训练数据就在这样的交互中产生。

但如果八次全部失败呢？这一组里每条轨迹都是 0，组内比较无法区分哪次做得更好。作者会过滤掉全败和全胜的组，继续采样。这个细节解释了课程学习为什么重要。

| 阶段 | 训练任务 | 训练步数 |
| --- | --- | ---: |
| 起步 | LIBERO Goal、Spatial、Object | 148 |
| 加入长程任务 | 上述三个集合加 LIBERO-Long | 77 |
| 换双臂平台 | RoboDojo 抓取与积木对齐 | 115 |

预训练模型在前三个集合上约有 2% 的成功率，足以偶尔产生成功样本。最让我信服的是第 148 步的检查点。**这时还没有用 LIBERO-Long 训练，长程任务成功率就已经从 0.4% 上升到 39.0%。** 之后加入长程训练，才达到 53.2%。把这三个数字按时间排开，就能分清哪些提升发生在模型直接练习长程任务之前。[论文 §3.3、图 5a、附录 A]

这里的“从零”只适用于机器人示范数量。模型已有视觉、语言与推理能力，基准提供初态和成功条件，系统提示词提供操作协议。原实验仍用了约 5 万 H100 等效 GPU 小时。[附录 A]

<details class="paper-callout">
<summary><strong>实现补记 · 为什么说“基于 GRPO”？</strong></summary>
<p>同一任务和初态采样 8 条轨迹，组内归一化后，每条轨迹的推理和动作 token 都获得相应训练信号。每次更新使用过滤后的 128 组，共 1,024 条轨迹。作者使用 DAPO 的组过滤、无 PPO clipping 的 REINFORCE 损失，以及修正异步采样偏差的 score centering。详见原文 §3.2 和表 1。</p>
<p>上表按论文描述列出三阶段。公开仓库的第三阶段脚本将 328 个 RoboDojo 条目重复 6 次，与 2,000 个 LIBERO 条目混合。这个接近一比一的比例描述了当前脚本过滤前的配置，原实验的实际采样占比仍需单独核实。</p>
</details>

## 04 · 机器人听懂了新要求吗？

想象桌上有一个碗、一个盘子和一个炉子。训练时经常要求把碗放到盘子上。测试时，如果桌面摆放完全不变，指令改成“把碗放到炉子上”，机器人会往哪儿走？

这个例子对应 LIBERO-Pro 的一种测试思路。它保留原场景和初态，改变要完成的任务。另一种测试保留任务、交换物体位置。两者都要求改变原来的动作。

| 测试条件 | π₀.₅ | PEAR 模型 |
| --- | ---: | ---: |
| 标准 LIBERO | **96.9%** | 74.4% |
| 同一场景，换一项任务 | 0.75% | **57.4%** |
| 同一指令，交换物体位置 | 20.8% | **57.5%** |

这张表里用的是**仅在 LIBERO 上训练的检查点**。标准测试中 π₀.₅ 领先 22.5 个百分点，任务改变后排名翻转。若只把同一条指令换个说法，或只改变物体的外观风格，原文报告 π₀.₅ 依然领先。[论文 §4.2、图 4、图 10b]

我会把结论限定在需要改变动作的这两类测试上。论文引用了以往研究中的 π₀.₅ 成绩，两种策略的基座、动作接口和训练条件都有差异。仅凭这张表，还无法把差距完全归因于强化学习。

## 05 · 真机上的 60%，到底迁移了什么？

回到双臂 YAM。三个模型使用相同的机器人和评测协议。每个模型尝试抓取 10 种物体，每种两次。积木对齐有 5 种布局，每种也做两次。[论文图 7、附录 G 表 7]

| 训练经历 | 抓取 | 推齐积木 | 合计 |
| --- | ---: | ---: | ---: |
| 原始 Qwen3.8-27B | 0/20 | 0/10 | 0/30 |
| 仅 LIBERO | 6/20 | 1/10 | 7/30 |
| 再练 RoboDojo | 12/20 | 6/10 | **18/30** |

我会把 **7/30** 和 **18/30** 放在一起读。前者只练过仿真单臂 Franka，还没练过这两项 RoboDojo 任务，就已经能在真实双臂机器人上做成一部分。后者在仿真双臂 ARX 上专门练过抓取和对齐，换到未参加训练的 YAM 后，成功了 18 次。

开头那次 8 轮成功很直观，失败记录更能说明问题。最终模型的 10 次积木试验里，有 3 次结束时积木仍没排齐，另有 1 次耗尽 25 轮。**能看到下一张图，和能据此可靠地判断任务已完成，中间还有距离。**

## 06 · 下一步能不能再快一点？

前面提到 LIBERO 控制器以 20 Hz 运行。那是控制器跟踪目标的频率。目标更新有多快，还要看 Qwen 需要多久才能给出下一条指令。

在 LIBERO-only 模型上，作者把推理强度从 xhigh 调到 low。每轮平均思考量从 3,230 个 token 降到 860 个，成功率也从 **74.4% 降到 21.9%**。这说明直接缩短思考会付出很大代价。[论文 §4.6、图 9]

按单张 GB300 每秒解码 747 个 token 估算，光是生成 3,230 个思考 token 就要约 **4.3 秒**。这里需要分清测量条件。成功率用 BF16 测得，速度用 NVFP4 加 DFlash2 测得。4.3 秒是按吞吐量推算的思考时间，完整的一轮还要处理观测、输出动作并等待执行。

如果尺子停在桌上，机器人还有时间想一想。如果目标在移动，下一条命令发出时，刚才那张图可能已经过时。我想带到下一篇 RUA 论文里的问题是，**哪些动作必须等模型想完，哪些动作可以在模型思考时继续执行？**

## 回看这篇论文

我最初把 PEAR 概括成“用 GRPO 微调 Qwen，让它输出控制指令文本”。读完后，我会再补上后半句。**模型用文本表达动作，用新的观测修正动作，用整次任务的成败学习怎样选择动作。** 这三件事发生在不同的时间，也解释了为什么没有逐步动作标签，模型仍然可以学到闭环操作。

<div class="paper-review">
<details><summary>零示范意味着没有训练数据吗？</summary><p>训练仍需要任务、初态、操作协议和成功条件。模型通过在线交互产生轨迹，省去的是机器人后训练中的专家示范。</p></details>
<details><summary>如果第一次下降没到位，谁在下一轮修正？</summary><p>底层控制器先在本次运动中跟踪目标。动作结束后，模型再结合历史命令、新图像和实测位姿决定下一步。部署期间也能做这种调整。</p></details>
<details><summary>18/30 可以解释成任意真机任务都有 60% 成功率吗？</summary><p>这个比例只描述指定的两类任务和 30 次试验。最终模型在仿真中练过同类任务，测试检验了换机器人和换到真实环境后的表现。</p></details>
</div>

## 参考资料与阅读路线

1. Jiaming Tang 等，[Training Reasoning Models in Simulation to Natively Use Real Robots](https://arxiv.org/abs/2611.18562v2)。建议对照图 2 的交互协议、图 4 的扰动测试、图 7 的真机画面，以及附录 G 的逐次记录。
2. [MIT HAN Lab · PEAR 官方仓库](https://github.com/mit-han-lab/pear)。代码链接固定到 `ee0deca`，可从[任务配置](https://github.com/mit-han-lab/pear/blob/ee0deca897028af5979226733fbb47ee6135cf7b/pear/envs/libero/configs/libero_all.json)读到[交互循环](https://github.com/mit-han-lab/pear/blob/ee0deca897028af5979226733fbb47ee6135cf7b/pear/agent_loop/agent_loop.py#L98-L174)，再核对[第三阶段采样脚本](https://github.com/mit-han-lab/pear/blob/ee0deca897028af5979226733fbb47ee6135cf7b/examples/models/qwen3_8_27b_pear/train/run_stage3.sh#L64-L69)。
3. 站内延伸阅读 · [ASPIRE 怎样积累机器人调试经验]({{base}}/posts/aspire-agentic-skills/)。对照两篇文章，可以追问一次成功的经验最终保存在哪里，后续任务又怎样利用它。
