# 低代码表单工作台

[在线工作台](https://guhang2011.github.io/demos/low-code-form/) · [访客人数示例](https://guhang2011.github.io/demos/low-code-form/#example-count) · [排错手记](https://guhang2011.github.io/notebook/field-id-collision.html)

打开教学申请表，填写主题，再试一次[重复键示例](https://guhang2011.github.io/demos/low-code-form/#example-invalid)。草稿里前两个字段都叫 `topic`。此时不能应用，放弃草稿后，原先填写的主题还在。

![教学申请表实时预览与字段配置](../../assets/project-previews/20261219/low-code-form-desktop.webp)

## 哪些操作会保留已填内容

| 操作 | 当前表单 | 预览值 |
| --- | --- | --- |
| 改标题、移动字段、切换必填 | 直接更新 | 按字段键保留 |
| 导入错误配置或放弃草稿 | 保持原样 | 保留 |
| 只调整 JSON 缩进或对象属性顺序 | 无需应用，放弃草稿后继续编辑 | 保留 |
| 应用内容发生变化的有效 JSON | 整表替换 | 清空，防止新字段误用旧值 |

修改字段类型只清除该字段的值和旧类型配置。草稿尚未处理时，字段编辑和重置会暂时锁定。复制按钮此时复制草稿，方便保留一份再修改。切换中英文会保留草稿，两个语言的字段标题可分别修改。

## 实现

- [schema.json](schema.json) 是默认配置。自定义 v1 格式支持文本、邮箱、选择、多行文本、数字和日期，最多 12 项。
- [schema.mjs](schema.mjs) 检查配置、计算差异并校验输入。新增或移除字段不会单独触发重排提示。
- [app.js](app.js) 创建原生控件，通过 `aria-describedby` 将错误提示与对应字段关联。预览输入只留在当前页面，刷新后重置。
- [设计记录](design-notes.md) 说明字段标识、草稿和导入时的取舍。

## 复查方法

在网站仓库根目录运行以下命令。单元测试只使用 Node.js 内置模块。

```sh
node --test demos/low-code-form/schema.test.mjs
python -m http.server 8000 --bind 127.0.0.1
```

浏览器打开 [本地工作台](http://127.0.0.1:8000/demos/low-code-form/)。另开一个终端，在仓库根目录执行可选的 [浏览器检查](browser-check.cjs)。已安装 Playwright 和 Chromium 的环境可跳过前两步。

```sh
npm install --no-save --package-lock=false playwright
npx playwright install chromium
node demos/low-code-form/browser-check.cjs
```

[18 项核心测试](schema.test.mjs)包括配置等价比较和邮箱域名校验。浏览器检查覆盖重复 ID、标题焦点、仅改缩进的导入，以及空值、0、负数三种输入。原始版本的校验过程见 [10 月检查记录](../frontend-verification.md)。

浏览器禁止自动复制时，工作台会展开 JSON 编辑器并选中当前内容。编辑过草稿的情况下，选中的是尚未应用的草稿。

本例参考 Vue 教学中的动态表单思路，使用合成数据和原生 JavaScript，代码与说明含 AI 辅助。没有提交接口、持久化或后台授权功能，实际业务系统还需在服务端独立校验。
