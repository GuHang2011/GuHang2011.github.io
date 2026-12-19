# 低代码表单的两份状态

2026-12-19 更新 · [打开工作台](https://guhang2011.github.io/demos/low-code-form/)

预览里已经填好主题，JSON 编辑器里刚改了一半。此时如果点“新增字段”，到底该往哪份配置里加？旧实现直接把表单序列化回文本框，刚输入的内容就没了。

现在页面同时保留生效配置和草稿文本。字段编辑器只操作生效配置。草稿有改动时，先应用或放弃草稿，再恢复字段编辑。预览区仍可填写和校验。

```mermaid
flowchart TD
    A[默认配置] --> B[生效配置]
    B --> C[表单预览]
    B --> D[JSON 草稿]
    D --> E{解析与规则检查}
    E -->|不通过| F[提示错误并保留输入]
    E -->|通过| G[显示字段差异]
    G -->|确认应用| H[清空旧值并替换配置]
    H --> B
```

## 插入一行，原字段换序了吗

原来是 `topic, contact, format`，现在是 `topic, count, contact, format`。如果直接比较数组下标，后两项也会被标成移动。把两边都投影到共有字段上，两边的顺序仍是 `topic, contact, format`。

[compareFields](schema.mjs) 分开报告新增、移除、属性修改和共有字段换序。对象属性的书写顺序不影响结果，下拉选项的展示顺序会影响结果。改字段键会显示为移除旧键并加入新键，无法据此推断两者语义相同。

## 哪些输入可以沿用

- 上移或下移只改变展示位置。预览值按字段键保存。
- 从文本切换为数字时，原有输入和文本长度限制一起清除。JSON 导入也会拦下数字字段上的长度规则。
- 应用整份 JSON 时清空全部预览值。即使键没变，原来的“计划人数”也可能变成“实到人数”。
- 选择项以实际 `value` 区分。导入时拒绝首尾空格，避免选中一个选项后，去掉空格的值找不到原选项。

## 为什么要加浏览器测试

合法的 `count` 字段原本生成 `input#field-count`，与页面的数量提示同名。纯函数校验能正确处理数字 0，却无法发现页面先取到了一个 `span`。修复后计数器使用 `studio-field-count`，控件保留 `field-` 前缀。

[浏览器测试](browser-check.cjs) 还会点击字段标题，确认焦点进入输入框，再检查空值、0 和 -1。具体排错步骤见[复现笔记](https://guhang2011.github.io/notebook/field-id-collision.html)。

## 使用范围

自定义 v1 格式最多支持 12 个字段、每个选择字段最多 20 个选项。JSON 草稿按 UTF-8 计算，上限 64 KiB。标题以文本方式渲染。示例只做浏览器校验，不保存实际申请资料。真实业务还需要后端独立校验、权限控制和审计。

[渲染代码](app.js) · [核心测试](schema.test.mjs) · [MDN 表单校验](https://developer.mozilla.org/en-US/docs/Learn_web_development/Extensions/Forms/Form_validation) · [DOM 规范](https://dom.spec.whatwg.org/#dom-nonelementparentnode-getelementbyid)
