# UE 与基站日志关联

关联分四层，不能用一层的成功替代另一层：

1. **资料范围**：是否属于同一次执行/采集。目录相邻或文件名相似只用于发现候选；真实采集清单、执行标识及其来源用于核实。不同采集文件可属于同一次执行。
2. **目标身份**：基站资料可能包含多个 UE；需要确认其中哪个上下文对应本次 UE。UE 与基站设备本身的设备号不应相等；需要比较的是同一被分析 UE 的身份。标识不同必须有工具或原始记录给出的显式映射。
3. **时钟关系**：保留原始时间、时基、归一化单位和来源。偏移只能来自共同锚点或可信同步元信息，必须有适用区间、不确定度和两侧来源版本。UTC 格式或“时间很近”不证明已同步。
4. **事件关系**：在已核实执行/目标范围内，用有作用域的关联键核对两侧事件。事务号/序列号可能复用，必须包含会话/过程等作用域；仅有消息名称不够。重复匹配保留歧义，不默认取最近时间戳。

一次查询没有匹配只能报告“在本次读取范围未找到”；缺文件、解析失败、截断或观察窗口不足不能证明事件不存在。共同事件身份成立但无时钟对齐时，可报告关联，但不能给出跨源时延。

## 规范化输入

由宿主依据真实查询 Skill 返回值构造，保留原始字段映射。以下是本地辅助脚本契约，不是两个外部 Skill 的既有 API。

```json
{
  "sources": [
    {
      "source_id": "ue-source",
      "source_kind": "ue",
      "source_version": "actual-source-revision",
      "identity": {
        "execution": {"namespace": "actual-run-namespace", "value": "actual-run-id", "evidence_refs": ["actual-metadata-location"]},
        "target": {"namespace": "actual-ue-mapping-namespace", "value": "actual-ue-id", "evidence_refs": ["actual-mapping-location"]}
      },
      "events": []
    },
    {
      "source_id": "bs-source",
      "source_kind": "base_station",
      "source_version": "actual-source-revision",
      "identity": {},
      "events": []
    }
  ],
  "target_mappings": [],
  "clock_alignments": []
}
```

示意字符串必须替换为实际返回值；未知身份留缺口。`identity.collection` 可选，结构与 execution 相同。所有身份带命名空间，避免不同采集工具的同名编号碰撞。目标范围可由查询 Skill 先过滤到一个 UE；多 UE 文件须分别提交带定位的逻辑来源视图，而不是给整个文件指定一个 UE。

当两侧目标标识不同，用 `target_mappings[]` 明确提供 `source_ids`、两侧 `source_versions`、完整的 `left_identity` / `right_identity`（namespace/value）及 `evidence_refs`。它只解决目标身份映射，不覆盖执行冲突；用户选中了两个文件只确定选择范围，不构成这种映射。

`events[]` 每项包含唯一 `event_id`、`locator`、可选 `timestamp_ms`，以及可选 `match_key={namespace,scope,value}` 和 `key_evidence_refs`。这些关联键必须是查询结果或有依据的规范化结果，不由消息名称/时间猜造。辅助脚本仅对同一键在每侧恰有一项时生成事件配对，其他情况返回歧义或未匹配；观测的发送/接收角色及业务含义仍需宿主核对。

`clock_alignments[]` 每项包含 `from_source`、`to_source`、对应 `source_versions`、`offset_ms`、`uncertainty_ms`、`valid_from_ms`、`valid_to_ms`、`evidence_refs`。约定 `目标时基时间 = 来源时基时间 + offset_ms`，只在来源时间适用区间计算 `目标事件时间 - 已换算来源事件时间` 的区间。该值是时间差，不自动称为网络时延或因果顺序。补入资料、修改版本或离开有效区间时重新核验。

执行：`node scripts/correlate-logs.cjs <input.json>`。辅助脚本输出 `verified|candidate|conflicting` 的来源配对、逐层依据、事件匹配与时钟状态。`verified` 仅指执行与目标身份已被输入证据支持，不确认任何根因，也不验证输入工具是否如实读取；宿主负责原始证据回读。

所有关联结果放在本次会话/报告中，不把某次判断写成日志文件的全局属性，也不新增分析、采集批次或证据实体来强制承载它。本次输入或查询结果中的采集/执行字段帮助确定范围；不要求先登记日志路径。仅在以后明确需要跨次检索时另行设计可选索引。
