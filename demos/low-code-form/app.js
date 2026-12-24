import { checkSchema, compareFields, fieldTypes, MAX_FIELDS, nextKey, sameValue, validateField } from "./schema.mjs?v=reader-form-2";

const form = document.querySelector("#dynamic-form"), list = document.querySelector("#schema-list");
const json = document.querySelector("#schema-json"), result = document.querySelector("#form-result");
const configurationStatus = document.querySelector("#schema-status");
const zh = () => document.documentElement.lang.startsWith("zh");
const t = (en, cn) => zh() ? cn : en;
const title = field => zh() && field.labelZh ? field.labelZh : field.label;
const types = { text: "文本", email: "邮箱", select: "选择", textarea: "多行文本", number: "数字", date: "日期" };
let initial, schema, values = {}, submitted = false;
const byId = id => document.getElementById(id);
const editorPanel = byId("editor"), jsonPanel = byId("json-view");
const pretty = data => JSON.stringify(data, null, 2);
let activeJSON = "", candidate = null;

function make(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function control(field) {
  const input = make(field.type === "select" ? "select" : field.type === "textarea" ? "textarea" : "input");
  if (input instanceof HTMLInputElement) input.type = field.type;
  if (field.type === "select") {
    const blank = make("option", t("Choose one…", "请选择")); blank.value = ""; input.append(blank);
    field.options.forEach(option => { const choice = make("option", title(option)); choice.value = option.value; input.append(choice); });
  }
  input.id = `field-${field.key}`; input.name = field.key; input.value = values[field.key] ?? "";
  input.required = field.required; input.setAttribute("aria-describedby", `error-${field.key}`);
  if (field.placeholder) {
    const hints = {"e.g. data quality":"例如，数据质量检查", "What should the example make easier to understand?":"希望通过这个示例解决什么问题？"};
    input.placeholder = zh() && Object.hasOwn(hints,field.placeholder) ? hints[field.placeholder] : field.placeholder;
  }
  if (["text", "email", "textarea"].includes(field.type)) {
    if (field.maxLength !== undefined) input.maxLength = field.maxLength;
    if (field.minLength !== undefined) input.minLength = field.minLength;
  }
  if (field.type === "number") { input.step = "any"; if (field.min !== undefined) input.min = field.min; if (field.max !== undefined) input.max = field.max; }
  input.addEventListener("input", () => {
    values[field.key] = input.value; result.textContent = ""; result.removeAttribute("data-tone");
    showError(field, submitted ? errorFor(field, input) : "");
  });
  return input;
}
function errorFor(field, input) {
  return input.validity.badInput ? t("Enter a valid value.", "请输入有效值。") : validateField(field, input.value, zh());
}
function showError(field, message) {
  document.getElementById(`error-${field.key}`).textContent = message;
  const input = document.getElementById(`field-${field.key}`);
  if (message) input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid");
}
function render(focusId, { rebuildEditor = true, syncJSON = true } = {}) {
  byId("preview-title").textContent = zh() && schema.title === "Teaching support request" ? "教学支持申请" :
    zh() && schema.title === "Visitor count" ? "访客登记" : schema.title;
  form.replaceChildren();
  if (rebuildEditor) list.replaceChildren();
  schema.fields.forEach((field, index) => {
    const wrapper = make("div", undefined, "dynamic-field"), label = make("label", title(field)); label.htmlFor = `field-${field.key}`;
    if (field.required) label.append(make("span", t("Required", "必填")));
    const input = control(field), error = make("small", "", "field-error"); error.id = `error-${field.key}`;
    wrapper.dataset.key = field.key;
    if (field.type === "number" && (field.min !== undefined || field.max !== undefined)) {
      const limits = [field.min !== undefined ? t("Min ", "下限 ") + field.min : "", field.max !== undefined ? t("Max ", "上限 ") + field.max : ""];
      label.append(make("small", limits.filter(Boolean).join(" · ")));
    }
    wrapper.append(label, input, error); form.append(wrapper);
    if (submitted) showError(field, errorFor(field, input));
    if (rebuildEditor) list.append(editor(field, index));
  });
  const submit = make("button", t("Validate form", "校验表单"), "form-submit primary"); submit.type = "submit";
  const actions = make("div", undefined, "check-actions");
  actions.append(submit, make("small", t("Local check only. No upload.", "仅在浏览器内校验，不上传。"))); form.append(actions);
  byId("studio-field-count").textContent = t(`${schema.fields.length} / ${MAX_FIELDS} fields`, `${schema.fields.length} / ${MAX_FIELDS} 个字段`);
  if (syncJSON) json.value = activeJSON = pretty(schema);
  reviewDraft();
  if (focusId) byId(focusId)?.focus();
}
function editSchema(focusId, options) {
  submitted = false; result.textContent = ""; result.removeAttribute("data-tone");
  render(focusId, options);
  configurationStatus.textContent = t("Preview updated.", "已更新预览。");
}
function button(symbol, name, id, disabled, onClick) {
  const button = make("button", symbol); button.type = "button"; button.id = id; button.disabled = disabled;
  button.title = name; button.setAttribute("aria-label", name); button.addEventListener("click", onClick); return button;
}
function editor(field, index) {
  const row = make("div", undefined, "schema-row"); row.dataset.key = field.key;
  const main = make("div", undefined, "schema-row-main");
  const editLabel = make("label", t("Label", "标题")), text = make("input"); text.id = `label-${field.key}`; text.value = title(field); text.maxLength = 80;
  editLabel.append(text); main.append(editLabel, make("small", field.key));
  text.addEventListener("change", () => {
    if (!text.value.trim()) { text.value = title(field); return; }
    if (zh()) field.labelZh = text.value.trim();
    else field.label = text.value.trim();
    text.value = title(field);
    for (const [prefix, en, cn] of [["up", "Move up", "上移"], ["down", "Move down", "下移"], ["remove", "Remove", "删除"]]) {
      const action = row.querySelector(`#${prefix}-${field.key}`);
      action.title = `${t(en, cn)} ${title(field)}`; action.setAttribute("aria-label", action.title);
    }
    // A label commits on blur. Keep the editor nodes so Tab/click can finish naturally.
    editSchema(undefined, { rebuildEditor: false });
  });
  const typeLabel = make("label", t("Type", "类型")), select = make("select"); select.id = `type-${field.key}`;
  fieldTypes.forEach(type => { const option = make("option", zh() ? types[type] : type); option.value = type; select.append(option); }); select.value = field.type; typeLabel.append(select);
  select.addEventListener("change", () => {
    field.type = select.value; delete values[field.key]; delete field.options; delete field.minLength; delete field.maxLength; delete field.min; delete field.max; delete field.placeholder;
    if (field.type === "select") field.options = [{ label: "Option A", labelZh: "选项 A", value: "a" }, { label: "Option B", labelZh: "选项 B", value: "b" }];
    editSchema(select.id);
  });
  const requiredLabel = make("label", undefined, "required-control"), required = make("input"); required.type = "checkbox"; required.id = `required-${field.key}`; required.checked = field.required;
  requiredLabel.append(required, document.createTextNode(t("Required", "必填")));
  required.addEventListener("change", () => { field.required = required.checked; editSchema(required.id); }); main.append(typeLabel, requiredLabel);
  const actions = make("div", undefined, "schema-actions");
  const move = offset => { [schema.fields[index], schema.fields[index + offset]] = [schema.fields[index + offset], schema.fields[index]]; editSchema(`label-${field.key}`); };
  actions.append(button("↑", `${t("Move up", "上移")} ${title(field)}`, `up-${field.key}`, index === 0, () => move(-1)), button("↓", `${t("Move down", "下移")} ${title(field)}`, `down-${field.key}`, index === schema.fields.length - 1, () => move(1)), button("×", `${t("Remove", "删除")} ${title(field)}`, `remove-${field.key}`, schema.fields.length === 1, () => {
    schema.fields.splice(index, 1); delete values[field.key]; editSchema(`label-${schema.fields[Math.min(index, schema.fields.length - 1)].key}`);
  })); row.append(main, actions); return row;
}
form.addEventListener("submit", event => {
  event.preventDefault(); if (!schema) return; submitted = true; let first = null;
  schema.fields.forEach(field => { const input = document.getElementById(`field-${field.key}`), message = errorFor(field, input); showError(field, message); if (message && !first) first = input; });
  result.dataset.tone = first ? "error" : "success";
  result.textContent = first ? t("Review the highlighted fields.", "请检查标出的字段。") : t("Validation passed. No data was submitted.", "校验通过，未提交任何数据。"); first?.focus();
});
document.querySelector("#add-field").addEventListener("click", () => {
  if (!schema || schema.fields.length >= MAX_FIELDS) return;
  const key = nextKey(schema.fields); schema.fields.push({ key, label: `New ${key}`, labelZh: `新字段 ${key}`, type: "text", required: false }); editSchema(`label-${key}`);
});
function showEditor(asJSON) {
  jsonPanel.hidden = !asJSON;
  byId("controls-panel").hidden = asJSON;
  byId("show-fields").setAttribute("aria-pressed", String(!asJSON));
  byId("show-json").setAttribute("aria-pressed", String(asJSON));
  if (schema) reviewDraft();
}
byId("show-json").onclick = () => showEditor(true);
byId("show-fields").onclick = () => showEditor(false);
byId("back-to-draft").onclick = () => { showEditor(true); json.focus(); };

// The draft stays independent from the active schema until a validated replacement.
function reviewDraft() {
  const dirty = json.value !== activeJSON;
  const output = byId("draft-diff");
  candidate = null;
  output.replaceChildren();
  json.removeAttribute("aria-invalid");
  byId("apply-json").disabled = true;
  byId("discard-json").disabled = !dirty;
  byId("back-to-draft").hidden = !dirty || !jsonPanel.hidden;
  byId("add-field").disabled = dirty || schema.fields.length >= MAX_FIELDS;
  for (const id of ["schema-list","reset-schema","example-count","example-invalid"]) byId(id).disabled = dirty;
  byId("copy-json").textContent = dirty ? t("Copy draft", "复制草稿") : t("Copy JSON", "复制 JSON");
  editorPanel.classList.toggle("pending", dirty);
  if (!dirty) {
    output.textContent = t("Matches the live form.", "与当前表单一致。");
    output.dataset.state = "same";
    configurationStatus.textContent = t("Changes stay in this tab. Reload to start over.", "修改仅在当前页面有效，刷新后恢复默认配置。");
    return;
  }
  configurationStatus.textContent = jsonPanel.hidden
    ? t("Apply or discard your draft to edit fields.", "请先应用或放弃 JSON 草稿，再编辑字段。")
    : t("Draft only. Your live form is unchanged.", "草稿尚未应用，当前表单不变。");
  try {
    if (new TextEncoder().encode(json.value).length > 65536) throw Error("Draft exceeds 64 KB / 草稿超过 64 KB。");
    const next = checkSchema(JSON.parse(json.value));
    // Reformatting a configuration should never erase the preview inputs.
    if (sameValue(schema, next)) {
      output.dataset.state = "same";
      output.textContent = t("Only formatting or property order changed. Discard the draft to resume editing. Your inputs will stay.", "仅排版或属性顺序不同。放弃草稿即可继续编辑，已填内容会保留。");
      return;
    }
    const delta = compareFields(schema, next);
    const changes = [
      [t("Add", "新增"), delta.added],
      [t("Remove", "移除"), delta.removed],
      [t("Edit", "修改"), delta.changed]
    ];
    for (const [label, keys] of changes) {
      if (!keys.length) continue;
      const line = make("p");
      line.append(make("strong",label),make("code",keys.join(", ")));
      output.append(line);
    }
    if (delta.reordered) output.append(make("p",t("Shared fields reordered", "已有字段的顺序发生变化。")));
    if (schema.title !== next.title || schema.id !== next.id) output.append(make("p",t("Form ID or title changed", "表单标识或标题有变化。")));
    if (!output.childElementCount) output.textContent = t("Other form properties changed.", "其他表单属性有变化。");
    output.dataset.state = "ready";
    candidate = next;
    byId("apply-json").disabled = false;
  } catch (error) {
    output.dataset.state = "error";
    json.setAttribute("aria-invalid","true");
    const messages = error.message.split(" / ");
    output.textContent = error instanceof SyntaxError
      ? t("Invalid JSON. Check brackets, quotes and commas.", "JSON 格式有误，请检查括号、引号和逗号。")
      : (zh() ? messages.at(-1) : messages[0]);
  }
}
json.addEventListener("input", reviewDraft);
function loadExample(count) {
  if (!schema || activeJSON !== json.value) return;
  const visitors = { version:1, id:"demo", title:"Visitor count", fields:[
    {key:"count",label:"Visitors",labelZh:"访客人数",type:"number",required:true,min:0}
  ] };
  const duplicate = structuredClone(initial);
  duplicate.fields[1].key = duplicate.fields[0].key;
  json.value = pretty(count ? visitors : duplicate);
  showEditor(true);
  editorPanel.focus({preventScroll:true});
  editorPanel.scrollIntoView({block:matchMedia("(max-width:930px)").matches ? "start" : "nearest"});
}
byId("example-count").onclick = () => loadExample(true);
byId("example-invalid").onclick = () => loadExample(false);
byId("discard-json").onclick = () => {
  json.value = activeJSON;
  reviewDraft();
  configurationStatus.textContent = t("Draft discarded. Preview inputs kept.", "已放弃草稿，预览输入已保留。");
  byId("show-json").focus();
};
byId("reset-schema").onclick = () => {
  if (!initial || json.value !== activeJSON) return;
  schema = structuredClone(initial); values = {}; editSchema();
  configurationStatus.textContent = t("Default form restored. Inputs cleared.", "已恢复默认表单，预览输入已清空。");
};
document.querySelector("#copy-json").addEventListener("click", async () => {
  if (!schema) return;
  try { await navigator.clipboard.writeText(json.value); configurationStatus.textContent = t("JSON copied.", "JSON 已复制。"); }
  catch {
    showEditor(true);
    json.focus();
    json.select();
    configurationStatus.textContent = t("Clipboard unavailable. Copy the selected JSON manually.", "剪贴板不可用，已选中当前 JSON，请手动复制。");
  }
});
document.querySelector("#apply-json").addEventListener("click", () => {
  reviewDraft();
  if (!candidate) return;
  schema = candidate; values = {}; editSchema();
  configurationStatus.textContent = t("Draft applied. Inputs cleared.", "已应用配置，预览输入已清空。");
  const first = form.querySelector("input, select, textarea");
  first.focus({preventScroll:true});
  byId("preview").scrollIntoView({block:"start"});
});
document.addEventListener("portfolio-language-change", () => { if (schema) { result.textContent = ""; configurationStatus.textContent = ""; render(undefined, { syncJSON: false }); } });
try {
  const response = await fetch("./schema.json"); if (!response.ok) throw Error(`HTTP ${response.status}`);
  initial = checkSchema(await response.json()); schema = structuredClone(initial);
  byId("copy-json").disabled = false; json.disabled = false; render();
  if (location.hash === "#example-count" || location.hash === "#example-invalid") loadExample(location.hash === "#example-count");
} catch {
  result.textContent = t("Unable to load schema.json. Reload over HTTP to retry.", "无法加载 schema.json，请通过 HTTP 访问后刷新重试。");
  document.querySelectorAll(".studio-grid button, .samples button").forEach(button => { button.disabled = true; });
}
